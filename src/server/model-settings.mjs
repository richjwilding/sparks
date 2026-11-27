import {permits,requiresReasoning} from '../shared/model-policy.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Rpc} from './rpc.mjs';
import {boundedJson} from './identity.mjs';
import {Fault} from './data.mjs';

export const endpoints={
 openrouter:'https://openrouter.ai/api/v1', fireworks:'https://api.fireworks.ai/inference/v1',
 openai:'https://api.openai.com/v1', anthropic:'https://api.anthropic.com'
};
export const classes=['build','chat','explanation','extraction','analysis'];
const rules=['allowModels','denyModels','allowVendors','denyVendors'];
const identifier=/^[a-z0-9][a-z0-9._:/-]{0,199}$/i;
export const modelRef=m=>m.provider+':'+m.id;
function inventory(state){return state.models??[...new Map(Object.values(state.routes??{}).map(m=>[modelRef(m),m])).values()]}
function assignments(state){return state.assignments??Object.fromEntries(Object.entries(state.routes??{}).map(([task,m])=>[task,[modelRef(m)]]))}
const inheritable=['explanation','extraction'];
function inheritance(choices){
 return Object.fromEntries(inheritable.map(task=>[task,(choices[task]?.[0]??null)===(choices.analysis?.[0]??null)]));
}
const record='server-model-settings';
const validId=value=>typeof value==='string'&&identifier.test(value);
const validProvider=value=>typeof value==='string'&&Object.hasOwn(endpoints,value);

// Provider lists can omit reasoning, modality, and token limits.
// Read the pinned Pi registry offline, with an empty profile and no real credentials.
async function readProfiles(provider){
 const dir=await mkdtemp(join(tmpdir(),'sparks-model-catalog-'));
 const rpc=new Rpc('pi',['--offline','--mode','rpc','--no-session','--no-extensions','--no-skills','--no-mcp','--no-context-files','--no-prompt-templates','--no-themes','--no-tools'],{cwd:dir,env:{PATH:process.env.PATH,HOME:dir,PI_CODING_AGENT_DIR:dir,[provider.toUpperCase()+'_API_KEY']:'offline-catalogue'}});
 try{
  const {models}=await rpc.command('get_available_models',{},6000);
  return new Map(models.filter(m=>m.provider===provider).map(m=>[m.id,m]));
 }catch{return new Map()}finally{rpc.close();await rm(dir,{recursive:true,force:true})}
}

