import {Fault} from './data.mjs';
import {definition,savedRecord,validateRecordValue} from './records.mjs';
import {schemaHash,canonical} from '../worker/record-schemas.mjs';
export const defaultCollaboration=()=>({version:0,members:[],policies:{}});
const key=(artefact,type,id)=>JSON.stringify([artefact,type,id]);
export async function recordContext(store,user,artefact,revision,type,input={},c){
 await store.authorize(user,artefact,'view',c);const def=definition(await store.recordDefinitions(artefact,revision,c),type),config=await store.collaboration(artefact,c),policy=config.policies[type]??{scope:'personal',version:0};
 if(input.policyVersion!==undefined&&input.policyVersion!==policy.version)throw new Fault(409,'Saved data settings changed; reload the preview before continuing');
 let canWrite=true;if(policy.scope==='shared'){try{await store.authorize(user,artefact,'data-write',c)}catch(e){if(e.status!==403)throw e;canWrite=false}}
 return {def,policy,canWrite,kind:policy.scope==='shared'?'record-shared':'record',owner:policy.scope==='shared'?artefact:user};
}
export async function managedRecordInfo(store,user,artefact,revision,input,c){const x=await recordContext(store,user,artefact,revision,input.type,input,c);await store.authorize(user,artefact,'view',c);return {type:input.type,scope:x.policy.scope,policyVersion:x.policy.version,canWrite:x.canWrite}}
export async function readManagedRecord(store,user,artefact,revision,input){const x=await recordContext(store,user,artefact,revision,input.type,input),r=await store.recordRead(x.kind,x.owner,key(artefact,input.type,input.id));const latest=await recordContext(store,user,artefact,revision,input.type,{policyVersion:x.policy.version});return savedRecord(r,x.def,{canWrite:latest.canWrite})}
export async function saveManagedRecord(store,user,artefact,revision,input){return store.recordTransaction(artefact,user,async c=>{
 const {type,id,value,expectedVersion,requestId}=input,x=await recordContext(store,user,artefact,revision,type,input,c);if(!x.canWrite)throw new Fault(403,'Shared-data write permission required');
 const current=definition(await store.recordDefinitions(artefact,await store.head(artefact,c),c),type);if(canonical(current)!==canonical(x.def))throw new Fault(409,'This preview has an outdated record schema; reload before saving');validateRecordValue(x.def,value);
 const op='record:'+requestId,fingerprint=canonical({artefact,type,id,value,expectedVersion,schemaVersion:x.def.version,scope:x.policy.scope,policyVersion:x.policy.version}),old=await store.recordRead('operation',user,op,c);if(old){let prior;try{prior=JSON.parse(old.fingerprint);prior={scope:'personal',policyVersion:0,...prior}}catch{}if(canonical(prior)!==fingerprint)throw new Fault(409,'Request identity already used');return old.result}
 const k=key(artefact,type,id),previous=await store.recordRead(x.kind,x.owner,k,c);if(!previous&&(await store.recordList(x.kind,x.owner,artefact,undefined,c)).length>=1000)throw new Fault(429,'Record limit reached for this Spark');if(previous)savedRecord(previous,x.def);if((previous?.version??0)!==expectedVersion)throw new Fault(409,'Saved record changed; reload before saving');
 const record={user:x.policy.scope==='personal'?user:undefined,artefact,type,id,value,schemaVersion:x.def.version,schemaHash:schemaHash(x.def.schema),version:expectedVersion+1,scope:x.policy.scope,updatedBy:user};const result=savedRecord(record,x.def,{canWrite:true});await store.recordWrite(x.kind,x.owner,k,record,c);await store.recordWrite('operation',user,op,{fingerprint,result},c);if(x.policy.scope==='shared')await bumpRecordClock(store,artefact,c);return result;
})}
export async function bumpRecordClock(store,artefact,c){const clock=await store.recordRead('record-clock','',artefact,c);await store.recordWrite('record-clock','',artefact,{version:(clock?.version??0)+1},c)}
export async function requireRecordOwner(store,user,artefact,c){await store.authorize(user,artefact,'view',c);const a=await store.artefact(artefact,c);if(!a?.owner||a.owner!==user)throw new Fault(403,'Spark owner permission required');return a}
export async function configureCollaboration(store,user,artefact,input,{allowMember=()=>true}={}){
 if(!input||Object.keys(input).some(k=>!['expectedVersion','requestId','policies','members'].includes(k))||!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<0||typeof input.requestId!=='string'||input.requestId.length<8||input.requestId.length>100||!Array.isArray(input.policies)||input.policies.length>8||!Array.isArray(input.members)||input.members.length>50)throw new Fault(400,'Invalid collaboration settings');
 return store.recordTransaction(artefact,user,async c=>{
  const a=await requireRecordOwner(store,user,artefact,c),defs=a.kind==='dashboard'?{}:await store.recordDefinitions(artefact,await store.head(artefact,c),c),config=await store.collaboration(artefact,c),fingerprint=canonical({artefact,...input}),op='collaboration:'+input.requestId,old=await store.recordRead('operation',user,op,c);if(old){if(old.fingerprint!==fingerprint)throw new Fault(409,'Request identity already used');return old.result}
  if(config.version!==input.expectedVersion)throw new Fault(409,'Collaboration settings changed; reload before saving');const policies={...config.policies},types=new Set(),members=[],ids=new Set();
  for(const p of input.policies){if(!p||Object.keys(p).some(k=>!['type','scope'].includes(k))||!Object.hasOwn(defs,p.type)||!['personal','shared'].includes(p.scope)||types.has(p.type))throw new Fault(400,'Invalid record scope');types.add(p.type);const old=policies[p.type]??{scope:'personal',version:0};policies[p.type]={scope:p.scope,version:old.version+(old.scope!==p.scope?1:0)}}
  for(const m of input.members){if(!m||Object.keys(m).some(k=>!['user','write'].includes(k))||typeof m.user!=='string'||typeof m.write!=='boolean'||m.user===user||ids.has(m.user))throw new Fault(400,'Invalid collaborator');const p=await store.principal(m.user,c);if(!allowMember(p))throw new Fault(403,'Collaborator is not admitted to this workspace');await store.authorize(m.user,a.sourceArtefact,'view',c);ids.add(m.user);members.push({user:m.user,write:m.write})}
  const result={version:config.version+1,policies,members,updatedAt:new Date().toISOString()};await store.recordWrite('collaboration','',artefact,result,c);await bumpRecordClock(store,artefact,c);await store.recordWrite('operation',user,op,{fingerprint,result},c);return result;
 });
}
export async function collaborationSettings(store,user,artefact,{allowMember=()=>true}={}){
 const a=await requireRecordOwner(store,user,artefact),config=await store.collaboration(artefact),defs=a.kind==='dashboard'?{}:await store.recordDefinitions(artefact,await store.head(artefact)),users=[];
 for(const p of await store.principalList()){if(p.id===user||!allowMember(p))continue;try{await store.authorize(p.id,a.sourceArtefact,'view');users.push({id:p.id,label:p.label??p.id})}catch(e){if(e.status!==403)throw e}}
 const types=[];for(const type of Object.keys(defs)){const p=config.policies[type]??{scope:'personal',version:0};types.push({type,...p,sharedCount:(await store.recordList('record-shared',artefact,artefact,type)).length,personalCount:(await store.recordList('record',user,artefact,type)).length})}
 await requireRecordOwner(store,user,artefact);return {version:config.version,members:config.members,users,types};
}
export async function personalRecordPreview(store,user,artefact,type){await requireRecordOwner(store,user,artefact);const def=definition(await store.recordDefinitions(artefact,await store.head(artefact)),type);return (await store.recordList('record',user,artefact,type)).map(r=>savedRecord(r,def))}
export async function copyPersonalRecord(store,user,artefact,input){
 if(!input||Object.keys(input).some(k=>!['type','id','expectedPersonalVersion','policyVersion','requestId'].includes(k))||typeof input.type!=='string'||typeof input.id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$/.test(input.id)||!Number.isSafeInteger(input.expectedPersonalVersion)||input.expectedPersonalVersion<1||!Number.isSafeInteger(input.policyVersion)||input.policyVersion<0||typeof input.requestId!=='string'||input.requestId.length<8||input.requestId.length>100)throw new Fault(400,'Invalid record copy');
 return store.recordTransaction(artefact,user,async c=>{
  await requireRecordOwner(store,user,artefact,c);const x=await recordContext(store,user,artefact,await store.head(artefact,c),input.type,input,c);if(x.policy.scope!=='shared'||!x.canWrite)throw new Fault(403,'Shared-data write permission required');const k=key(artefact,input.type,input.id),op='record-copy:'+input.requestId,fingerprint=canonical({artefact,...input}),old=await store.recordRead('operation',user,op,c);if(old){if(old.fingerprint!==fingerprint)throw new Fault(409,'Request identity already used');return old.result}
  const personal=await store.recordRead('record',user,k,c);if(!personal||personal.version!==input.expectedPersonalVersion)throw new Fault(409,'Your personal record changed; preview it again');savedRecord(personal,x.def);if(await store.recordRead('record-shared',artefact,k,c))throw new Fault(409,'A shared record already exists; copying never overwrites it');if((await store.recordList('record-shared',artefact,artefact,undefined,c)).length>=1000)throw new Fault(429,'Record limit reached for this Spark');
  const record={...personal,user:undefined,scope:'shared',version:1,updatedBy:user},result=savedRecord(record,x.def,{canWrite:true});await store.recordWrite('record-shared',artefact,k,record,c);await store.recordWrite('operation',user,op,{fingerprint,result},c);await bumpRecordClock(store,artefact,c);return result;
 });
}

// Authoring metadata only: no saved values or other users’ private records.
export async function authoringRecordPolicies(store,user,artefact,revision){
 await store.authorize(user,artefact,'source');const types=[];if(revision)for(const type of Object.keys(await store.recordDefinitions(artefact,revision)))types.push(await managedRecordInfo(store,user,artefact,revision,{type}));await store.authorize(user,artefact,'source');return {types,notice:'Current policy snapshot only. Generate labels and write controls from runtime scope/canWrite; policies can change without a source rebuild.'};
}
