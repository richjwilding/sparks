import {createHash} from 'node:crypto';
import {Fault} from '../data.mjs';
const hash=x=>createHash('sha256').update(x??'').digest('hex');
// Service credentials use the shared encrypted connector vault, without OAuth,
// personal consent, refresh tokens or fabricated organisation selection.
export class ServiceKeyProfile{
 constructor({id,vault,store,fallbackKeyProvider=async()=>null}){Object.assign(this,{id,vault,store,fallbackKeyProvider})}
 async saved(c){try{return await this.vault.read('','service-key:'+this.id,c)}catch(e){if(e.message==='Unsupported state or unable to authenticate data')throw Object.assign(new Fault(503,'Saved service credentials cannot be read. Re-enter the API key.'),{code:'SERVICE_KEY_UNREADABLE'});throw e}}
 async key(){return (await this.saved())?.key??await this.fallbackKeyProvider()}
 async application(){let saved,configured=false,error;try{saved=await this.saved();configured=!!(saved?.key??await this.fallbackKeyProvider())}catch{error='Saved service credentials cannot be read. An administrator must re-enter the API key.'}return{authType:'service-key',configured,version:saved?.version??0,credentialSource:saved?'saved':configured?'operator':null,resourceSelection:'none',...(error?{error}:{}),scopes:[]}}
 async status(){const app=await this.application();return{...app,connected:app.configured,personalConnection:false}}
 async configure({apiKey,expectedVersion},authorize){if(typeof apiKey!=='string'||apiKey.length>4000||/\s/.test(apiKey)||!Number.isSafeInteger(expectedVersion))throw new Fault(400,'Enter a valid service API key');await this.store.recordTransaction('platform-admin','platform-admin',async c=>{await authorize(c);let old;try{old=await this.saved(c)}catch(e){if(e.code!=='SERVICE_KEY_UNREADABLE'||!apiKey)throw e}if((old?.version??0)!==expectedVersion)throw new Fault(409,'Service credentials changed; reload');if(!apiKey){if(!old?.key&&!await this.fallbackKeyProvider())throw new Fault(400,'A service API key is required');return}await this.vault.put('','service-key:'+this.id,{version:(old?.version??0)+1,key:apiKey},c)});return this.application()}
 async authorize(registry,user,type,key){const grant=await registry.access(user,this.id,type),fingerprint=hash(key);return async()=>{const current=await registry.access(user,this.id,type);if(current.version!==grant.version||hash(await this.key())!==fingerprint)throw new Fault(403,'Connector policy or service credentials changed during the search; retry')}}
}
