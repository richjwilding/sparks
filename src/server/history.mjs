import {Fault,artefacts} from './data.mjs';
import {sdkReference} from './sdk-reference.mjs';
import {webModules} from './web-project.mjs';

// Only revisions reachable from the committed head are shared history. Preserved
// conflict candidates are not implicitly shared or downloadable by guessed ID.
async function committed(store,user,artefact){
 await store.authorize(user,artefact,'source');
 const head=await store.head(artefact),index=await store.revisionIndex(artefact);
 if(index.length>10000)throw new Fault(413,'History exceeds the pilot limit');
 const byId=new Map(index.map(r=>[r.id,r])),seen=new Set(),revisions=[];
 let id=head;
 while(id){
  if(seen.has(id)||!byId.has(id))throw new Fault(409,'Revision history is incomplete');
  seen.add(id);const r=byId.get(id);revisions.push({id:r.id,base:r.base??null,created:r.created,current:id===head,name:r.name??'',nameVersion:r.nameVersion??0,...(r.activationOf?{activationOf:r.activationOf}:{}),...(r.manualBatch?{manualBatch:r.manualBatch}:{})});id=r.base;
 }
 return {head,revisions};
}
export async function sourceHistory(store,user,artefact,{before,limit=20}={}){
 if(!Number.isInteger(limit)||limit<1||limit>50)throw new Fault(400,'History page size must be 1–50');
 const history=await committed(store,user,artefact);
 // Activations are validated build/operation records, not new source versions.
 // Keep them durable but project the active marker onto the original version.
 const byId=new Map(history.revisions.map(r=>[r.id,r]));
 let activeRevision=history.head;const seen=new Set();
 while(activeRevision&&byId.get(activeRevision)?.activationOf){
  if(seen.has(activeRevision))throw new Fault(409,'Activation history is incomplete');
  seen.add(activeRevision);activeRevision=byId.get(activeRevision).activationOf;
 }
 if(activeRevision&&!byId.has(activeRevision))throw new Fault(409,'Activation history is incomplete');
 const batches=new Map();for(const r of history.revisions){if(r.activationOf)continue;const batch=r.manualBatch?.id;if(batch&&!r.nameVersion){const kept=batches.get(batch);if(kept)continue;batches.set(batch,r)} }
 const versions=history.revisions.filter(r=>!r.activationOf&&(!r.manualBatch?.id||r.nameVersion>0||r.id===activeRevision||batches.get(r.manualBatch.id)?.id===r.id)).map(r=>({...r,current:r.id===activeRevision}));
 const offset=before?versions.findIndex(r=>r.id===before):0;
 if(offset<0)throw new Fault(404,'Revision unavailable');
 const revisions=versions.slice(offset,offset+limit);
 return {head:history.head,activeRevision,activeVersion:versions.find(r=>r.current)??null,revisions,nextCursor:versions[offset+limit]?.id??null};
}
export async function historicalSource(store,user,artefact,id){
 const history=await committed(store,user,artefact);
 const selected=id??history.head;
 if(!selected||!history.revisions.some(r=>r.id===selected))throw new Fault(404,'Revision unavailable');
 const revision=await store.revision(selected);
 if(!revision||revision.artefact!==artefact)throw new Fault(404,'Revision unavailable');
 await store.authorize(user,artefact,'source');
 return revision;
}
export async function renameHistoricalRevision(store,user,artefact,{revision,name,expectedVersion,requestId}={}){
 if(typeof name!=='string'||name.trim().length>80||/[\u0000-\u001f\u007f]/.test(name)||!Number.isSafeInteger(expectedVersion)||expectedVersion<0||typeof requestId!=='string'||requestId.length<8||requestId.length>100)throw new Fault(400,'Invalid revision name or request identity');
 const history=await committed(store,user,artefact);
 if(!history.revisions.some(r=>r.id===revision))throw new Fault(404,'Revision unavailable');
 return store.renameRevision(user,artefact,revision,name.trim(),expectedVersion,requestId);
}
export async function prepareActivation(store,user,artefact,{revision,expectedHead,requestId}={}){
 if(typeof revision!=='string'||!/^[a-f0-9]{24}$/.test(revision)||typeof expectedHead!=='string'||!/^[a-f0-9]{24}$/.test(expectedHead))throw new Fault(400,'Revision and expected draft required');
 const history=await committed(store,user,artefact);
 if(!history.revisions.some(r=>r.id===revision))throw new Fault(404,'Revision unavailable');
 await store.authorize(user,artefact,'edit');
 const native=['presentation','workbook'].includes((await store.artefact(artefact))?.kind);
 return store.turn(user,artefact,native?'Restore an earlier presentation version':`Activate historical revision ${revision} from draft ${expectedHead}`,requestId,{expectedBase:expectedHead,kind:'activation',...(native?{inputHash:revision+':'+expectedHead}:{})});
}
export async function activateHistoricalRevision(store,turn,revision,compile,{signal,onActivity=()=>{}}={}){
 const old=await historicalSource(store,turn.user,turn.artefact,revision);
 onActivity('Revalidating historical source against the current runtime');
 const build=await compile(old.source,{signal,modules:webModules(old)});
 if(!build.ok)throw new Error('Historical source failed current validation: '+build.diagnostics.join('\n'));
 if(signal?.aborted||(await store.getTurn(turn.id))?.status!=='running')throw new Fault(409,'Activation cancelled');
 await store.authorize(turn.user,turn.artefact,'source');await store.authorize(turn.user,turn.artefact,'edit');
 return store.commit(turn.artefact,turn.base,old.source,build,turn.id,{activationOf:revision});
}
export async function sourceExport(store,user,artefact,id){
 const revision=await historicalSource(store,user,artefact,id);
 if(['presentation','workbook'].includes(revision.kind))throw new Fault(400,'Use the native document download');
 const runtime=revision.runtime;
 const dependencies=Object.fromEntries(['react','react-dom','react-is','recharts','@tanstack/charts'].filter(k=>runtime?.dependencies?.[k]).map(k=>[k,runtime.dependencies[k]]));
 const compiler=Object.fromEntries(['typescript','esbuild'].filter(k=>revision.toolchain?.[k]).map(k=>[k,revision.toolchain[k]]));
 return {
  format:'artefact-source-v1',
  artefact:{id:artefact,title:(await store.artefact?.(artefact))?.title??artefacts[artefact]?.title??artefact},
  revision:{id:revision.id,base:revision.base,created:revision.created},
  recordSchemas:revision.recordSchemas??{},
  runtime:runtime?{id:runtime.id,sdkVersion:runtime.sdkVersion,dependencies,compiler}:{legacy:true,compiler},
  files:{'App.tsx':revision.source,...webModules(revision),'SDK.txt':sdkReference(),'README.txt':'Source-only export. App.tsx requires the platform runtime and scoped SDK adapters; this is not a standalone application. Runtime queries retrieve data under the signed-in user. No datasets, private conversations, personal saves, sessions or credentials are packaged. Historical source is for inspection; no draft or published pointer has changed.'}
 };
}
