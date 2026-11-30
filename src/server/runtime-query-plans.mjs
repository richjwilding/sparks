import {sourceFeature} from './primary-source.mjs';
import {Fault} from './data.mjs';
export const sourceQuery=(...args)=>sourceFeature('sourceQuery')(...args);
export const sourceQueryKey=(...args)=>sourceFeature('sourceQueryKey')(...args);
export async function runtimeQueryPlans(store,a){
 if(!a?.owner||a.sourceArtefact!=='knowledge')return [];
 const head=await store.head(a.id),r=await store.recordRead('operation',a.owner,'runtime-queries:'+a.id);
 return r?.revision===head&&r.epoch===(a.sourceEpoch??0)?r.queries:[];
}
export async function rememberRuntimeQuery(store,user,a,input){
 if(a?.owner!==user||a.releaseId||input.cursor)return;
 if(!(await store.principal(user)).editor)return;
 const query=sourceQuery(input),revision=await store.head(a.id);
 await store.recordTransaction(a.id,user,async c=>{
  await store.authorize(user,a.id,'edit',c);const now=await store.artefact(a.id,c);
  if(now.sourceArtefact!=='knowledge'||(now.sourceEpoch??0)!==(a.sourceEpoch??0)||(now.dataVersion??0)!==(a.dataVersion??0)||await store.head(a.id,c)!==revision)throw new Fault(409,'Data sources changed while registering the runtime query');
  const old=await store.recordRead('operation',user,'runtime-queries:'+a.id,c),queries=old?.revision===revision&&old.epoch===(a.sourceEpoch??0)?old.queries.slice():[];
  // A ninth scope records that a complete snapshot would exceed the bound.
  // Keep live named-sheet reads available and keep the stored plan bounded.
  if(queries.length>=9)return;
  if(!queries.some(q=>sourceQueryKey(q)===sourceQueryKey(query)))queries.push(query);
  if(queries.length>8&&!queries.some(q=>q.dataset==='ccbrain-dataset'))throw new Fault(413,'This Spark has more than eight runtime table scopes; use a smaller configured set before capturing a snapshot');
  await store.recordWrite('operation',user,'runtime-queries:'+a.id,{revision,epoch:a.sourceEpoch??0,queries},c);
 });
}
