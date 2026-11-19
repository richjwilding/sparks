import {createHash,randomUUID} from 'node:crypto';
import {Fault} from './data.mjs';

export const identityLinkKey=({providerId,issuer,subject})=>'identity-link:v1:'+createHash('sha256').update(JSON.stringify([providerId,issuer,subject])).digest('hex');

// Ownership keys are internal user IDs. External subjects are exact, case-sensitive
// identifiers; a verified email is profile data, never an account-linking key.
export class IdentityAccounts {
 constructor(store){this.store=store}
 async accept({providerId,issuer,subject,label,verifiedEmail,member,legacyUserId}){
  if(![providerId,issuer,subject].every(v=>typeof v==='string'&&v.length>0&&v.length<=2048)||!member)throw new Fault(403,'Workspace identity is not admitted');
  const external={providerId,issuer,subject},key=identityLinkKey(external);
  return this.store.recordTransaction('platform-identity','platform-identity',async c=>{
   const link=await this.store.recordRead('operation','',key,c);
   if(link&&(link.version!==1||link.providerId!==providerId||link.issuer!==issuer||link.subject!==subject||typeof link.userId!=='string'))throw new Fault(409,'Identity mapping requires operator review');
   const id=link?.userId??legacyUserId??'user-'+randomUUID(),existing=await this.store.identityPrincipal(id,c);
   if(link&&!existing)throw new Fault(409,'Identity mapping has no account; operator recovery is required');
   if(existing&&(existing.issuer!==issuer||existing.subject!==subject)&&!(link?.origin==='verified-provider-migration'&&typeof link.verifiedAt==='string'))throw new Fault(409,'Identity mapping conflicts with an existing account');
   // principal() includes local disablement. Login must never reactivate it.
   if(existing)await this.store.principal(id,c);
   const profile=existing?{...existing,label:label??existing.label,verifiedEmail:verifiedEmail??null}:{id,label:label??subject,issuer,subject,verifiedEmail:verifiedEmail??null,active:true,editor:member.editor===true};
   // Provider/config role removal can narrow access; repeated login cannot restore
   // a locally revoked role or overwrite local source grants.
   if(existing)profile.editor=existing.editor===true&&member.editor===true;
   if(existing)await this.store.identityProfile(profile,c);
   else await this.store.ensureIdentity(profile,member.artefacts??[],c);
   if(!link)await this.store.recordWrite('operation','',key,{version:1,...external,userId:id,createdAt:new Date().toISOString(),origin:existing?'verified-legacy-account':'new-account'},c);
   return profile;
  });
 }
}
