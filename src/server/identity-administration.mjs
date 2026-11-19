import {randomUUID} from 'node:crypto';
import {seal,unseal,digest} from './identity.mjs';
import {OidcIdentity} from './oidc-identity.mjs';
import {oidcSettings} from './oidc-settings.mjs';
import {identityLinkKey} from './identity-accounts.mjs';
import {workspaceMember} from './membership.mjs';
import {Fault} from './data.mjs';
export const IDENTITY_POLICY_KEY='identity-provider-policy-v1';
const initial=()=>({version:0,epoch:0,active:null,draft:null,history:[],audit:[],requests:{}});
const fresh=s=>Number.isFinite(s?.authenticatedAt)&&s.authenticatedAt>Date.now()-600000;
const google={id:'google',label:'Google',issuer:'https://accounts.google.com',endpointOrigins:['https://accounts.google.com','https://oauth2.googleapis.com','https://www.googleapis.com'],idTokenSigningAlg:'RS256',clientAuthMethod:'client_secret_post'};
function capsule(key,config){return seal(key,{kind:'sparks-identity-provider-v1',config})}
function openCapsule(key,value){try{const decoded=unseal(key,value);if(decoded.kind!=='sparks-identity-provider-v1'||!decoded.config?.issuer)throw Error();return decoded.config}catch{throw new Fault(503,'Identity settings cannot be decrypted; operator recovery is required')}}
function approvedStoredConfig(config,operator,adminConfig){
 if(config.approvedProfileHash){const profile=[google,...(adminConfig.identityProviders??[])].find(p=>p.id===config.providerId);if(!profile||digest(JSON.stringify(profile))!==config.approvedProfileHash)throw new Fault(409,'The saved provider profile changed; operator recovery or a newly verified draft is required')}
 else if(config.issuer!==operator?.issuer||config.clientId!==operator?.clientId)throw new Fault(409,'The previous provider is no longer approved by the operator');
 return config;
}
export async function activeIdentityConfiguration(store,operator,adminConfig){const s=await store.recordRead('operation','',IDENTITY_POLICY_KEY);if(!s?.active)return operator?{...operator,deploymentEpoch:s?.epoch??0}:null;return {...approvedStoredConfig(openCapsule(adminConfig.vaultKey,s.active.config),operator,adminConfig),deploymentEpoch:s.epoch}}
// A probe verifies a signed external identity without provisioning an account,
// storing source tokens, or replacing the existing platform session.
class IdentityProbe extends OidcIdentity{
 constructor(...args){super(...args);this.stateCookie='builder_provider_test'}
}
export class IdentityAdministration{
 constructor({store,admin,operatorConfig,adminConfig,origin,sessions,fetcher=fetch,idle=async()=>true}){
  Object.assign(this,{store,admin,operatorConfig,adminConfig,origin,sessions,fetcher,idle});this.probes=new Map();this.profiles=new Map();
  for(const p of [google,...(adminConfig.identityProviders??[])]){if(!p||!/^[-a-z0-9]{1,60}$/.test(p.id??'')||this.profiles.has(p.id)||Object.keys(p).some(k=>!['id','label','issuer','endpointOrigins','idTokenSigningAlg','clientAuthMethod','testOnly'].includes(k))||p.testOnly&&!operatorConfig?.testOnly)throw Error('Invalid approved identity provider profile');oidcSettings({...p,adapter:'oidc',providerId:p.id,clientId:'validation',clientSecret:'validation',encryptionKey:'a'.repeat(64),members:{}});this.profiles.set(p.id,p)}
 }
 async state(c){return structuredClone(await this.store.recordRead('operation','',IDENTITY_POLICY_KEY,c)??initial())}
 available(){return !!this.operatorConfig&&/^[a-f0-9]{64}$/.test(this.adminConfig.vaultKey??'')}
 async current(s){return s.active?{...openCapsule(this.adminConfig.vaultKey,s.active.config),deploymentEpoch:s.epoch}:{...this.operatorConfig,deploymentEpoch:s.epoch}}
 async people(config,c){const policy=await this.admin.state(c);return (await this.store.principalList()).filter(p=>workspaceMember(config,p)&&!policy.disabledUsers.includes(p.id))}
 async view(user,session){await this.admin.require(user);const s=await this.state(),current=await this.current(s),users=await this.people(current),proofs=s.draft?.proofs??{};return {version:s.version,epoch:s.epoch,available:this.available(),freshLogin:fresh(session),active:{label:current.label??(this.operatorConfig?'Google via CC Brain':'Development identities'),issuer:current.issuer??'',adapter:current.adapter??'cc-brain-legacy'},profiles:[...this.profiles.values()].map(({id,label,issuer})=>({id,label,issuer})),callbackUri:this.origin+'/oauth/callback',testCallbackUri:this.origin+'/oauth/provider-test/callback',testUrl:this.origin+'/auth/provider-test',draft:s.draft?{profileId:s.draft.profileId,clientId:s.draft.clientId,revision:s.draft.revision,status:s.draft.status,discoveredAt:s.draft.discoveredAt??null,configured:true}:null,users:users.map(p=>({id:p.id,label:p.label,email:p.verifiedEmail??null,verified:!!proofs[p.id]&&Date.parse(proofs[p.id].verifiedAt)>Date.now()-86400000,subject:proofs[p.id]?.subject??null})),canActivate:s.draft?.status==='draft'&&!!s.draft.discoveredAt&&users.length>0&&users.every(p=>proofs[p.id]&&Date.parse(proofs[p.id].verifiedAt)>Date.now()-86400000)&&!!proofs[user]&&Date.parse(proofs[user].verifiedAt)>Date.now()-600000,canRollback:s.history.length>0,audit:s.audit.slice(-20).reverse()}}
 requireReady(session){if(!this.available())throw new Fault(503,'The operator must configure an independent connector vault key and a real sign-in provider');if(!fresh(session))throw new Fault(401,'Sign in again before changing authentication settings')}
 draftConfig(s){if(!s.draft||s.draft.status!=='draft')throw new Fault(409,'Save a provider draft first');const profile=this.profiles.get(s.draft.profileId);if(!profile||s.draft.profileHash!==digest(JSON.stringify(profile)))throw new Fault(409,'Approved identity profile changed; save and test the draft again');const saved=openCapsule(this.adminConfig.vaultKey,s.draft.config);return oidcSettings({...saved,...profile,adapter:'oidc',providerId:profile.id,callbackPath:'/oauth/provider-test/callback',members:{},deploymentEpoch:s.epoch})}
 probe(s){const key=s.draft.revision+':'+s.epoch;let probe=this.probes.get(key);if(!probe){probe=new IdentityProbe(this.draftConfig(s),this.store,this.sessions,this.origin,{fetcher:this.fetcher});this.probes.clear();this.probes.set(key,probe)}return probe}
 async mutate(user,session,input){
  await this.admin.require(user);this.requireReady(session);
  if(!input||Object.keys(input).some(k=>!['action','profileId','clientId','clientSecret','expectedVersion','requestId'].includes(k))||!['save','discover','activate','rollback','discard'].includes(input.action)||!Number.isSafeInteger(input.expectedVersion)||!/^[-\w]{8,100}$/.test(input.requestId??''))throw new Fault(400,'Invalid authentication settings change');
  const fingerprint=digest(JSON.stringify(input)),previous=(await this.state()).requests[input.requestId];if(previous){if(previous.user!==user||previous.fingerprint!==fingerprint)throw new Fault(409,'Authentication request identity already used');return previous.relogin?{relogin:true}:this.view(user,session)}
  // Discovery uses bounded approved network calls outside the write transaction.
  let discovery;
  if(input.action==='discover'){const s=await this.state();if(s.version!==input.expectedVersion)throw new Fault(409,'Authentication settings changed; reload');await this.probe(s).providerConfiguration();discovery=new Date().toISOString()}
  let relogin=false;
  await this.store.recordTransaction('platform-admin','platform-admin',async c=>{
   await this.admin.require(user,c);const s=await this.state(c),prior=s.requests[input.requestId];if(prior){if(prior.user!==user||prior.fingerprint!==fingerprint)throw new Fault(409,'Authentication request identity already used');relogin=prior.relogin;return}if(s.version!==input.expectedVersion)throw new Fault(409,'Authentication settings changed; reload');
   if(input.action==='save'){
    const profile=this.profiles.get(input.profileId);if(!profile||typeof input.clientId!=='string'||!input.clientId.trim()||input.clientId.length>300||typeof input.clientSecret!=='string'||input.clientSecret.length>2000)throw new Fault(400,'Choose an approved provider and enter its client registration');
    const old=s.draft&&s.draft.profileId===profile.id&&s.draft.clientId===input.clientId.trim()?openCapsule(this.adminConfig.vaultKey,s.draft.config):null,secret=input.clientSecret||old?.clientSecret;if(!secret&&profile.clientAuthMethod!=='none')throw new Fault(400,'A client secret is required');const config=oidcSettings({...profile,adapter:'oidc',providerId:profile.id,clientId:input.clientId.trim(),clientSecret:secret,encryptionKey:this.operatorConfig.encryptionKey,approvedProfileHash:digest(JSON.stringify(profile)),members:{}});s.draft={profileId:profile.id,profileHash:digest(JSON.stringify(profile)),clientId:config.clientId,revision:randomUUID(),status:'draft',config:capsule(this.adminConfig.vaultKey,config),proofs:{}};
   }else if(input.action==='discover'){this.draftConfig(s);s.draft.discoveredAt=discovery}
   else if(input.action==='discard')s.draft=null;
   else {
    if(await this.store.identityWorkActive(c)||!await this.idle())throw new Fault(409,'Wait for running builds and analyses to finish before changing sign-in');
    const current=await this.current(s);
    if(input.action==='activate'){
     this.draftConfig(s);if(!s.draft.discoveredAt)throw new Fault(409,'Check the provider connection first');const users=await this.people(current,c),proofs=s.draft.proofs;
     if(!users.length||users.some(p=>!proofs[p.id]||Date.parse(proofs[p.id].verifiedAt)<Date.now()-86400000)||!proofs[user]||Date.parse(proofs[user].verifiedAt)<Date.now()-600000||proofs[user].sessionHash!==digest(session.id))throw new Fault(409,'Every active member must verify their new sign-in; verify yours again in this session before activation');
     const policy=await this.admin.state(c);if(!users.some(p=>policy.administrators.includes(p.id)))throw new Fault(409,'Keep at least one verified active administrator');
     const members=Object.create(null),userSubjects=Object.create(null),links=[];for(const p of users){const proof=proofs[p.id];if(Object.hasOwn(members,proof.subject))throw new Fault(409,'Two users cannot map to the same external account');const external={providerId:s.draft.profileId,issuer:this.profiles.get(s.draft.profileId).issuer,subject:proof.subject},key=identityLinkKey(external),old=await this.store.recordRead('operation','',key,c);if(old&&old.userId!==p.id)throw new Fault(409,'The external account is already linked to another user');links.push({key,value:{version:1,...external,userId:p.id,origin:'verified-provider-migration',verifiedAt:proof.verifiedAt,activatedAt:new Date().toISOString()}});members[proof.subject]={editor:p.editor===true,label:p.label,artefacts:[]};userSubjects[p.id]=proof.subject}
     for(const link of links)await this.store.recordWrite('operation','',link.key,link.value,c);
     const next={...openCapsule(this.adminConfig.vaultKey,s.draft.config),members,userSubjects,callbackPath:'/oauth/callback',generation:s.epoch+1,migrationVersion:1};s.history.push({label:current.label??'Google via CC Brain',config:capsule(this.adminConfig.vaultKey,current)});s.active={label:next.label,config:capsule(this.adminConfig.vaultKey,next)};s.draft.status='activated';
    }else {const previous=s.history.pop();if(!previous)throw new Fault(409,'No previous provider is available');approvedStoredConfig(openCapsule(this.adminConfig.vaultKey,previous.config),this.operatorConfig,this.adminConfig);s.active=previous;s.draft=null}
    s.epoch++;s.history=s.history.slice(-10);relogin=true;
   }
   s.version++;s.requests[input.requestId]={user,fingerprint,relogin};s.requests=Object.fromEntries(Object.entries(s.requests).slice(-200));s.audit.push({id:randomUUID(),at:new Date().toISOString(),actor:user,action:input.action,epoch:s.epoch});s.audit=s.audit.slice(-100);await this.admin.require(user,c);await this.store.recordWrite('operation','',IDENTITY_POLICY_KEY,s,c);
  },{identityExclusive:['activate','rollback'].includes(input.action)});
  return relogin?{relogin:true}:this.view(user,session);
 }
 async startTest(user,session,res,returnTo){this.requireReady(session);const s=await this.state(),current=await this.current(s);if(!workspaceMember(current,await this.store.principal(user)))throw new Fault(403,'Workspace access required');if(!s.draft?.discoveredAt||s.draft.status!=='draft')throw new Fault(409,'An administrator must check the provider draft first');return this.probe(s).start(res,returnTo,{user,sessionHash:digest(session.id),draft:s.draft.revision})}
 async finishTest(user,session,req,res,url){this.requireReady(session);const s=await this.state(),{claims,pending}=await this.probe(s).verifyCallback(req,url),context=pending.context;if(context?.user!==user||context.sessionHash!==digest(session.id)||context.draft!==s.draft.revision)throw new Fault(403,'Provider test belongs to another session or draft');
  await this.store.recordTransaction('platform-admin','platform-admin',async c=>{const latest=await this.state(c),current=await this.current(latest);if(latest.draft?.revision!==context.draft||latest.draft.status!=='draft'||latest.epoch!==s.epoch)throw new Fault(409,'Provider draft changed; repeat sign-in verification');if(!workspaceMember(current,await this.store.principal(user,c))||(await this.admin.state(c)).disabledUsers.includes(user))throw new Fault(403,'Workspace access is no longer available');const old=await this.store.recordRead('operation','',identityLinkKey({providerId:latest.draft.profileId,issuer:claims.iss,subject:claims.sub}),c);if(old&&old.userId!==user||Object.entries(latest.draft.proofs).some(([id,p])=>id!==user&&p.subject===claims.sub))throw new Fault(409,'This provider identity is already associated with another user');latest.draft.proofs[user]={subject:claims.sub,verifiedAt:new Date().toISOString(),sessionHash:digest(session.id)};latest.version++;latest.audit.push({id:randomUUID(),at:new Date().toISOString(),actor:user,action:'verify',epoch:latest.epoch});latest.audit=latest.audit.slice(-100);await this.store.recordWrite('operation','',IDENTITY_POLICY_KEY,latest,c)});
  const admin=await this.admin.isAdmin(user);res.writeHead(303,{Location:admin?'/?authentication=1':(()=>{const target=new URL(pending.returnTo??'/',this.origin);target.searchParams.set('identityVerified','1');return target.pathname+target.search})(),'Set-Cookie':this.probe(s).cookie('builder_provider_test','',0),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});res.end();
 }
}

