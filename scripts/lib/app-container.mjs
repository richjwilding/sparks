import {isAbsolute,normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>plain(x)&&Object.keys(x).every(k=>keys.includes(k));
const name=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,62}$/.test(x);
const path=x=>typeof x==='string'&&isAbsolute(x)&&normalize(x)===x&&x!=='/'&&!/[\0,\n\r]/.test(x);
export function appContainerSpec(c,profile){
 if(!exact(c,['format','name','image','network','additionalNetworks','socket','socketGid','uid','gid','profile','mounts','ports'])||c.format!==1||!name(c.name)||!name(c.network)||typeof c.image!=='string'||!c.image||c.image.startsWith('-')||/\s/.test(c.image)||!path(c.profile)||!path(c.socket))throw Error('Invalid application container configuration');
 if(![c.uid,c.gid,c.socketGid].every(n=>Number.isInteger(n)&&n>=0)||c.uid===0)throw Error('Application must use a non-root numeric user and explicit engine socket group');
 if(!Array.isArray(c.mounts)||!Array.isArray(c.ports)||!c.ports.length||c.ports.some(p=>!exact(p,['host','container'])||![p.host,p.container].every(n=>Number.isInteger(n)&&n>1024&&n<65536))||new Set(c.ports.map(p=>p.host)).size!==c.ports.length||new Set(c.ports.map(p=>p.container)).size!==c.ports.length)throw Error('Invalid application ports');
 if(!plain(profile?.env)||profile.env.IDENTITY_MODE!=='oidc'||profile.env.STORAGE_BACKEND!=='postgres'||profile.env.CONTAINER_ENGINE!=='docker'||profile.env.BIND_HOST!=='0.0.0.0'||profile.env.DOCKER_HOST!=='unix:///var/run/docker.sock')throw Error('Application profile requires real identity, durable storage and the Docker-compatible socket');
 const env=profile.env,targets=new Set(),mounts=c.mounts.map(m=>{
  if(!exact(m,['source','target','readOnly'])||!path(m.source)||!path(m.target)||typeof m.readOnly!=='boolean'||['/opt/sparks','/usr','/etc','/var/run','/tmp'].includes(m.target)||m.target==='/var/run/docker.sock'||targets.has(m.target))throw Error('Invalid application mount');
  targets.add(m.target);return m;
 });
 const state=mounts.find(m=>m.source===env.STATE_DIR&&m.target===env.STATE_DIR&&!m.readOnly);
 if(!path(env.STATE_DIR)||!state)throw Error('State must be mounted read-write at the identical absolute host/container path for sibling Pi sessions');
 if(!mounts.some(m=>m.target===c.profile&&m.readOnly))throw Error('Mount the protected pilot profile read-only');
 if(env.PI_RELAY_ORIGIN!==`http://${c.name}:${Number(env.PORT??4310)}`||env.WORKER_EGRESS_NETWORK!==c.network)throw Error('Pi relay must target this application on its private network');
 if(env.RUNTIME_ARCHIVE_DIR!==env.STATE_DIR+'/runtimes')throw Error('Keep immutable runtime assets in persistent application state');
 const extras=c.additionalNetworks??[];if(!Array.isArray(extras)||extras.some(n=>!name(n)||n===c.network)||new Set(extras).size!==extras.length)throw Error('Invalid additional application networks');
 const listeners=profile.tunnel?[profile.tunnel.studio,profile.tunnel.preview]:[Number(env.PORT??4310),Number(env.FRAME_PORT??4311)];
 if(profile.tunnel&&env.TUNNEL_BIND_HOST!=='0.0.0.0')throw Error('Container tunnel ingress must bind on the container interface');
 if(c.ports.length!==2||c.ports.some(p=>!listeners.includes(p.container)))throw Error('Publish only the browser/preview ingress pair; keep raw tunnel control listeners private');
 const args=['run','--detach','--name',c.name,'--init','--restart=unless-stopped','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--security-opt','seccomp='+fileURLToPath(new URL('../../infra/app/chromium-seccomp.json',import.meta.url)),'--memory=3g','--cpus=2','--pids-limit=512','--stop-timeout=60','--tmpfs=/tmp:rw,nosuid,nodev,size=512m,mode=1777','--user',`${c.uid}:${c.gid}`,'--group-add',String(c.socketGid),'--network',c.network,'--network-alias',c.name,'--add-host=host.docker.internal:host-gateway','--env','PILOT_CONFIG='+c.profile];
 for(const p of c.ports)args.push('--publish',`127.0.0.1:${p.host}:${p.container}`);
 for(const m of [...mounts,{source:c.socket,target:'/var/run/docker.sock',readOnly:false}])args.push('--mount',`type=bind,source=${m.source},target=${m.target}${m.readOnly?',readonly':''}`);
 args.push(c.image);return {args,additionalNetworks:extras};
}
