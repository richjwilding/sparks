import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const hash=x=>createHash('sha256').update(x).digest('hex');
function references(records){const refs=new Map();function visit(value){if(!value||typeof value!=='object')return;if(typeof value.key==='string'&&/^blobs\/[a-f0-9]{64}$/.test(value.key)&&value.sha256)refs.set(value.key,value);for(const v of Object.values(value))visit(v)}visit(records);return [...refs.values()]}
export async function backup(store,path){
 await mkdir(path+'/objects',{recursive:true,mode:0o700});
 // One SELECT supplies a consistent metadata snapshot; objects are immutable and already durable.
 const records=(await store.pool.query("SELECT kind,owner,key,data FROM documents WHERE kind NOT IN ('worker','session','oauth-state','oauth-token','frame-association') ORDER BY sequence")).rows;
 const objects=references(records);for(const ref of objects)await writeFile(path+'/objects/'+ref.sha256,await store.objects.get(ref),{mode:0o600});
 const manifest={format:1,created:new Date().toISOString(),metadataSha256:hash(JSON.stringify(records)),records,objects};await writeFile(path+'/manifest.json',JSON.stringify(manifest),{mode:0o600});return {records:records.length,objects:objects.length};
}
export async function restore(store,path){
 const manifest=JSON.parse(await readFile(path+'/manifest.json','utf8'));if(manifest.format!==1||hash(JSON.stringify(manifest.records))!==manifest.metadataSha256)throw Error('Backup metadata integrity check failed');
 for(const ref of manifest.objects){if(!/^[a-f0-9]{64}$/.test(ref.sha256))throw Error('Invalid backup object');const data=await readFile(path+'/objects/'+ref.sha256);if(data.length!==ref.bytes||hash(data)!==ref.sha256)throw Error('Backup object integrity check failed');await store.objects.put(data,ref.type)}
 await store.transaction(async c=>{await c.query("SELECT pg_advisory_xact_lock(hashtext('builder-import:'||current_schema()))");const count=(await c.query("SELECT count(*)::int n FROM documents WHERE kind IN ('revision','message','turn','save','record','record-shared','record-schema','collaboration','data-snapshot','analysis-job','analysis-result','analysis-checkpoint','analysis-taxonomy','publication','release','publication-access','viewer-turn','analysis-provenance','authoring-model') OR (kind='artefact' AND data->>'owner' IS NOT NULL) OR (kind='operation' AND key LIKE 'artefact-files:%')")).rows[0].n;if(count)throw Error('Restore requires an empty store');for(const r of manifest.records){if(typeof r.kind!=='string'||typeof r.owner!=='string'||typeof r.key!=='string'||['worker','session','oauth-state','oauth-token','frame-association'].includes(r.kind))throw Error('Invalid backup record');await store.write(r.kind,r.owner,r.key,r.data,c)}});await store.recover();return {records:manifest.records.length,objects:manifest.objects.length};
}