// Operator-only recovery: no browser route and no identity-provider network call.
// The caller must have the deployment's private configuration and database access.
export async function recoverOperatorIdentity({store,operatorConfig,adminConfig,expectedVersion}){
 if(!operatorConfig||!Number.isSafeInteger(expectedVersion)||!/^[a-f0-9]{64}$/.test(adminConfig.vaultKey??''))throw new Fault(400,'Operator identity, vault key and expected version are required');
 return store.recordTransaction('platform-admin','platform-admin',async c=>{
  const s=structuredClone(await store.recordRead('operation','',IDENTITY_POLICY_KEY,c)??initial());if(s.version!==expectedVersion)throw new Fault(409,'Authentication settings changed; inspect status before recovery');
  const policy=await store.recordRead('operation','','platform-policy-v1',c),people=await store.principalList();if(policy?.administrators?.length&&!people.some(p=>policy.administrators.includes(p.id)&&!policy.disabledUsers?.includes(p.id)&&workspaceMember(operatorConfig,p)))throw new Fault(409,'Operator configuration must admit an existing active administrator');
  if(await store.identityWorkActive(c))throw new Fault(409,'Stop or finish running builds before operator recovery');
  s.active={label:operatorConfig.label??'Operator-configured sign-in',config:capsule(adminConfig.vaultKey,operatorConfig)};s.epoch++;s.version++;s.draft=null;s.history=[];s.audit.push({id:randomUUID(),at:new Date().toISOString(),actor:'operator-recovery',action:'recover-operator',epoch:s.epoch});s.audit=s.audit.slice(-100);await store.recordWrite('operation','',IDENTITY_POLICY_KEY,s,c);return {version:s.version,epoch:s.epoch,recovered:true};
 },{identityExclusive:true});
}
