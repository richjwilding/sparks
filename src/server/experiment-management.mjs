import {creationInput} from './experiments.mjs';
import {exaSettings} from './source-settings.mjs';
import {Fault} from './data.mjs';
import {canonical} from '../worker/record-schemas.mjs';
// Soft deletion retains history, records and chats. Only the recorded owner manages metadata.
export async function manageExperiment(store,user,id,input,{connected}={}){
 if(!input||Object.keys(input).some(k=>!['action','title','tags','sourceSettings','expectedVersion','requestId'].includes(k))||!['update','trash','restore'].includes(input.action)||!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<0||typeof input.requestId!=='string'||!/^[a-zA-Z0-9-]{8,100}$/.test(input.requestId))throw new Fault(400,'Invalid Spark change');
 if(input.action==='update'&&(typeof input.title!=='string'||!input.title.trim()||input.title.trim().length>100||/[\u0000-\u001f\u007f]/.test(input.title)||!Array.isArray(input.tags)||input.tags.length>12||input.tags.some(t=>typeof t!=='string'||!t.trim()||t.trim().length>24||/[\u0000-\u001f\u007f]/.test(t))))throw new Fault(400,'Use a name up to 100 characters and up to 12 tags of 24 characters');
 if(input.action!=='update'&&(input.title!==undefined||input.tags!==undefined||input.sourceSettings!==undefined))throw new Fault(400,'Unexpected metadata');
 return store.recordTransaction(id,user,async c=>{
  const p=await store.principal(user,c),a=await store.artefact(id,c);if(!p.editor||!a?.sourceArtefact||a.owner!==user)throw new Fault(403,'Spark owner permission required');if(input.sourceSettings===undefined)await store.authorize(user,a.sourceArtefact,'view',c);
  const op='experiment-manage:'+input.requestId,fingerprint=canonical({id,...input}),old=await store.recordRead('operation',user,op,c);if(old){if(old.fingerprint!==fingerprint)throw new Fault(409,'Request identity already used');return old.result}
  if((a.metadataVersion??0)!==input.expectedVersion)throw new Fault(409,'Spark changed; reload the list and try again');
  if((input.action==='trash'||input.sourceSettings!==undefined)&&await store.experimentBusy(id,c))throw new Fault(409,input.sourceSettings?'Wait for the active request before changing data sources':'Stop the active request before moving this Spark to Trash');
  if(a.deletedAt&&input.action==='update')throw new Fault(409,'Restore the Spark before editing');
  const next={...a,metadataVersion:(a.metadataVersion??0)+1,updatedAt:new Date().toISOString()};
  if(input.action==='update'){next.title=input.title.trim();next.tags=[...new Set(input.tags.map(t=>t.trim().toLowerCase()))]}
  if(input.sourceSettings!==undefined){
   const cfg=input.sourceSettings;
   if(!cfg||typeof cfg!=='object'||Array.isArray(cfg)||Object.keys(cfg).some(k=>!['sourceArtefact','exa','expectedDataVersion','mcpSources','mcpTenants'].includes(k))||!Number.isSafeInteger(cfg.expectedDataVersion)||cfg.expectedDataVersion<0)throw new Fault(400,'Invalid data source settings');
   if(cfg.expectedDataVersion!==(a.dataVersion??0))throw new Fault(409,'Data sources changed; reload before editing');
   const source=creationInput({kind:a.kind,title:a.title,sourceArtefact:cfg.sourceArtefact,exa:cfg.exa,mcpSources:cfg.mcpSources??a.mcpSources??[],mcpTenants:cfg.mcpTenants??Object.fromEntries(Object.entries(a.mcpTenants??{}).filter(([id])=>(cfg.mcpSources??a.mcpSources??[]).includes(id))),requestId:'source-change'}),exa=exaSettings(cfg.exa);
   if(source.sourceArtefact==='knowledge'&&a.sourceArtefact!=='knowledge'&&connected===false)throw new Fault(403,'CC Brain requires connected sign-in');
   await store.authorize(user,source.sourceArtefact,'view',c);
   if(source.sourceArtefact!==a.sourceArtefact||canonical(exa)!==canonical(exaSettings(a.exa))||canonical(source.mcpSources??[])!==canonical(a.mcpSources??[])||canonical(source.mcpTenants??{})!==canonical(a.mcpTenants??{})){
    next.sourceArtefact=source.sourceArtefact;next.exa=exa;next.mcpSources=source.mcpSources??[];next.mcpTenants=source.mcpTenants??{};next.dataVersion=(a.dataVersion??0)+1;next.sourceChange={revision:await store.head(id,c),kind:source.sourceArtefact!==a.sourceArtefact?'primary':(canonical(source.mcpSources??[])!==canonical(a.mcpSources??[])||canonical(source.mcpTenants??{})!==canonical(a.mcpTenants??{}))?'mcp':'web-search',at:new Date().toISOString()};
    if(source.sourceArtefact!==a.sourceArtefact){next.sourceEpoch=(a.sourceEpoch??0)+1;next.documents=[];next.queries=[];next.dataMode='live';delete next.snapshot;}
   }
  }
  if(input.action==='trash')next.deletedAt=new Date().toISOString();if(input.action==='restore')delete next.deletedAt;
  await store.experimentWrite(next,c);await store.recordWrite('operation',user,op,{fingerprint,result:next},c);return next;
 });
}
