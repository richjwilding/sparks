import {createHash} from 'node:crypto';
import {Fault} from '../data.mjs';
const hash=x=>createHash('sha256').update(x??'').digest('hex');
// Service credentials use the shared encrypted connector vault, without OAuth,
// personal consent, refresh tokens or fabricated organisation selection.
export class ServiceKeyProfile{
 constructor({id,vault,store,fallbackKeyProvider=async()=>null}){Object.assign(this,{id,vault,store,fallbackKeyProvider})}
 async saved(c){return this.vault.read('','service-key:'+this.id,c)}
 async key(){return (await this.saved())?.key??await this.fallbackKeyProvider()}
 async application(){const saved=await this.saved();let configured=false,error;try{configured=!!await this.key()}catch(e){error=e.message}return{authType:'service-key',configured,version:saved?.version??0,credentialSource:saved?'saved':configured?'operator':null,resourceSelection:'none',...(error?{error}:{}),scopes:[]}}
 async status(){const app=await this.application();return{...app,connected:app.configured,personalConnection:false}}
 async configure({apiKey,expectedVersion},authorize){if(typeof apiKey!=='string'||apiKey.length>4000||/\s/.test(apiKey)||!Number.isSafeInteger(expectedVersion))throw new Fault(400,'Enter a valid service API key');await this.store.recordTransaction('platform-admin','platform-admin',async c=>{await authorize(c);const old=await this.saved(c);if((old?.version??0)!==expectedVersion)throw new Fault(409,'Service credentials changed; reload');if(!apiKey){if(!old?.key&&!await this.fallbackKeyProvider())throw new Fault(400,'A service API key is required');return}await this.vault.put('','service-key:'+this.id,{version:(old?.version??0)+1,key:apiKey},c)});return this.application()}
 async authorize(registry,user,type,key){const grant=await registry.access(user,this.id,type),fingerprint=hash(key);return async()=>{const current=await registry.access(user,this.id,type);if(current.version!==grant.version||hash(await this.key())!==fingerprint)throw new Fault(403,'Connector policy or service credentials changed during the search; retry')}}
}
