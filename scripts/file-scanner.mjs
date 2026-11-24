// Optional operator installation; downloads upstream separately, never bundles it.
import {spawn} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {configuredFileScanner} from '../src/server/file-scanner.mjs';
import {setTimeout as delay} from 'node:timers/promises';
const action=process.argv[2]??'status',engine=process.env.CONTAINER_ENGINE??'docker';
if(!['docker','podman'].includes(engine)||!['up','stop','status'].includes(action))throw Error('Use file-scanner.mjs up|stop|status with docker or podman');
const configPath=resolve(process.env.FILE_SCANNER_CONFIG??'.local/file-scanner.json');
const directory=resolve('.local/clamav'),name='sparks-clamav',volume='sparks-clamav-signatures';
async function run(args,{optional=false}={}){
 return new Promise((ok,fail)=>{
  const child=spawn(engine,args,{stdio:['ignore','pipe','inherit']});let output='';
  child.stdout.on('data',chunk=>{output+=chunk});child.on('error',fail);
  child.on('close',code=>code===0||optional?ok({code,output}):fail(Error('Scanner container operation failed: '+args[0])));
 });
}
if(action==='status'){
 const scanner=await configuredFileScanner();
 console.log(JSON.stringify(scanner?await scanner.status():{enabled:false},null,2));
}else if(action==='stop'){
 await run(['stop',name]);console.log('Scanner stopped; configuration and signatures preserved. File processing will remain blocked.');
}else{
 const prior=await run(['container','inspect',name],{optional:true});
 if(prior.code===0){
  // Never replace a different deployment or silently repin an existing service.
  const [container]=JSON.parse(prior.output),config=JSON.parse(await readFile(configPath,'utf8'));
  if(container.Config.Labels?.['org.sparks.optional-scanner']!=='1'||container.Image!==config.imageId)throw Error('Existing scanner does not match its installation receipt');
  await run(['start',name]);
 }else{
  const image=process.env.CLAMAV_IMAGE;
  if(!image||!/^clamav\/clamav:[a-zA-Z0-9_.-]+(?:@sha256:[a-f0-9]{64})?$/.test(image))throw Error('Set CLAMAV_IMAGE to an explicit official clamav/clamav:<version> reference');
  const platform=process.env.CLAMAV_PLATFORM;
  if(platform&&!['linux/amd64','linux/arm64'].includes(platform))throw Error('Invalid ClamAV platform');
  await run(['pull',...(platform?['--platform',platform]:[]),image]);
  const [info]=JSON.parse((await run(['image','inspect',image])).output);
  if(platform&&info.Architecture!==platform.split('/')[1])throw Error('Scanner image architecture does not match the requested platform');
  await mkdir(directory,{recursive:true,mode:0o700});
  // The daemon streams bytes; it never mounts the application, source files or credentials.
  await writeFile(directory+'/clamd.conf',[
   'Foreground yes','User clamav','DatabaseDirectory /var/lib/clamav','LocalSocket /tmp/clamd.sock',
   'TCPSocket 3310','TCPAddr 0.0.0.0','PidFile /tmp/clamd.pid','TemporaryDirectory /tmp',
   'StreamMaxLength 16M','MaxFileSize 16M','MaxScanSize 64M','MaxRecursion 16','MaxFiles 3000',
   'MaxThreads 2','MaxQueue 4','ReadTimeout 30','CommandReadTimeout 30','MaxScanTime 20000',
   'AlertExceedsMax yes','AlertEncrypted yes','ScanPDF yes','ScanOLE2 yes','ScanArchive yes',
   'LogTime yes','LogFile /tmp/clamd.log','LogFileMaxSize 2M','LogRotate yes','SelfCheck 60',''
  ].join('\n'),{mode:0o644});
  await writeFile(directory+'/freshclam.conf',[
   'Foreground yes','DatabaseDirectory /var/lib/clamav','DatabaseOwner clamav',
   'DatabaseMirror database.clamav.net','Checks 24','NotifyClamd /etc/clamav/clamd.conf',
   'PidFile /tmp/freshclam.pid','UpdateLogFile /tmp/freshclam.log','LogTime yes','LogFileMaxSize 2M','LogRotate yes',''
  ].join('\n'),{mode:0o644});
  await run(['volume','create',volume]);
  await run(['run','--detach','--name',name,...(platform?['--platform',platform]:[]),
   '--pull=never','--restart=unless-stopped','--label','org.sparks.optional-scanner=1',
   '--memory=4g','--cpus=2','--pids-limit=128','--security-opt=no-new-privileges',
   '--env','FRESHCLAM_CHECKS=24',
   '--health-cmd','clamdscan --ping=1 && test -s /tmp/freshclam.pid && test "$(cat /proc/$(cat /tmp/freshclam.pid)/comm)" = freshclam',
   '--health-interval=30s','--health-timeout=10s','--health-start-period=180s','--health-retries=3',
   '--cap-drop=ALL','--cap-add=CHOWN','--cap-add=SETUID','--cap-add=SETGID','--cap-add=DAC_OVERRIDE',
   '--publish','127.0.0.1:53310:3310','--tmpfs','/tmp:rw,nosuid,nodev,noexec,size=128m',
   '--mount','type=volume,source='+volume+',target=/var/lib/clamav',
   '--mount','type=bind,source='+directory+'/clamd.conf,target=/etc/clamav/clamd.conf,readonly',
   '--mount','type=bind,source='+directory+'/freshclam.conf,target=/etc/clamav/freshclam.conf,readonly',info.Id]);
  await mkdir(resolve(configPath,'..'),{recursive:true,mode:0o700});
  await writeFile(configPath,JSON.stringify({provider:'clamd',endpoint:'tcp://127.0.0.1:53310',maxAgeHours:72,
   imageId:info.Id,imageDigest:info.RepoDigests?.[0],architecture:info.Architecture,installedAt:new Date().toISOString()},null,2)+'\n',{mode:0o600});
 }
 // The upstream entrypoint starts both daemons concurrently. Request a reload
 // once ready so an update during initial engine loading is not missed.
 const scanner=await configuredFileScanner({...process.env,FILE_SCANNER_CONFIG:configPath});
 let ready=false;
 for(let attempt=0;attempt<120;attempt++){
  try{await scanner.command('VERSION');ready=true;break}catch{await delay(1000)}
 }
 if(!ready)throw Error('Scanner still starting; inspect container logs and rerun scanner:up');
 await scanner.command('RELOAD');
 console.log('Standalone scanner installed; startup database reload requested. FreshClam checks hourly. Verify scanner:status after loading; restart the app to load the configuration.');
}
