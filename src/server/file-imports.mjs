import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {BlockList,isIP} from 'node:net';
import https from 'node:https';
import {Fault} from './data.mjs';
import {UPLOAD_MAX} from './artefact-files.mjs';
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
export async function downloadWebFile(value,{signal,resolver=lookup,request=https.request}={}){
 const deadline=AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(30000)]);let url=webFileUrl(value);
 for(let redirects=0;redirects<=4;redirects++){
  const target=await new Promise((resolve,reject)=>{const abort=()=>reject(new Fault(504,'File download timed out or was cancelled'));if(deadline.aborted)return abort();deadline.addEventListener('abort',abort,{once:true});publicFileAddress(url,resolver).then(resolve,reject).finally(()=>deadline.removeEventListener('abort',abort))});deadline.throwIfAborted();
  const result=await new Promise((resolve,reject)=>{
   const req=request(url,{method:'GET',agent:false,signal:deadline,headers:{Accept:'application/pdf,application/octet-stream,text/csv,text/markdown,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Accept-Encoding':'identity'},lookup:(_host,_options,cb)=>cb(null,target.address,target.family)},res=>{
    if([301,302,303,307,308].includes(res.statusCode)){res.destroy();resolve({redirect:res.headers.location});return}
    if(res.statusCode!==200){res.destroy();reject(new Fault([401,403,404].includes(res.statusCode)?res.statusCode:502,'The file host did not allow this download'));return}
    if(res.headers['content-encoding']&&res.headers['content-encoding']!=='identity'||Number(res.headers['content-length'])>UPLOAD_MAX){res.destroy();reject(new Fault(413,'Download exceeds the 16 MB limit or uses unsupported compression'));return}
    const chunks=[];let size=0;res.on('data',chunk=>{size+=chunk.length;if(size>UPLOAD_MAX){res.destroy();reject(new Fault(413,'Download exceeds 16 MB'))}else chunks.push(chunk)});res.on('error',reject);res.on('end',()=>resolve({bytes:Buffer.concat(chunks),mimeType:String(res.headers['content-type']??'').split(';')[0],disposition:String(res.headers['content-disposition']??'')}));
   });req.on('error',reject);req.end();
  });
  if('redirect' in result){if(!result.redirect)throw new Fault(502,'File redirect has no destination');url=webFileUrl(new URL(result.redirect,url).href);continue}
  return {...result,url:url.origin+url.pathname,requestHash:digest(value)};
 }
 throw new Fault(502,'Too many file redirects');
}
const extensions={'application/pdf':'pdf','text/markdown':'md','text/csv':'csv','application/vnd.ms-excel':'xls','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'xlsx','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx','application/vnd.openxmlformats-officedocument.presentationml.presentation':'pptx'};
export function responseFilename(disposition){const encoded=/filename\*=UTF-8''([^;]+)/i.exec(disposition);if(encoded)try{return decodeURIComponent(encoded[1].trim())}catch{}return /filename\s*=\s*"([^"\r\n]+)"/i.exec(disposition)?.[1]??/filename\s*=\s*([^;\s]+)/i.exec(disposition)?.[1]}
export function importedFilename(name,mimeType,fallback='imported-file'){
 if(mimeType&&!extensions[mimeType]&&!['application/octet-stream','binary/octet-stream','text/plain'].includes(mimeType))throw new Fault(415,'The download is not a supported document format');
 const extension=extensions[mimeType];let clean=(name??fallback).normalize('NFKC').replace(/[\x00-\x1f\x7f/\\:]/g,'_').replace(/[\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,170)||'imported-file';
 if(extension&&!new RegExp('\\.'+extension+'$','i').test(clean))clean+='.'+extension;
 if(!/\.(pdf|md|csv|xls|xlsx|pptx|docx)$/i.test(clean))throw new Fault(415,'Download must be PDF, Markdown, CSV, XLS, XLSX, PPTX or DOCX');return clean;
}
export function resourceFilename(name,mimeType){
 if(mimeType==='text/plain'&&!/\.(md|csv)$/i.test(name??''))name=(name??'imported-file').replace(/\.(txt|text)$/i,'')+'.md';
 return importedFilename(name,mimeType);
}
export class FileImports{
 constructor({store,files,connectors,webDownload=downloadWebFile}){Object.assign(this,{store,files,connectors,webDownload});this.scope=new AsyncLocalStorage();this.active=0}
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
   if(!Buffer.isBuffer(result.bytes)||!result.bytes.length||result.bytes.length>UPLOAD_MAX)throw new Fault(413,'Downloaded files must be nonempty and at most 16 MB');
   await this.store.authorize(user,id,'edit');
   return await this.files.upload(user,id,{name:result.name,bytes:result.bytes.toString('base64')},{source:{...source,mimeType:result.mimeType??'',importedAt:new Date().toISOString(),importedBy:user},isolated:true});
  }finally{this.active--}
 }
}
