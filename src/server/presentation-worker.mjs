import {PresentationLayoutError} from './presentation-layout.mjs';
import {preflightPresentation} from './presentation-preflight.mjs';
import {mkdtemp,mkdir,writeFile,readFile,rm,lstat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {containerEngine} from './deployment.mjs';
import {runProcess} from './compiler.mjs';
import {TerminalToolError} from './terminal-tools.mjs';
import {Fault} from './data.mjs';
let running=0;
export class PresentationWorker{
 async run(request,{base,signal}={}){
  preflightPresentation(request);
  if(running>=2)throw new Fault(429,'Presentation workers are busy; try again shortly');running++;
  const start=performance.now(),hostTimings={},assets=[['src/worker/office/presentation.py','presentation.py'],['src/worker/office/canvas.py','canvas.py'],['src/worker/office/objects.py','objects.py'],['src/worker/office/text_fit.py','text_fit.py'],['src/worker/office/semantics.py','semantics.py'],['src/worker/office/preview.py','preview.py'],['src/worker/office/resources/template_deck.py','template_deck.py'],['src/worker/office/resources/presentation-templates.json','presentation-templates.json']];
  const {engine}=containerEngine(),image=process.env.DOCUMENT_WORKER_IMAGE??'localhost/sparks-native-worker:1',name='sparks-office-'+randomUUID(),dir=await mkdtemp(join(tmpdir(),'sparks-office-'));let volume=false,created=false;
  const command=async(args,timeout=30000)=>{const r=await runProcess(engine,args,undefined,{timeout,signal});if(r.code!==0){const error=new Fault(422,'Presentation worker could not finish: '+(r.stderr.trim().split('\n').at(-1)??'Unknown error').replace(/^\w*Error:\s*/, '').slice(0,500));error.workerDiagnostic=r.stderr;throw error}return r.stdout};
  try{
   let at=performance.now(),imageId;try{imageId=JSON.parse(await command(['image','inspect',image]))[0].Id}catch{if(signal?.aborted)throw new Fault(409,'Presentation request cancelled');throw new TerminalToolError(503,'PRESENTATION_WORKER_UNAVAILABLE','The presentation worker is not installed. Ask the platform administrator to build the approved Office image.')}
   hostTimings.imageInspectMs=performance.now()-at;at=performance.now();
   await command(['volume','create',name]);volume=true;
   await command(['create','--name',name,'--network','none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--memory=1g','--cpus=2','--pids-limit=128','--tmpfs=/tmp:rw,nosuid,nodev,size=512m,mode=1777','--mount','type=volume,source='+name+',target=/work','--entrypoint=python',imageId,'/work/presentation.py']);created=true;hostTimings.containerSetupMs=performance.now()-at;at=performance.now();
   const inputDir=join(dir,'input');await mkdir(inputDir);const bytes=await Promise.all(assets.map(([file])=>readFile(file))),fingerprint=createHash('sha256');for(const b of bytes)fingerprint.update(b);fingerprint.update(await readFile('src/worker/office/resources/fonts/sources.json'));const assetHash=fingerprint.digest('hex'),renderProfile=createHash('sha256').update(imageId+':'+assetHash+':native-browser-v1').digest('hex');
   await Promise.all(assets.map(([,dst],i)=>writeFile(join(inputDir,dst),bytes[i])));
   await writeFile(join(inputDir,'request.json'),JSON.stringify({...request,_renderProfile:renderProfile}));
   if(base){if(base.length>16*1024*1024)throw new Fault(413,'Presentation exceeds 16 MB');await writeFile(join(inputDir,'base.pptx'),base)}
   await command(['cp',inputDir+'/.',name+':/work']);hostTimings.stageInputsMs=performance.now()-at;
   const [c]=JSON.parse(await command(['inspect',name]));
   if(c.Config.User!=='1000:1000'||c.HostConfig.NetworkMode!=='none'||!c.HostConfig.ReadonlyRootfs||c.Mounts.some(m=>m.Type==='bind')||!c.HostConfig.CapDrop.includes('ALL'))throw Error('Presentation worker isolation failed');
   at=performance.now();try{await command(['start','-a',name],150000)}catch(error){
    if(!signal?.aborted){
     const diagnostic=join(dir,'layout-diagnostics.json'),copy=await runProcess(engine,['cp',name+':/work/output/layout-diagnostics.json',diagnostic],undefined,{timeout:10000});
     if(copy.code===0){const stat=await lstat(diagnostic);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>8*1024*1024)throw Error('Invalid layout diagnostic artifact');throw new PresentationLayoutError(JSON.parse(await readFile(diagnostic,'utf8')))}
    }
    throw error;
   }hostTimings.executeMs=performance.now()-at;at=performance.now();await command(['cp',name+':/work/output/.',dir+'/output']);
   const read=async file=>{const path=join(dir,'output',file),s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||s.size>32*1024*1024)throw Error('Invalid native output');return readFile(path)};
   const report=JSON.parse((await read('result.json')).toString());if(!Array.isArray(report.inventory)||report.inventory.length>30||!Array.isArray(report.previews)||(report.previewRenderer!=='aiden0z'||report.previews.length!==0)||report.previews.some(f=>f!==null&&!/^preview\/slide-\d+\.png$/.test(f))||report.renderProfile!==renderProfile||!Array.isArray(report.visualFingerprints)||report.visualFingerprints.length!==report.inventory.length||report.visualFingerprints.some(f=>!/^[a-f0-9]{64}$/.test(f)))throw Error('Invalid presentation worker result');
   const native=await read('deck.pptx'),nativeSha256=createHash('sha256').update(native).digest('hex'),previews=[];
   hostTimings.collectOutputsMs=performance.now()-at;
   return {...report,native,nativeSha256,previews,image:imageId,toolchain:report.toolchain+' assets:'+assetHash,timings:{...report.timings,host:hostTimings}};
  }finally{
   const at=performance.now();for(const args of [...(created?[['rm','-f',name]]:[]),...(volume?[['volume','rm',name]]:[])])try{await runProcess(engine,args,undefined,{timeout:10000})}catch{}
   await rm(dir,{recursive:true,force:true});hostTimings.cleanupMs=performance.now()-at;hostTimings.totalMs=performance.now()-start;running--;
  }
 }
}
