import {containerEngine} from '../src/server/deployment.mjs';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {resolve} from 'node:path';
import {runProcess} from '../src/server/compiler.mjs';
const {engine,userArgs}=containerEngine(),prefix=process.env.STORAGE_PREFIX??'builder';if(!/^[a-z][a-z0-9-]{0,40}$/.test(prefix))throw Error('Invalid storage prefix');const net=prefix+'-storage',volumes=[prefix+'-postgres-data',prefix+'-object-data'];
const action=process.argv[2]??'up',dir=resolve('.local'),names=[prefix+'-postgres',prefix+'-redis',prefix+'-objects'];mkdirSync(dir,{recursive:true,mode:0o700});
async function runtime(args,{allowFailure=false}={}){const r=await runProcess(engine,args,undefined,{timeout:120000});if(r.code!==0&&!allowFailure)throw Error(engine+' '+args[0]+' failed: '+r.stderr.slice(-600));return r}
if(action==='stop'){for(const name of names)await runtime(['stop',name],{allowFailure:true});console.log('Storage containers stopped; named volumes preserved.');process.exit(0)}
if(action!=='up')throw Error('Use up or stop');
if(engine==='podman'){const info=JSON.parse((await runtime(['info','--format','json'])).stdout);if(!info.host.security.rootless)throw Error('Rootless Podman is required')}else await runtime(['info','--format','{{.ServerVersion}}']);
let config;
if(existsSync('.local/storage.json'))config=JSON.parse(readFileSync('.local/storage.json'));
else{const secret=()=>randomBytes(24).toString('hex'),password=secret(),redisPassword=secret();config={postgres:{url:'postgresql://builder:'+password+'@127.0.0.1:55432/builder',schema:'builder'},redis:{url:'redis://:'+redisPassword+'@127.0.0.1:56379'},s3:{endpoint:'http://127.0.0.1:58333',bucket:'builder-artifacts',region:'us-east-1',accessKeyId:'builder-'+secret().slice(0,16),secretAccessKey:secret()},namespace:prefix+':',deployment:{engine,sharedKernel:true}};writeFileSync('.local/storage.json',JSON.stringify(config,null,2)+'\n',{mode:0o600})}
const pg=new URL(config.postgres.url),redis=new URL(config.redis.url);
writeFileSync(dir+'/postgres.env','POSTGRES_USER=builder\nPOSTGRES_DB=builder\nPOSTGRES_PASSWORD='+pg.password+'\n',{mode:0o600});
writeFileSync(dir+'/redis.conf','bind 0.0.0.0\nprotected-mode yes\nrequirepass '+redis.password+'\nsave ""\nappendonly no\nmaxmemory 128mb\nmaxmemory-policy noeviction\ndir /tmp\n',{mode:0o600});
writeFileSync(dir+'/s3.json',JSON.stringify({identities:[{name:'builder-service',credentials:[{accessKey:config.s3.accessKeyId,secretKey:config.s3.secretAccessKey}],actions:['Read:'+config.s3.bucket,'Write:'+config.s3.bucket,'List:'+config.s3.bucket]}]}),{mode:0o600});
const pins={};for(const [key,image]of Object.entries({postgres:'docker.io/library/postgres:17',redis:'docker.io/library/redis:8-alpine',objects:'docker.io/chrislusf/seaweedfs:latest'})){
 const known=existsSync('infra/storage/images.json')?JSON.parse(readFileSync('infra/storage/images.json')):{};
 console.log('Checking pinned '+key+' image');const selected=known[key]??image;let r=await runtime(['image','inspect','--format','{{json .RepoDigests}}',selected],{allowFailure:true});if(r.code!==0){await runtime(['pull',selected]);r=await runtime(['image','inspect','--format','{{json .RepoDigests}}',selected])}pins[key]=JSON.parse(r.stdout)[0];
}
writeFileSync('infra/storage/images.json',JSON.stringify(pins,null,2)+'\n');
if((await runtime(engine==='docker'?['network','inspect',net]:['network','exists',net],{allowFailure:true})).code!==0)await runtime(['network','create',...(engine==='podman'?['--internal']:[]),net]);
for(const volume of volumes)if((await runtime(engine==='docker'?['volume','inspect',volume]:['volume','exists',volume],{allowFailure:true})).code!==0)await runtime(['volume','create',volume]);
const common=[...(engine==='docker'?['--restart=unless-stopped']:[]),'--detach','--network',net,'--cap-drop=ALL','--security-opt=no-new-privileges','--pids-limit=128','--cpus=1'];
const args=[
 ['--name',names[0],...common,'--memory=512m','--cap-add=CHOWN','--cap-add=DAC_OVERRIDE','--cap-add=FOWNER','--cap-add=SETGID','--cap-add=SETUID','-p','127.0.0.1:55432:5432','--env-file',dir+'/postgres.env','-v',volumes[0]+':/var/lib/postgresql/data',pins.postgres],
 ['--name',names[1],...common,'--memory=256m','--read-only','--tmpfs','/tmp:rw,nosuid,noexec,size=16m',...userArgs,'--user',process.getuid()+':'+process.getgid(),'-p','127.0.0.1:56379:6379','-v',dir+'/redis.conf:/etc/redis/redis.conf:ro',pins.redis,'redis-server','/etc/redis/redis.conf'],
 ['--name',names[2],...common,'--cap-add=CHOWN','--cap-add=SETUID','--cap-add=SETGID','--memory=768m','-p','127.0.0.1:58333:8333','-v',volumes[1]+':/data','-v',dir+'/s3.json:/etc/seaweedfs/s3.json:ro',pins.objects,'mini','-dir=/data','-bucket='+config.s3.bucket,'-s3.config=/etc/seaweedfs/s3.json','-s3.iam=false','-s3.readerCacheSizeMB=32','-volume.max=4']
];
for(let i=0;i<names.length;i++){console.log('Starting '+names[i]);const r=await runtime(engine==='docker'?['container','inspect',names[i]]:['container','exists',names[i]],{allowFailure:true});if(r.code===0)await runtime(['start',names[i]]);else await runtime(['run',...args[i]])}
console.log('Dedicated '+engine+' storage containers started on localhost ports 55432, 56379 and 58333. Credentials are in ignored .local/storage.json.');
