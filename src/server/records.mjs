import {managedRecordInfo} from './collaboration.mjs';
import {Fault} from './data.mjs';
import {schemaHash,validateValue} from '../worker/record-schemas.mjs';
export function definition(definitions,type){const def=definitions?.[type];if(!def||!Object.hasOwn(definitions,type))throw new Fault(403,'Record type is not declared by this revision');return def}
export function savedRecord(record,def,{canWrite}={}){
 if(!record)return null;
 if(record.schemaVersion!==def.version||record.schemaHash!==schemaHash(def.schema))throw new Fault(409,'Saved record schema is incompatible with this revision');
 return {id:record.id,type:record.type,value:record.value,version:record.version,schemaVersion:record.schemaVersion,scope:record.scope??'personal',...(canWrite===undefined?{}:{canWrite})};
}
export function validateRecordValue(def,value){
 if(value===undefined||Buffer.byteLength(JSON.stringify(value))>65536)throw new Fault(413,'Record exceeds 64 KB');
 try{validateValue(def.schema,value)}catch(e){throw new Fault(400,e.message)}
}
export async function recordRequest(store,user,artefact,revision,input,{policyVersions}={}){
 await store.authorize(user,artefact);
 validateRecordInput(input);
 const request={...input,...(policyVersions?{policyVersion:policyVersions[input.type]??0}:{})};
 if(input.action==='info')return managedRecordInfo(store,user,artefact,revision,request);
 if(input.action==='read'){const result=await store.readRecord(user,artefact,revision,request);await store.authorize(user,artefact);return result}
 if(!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<0||typeof input.requestId!=='string'||input.requestId.length<8||input.requestId.length>100)throw new Fault(400,'Expected record version and request identity required');
 return store.saveRecord(user,artefact,revision,request);
}

export function validateRecordInput(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||!['read','save','info'].includes(input.action)||Object.keys(input).some(k=>!(input.action==='info'?['action','type']:input.action==='read'?['action','type','id']:['action','type','id','value','expectedVersion','requestId']).includes(k))||typeof input.type!=='string'||!/^[a-z][a-z0-9_-]{0,63}$/.test(input.type)||(input.action!=='info'&&(typeof input.id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$/.test(input.id))))throw new Fault(400,'Invalid managed record request');
 if(input.action==='save'&&(!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<0||typeof input.requestId!=='string'||input.requestId.length<8||input.requestId.length>100))throw new Fault(400,'Expected record version and request identity required');
 return input;
}
