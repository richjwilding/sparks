import {defaultChatModes} from './spark-chats.mjs';
import {artefactFilesKey} from './artefact-files.mjs';
import {normalizeEmail} from './identity-email.mjs';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';
import {Fault} from './data.mjs';
import {canonical,schemaHash} from '../worker/record-schemas.mjs';
import {connectedSourcePolicy} from './source-data-policy.mjs';
const defaultAnalysisSaving={discuss:false,edit:false};
const fingerprint=value=>createHash('sha256').update(canonical(value)).digest('hex');
const fields=(x,allowed)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>allowed.includes(k));
const requestId=x=>typeof x==='string'&&/^[\w-]{8,100}$/.test(x);
export async function checkPublishedSchemas(store,artefact,definitions,c){
 const p=await store.recordRead('publication','',artefact,c);if(!p?.releaseId)return;
 const r=await store.recordRead('release',artefact,p.releaseId,c);if(!r)throw new Fault(409,'Published release is unavailable');
 for(const [type,def]of Object.entries(r.recordSchemas??{})){const next=definitions[type];if(!next||next.version!==def.version||schemaHash(next.schema)!==schemaHash(def.schema))throw new Fault(409,'A published version uses this saved-data format. Unpublish before an incompatible schema change; migrations are not available yet.')}
}
export class Publications{
 constructor(base,{allowMember=()=>true,connectorQueries=async()=>[]}={}){
  this.base=base;this.allowMember=allowMember;this.connectorQueries=connectorQueries;this.scope=new AsyncLocalStorage();const self=this;
  this.store=new Proxy(base,{get(target,name){
   if(name==='authorize')return (...args)=>self.authorize(...args);
   if(name==='head')return (id,...rest)=>{const r=self.scope.getStore();return r?.artefact===id?r.revision:target.head(id,...rest)};
   if(name==='artefact')return async(id,...rest)=>{const a=await target.artefact(id,...rest),r=self.scope.getStore();return r?.artefact===id?{...a,...r.data,mcpSources:r.data.mcpSources??[],connectorQueryPlans:r.data.connectorQueryPlans??[],mcpTenants:r.data.mcpTenants??{},exa:r.data.exa??{enabled:false,searchTypes:['auto']},releaseId:r.id}:a};
   if(name==='dataSnapshot')return (user,id,ref)=>{const r=self.scope.getStore();return target.dataSnapshot(r?.artefact===id?r.snapshotOwner:user,id,ref)};
   const value=Reflect.get(target,name);return typeof value==='function'?value.bind(self.store):value;
  }});
 }
 async owner(user,a,c){await this.base.authorize(user,a,'edit',c);const value=await this.base.artefact(a,c);if(['presentation','workbook'].includes(value?.kind))throw new Fault(409,'Native document publishing is not enabled yet. Download the saved native file.');if(!value?.owner||value.owner!==user)throw new Fault(403,'Only the Spark creator can publish or manage viewer access');return value}
 async pointer(a,c){return await this.base.recordRead('publication','',a,c)??{version:0,releaseId:null}}
 async access(user,a,r,c){
  const current=await this.base.artefact(a,c);if(!current||current.deletedAt)throw new Fault(403,'Published Spark is unavailable');const principal=await this.base.principal(user,c);if(!this.allowMember(principal))throw new Fault(403,'Workspace access required');
  const p=await this.pointer(a,c);if(!p.releaseId||p.releaseId!==r.id)throw new Fault(409,'The published version changed or was unpublished. Reload the viewer.');
  const grants=await this.base.recordRead('publication-access','',a,c)??{version:0,members:[]},grant=grants.members.find(m=>m.user===user||(m.email&&m.email===principal.verifiedEmail));
  if(current.owner!==user&&!grant)throw new Fault(403,'Published Spark access required');await this.base.authorize(user,r.data.sourceArtefact,'view',c);return {owner:current.owner===user,write:current.owner===user||grant?.write===true};
 }
 async authorize(user,a,action='view',c){const r=this.scope.getStore();if(r?.artefact!==a)return this.base.authorize.call(this.store,user,a,action,c);const access=await this.access(user,a,r,c);if(['edit','source','publish'].includes(action))throw new Fault(403,'Published viewers cannot edit or read draft source');if(action==='data-write'&&!access.write)throw new Fault(403,'Shared-data write permission required');return {view:true,edit:false,source:false,dataWrite:access.write}}
 async run(user,a,id,fn){const p=await this.pointer(a);if(!p.releaseId)throw new Fault(404,'This Spark has not been published');if(id&&p.releaseId!==id)throw new Fault(409,'The published version changed; reload the viewer');const r=await this.base.recordRead('release',a,p.releaseId);if(!r)throw new Fault(404,'Published release unavailable');await this.access(user,a,r);return this.scope.run(r,fn)}
 async binding(b,fn){return b.releaseId?this.run(b.user,b.artefact,b.releaseId,fn):fn()}
 async canSaveAnalysis(user,a,mode,c){
  try{await this.base.authorize(user,a,'edit',c)}catch(e){if(e.status===403||e.status===404)return false;throw e}
  const spark=await this.base.artefact(a,c);
  if(spark?.owner===user)return true;
  const pointer=await this.pointer(a,c);
  if(!pointer.releaseId)return false;
  const release=await this.base.recordRead('release',a,pointer.releaseId,c);
  return release?.data?.analysisSaving?.[mode]===true;
 }
 async status(user,a){const value=await this.owner(user,a),p=await this.pointer(a),access=await this.base.recordRead('publication-access','',a)??{version:0,members:[]},users=[];for(const u of await this.base.principalList()){if(u.id===user||!this.allowMember(u))continue;try{await this.base.authorize(u.id,value.sourceArtefact);users.push({id:u.id,label:u.label??u.id,email:u.verifiedEmail??null})}catch(e){if(e.status!==403)throw e}}
 const r=p.releaseId?await this.base.recordRead('release',a,p.releaseId):null;return {...p,analysisSaving:r?.data?.analysisSaving??defaultAnalysisSaving,chatModes:r?.data?.chatModes??defaultChatModes,revision:r?.revision??null,draft:await this.base.head(a),dataVersion:value.dataVersion??0,url:`/?spark=${a}`,accessVersion:access.version,members:access.members,users};}
 async update(user,a,input){
  if(!fields(input,['action','expectedVersion','expectedRevision','expectedDataVersion','requestId','chatModes','analysisSaving'])||!['publish','unpublish'].includes(input.action)||!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<0||!requestId(input.requestId))throw new Fault(400,'Invalid publication request');
  if(input.analysisSaving!==undefined&&(!fields(input.analysisSaving,['discuss','edit'])||['discuss','edit'].some(k=>typeof input.analysisSaving[k]!=='boolean')))throw new Fault(400,'Choose both analysis saving settings');
  if(input.chatModes!==undefined&&(!fields(input.chatModes,['discuss','edit'])||['discuss','edit'].some(k=>typeof input.chatModes[k]!=='boolean')))throw new Fault(400,'Choose both publication chat settings');
  await this.owner(user,a);const hash=fingerprint({artefact:a,...input});
  return this.base.recordTransaction(a,user,async c=>{
   const data=await this.owner(user,a,c),op='publication:'+input.requestId,old=await this.base.recordRead('operation',user,op,c);if(old){if(old.fingerprint!==hash)throw new Fault(409,'Request identity already used');return old.result}
   const previous=await this.pointer(a,c);if(previous.version!==input.expectedVersion)throw new Fault(409,'Publication changed; reload before publishing');let releaseId=null;
   if(input.action==='publish'){
    const head=await this.base.head(a,c);if(!head||head!==input.expectedRevision||(data.dataVersion??0)!==input.expectedDataVersion)throw new Fault(409,'Draft or data selection changed; review the current version before publishing');
    const r=await this.base.revision(head);if(!r?.runtime?.id||!r.code)throw new Fault(409,'A validated build is required');if(data.sourceArtefact==='knowledge'&&!connectedSourcePolicy(r.source).ok)throw new Fault(409,'Connect this Spark to managed runtime data before publishing');await this.base.checkRecordSchemas(a,r.recordSchemas??{},c);
    const lastRelease=previous.releaseId?await this.base.recordRead('release',a,previous.releaseId,c):null;
    const pinned={analysisSaving:input.analysisSaving??lastRelease?.data?.analysisSaving??defaultAnalysisSaving,chatModes:input.chatModes??lastRelease?.data?.chatModes??defaultChatModes,sourceArtefact:data.sourceArtefact,mcpSources:data.mcpSources??[],mcpTenants:data.mcpTenants??{},exa:data.exa??{enabled:false,searchTypes:['auto']},documents:data.documents??[],queries:data.queries??[],dataMode:data.dataMode??'live',snapshot:data.snapshot??null,dataVersion:data.dataVersion??0,sourceEpoch:data.sourceEpoch??0,connectorDataPolicy:await this.base.recordRead('operation',data.owner,'mcp-data-policy:'+a,c),connectorQueryPlans:await this.connectorQueries(data,c)};if(pinned.dataMode==='snapshot'&&!await this.base.dataSnapshot(user,a,pinned.snapshot?.id))throw new Fault(409,'Captured source data is unavailable');
    const uploaded=await this.base.recordRead('operation','',artefactFilesKey(a),c);
    // Preserve the release recipe and snapshot. File access still requires the underlying Spark grant.
    if(uploaded?.datasets.length){
     pinned.uploadedDataPolicy=uploaded.dataPolicy??null;
     pinned.uploadedDatasets=uploaded.dataPolicy?.mode==='snapshot'?uploaded.dataPolicy.datasets:uploaded.datasets;
     pinned.uploadedFiles=uploaded.dataPolicy?.mode==='snapshot'?uploaded.dataPolicy.files:uploaded.files;
    }
    releaseId=fingerprint({artefact:a,revision:head,data:pinned}).slice(0,24);if(!await this.base.recordRead('release',a,releaseId,c))await this.base.recordWrite('release',a,releaseId,{id:releaseId,artefact:a,revision:head,data:pinned,recordSchemas:r.recordSchemas??{},runtime:r.runtime.id,snapshotOwner:user,createdAt:new Date().toISOString()},c);
   }
   const result={version:previous.version+1,releaseId,revision:input.action==='publish'?input.expectedRevision:null,url:`/?spark=${a}`,updatedBy:user,updatedAt:new Date().toISOString()};await this.base.recordWrite('publication','',a,result,c);await this.base.recordWrite('operation',user,op,{fingerprint:hash,result},c);return result;
  });
 }
 async share(user,a,input){
  const valid=m=>fields(m,['user','email','write'])&&typeof m.write==='boolean'&&((typeof m.user==='string'&&m.user.length>0&&m.email===undefined)||(m.user===undefined&&normalizeEmail(m.email)));
  if(!fields(input,['expectedVersion','members','requestId'])||!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<0||!requestId(input.requestId)||!Array.isArray(input.members)||input.members.length>100||input.members.some(m=>!valid(m)))throw new Fault(400,'Invalid viewer access request');
  const members=input.members.map(m=>m.email?{email:normalizeEmail(m.email),write:m.write}:{user:m.user,write:m.write});
  if(new Set(members.map(m=>m.email?'email:'+m.email:'user:'+m.user)).size!==members.length)throw new Fault(400,'Duplicate viewer');
  return this.base.recordTransaction(a,user,async c=>{const value=await this.owner(user,a,c),key='publication-access:'+input.requestId,hash=fingerprint({artefact:a,...input,members}),old=await this.base.recordRead('operation',user,key,c);if(old){if(old.fingerprint!==hash)throw new Fault(409,'Request identity already used');return old.result}const previous=await this.base.recordRead('publication-access','',a,c)??{version:0,members:[]};if(previous.version!==input.expectedVersion)throw new Fault(409,'Viewer access changed; reload before saving');
   const owner=await this.base.principal(user,c);for(const m of members){if(m.email){if(m.email===owner.verifiedEmail)throw new Fault(400,'You already have owner access');continue}const p=await this.base.principal(m.user,c);if(p.verifiedEmail&&members.some(x=>x.email===p.verifiedEmail))throw new Fault(400,'Duplicate viewer');if(m.user===user||!this.allowMember(p))throw new Fault(403,'Viewer is not in this workspace');await this.base.authorize(m.user,value.sourceArtefact,'view',c)}
   const result={version:previous.version+1,members,updatedBy:user,updatedAt:new Date().toISOString()};await this.base.recordWrite('publication-access','',a,result,c);await this.base.recordWrite('operation',user,key,{fingerprint:hash,result},c);return result});
 }
}
