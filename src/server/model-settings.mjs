import {boundedJson} from './identity.mjs';
import {Fault} from './data.mjs';

export const endpoints={
 openrouter:'https://openrouter.ai/api/v1', fireworks:'https://api.fireworks.ai/inference/v1',
 openai:'https://api.openai.com/v1', anthropic:'https://api.anthropic.com'
};
export const classes=['build','chat','explanation','extraction','analysis'];
const rules=['allowModels','denyModels','allowVendors','denyVendors'];
const identifier=/^[a-z0-9][a-z0-9._:/-]{0,199}$/i;
const record='server-model-settings';
const validId=value=>typeof value==='string'&&identifier.test(value);
const validProvider=value=>typeof value==='string'&&Object.hasOwn(endpoints,value);

function validatePolicy(policy){
 const result={};
 for(const name of rules){
  const values=policy?.[name]??[];
  if(!Array.isArray(values)||values.length>256||!values.every(validId))throw new Fault(400,'Invalid list for '+name);
  result[name]=[...new Set(values.map(v=>v.toLowerCase()))];
 }
 return result;
}
export function checkPolicy(policy,model){
 const id=model.id.toLowerCase(),provider=model.provider,vendors=[provider,model.vendor??(provider==='openrouter'?id.split('/')[0]:provider)];
 if(policy.denyModels.includes(id)||vendors.some(v=>policy.denyVendors.includes(v))||
    (policy.allowModels.length&&!policy.allowModels.includes(id))||
    (policy.allowVendors.length&&!vendors.some(v=>policy.allowVendors.includes(v))))
  throw new Fault(403,'Model or vendor is blocked by the server model policy');
}
function descriptor(route){
 const {provider,id}=route??{};
 if(!validProvider(provider)||!validId(id))throw new Fault(400,'Choose a provider and enter its model ID for each task');
 if(provider==='openrouter'&&(!id.includes('/')||id.toLowerCase().startsWith('openrouter/')||id.includes('~')))throw new Fault(400,'Choose a specific OpenRouter publisher/model ID');
 const vendor=provider==='fireworks'?route.vendor:provider==='openrouter'?id.split('/')[0]:provider;
 if(!validId(vendor))throw new Fault(400,'Enter the model vendor for this Fireworks model');
 return {provider,id,vendor:vendor.toLowerCase(),name:id,baseUrl:endpoints[provider],api:provider==='anthropic'?'anthropic-messages':'openai-completions',
  input:route.vision===true?['text','image']:['text'],reasoning:false,contextWindow:route.contextWindow??32768,maxTokens:route.maxTokens??8192,
  cost:{input:0,output:0,cacheRead:0,cacheWrite:0}};
}
export class ModelSettings{
 constructor({store,vault,admin}){Object.assign(this,{store,vault,admin})}
 state(c){return this.store.recordRead('operation','',record,c)}
 async view(user){await this.admin.require(user);return await this.state()??{version:0,routes:{},policy:validatePolicy({}),keyProviders:[]}}
 async catalog(user,{provider,apiKey},fetcher=fetch){
  await this.admin.require(user);
  if(!validProvider(provider))throw new Fault(400,'Choose a supported provider');
  if(apiKey!==undefined&&(typeof apiKey!=='string'||apiKey.length>4000||/\s/.test(apiKey)))throw new Fault(400,'Invalid API key');
  const key=apiKey||await this.key(provider);
  if(!key&&provider!=='openrouter')throw new Fault(400,'Enter the provider API key first');
  const urls={anthropic:endpoints.anthropic+'/v1/models?limit=1000',fireworks:'https://api.fireworks.ai/v1/accounts/fireworks/models?pageSize=200'};
  const headers=provider==='anthropic'?{'x-api-key':key,'anthropic-version':'2023-06-01'}:key?{Authorization:'Bearer '+key}:{};
  const response=await fetcher(urls[provider]??endpoints[provider]+'/models',{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok){await response.body?.cancel();throw new Fault(502,'Provider model lookup returned HTTP '+response.status)}
  const data=await boundedJson(response,8*1024*1024);
  const rows=provider==='fireworks'?data.models:data.data;
  if(!Array.isArray(rows))throw new Fault(502,'Provider returned an invalid model list');
  return rows.map(row=>({id:provider==='fireworks'?row.name:row.id,vision:row.architecture?.input_modalities?.includes('image')??row.supportsImageInput??row.capabilities?.image_input?.supported,
   contextWindow:row.context_length??row.contextLength??row.max_input_tokens,maxTokens:row.top_provider?.max_completion_tokens??row.max_tokens})).filter(row=>validId(row.id)).sort((a,b)=>a.id.localeCompare(b.id));
 }
 async save(user,input){
  return this.store.recordTransaction('platform-admin','platform-admin',async c=>{
   await this.admin.require(user,c);
   const old=await this.state(c);
   if((old?.version??0)!==input?.expectedVersion)throw new Fault(409,'Model settings changed. Reload before saving.');
   const policy=validatePolicy(input.policy),routes={},keys=input.keys??{},keyProviders=new Set(old?.keyProviders??[]);
   for(const [provider,key] of Object.entries(keys)){
    if(!validProvider(provider)||typeof key!=='string'||!key.length||key.length>4000||/\s/.test(key))throw new Fault(400,'Invalid provider API key');
    keyProviders.add(provider);
   }
   for(const task of classes){
    const raw=input.routes?.[task],model=descriptor(raw);
    if(!Number.isSafeInteger(model.contextWindow)||model.contextWindow<2048||model.contextWindow>4000000||
       !Number.isSafeInteger(model.maxTokens)||model.maxTokens<128||model.maxTokens>=model.contextWindow)throw new Fault(400,'Check the context and output token limits for '+task);
    checkPolicy(policy,model);
    if(!keyProviders.has(model.provider))throw new Fault(400,'Enter an API key for '+model.provider);
    routes[task]={provider:model.provider,id:model.id,vendor:model.vendor,vision:model.input.includes('image'),contextWindow:model.contextWindow,maxTokens:model.maxTokens};
   }
   for(const [provider,key] of Object.entries(keys))await this.vault.put('','llm:'+provider,{key},c);
   const state={version:(old?.version??0)+1,routes,policy,keyProviders:[...keyProviders]};
   await this.store.recordWrite('operation','',record,state,c);
   return state;
  });
 }
 async model(task){const state=await this.state();if(!state)return null;return descriptor(state.routes[task])}
 async authorize(model){
  const state=await this.state();if(!state)return;
  const route=Object.values(state.routes).find(r=>r.provider===model.provider&&r.id===model.id);
  if(!route)throw new Fault(403,'This model is no longer configured on the server');
  checkPolicy(state.policy,descriptor(route));
 }
 async key(provider){const value=await this.vault.read('','llm:'+provider);return value?.key}
}
