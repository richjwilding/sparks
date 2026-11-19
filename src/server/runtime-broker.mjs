import {Fault} from './data.mjs';
import {recordRequest} from './records.mjs';
import {readScenarios} from './scenarios.mjs';
// Both Studio previews and explicit review use this dispatcher. Review can only
// reduce authority; it never supplies alternate query results or saved state.
export function runtimeBroker({frames,publications,scopeForCheck,store,gateway,analytics}){
 return async(session,binding,operation,payload,{readOnly=false}={})=>{
  const b=await frames.resolve(session,binding);
  return publications.binding(b,async()=>{
   await scopeForCheck(session.user,b.artefact);
   if(readOnly&&!((operation==='query'||operation==='scenarios')||(operation==='record'&&['read','info'].includes(payload?.action))||(operation==='analytics'&&['get','read','list'].includes(payload?.action))))throw new Fault(403,'Review is read only. Saves, new analysis and backend actions were not run.');
   if(operation==='analytics')return analytics.invoke(session.user,b.artefact,payload);
   if(operation==='query'){if(readOnly&&payload?.dataset==='exa')throw new Fault(403,'Review is read only. Paid web searches were not run.');return gateway.query(session.user,b.artefact,payload,undefined,undefined,{connectorReadScope:binding,readOnly})}
   if(operation==='record')return recordRequest(store,session.user,b.artefact,b.revision,payload,{policyVersions:b.policyVersions??{}});
   if(operation==='scenarios')return readScenarios(store,session.user,b.artefact,payload);
   if(operation==='save')return store.save(session.user,b.artefact,payload);
   throw new Fault(400,'Unknown SDK operation');
  });
 };
}
