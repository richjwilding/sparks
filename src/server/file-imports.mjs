import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {BlockList,isIP} from 'node:net';
import https from 'node:https';
import {Fault} from './data.mjs';
import {TerminalToolError} from './terminal-tools.mjs';
import {UPLOAD_MAX} from './artefact-files.mjs';
import pkg from '../../package.json' with {type:'json'};
const downloadUserAgent='Sparks/'+pkg.version;
function destinationAgents(){
 const hosts=JSON.parse(process.env.SPARKS_DOWNLOAD_USER_AGENTS??'{}');
 if(!hosts||Array.isArray(hosts)||typeof hosts!=='object'||Object.entries(hosts).some(([host,agent])=>!/^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(host)||typeof agent!=='string'||!agent.trim()||!/^[ -~]{1,256}$/.test(agent)))
  throw Error('Invalid SPARKS_DOWNLOAD_USER_AGENTS configuration');
 return new Map(Object.entries(hosts));
}
export function filingAlternative(value){
 let url;try{url=new URL(value)}catch{return null}
 if(url.origin!=='https://www.sec.gov'||url.username||url.password)return null;
 const path=/^\/Archives\/edgar\/data\/(\d{1,10})\/(\d{18})\/[^/]+\.html?$/i.exec(url.pathname);
 if(!path)return null;
 const accession=path[2];
 return {url:'https://data.sec.gov/api/xbrl/companyfacts/CIK'+path[1].padStart(10,'0')+'.json',
  filingAccession:accession.slice(0,10)+'-'+accession.slice(10,12)+'-'+accession.slice(12),
  use:'Optional issuer-wide tagged financial facts. Import and inspect for numeric measures; match accession, concept, unit and period. For narrative, risk factors and untagged disclosures inspect the original filing.'};
}

