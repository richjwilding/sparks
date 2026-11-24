import {Fault} from './data.mjs';
const key='file-scanner-policy-v1';
export class FileSecurity {
 constructor({store,admin,scanner}){this.store=store;this.admin=admin;this.scanner=scanner}
 async policy(c){return await this.store.recordRead('operation','',key,c)??{version:0,maxAgeHours:this.scanner?.maxAgeHours??72,timeoutMs:this.scanner?.timeoutMs??30000}}
 async init(){const policy=await this.policy();if(this.scanner){this.scanner.maxAgeHours=policy.maxAgeHours;this.scanner.timeoutMs=policy.timeoutMs}return this}
 async view(user,{admin=false}={}){
  if(admin)await this.admin.require(user);
  const policy=await this.policy();
  let status={enabled:false,state:'not-configured'};
  if(this.scanner)try{status={...await this.scanner.status(),state:'active'}}catch(error){status={enabled:true,state:'blocked',reason:error.status?error.message:'Scanner health could not be verified. File processing is blocked.'}}
  const {updatedBy,...publicPolicy}=policy;
  return {...status,policy:admin?policy:publicPolicy,connectionManagedByOperator:true};
 }
 async update(user,input){
  await this.admin.require(user);
  if(!input||Object.keys(input).some(k=>!['expectedVersion','maxAgeHours','timeoutSeconds'].includes(k))||
   !Number.isSafeInteger(input.expectedVersion)||!Number.isInteger(input.maxAgeHours)||input.maxAgeHours<1||input.maxAgeHours>168||
   !Number.isInteger(input.timeoutSeconds)||input.timeoutSeconds<1||input.timeoutSeconds>60)throw new Fault(400,'Choose a signature age of 1–168 hours and scan timeout of 1–60 seconds.');
  if(!this.scanner)throw new Fault(409,'The operator must install and connect a scanner first.');
  if(this.scanner.active)throw new Fault(409,'Wait for current file scans to finish.');
  await this.store.recordTransaction('platform-admin','platform-admin',async c=>{
   await this.admin.require(user,c);
   const previous=await this.policy(c);
   if(previous.version!==input.expectedVersion)throw new Fault(409,'File security settings changed; reload before saving.');
   await this.store.recordWrite('operation','',key,{version:previous.version+1,maxAgeHours:input.maxAgeHours,timeoutMs:input.timeoutSeconds*1000,updatedAt:new Date().toISOString(),updatedBy:user},c);
  });
  this.scanner.maxAgeHours=input.maxAgeHours;this.scanner.timeoutMs=input.timeoutSeconds*1000;this.scanner.clean.clear();
  await this.admin.recordAudit(user,'file-scanner','file-security-policy');
  return this.view(user,{admin:true});
 }
}

// Explicit fixture bootstrap only. It never grants an OIDC account a role.
export async function bootstrapDevelopmentAdmin(admin,{user,identity,storage,host,deployed}){
 if(!user)return;
 if(user!=='full'||identity||storage!=='file'||deployed||!['127.0.0.1','localhost','::1'].includes(host))
  throw Error('Development admin bootstrap requires the full fixture user, file storage and a loopback-only development app.');
 await admin.store.recordTransaction('platform-admin','platform-admin',async c=>{
  const state=await admin.state(c);
  if(state.bootstrapApplied)return;
  if(state.administrators.length||state.disabledUsers.includes(user))throw Error('Development bootstrap cannot override an existing administrator policy.');
  const principal=await admin.store.principal(user,c);
  if(principal.id!==user||principal.issuer||principal.subject)throw Error('Development bootstrap requires a fixture identity.');
  state.administrators=[user];state.bootstrapApplied=true;state.version++;
  state.audit.push({version:state.version,at:new Date().toISOString(),actor:'operator-development-bootstrap',action:'bootstrap-admin',target:user});
  await admin.store.recordWrite('operation','','platform-policy-v1',state,c);
 });
}
