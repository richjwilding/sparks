import {randomBytes} from 'node:crypto';
import {Fault} from './data.mjs';
const valid=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
const same=(a,b)=>JSON.stringify(Object.entries(a??{}).sort())===JSON.stringify(Object.entries(b??{}).sort());
// A renewable transport lease never extends the original login or permission grant.
export class FrameAssociations{
 constructor({store,checkAccess,framePort,frameOrigin=id=>`http://${id}.localhost:${framePort}`,now=()=>Date.now(),leaseMs=3600000,runRelease=(_u,_a,_id,fn)=>fn()}){Object.assign(this,{store,checkAccess,framePort,frameOrigin,now,leaseMs,runRelease})}
 async context(user,artefact){await this.checkAccess(user,artefact);const a=await this.store.artefact(artefact),c=await this.store.collaboration(artefact);return {...(a.releaseId?{releaseId:a.releaseId}:{}),revision:await this.store.head(artefact),dataVersion:a.dataVersion??0,policyVersions:Object.fromEntries(Object.entries(c.policies).map(([type,p])=>[type,p.version]))}}
 async issue(session,artefact,previous){const context=await this.context(session.user,artefact);if(!context.revision)throw new Fault(404,'Build an example or ask Pi to create this Spark first');if(previous)await this.revoke(session,previous);const id=randomBytes(32).toString('hex'),b={...context,user:session.user,session:session.id,artefact,origin:this.frameOrigin(artefact),expires:Math.min(this.now()+this.leaseMs,session.expires)};await this.store.recordTransaction(artefact,session.user,c=>this.store.recordWrite('frame-association',session.user,id,b,c));return {binding:id,...b}}
 async resolve(session,id){if(!valid(id))throw new Fault(403,'Preview connection is unavailable');const initial=await this.store.recordRead('frame-association',session.user,id);if(!initial)throw new Fault(403,'Preview connection is unavailable');return (initial.releaseId?fn=>this.runRelease(session.user,initial.artefact,initial.releaseId,fn):fn=>fn())(()=>this.store.recordTransaction(initial.artefact,session.user,async c=>{
  // Read under the same lock as revocation: an in-flight renewal cannot resurrect a token.
  let b=await this.store.recordRead('frame-association',session.user,id,c);
  if(!b||b.revoked||b.user!==session.user||b.session!==session.id||session.expires<=this.now())throw new Fault(403,'Preview connection is unavailable; sign in again if needed');
  const context=await this.context(session.user,b.artefact);
  if(context.revision!==b.revision||context.dataVersion!==b.dataVersion||!same(context.policyVersions,b.policyVersions))throw new Fault(409,'This Spark or its data permissions changed. Your edits remain on screen; refresh the preview when ready.');
  if(b.expires-this.now()<Math.min(600000,this.leaseMs/2)){b={...b,expires:Math.min(this.now()+this.leaseMs,session.expires)};await this.store.recordWrite('frame-association',session.user,id,b,c)}return b;
 }))}
 async revoke(session,id){if(!valid(id))return;const old=await this.store.recordRead('frame-association',session.user,id);if(!old)return;await this.store.recordTransaction(old.artefact,session.user,async c=>{const b=await this.store.recordRead('frame-association',session.user,id,c);if(b?.session===session.id&&b.user===session.user)await this.store.recordWrite('frame-association',session.user,id,{...b,revoked:true,expires:0},c)})}
 async forAsset(id,artefact,getSession){if(!valid(id))throw new Fault(403,'Preview association invalid');const b=await this.store.frameAssociation(id);if(!b||b.revoked||b.artefact!==artefact)throw new Fault(403,'Preview association invalid');const session=await getSession(b.session);if(!session)throw new Fault(403,'Sign in to restore this preview');return this.resolve(session,id)}
}