export function addSearchFileChoices(rows,allowedUrls){
 for(const row of rows){
  if(allowedUrls.size>=100)break;
  let url;
  try{url=webFileUrl(row.url).href}catch{continue}
  allowedUrls.add(url);
  const alternative=filingAlternative(url);
  if(alternative&&(allowedUrls.has(alternative.url)||allowedUrls.size<100)){
   allowedUrls.add(alternative.url);
   row.structuredAlternative=alternative;
  }
 }
}
const blocked=new BlockList();
for(const [ip,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]])blocked.addSubnet(ip,bits,'ipv4');
const global6=new BlockList();global6.addSubnet('2000::',3,'ipv6');
for(const [ip,bits] of [['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20]])blocked.addSubnet(ip,bits,'ipv6');
export const publicAddress=address=>isIP(address)===4?!blocked.check(address,'ipv4'):isIP(address)===6&&global6.check(address,'ipv6')&&!blocked.check(address,'ipv6');
const digest=value=>createHash('sha256').update(value).digest('hex');
export function webFileUrl(value){let u;try{u=new URL(value)}catch{throw new Fault(400,'Provide a public HTTPS file URL')}
 if(typeof value!=='string'||value.length>4000||u.protocol!=='https:'||u.username||u.password||u.port&&u.port!=='443'||u.hash)throw new Fault(400,'Provide a public HTTPS file URL without credentials or fragments');return u;
}
export function userFileUrls(text){const urls=[];for(const match of String(text??'').matchAll(/https:\/\/[^\s<>"`()\[\]{}]+/g)){try{urls.push(webFileUrl(match[0].replace(/[)\]},.;]+$/,'')).href)}catch{}}return urls}
export async function publicFileAddress(url,resolver=lookup){const hostname=url.hostname.replace(/^\[|\]$/g,'');const addresses=isIP(hostname)?[{address:hostname,family:isIP(hostname)}]:await resolver(hostname,{all:true,verbatim:true});if(!addresses.length||addresses.some(row=>!publicAddress(row.address)))throw new Fault(403,'File URLs must resolve only to public internet addresses');return addresses[0]}
// Pin the validated DNS answer to this socket. No caller credentials, proxy env or ambient cookies.
export async function downloadWebFile(value,{signal,resolver=lookup,request=https.request,maxBytes=UPLOAD_MAX}={}){
 const agents=destinationAgents();
 const limit=Math.min(UPLOAD_MAX,maxBytes);
 const deadline=AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(30000)]);let url=webFileUrl(value);
 for(let redirects=0;redirects<=4;redirects++){
  const target=await new Promise((resolve,reject)=>{const abort=()=>reject(new Fault(504,'File download timed out or was cancelled'));if(deadline.aborted)return abort();deadline.addEventListener('abort',abort,{once:true});publicFileAddress(url,resolver).then(resolve,reject).finally(()=>deadline.removeEventListener('abort',abort))});deadline.throwIfAborted();
  const result=await new Promise((resolve,reject)=>{
   const req=request(url,{method:'GET',agent:false,signal:deadline,headers:{'User-Agent':agents.get(url.host)??downloadUserAgent,Accept:'application/pdf,application/octet-stream,text/csv,text/markdown,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Accept-Encoding':'identity'},lookup:(_host,options,cb)=>{
    if(options.all)cb(null,[target]);
    else cb(null,target.address,target.family);
   }},res=>{
    if([301,302,303,307,308].includes(res.statusCode)){res.destroy();resolve({redirect:res.headers.location});return}
    if(res.statusCode!==200){res.destroy();reject(new Fault([401,403,404].includes(res.statusCode)?res.statusCode:502,'The file host returned HTTP '+res.statusCode));return}
    if(res.headers['content-encoding']&&res.headers['content-encoding']!=='identity'||Number(res.headers['content-length'])>limit){res.destroy();reject(new Fault(413,'Download exceeds its byte limit or uses unsupported compression'));return}
    const chunks=[];let size=0;res.on('data',chunk=>{size+=chunk.length;if(size>limit){res.destroy();reject(new Fault(413,'Download exceeds its byte limit'))}else chunks.push(chunk)});res.on('error',reject);res.on('end',()=>resolve({bytes:Buffer.concat(chunks),mimeType:String(res.headers['content-type']??'').split(';')[0],disposition:String(res.headers['content-disposition']??'')}));
   });req.on('error',error=>reject(error.code==='ERR_INVALID_IP_ADDRESS'
    ? new TerminalToolError(503,'DOWNLOAD_ADDRESS_INVALID','The Sparks downloader could not connect using its validated address. The server downloader needs attention.')
    : error));req.end();
  });
  if('redirect' in result){if(!result.redirect)throw new Fault(502,'File redirect has no destination');url=webFileUrl(new URL(result.redirect,url).href);continue}
  return {...result,url:url.origin+url.pathname,requestHash:digest(value)};
 }
 throw new Fault(502,'Too many file redirects');
}
const extensions={'application/json':'json','text/html':'html','application/xhtml+xml':'html','application/pdf':'pdf','text/markdown':'md','text/csv':'csv','application/vnd.ms-excel':'xls','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'xlsx','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx','application/vnd.openxmlformats-officedocument.presentationml.presentation':'pptx'};
export function documentLinks(bytes,pageUrl){
 const page=webFileUrl(pageUrl),links=new Map();
 const html=bytes.toString('utf8').replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
 for(const match of html.matchAll(/<a\b[^>]{0,8192}>/gi)){
  const href=/\shref\s*=\s*(?:"([^"]{1,4000})"|'([^']{1,4000})')/i.exec(match[0]);if(!href)continue;
  try{const found=new URL((href[1]??href[2]).replace(/&amp;/g,'&'),page);found.hash='';const url=webFileUrl(found.href);if(url.origin!==page.origin)continue;
   const format=/\.(pdf|md|csv|xls|xlsx|pptx|docx)$/i.exec(decodeURIComponent(url.pathname))?.[1]?.toLowerCase();if(!format)continue;
   links.set(url.href,{url:url.href,format,filename:decodeURIComponent(url.pathname.split('/').at(-1)),discoveredOn:page.href});if(links.size>=50)break;
  }catch{}
 }
 return [...links.values()];
}
export function responseFilename(disposition){const encoded=/filename\*=UTF-8''([^;]+)/i.exec(disposition);if(encoded)try{return decodeURIComponent(encoded[1].trim())}catch{}return /filename\s*=\s*"([^"\r\n]+)"/i.exec(disposition)?.[1]??/filename\s*=\s*([^;\s]+)/i.exec(disposition)?.[1]}
export function importedFilename(name,mimeType,fallback='imported-file'){
 if(mimeType&&!extensions[mimeType]&&!['application/octet-stream','binary/octet-stream','text/plain'].includes(mimeType))throw new Fault(415,'The download is not a supported document format');
 const extension=mimeType==='text/html'&&/\.htm$/i.test(name??'')?'htm':extensions[mimeType];let clean=(name??fallback).normalize('NFKC').replace(/[\x00-\x1f\x7f/\\:]/g,'_').replace(/[\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,170)||'imported-file';
 if(extension&&!new RegExp('\\.'+extension+'$','i').test(clean))clean+='.'+extension;
 if(!/\.(html?|json|pdf|md|csv|xls|xlsx|pptx|docx)$/i.test(clean))throw new Fault(415,'Download must be HTML, JSON, PDF, Markdown, CSV, XLS, XLSX, PPTX or DOCX');return clean;
}
export function resourceFilename(name,mimeType){
 if(mimeType==='text/plain'&&!/\.(md|csv)$/i.test(name??''))name=(name??'imported-file').replace(/\.(txt|text)$/i,'')+'.md';
 return importedFilename(name,mimeType);
}
export class FileImports{
 constructor({store,files,connectors,webDownload=downloadWebFile}){Object.assign(this,{store,files,connectors,webDownload});this.scope=new AsyncLocalStorage();this.active=0}
 async discover(user,id,{url},{signal,allowedWebUrls}={}){
  await this.store.authorize(user,id,'edit');url=webFileUrl(url).href;
  if(!allowedWebUrls?.has(url))throw new Fault(403,'Discover links only on an exact page supplied by the user or returned by web search.');
  if(this.active>=2)throw new Fault(429,'File imports are busy; try again shortly');this.active++;
  try{const result=await this.webDownload(url,{signal,maxBytes:2*1024*1024});if(result.bytes.length>2*1024*1024)throw new Fault(413,'Discovery page exceeds 2 MB');
   if(!['text/html','application/xhtml+xml'].includes(result.mimeType))return {links:[],guidance:'This URL is not an HTML discovery page. Import it directly if it is a supported document.'};
   return {links:documentLinks(result.bytes,result.url??url),guidance:'These are observed same-origin document links only, not extracted measurements. Choose a link matching the requested format and reporting period; import it using its exact URL. No page scripts or embedded instructions were executed.'};
  }finally{this.active--}
 }
 withScope(fn){return this.scope.getStore()?fn():this.scope.run(new Map(),fn)}
 async verify(user,id,source){if(source?.kind!=='mcp')return;if(!this.scope.getStore())return this.withScope(()=>this.verify(user,id,source));const cache=this.scope.getStore(),key=JSON.stringify([user,id,source.connector,source.uri]);if(!cache.has(key))cache.set(key,this.connectors.readFileResource(user,id,source.connector,source.uri).then(result=>result.access));const receipt=await cache.get(key);await this.connectors.verifyFileResourceAccess?.(user,id,source.connector,source.uri,receipt)}
 async import(user,id,input,{signal,allowedWebUrls}={}){
  if(!this.scope.getStore())return this.withScope(()=>this.import(user,id,input,{signal,allowedWebUrls}));
  if(!input||Object.keys(input).some(k=>!['kind','url','connector','uri','name'].includes(k))||!['web','mcp'].includes(input.kind)||input.name!==undefined&&(typeof input.name!=='string'||input.name.length>200))throw new Fault(400,'Choose a web URL or connector resource to import');
  await this.store.authorize(user,id,'edit');if(this.active>=2)throw new Fault(429,'File imports are busy; try again shortly');this.active++;
  try{
   let result,source;
   if(input.kind==='web'){
    if(input.connector!==undefined||input.uri!==undefined)throw new Fault(400,'Web imports take a URL');
    const url=webFileUrl(input.url).href;if(allowedWebUrls&&!allowedWebUrls.has(url))throw new Fault(403,'Use an exact file URL supplied by the user or returned by web search. File content cannot authorize new download destinations.');
    result=await this.webDownload(url,{signal});let hint;try{hint=decodeURIComponent(new URL(input.url).pathname.split('/').at(-1))}catch{}
    source={kind:'web',url:result.url,requestHash:result.requestHash};result.name=importedFilename(input.name??responseFilename(result.disposition??'')??hint,result.mimeType);
   }else{
    if(input.url!==undefined||typeof input.connector!=='string'||typeof input.uri!=='string'||input.uri.length>2000)throw new Fault(400,'MCP imports take a connector and resource URI');
    result=await this.connectors.readFileResource(user,id,input.connector,input.uri,{signal});
    this.scope.getStore().set(JSON.stringify([user,id,input.connector,input.uri]),Promise.resolve(result.access));
    source={kind:'mcp',connector:input.connector,uri:input.uri,...(result.resource?{resource:result.resource}:{})};result.name=resourceFilename(input.name??result.name,result.mimeType);
   }
   if(!Buffer.isBuffer(result.bytes)||!result.bytes.length||result.bytes.length>UPLOAD_MAX)throw new Fault(413,'Downloaded files must be nonempty and at most 32 MiB');
   await this.store.authorize(user,id,'edit');
   return await this.files.upload(user,id,{name:result.name,bytes:result.bytes.toString('base64')},{source:{...source,mimeType:result.mimeType??'',importedAt:new Date().toISOString(),importedBy:user},isolated:true});
  }finally{this.active--}
 }
}
