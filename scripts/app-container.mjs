// Host-side launcher. Does not inspect/print secrets or replace a running service.
import {readFile,stat} from 'node:fs/promises';import {resolve} from 'node:path';
import {appContainerSpec} from './lib/app-container.mjs';import {runProcess} from '../src/server/compiler.mjs';
const file=resolve(process.env.APP_CONTAINER_CONFIG??'.local/app-container.json'),action=process.argv[2]??'up';
if(!['up','stop','status'].includes(action))throw Error('Use up, stop or status');
if((await stat(file)).mode&0o077)throw Error('Application container configuration must be owner-only');
const c=JSON.parse(await readFile(file,'utf8'));
if((await stat(c.profile)).mode&0o077)throw Error('Application profile must be owner-only');
const profile=JSON.parse(await readFile(c.profile,'utf8')),spec=appContainerSpec(c,profile);
const engine=process.env.APP_CONTAINER_ENGINE??'docker';if(!['docker','podman'].includes(engine))throw Error('Invalid host container engine');
const run=async(args,optional=false)=>{const r=await runProcess(engine,args,undefined,{timeout:120000});if(r.code!==0&&!optional)throw Error('Container operation failed: '+args[0]+' '+r.stderr.slice(-500));return r};
if(action==='status'){const r=await run(['inspect','--format','{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}',c.name]);console.log(r.stdout.trim());}
else if(action==='stop'){await run(['stop',c.name]);console.log('Application stopped; state and storage preserved.');}
else{
 for(const m of c.mounts)await stat(m.source);await stat(c.socket);
 if((await run(['container','inspect',c.name],true)).code===0)throw Error('Container already exists; use an explicit reviewed stop/rename or release name before replacing it');
 if((await run(['network','inspect',c.network],true)).code!==0)await run(['network','create',c.network]);
 for(const n of spec.additionalNetworks)await run(['network','inspect',n]);
 // Create first, then attach storage networks before application startup.
 const args=[...spec.args];args[0]='create';args.splice(args.indexOf('--detach'),1);
 await run(args);try{for(const n of spec.additionalNetworks)await run(['network','connect',n,c.name]);await run(['start',c.name])}catch(e){await run(['rm','--force',c.name],true);throw e}
 console.log('Application container started: '+c.name+'. Use status to check readiness.');
}
