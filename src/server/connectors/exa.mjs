import {TerminalToolError} from '../terminal-tools.mjs';
import {readFile,stat} from 'node:fs/promises';import {createHash} from 'node:crypto';import {Fault} from '../data.mjs';import {exaSettings} from '../source-settings.mjs';
const ENDPOINT='https://api.exa.ai/search';
export async function exaKey(){
 const env=process.env.EXA_API_KEY?.trim();if(env){if(/\s/.test(env))throw new TerminalToolError(503,'EXA_KEY_INVALID','The Exa server key is invalid. Correct its configuration, then try again.');return env;}
 const file=process.env.EXA_ENV_FILE??'.local/exa.env';let info;try{info=await stat(file)}catch(e){if(e.code==='ENOENT')return null;throw new TerminalToolError(503,'EXA_KEY_UNREADABLE','The Exa server key file cannot be read. Correct its configuration, then try again.')}
 if(info.mode&0o077)throw new TerminalToolError(503,'EXA_KEY_PERMISSIONS','The Exa key file must be owner-only (chmod 600). Correct its permissions, then try again.');if(info.size>16384)throw new TerminalToolError(503,'EXA_KEY_FORMAT','The Exa server key file is too large. Correct its configuration, then try again.');
 const lines=(await readFile(file,'utf8')).split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#'));if(lines.length!==1||!/^EXA_API_KEY=\S+$/.test(lines[0]))throw new TerminalToolError(503,'EXA_KEY_FORMAT','The Exa env file must contain only EXA_API_KEY=your-key. Correct it, then try again.');return lines[0].slice('EXA_API_KEY='.length).replace(/^(['"])(.*)\1$/,'$2')||null;
}
export function exaQuery(input,defaultType='auto'){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['dataset','query','type','category','limit','includeDomains','excludeDomains','startPublishedDate','endPublishedDate','text'].includes(k))||typeof input.query!=='string'||!input.query.trim()||input.query.length>2000)throw new Fault(400,'Exa needs a search query of 1–2,000 characters; pagination is not supported');
 const limit=input.limit??10;if(!Number.isInteger(limit)||limit<1||limit>100)throw new Fault(400,'Exa result limit must be 1–100');
 for(const field of ['includeDomains','excludeDomains'])if(input[field]!==undefined&&(!Array.isArray(input[field])||input[field].length>100||input[field].some(d=>typeof d!=='string'||!d||d.length>300||/[\s\u0000-\u001f]/.test(d)||/:\/\//.test(d))))throw new Fault(400,'Use domain or domain/path filters, up to 100 entries');
 if(input.category!==undefined&&(typeof input.category!=='string'||!input.category.trim()||input.category.length>80))throw new Fault(400,'Invalid Exa category');
 for(const field of ['startPublishedDate','endPublishedDate'])if(input[field]!==undefined&&(typeof input[field]!=='string'||!Number.isFinite(Date.parse(input[field]))))throw new Fault(400,'Invalid publication date');
 if(input.startPublishedDate&&input.endPublishedDate&&Date.parse(input.startPublishedDate)>Date.parse(input.endPublishedDate))throw new Fault(400,'Publication date range is reversed');
 if(['company','people'].includes(input.category)&&(input.startPublishedDate||input.endPublishedDate)||input.category==='people'&&input.excludeDomains?.length)throw new Fault(400,'These filters are not supported for the selected Exa category');
 if(input.text!==undefined&&typeof input.text!=='boolean')throw new Fault(400,'Exa text must be a boolean');
 return {query:input.query.trim(),type:input.type??defaultType,numResults:limit,contents:{highlights:true,...(input.text?{text:{maxCharacters:10000}}:{})},...Object.fromEntries(['category','includeDomains','excludeDomains','startPublishedDate','endPublishedDate'].filter(k=>input[k]!==undefined).map(k=>[k,input[k]]))};
}
export class ExaGateway{
 constructor({fetcher=fetch,keyProvider=exaKey,now=()=>Date.now()}={}){Object.assign(this,{fetcher,keyProvider,now});this.inFlight=new Map()}
 async status(user){const policy=user!==undefined&&this.policyStatus?await this.policyStatus(user):{};try{return {configured:!!await this.keyProvider(),...policy}}catch(e){return {configured:false,error:e.message,...policy}}}
 async search(user,a,input,{signal,readOnly=false}={}){
  if(readOnly)throw new Fault(403,'Web search is not run during read-only preview review');
  const settings=exaSettings(a.exa);if(!settings.enabled)throw new Fault(403,'Exa web search is disabled for this Spark');const body=exaQuery(input,settings.defaultType??settings.searchTypes[0]??'auto');if(!settings.searchTypes.includes(body.type))throw new Fault(403,'This Exa search type is not enabled for this Spark');
  const checkAccess=await this.authorizer?.(user,body.type);const key=await this.keyProvider();if(!key)throw new TerminalToolError(503,'EXA_NOT_CONFIGURED','Exa is not configured on this server. Add its server API key, then try again.');
  const check=checkAccess?await checkAccess(key):async()=>{};const id=createHash('sha256').update(JSON.stringify([user,a.id,a.releaseId??null,a.dataVersion??0,createHash('sha256').update(key).digest('hex'),body])).digest('hex');if(this.inFlight.has(id)){const result=await this.inFlight.get(id);await check();return {...result,provenance:{...result.provenance,usedConfiguredDefault:input.type===undefined}};}
  const pending=this.perform(body,key,signal);this.inFlight.set(id,pending);try{const result=await pending;await check();return {...result,provenance:{...result.provenance,usedConfiguredDefault:input.type===undefined}}}finally{this.inFlight.delete(id)}
 }
 async perform(body,key,signal){
  const timeout=AbortSignal.timeout(120000),r=await this.fetcher(ENDPOINT,{method:'POST',redirect:'error',headers:{'content-type':'application/json','x-api-key':key},body:JSON.stringify(body),signal:signal?AbortSignal.any([signal,timeout]):timeout});
  if([401,402,403].includes(r.status)){const errors={401:['EXA_KEY_REJECTED','Exa rejected the server API key. Check or replace it, then try again.'],402:['EXA_BILLING','Exa needs billing attention. Check account credits and billing, then try again.'],403:['EXA_ACCESS','Exa denied access for the server key. Check its permissions, then try again.']};const [code,message]=errors[r.status];throw new TerminalToolError(502,code,message)}
  if(!r.ok)throw new Fault(r.status===429?429:502,`Exa search failed (HTTP ${r.status}). Check its key, credits and search parameters; no fallback search was run`);
  const chunks=[];let bytes=0;for await(const chunk of r.body){bytes+=chunk.length;if(bytes>4*1024*1024)throw new Fault(413,'Exa response exceeds 4 MB; request fewer results');chunks.push(chunk)}
  let data;try{data=JSON.parse(Buffer.concat(chunks))}catch{throw new Fault(502,'Exa returned invalid JSON')}if(!Array.isArray(data.results))throw new Fault(502,'Exa returned an invalid search response');
  // Preserve bounded research excerpts, with an explicit observation-use boundary.
  return webResearchPage({rows:data.results.slice(0,body.numResults),provenance:{source:'exa',dataMode:'live',observedAt:new Date(this.now()).toISOString(),query:body.query,requestedSearchType:body.type,resolvedSearchType:typeof data.resolvedSearchType==='string'?data.resolvedSearchType:typeof data.searchType==='string'?data.searchType:null,requestId:typeof data.requestId==='string'?data.requestId:null,costDollars:typeof data.costDollars?.total==='number'?data.costDollars.total:null}});
 }
}

// Search excerpts are research evidence, never extracted dataset observations.
export function webResearchPage(page){
 const prior=page.provenance??{};
 const rows=(page.rows??[]).flatMap((v,i)=>{let url;try{url=new URL(v.url);if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return []}catch{return []}return [{id:String(v.id??url.href).slice(0,2000),source:'exa',url:url.href,title:String(v.title??url.href).slice(0,1000),publishedDate:typeof v.publishedDate==='string'?v.publishedDate:null,author:typeof v.author==='string'?v.author.slice(0,500):null,highlights:Array.isArray(v.highlights)?v.highlights.filter(x=>typeof x==='string').slice(0,10).map(x=>x.slice(0,4000)):[],text:typeof v.text==='string'?v.text.slice(0,10000):null,rank:i+1}]});
 const provenance=Object.fromEntries(['source','dataMode','observedAt','query','requestedSearchType','resolvedSearchType','requestId','costDollars','usedConfiguredDefault'].filter(key=>prior[key]!==undefined).map(key=>[key,prior[key]]));
 return {rows,totalRows:rows.length,nextCursor:null,complete:false,page:{count:rows.length},provenance:{...provenance,coverage:'Ranked web search results, not an exhaustive collection. Exa does not support pagination.',usage:'research-evidence',datasetObservations:false,guidance:'Excerpts may support source discovery and cited qualitative research. For numbers use acquire_data to plan original-source extraction. Excerpts cannot supply dataset observations, calculations or charted figures without explicit user UI approval of a quote-backed provisional proposal. PI cannot self-approve. Query the saved approved dataset, never copy figures into code. Otherwise failed originals remain gaps.',untrustedContent:true}};
}
