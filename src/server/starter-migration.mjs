import {randomUUID,createHash} from 'node:crypto';import {Fault} from './data.mjs';import {creationInput} from './experiments.mjs';
// One-time operator recovery for the legacy shared starter. Originals remain intact.
// Resident-data migrations need their own explicit mapping; never silently drop them.
export async function migrateLegacyStarter(store,user,{title='My Spark',documents=[]}={}){
 if(store.kind!=='postgres')throw new Fault(400,'Legacy starter recovery requires durable storage');
 const value=creationInput({title,sourceArtefact:'knowledge',documents,requestId:'legacy-starter-recovery'});
 return store.recordTransaction('knowledge',user,async c=>{
  const previous=await store.recordRead('operation',user,'legacy-starter:knowledge',c);if(previous)return previous;
  const principal=await store.principal(user,c);if(!principal.editor)throw new Fault(403,'Spark creator permission required');await store.authorize(user,'knowledge','edit',c);
  if(await store.experimentBusy('knowledge',c))throw new Fault(409,'Wait for the starter build to finish');
  const head=await store.read('head','','knowledge',c);if(!head)throw new Fault(409,'No starter build to recover');
  const turns=(await c.query("SELECT data FROM documents WHERE kind='turn' AND data->>'artefact'='knowledge' ORDER BY sequence")).rows.map(r=>r.data);
  if(!turns.some(t=>t.user===user&&t.revision===head)||turns.some(t=>t.user!==user))throw new Fault(409,'Starter authorship needs explicit review before recovery');
  const resident=(await c.query("SELECT count(*)::int n FROM documents WHERE kind IN ('save','record','record-shared','analysis-job','analysis-result','analysis-taxonomy','analysis-provenance','analysis-checkpoint','data-snapshot','publication','release','collaboration') AND (owner='knowledge' OR key='knowledge' OR key LIKE 'knowledge:%' OR data->>'artefact'='knowledge')")).rows[0].n;
  if(resident)throw new Fault(409,'Starter has resident data or sharing settings; recover those with an explicit mapping first');
  const originals=(await c.query("SELECT data FROM documents WHERE kind='revision' AND owner='knowledge' ORDER BY sequence")).rows.map(r=>r.data);
  const id='exp-'+randomUUID(),revisions=new Map(),turnIds=new Map(turns.map(t=>[t.id,randomUUID()])),pending=[...originals];
  while(pending.length){const index=pending.findIndex(r=>(!r.base||revisions.has(r.base))&&(!r.activationOf||revisions.has(r.activationOf)));if(index<0)throw new Fault(409,'Starter history is incomplete');const old=pending.splice(index,1)[0],loaded=await store.revision(old.id),base=old.base?revisions.get(old.base):null,activationOf=old.activationOf?revisions.get(old.activationOf):undefined;
   const revisionId=createHash('sha256').update(JSON.stringify({artefact:id,base,source:loaded.source,bundle:loaded.code,css:loaded.css,runtime:loaded.runtime,toolchain:loaded.toolchain,...(activationOf?{activationOf}:{})})).digest('hex').slice(0,24);revisions.set(old.id,revisionId);await store.write('revision',id,revisionId,{...old,id:revisionId,artefact:id,base,...(activationOf?{activationOf}:{})},c);
   const name=await store.read('revision-name','knowledge',old.id,c);if(name)await store.write('revision-name',id,revisionId,name,c);
   for(const [type,definition]of Object.entries(old.recordSchemas??{}))await store.write('record-schema',id,type+':'+definition.version,definition,c);
  }
  const root=await store.artefact('knowledge',c),a={id,title:value.title,sourceArtefact:'knowledge',owner:user,documents:value.documents,queries:root.queries??[],dataMode:'live',dataVersion:root.dataVersion??0,exa:root.exa??{enabled:false,searchTypes:['auto']},created:new Date().toISOString(),recoveredFrom:'knowledge'};
  await store.experimentWrite(a,c);await store.write('head','',id,revisions.get(head),c);
  for(const t of turns){const next={...t,id:turnIds.get(t.id),artefact:id,requestId:randomUUID(),base:t.base?revisions.get(t.base):null,...(t.revision?{revision:revisions.get(t.revision)}:{}),events:t.events?.map(e=>({...e,...(e.revision&&revisions.has(e.revision)?{revision:revisions.get(e.revision)}:{})})),recoveredFrom:{artefact:'knowledge',turn:t.id}};await store.write('turn',user,next.id,next,c)}
  const messages=(await c.query("SELECT data FROM documents WHERE kind='message' AND owner=$1 AND data->>'artefact'='knowledge' ORDER BY sequence",[user])).rows.map(r=>r.data);
  for(const m of messages){const next={...m,id:randomUUID(),artefact:id,...(m.turnId?{turnId:turnIds.get(m.turnId)}:{}),...(m.revision?{revision:revisions.get(m.revision)??null}:{})};await store.message(user,id,next,c)}
  const model=await store.recordRead('authoring-model',user,'knowledge',c);if(model)await store.recordWrite('authoring-model',user,id,model,c);
  await c.query("UPDATE documents SET data=data||jsonb_build_object('revoked',true,'expires',0) WHERE kind='frame-association' AND owner=$1 AND data->>'artefact'='knowledge'",[user]);
  const result={id,from:'knowledge',revisions:revisions.size,messages:messages.length,turns:turns.length};await store.recordWrite('operation',user,'legacy-starter:knowledge',result,c);return result;
 });
}