const registry=new Map();
// OpenAI's model list omits capabilities. Exact documented profiles bridge gaps
// until the pinned registry catches up: https://developers.openai.com/api/docs/models
const openAI62=new Set(['gpt-6.2-astra','gpt-6.2-sol']);
function modelProfile(provider,id,profiles){
 return profiles.get(id)??(provider==='openai'&&openAI62.has(id)
  ? {reasoning:true,input:['text','image'],contextWindow:1050000,maxTokens:128000,tools:true}
  : undefined);
}
function profilesFor(provider){
 if(!registry.has(provider))registry.set(provider,readProfiles(provider));
 return registry.get(provider);
}
async function withReasoning(model){
 if(!model||!validProvider(model.provider)||!validId(model.id))throw new Fault(400,'Invalid model reference');
 if(typeof model.reasoning==='boolean'&&model.contextWindow&&model.maxTokens)return model;
 const known=modelProfile(model.provider,model.id,await profilesFor(model.provider));
 if(!known)return model;
 const contextWindow=model.contextWindow??known.contextWindow;
 return {...model,reasoning:model.reasoning??known.reasoning,contextWindow,
  maxTokens:model.maxTokens??Math.min(known.maxTokens??8192,contextWindow??32768),
  vision:model.vision??known.input?.includes('image'),tools:model.tools??known.tools};
}
export function catalogReasoning(row,profile){
 if(Array.isArray(row.supported_parameters))return row.supported_parameters.some(p=>p==='reasoning'||p==='reasoning_effort');
 return row.capabilities?.thinking?.supported??row.supportsReasoning??profile?.reasoning;
}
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
 if(!permits(policy,model))
  throw new Fault(403,'Model or vendor is blocked by the server model policy');
}
function descriptor(route){
 const {provider,id}=route??{};
 if(!validProvider(provider)||!validId(id))throw new Fault(400,'Choose a provider and enter its model ID for each task');
 if(provider==='openrouter'&&(!id.includes('/')||id.toLowerCase().startsWith('openrouter/')||id.includes('~')))throw new Fault(400,'Choose a specific OpenRouter publisher/model ID');
 const vendor=provider==='fireworks'?(route.vendor||'fireworks'):provider==='openrouter'?id.split('/')[0]:provider;
 if(!validId(vendor))throw new Fault(400,'Enter the model vendor for this Fireworks model');
 return {provider,id,vendor:vendor.toLowerCase(),name:id,baseUrl:endpoints[provider],api:provider==='anthropic'?'anthropic-messages':'openai-completions',
  input:route.vision===true?['text','image']:['text'],reasoning:route.reasoning===true,contextWindow:route.contextWindow??32768,maxTokens:route.maxTokens??Math.min(8192,Math.floor((route.contextWindow??32768)/2)),
  cost:{input:0,output:0,cacheRead:0,cacheWrite:0}};
}
function checkOpenAIKey(provider,key,source){
 if(provider==='openai'&&(!key.startsWith('sk-')||key.length<32||key.startsWith('sk-or-')||/[•*…]|\.\.\./.test(key)))
  throw new Fault(400,'The '+source+' does not look like a complete OpenAI API secret. Enter the full secret beginning with sk- in the OpenAI API key field.');
}
export class ModelSettings{
 constructor({store,vault,admin,hostCredentialSource=async()=>null,hostProviderKey=async()=>null}){Object.assign(this,{store,vault,admin,hostCredentialSource,hostProviderKey})}
 async hostSources(){
  return Object.fromEntries(await Promise.all(Object.keys(endpoints).map(async p=>[p,await this.hostCredentialSource(p)])));
 }
 credentialStatus(state,hosts){
  const sources=Object.keys(endpoints).map(p=>[p,state.keyProviders.includes(p)&&!state.useHost?.[p]?'saved':hosts[p]]);
  return {credentialSources:Object.fromEntries(sources),hostSources:hosts};
 }
 state(c){return this.store.recordRead('operation','',record,c)}
 async view(user){await this.admin.require(user);const state=await this.state()??{version:0,routes:{},policy:validatePolicy({}),keyProviders:[]};return {...state,...this.credentialStatus(state,await this.hostSources()),models:await Promise.all(inventory(state).map(withReasoning)),assignments:assignments(state),inheritAnalysis:state.inheritAnalysis??inheritance(assignments(state))}}
 async catalog(user,{provider,apiKey,useHost},fetcher=fetch){
  await this.admin.require(user);
  if(!validProvider(provider))throw new Fault(400,'Choose a supported provider');
  if(apiKey!==undefined&&(typeof apiKey!=='string'||apiKey.length>4000||/\s/.test(apiKey)))throw new Fault(400,'Invalid API key');
  if(useHost!==undefined&&typeof useHost!=='boolean')throw new Fault(400,'Invalid credential source');
  const host=useHost??(await this.state())?.useHost?.[provider]??false;
  const saved=!host&&!apiKey?await this.savedKey(provider):null;
  const source=host?'server credential':apiKey?'key entered in this form':saved?'key saved in Sparks':'server credential';
  const key=(!host&&apiKey)||saved||(provider!=='openrouter'&&await this.hostCredentialSource(provider)?await this.hostProviderKey(provider):null);
  if(!key&&provider!=='openrouter')throw new Fault(400,'Enter the provider API key first');
  if(key)checkOpenAIKey(provider,key,source);
  const urls={anthropic:endpoints.anthropic+'/v1/models?limit=1000',fireworks:'https://api.fireworks.ai/v1/accounts/fireworks/models?pageSize=200'};
  const headers=provider==='anthropic'?{'x-api-key':key,'anthropic-version':'2023-06-01'}:key?{Authorization:'Bearer '+key}:{};
  const url=new URL(urls[provider]??endpoints[provider]+'/models'),rows=[],seen=new Set();
  const timeout=AbortSignal.timeout(20000);
  for(;;){
   const response=await fetcher(url.href,{headers,redirect:'error',signal:timeout});
   if(response.status===401||response.status===403){
    // Provider messages can echo credentials. Surface only known error codes.
    const detail=await boundedJson(response,16384).catch(()=>null);
    const code=detail?.error?.code;
    const reason={invalid_api_key:'Invalid API key',insufficient_permissions:'Missing model-list permission',account_deactivated:'Account deactivated',invalid_organization:'Invalid organization'};
    const label={openai:'OpenAI',anthropic:'Anthropic',fireworks:'Fireworks',openrouter:'OpenRouter'}[provider];
    const explanation=Object.hasOwn(reason,code)?' · '+reason[code]:'';
    throw new Fault(502,label+' rejected the '+source+' (HTTP '+response.status+explanation+'). '+(response.status===403?'Check that it can list models.':'Choose a different credential or enter a replacement API key.'));
   }
   if(!response.ok){await response.body?.cancel();throw new Fault(502,'Provider model lookup returned HTTP '+response.status)}
   const data=await boundedJson(response,8*1024*1024),page=provider==='fireworks'?data.models:data.data;
   if(!Array.isArray(page))throw new Fault(502,'Provider returned an invalid model list');
   rows.push(...page);
   const cursor=provider==='fireworks'?data.nextPageToken:provider==='anthropic'&&data.has_more?data.last_id:null;
   if(!cursor)break;
   if(seen.has(cursor)||seen.size>=49||rows.length>10000)throw new Fault(502,'Provider catalog pagination exceeded its limit');
   seen.add(cursor);url.searchParams.set(provider==='fireworks'?'pageToken':'after_id',cursor);
  }
  const profiles=provider==='openrouter'?new Map():await profilesFor(provider);
  return rows.map(row=>{
   const id=provider==='fireworks'?row.name:row.id,profile=modelProfile(provider,id,profiles);
   return {id,reasoning:catalogReasoning(row,profile),vendor:provider==='fireworks'?row.huggingFaceId?.split('/')[0]?.toLowerCase():undefined,
    tools:Array.isArray(row.supported_parameters)?row.supported_parameters.includes('tools'):profile?.tools,
    vision:row.architecture?.input_modalities?.includes('image')??row.supportsImageInput??row.supportsImage??row.capabilities?.image_input?.supported??profile?.input?.includes('image'),
    contextWindow:row.context_length??row.contextLength??row.max_input_tokens??profile?.contextWindow,
    maxTokens:row.top_provider?.max_completion_tokens??row.max_tokens??profile?.maxTokens};
  }).filter(row=>validId(row.id)).sort((a,b)=>a.id.localeCompare(b.id));
 }
 async save(user,input){
  await this.admin.require(user);
  const hostSources=await this.hostSources();
  return this.store.recordTransaction('platform-admin','platform-admin',async c=>{
   await this.admin.require(user,c);
   const old=await this.state(c);
   if((old?.version??0)!==input?.expectedVersion)throw new Fault(409,'Model settings changed. Reload before saving.');
   const policy=validatePolicy(input.policy),routes={},keys=input.keys??{},keyProviders=new Set(old?.keyProviders??[]);
   for(const [provider,key] of Object.entries(keys)){
    if(!validProvider(provider)||typeof key!=='string'||!key.length||key.length>4000||/\s/.test(key))throw new Fault(400,'Invalid provider API key');
    checkOpenAIKey(provider,key,'replacement OpenAI key');
    keyProviders.add(provider);
   }
   const useHost={...old?.useHost};
   for(const [provider,enabled] of Object.entries(input.useHost??{})){
    if(!validProvider(provider)||typeof enabled!=='boolean')throw new Fault(400,'Invalid credential source');
    if(enabled&&!hostSources[provider])throw new Fault(400,'No server credential is available for '+provider);
    useHost[provider]=enabled;
   }
   const modern=Array.isArray(input.models);
   const entries=modern?input.models:Object.values(input.routes??{});
   if(entries.length>512)throw new Fault(400,'Select at most 512 models');
   const available=new Map();
   for(const entry of entries){
    const raw=await withReasoning(entry);
    const model=descriptor(raw);
    if(!Number.isSafeInteger(model.contextWindow)||model.contextWindow<2048||model.contextWindow>4000000||
       !Number.isSafeInteger(model.maxTokens)||model.maxTokens<128||model.maxTokens>model.contextWindow)throw new Fault(400,'Invalid token limits for '+model.id);
    checkPolicy(policy,model);
    if(!keyProviders.has(model.provider)&&!hostSources[model.provider])throw new Fault(400,'Enter an API key for '+model.provider);
    available.set(modelRef(model),{provider:model.provider,id:model.id,vendor:model.vendor,...(typeof raw.reasoning==='boolean'?{reasoning:raw.reasoning}:{}),...(raw.vision!==undefined?{vision:!!raw.vision}:{}),...(raw.contextWindow?{contextWindow:raw.contextWindow}:{}),...(raw.maxTokens?{maxTokens:raw.maxTokens}:{}),...(typeof raw.tools==='boolean'?{tools:raw.tools}:{})});
   }
   const selected=modern?input.assignments:assignments({routes:input.routes});
   const links=input.inheritAnalysis??inheritance(selected??{});
   if(!links||typeof links!=='object'||Object.keys(links).length!==inheritable.length||inheritable.some(t=>typeof links[t]!=='boolean'))throw new Fault(400,'Invalid general analysis links');
   const active=!!(old?.managed||Object.keys(old?.routes??{}).length||Object.values(selected??{}).some(v=>v?.length));
   const choices={};
   for(const task of classes){
    const refs=selected?.[inheritable.includes(task)&&links[task]?'analysis':task]??[];
    if(!Array.isArray(refs)||new Set(refs).size!==refs.length||
       (!['chat','build'].includes(task)&&refs.length>1)||refs.some(ref=>!available.has(ref)))throw new Fault(400,'Choose available models for '+task);
    if(requiresReasoning(task)&&refs.some(ref=>available.get(ref).reasoning!==true))throw new Fault(400,'Choose a model with confirmed reasoning support for '+task);
    if(task==='build'&&refs.some(ref=>available.get(ref).tools===false))throw new Fault(400,'Build models must support tools');
    choices[task]=refs;
    if(refs.length)routes[task]=available.get(refs[0]);
   }
   for(const [provider,key] of Object.entries(keys))await this.vault.put('','llm:'+provider,{key},c);
   const state={version:(old?.version??0)+1,managed:active,useHost,inheritAnalysis:links,routes,policy,models:[...available.values()],assignments:choices,keyProviders:[...keyProviders]};
   await this.store.recordWrite('operation','',record,state,c);
   return {...state,...this.credentialStatus(state,hostSources)};
  });
 }
 async choices(task){
  const state=await this.state();if(!state)return [];
  const available=new Map(inventory(state).map(m=>[modelRef(m),m]));
  const models=await Promise.all((assignments(state)[task]??[]).map(ref=>withReasoning(available.get(ref))));
  return models.filter(m=>!requiresReasoning(task)||m.reasoning===true).map(m=>{
   const descriptorForTask=descriptor(m);
   if(task==='build'&&m.provider==='openai'&&openAI62.has(m.id)){
    descriptorForTask.api='openai-responses';
    descriptorForTask.reasoningConfig={mandatory:true,supportedEfforts:['low','medium','high','xhigh','max']};
   }
   return {...descriptorForTask,selectionId:modelRef(m)};
  });
 }
 async buildChoices(){const state=await this.state();return state?.managed||Object.keys(state?.routes??{}).length?this.choices('build'):null}
 async model(task,ref){
  const choices=await this.choices(task);
  if(!ref){
   if(!choices.length&&(await this.state())?.managed)throw new Fault(409,'No eligible model is assigned to '+task+(requiresReasoning(task)?'. Refresh the catalog and choose a reasoning model.':''));
   return choices[0]??null;
  }
  const model=choices.find(m=>m.selectionId===ref);
  if(!model)throw new Fault(400,'This model is unavailable for '+task);
  return model;
 }
 async authorize(model,task){
  const state=await this.state();
  if(requiresReasoning(task)&&model.reasoning!==true)throw new Fault(409,'This task requires a model with confirmed reasoning support');
  if(!state)return;
  if(!state.managed&&!Object.keys(state.routes).length){checkPolicy(state.policy,model);return}
  const refs=assignments(state),ref=modelRef(model);
  if(!(task?refs[task]:Object.values(refs).flat())?.includes(ref))throw new Fault(403,'This model is no longer configured on the server for this task');
  checkPolicy(state.policy,descriptor(inventory(state).find(m=>modelRef(m)===ref)));
 }
 async key(provider){if((await this.state())?.useHost?.[provider])return null;return this.savedKey(provider)}
 async savedKey(provider){const value=await this.vault.read('','llm:'+provider);return value?.key}
}
