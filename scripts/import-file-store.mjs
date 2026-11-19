import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {configuration,TransientCache,ObjectStore} from '../src/server/storage/services.mjs';
import {PostgresStore} from '../src/server/storage/postgres-store.mjs';
const path=process.argv[2]??'.phase0/state.json';let online=false;try{await fetch('http://127.0.0.1:4310/health');online=true}catch{}if(online)throw Error('Stop the workspace before importing its file store');
const raw=await readFile(path,'utf8'),state=JSON.parse(raw);if(Object.values(state.turns??{}).some(t=>t.status==='running'))throw Error('Resolve active turns before import');
await mkdir('.phase0/backups',{recursive:true});await writeFile('.phase0/backups/before-durable-import-'+new Date().toISOString().replaceAll(':','-')+'.json',raw,{mode:0o600});
const config=await configuration(),cache=new TransientCache(config.redis.url);await cache.connect();const objects=new ObjectStore(config.s3,cache),store=new PostgresStore(config.postgres,objects);
try{await store.init();console.log(JSON.stringify(await store.importFile(state)))}finally{await store.close();await cache.close();objects.close()}
