import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {createHash} from 'node:crypto';
import {Fault} from '../data.mjs';
import {remoteToolHash} from './remote-catalog.mjs';
function boundedResponse(r,maxBytes=2000000){if(!r.body)return r;const reader=r.body.getReader();let bytes=0;return new Response(new ReadableStream({async pull(controller){try{const chunk=await reader.read();if(chunk.done){controller.close();return}bytes+=chunk.value.byteLength;if(bytes>maxBytes){await reader.cancel();throw new Fault(413,'Remote MCP response exceeds the allowed read size')}controller.enqueue(chunk.value)}catch(e){controller.error(e)}},cancel:reason=>reader.cancel(reason)}),{status:r.status,statusText:r.statusText,headers:r.headers})}
// Reviewed remote endpoints only; credentials stay on their exact origin.
export class HttpMcpRunner{
 constructor({fetcher=fetch,idleMs=30000}={}){this.fetcher=fetcher;this.idleMs=idleMs;this.sessions=new Map()}
 async run(p,credentials,fn,signal,maxBytes=2000000){
  if(typeof credentials?.accessToken!=='string'||!credentials.accessToken||typeof credentials.connectionKey!=='string'||!credentials.connectionKey)throw new Fault(503,'Remote source credential binding is required');const endpoint=new URL(p.endpoint);if(endpoint.protocol!=='https:'&&!(p.testOnly&&endpoint.protocol==='http:'&&['127.0.0.1','localhost'].includes(endpoint.hostname)))throw new Fault(503,'Remote MCP endpoint requires HTTPS');if(endpoint.username||endpoint.password)throw new Fault(503,'Invalid approved MCP endpoint');
  const key=createHash('sha256').update(JSON.stringify([p.id,p.endpoint,credentials.connectionKey,credentials.accessToken,maxBytes])).digest('hex');let entry=this.sessions.get(key);
  if(!entry){if(this.sessions.size>=64)throw new Fault(429,'Too many active source connections');const client=new Client({name:'sparks-gateway',version:'1.0'}),transport=new StreamableHTTPClientTransport(endpoint,{requestInit:{headers:{Authorization:'Bearer '+credentials.accessToken},redirect:'error'},fetch:async(input,options)=>{if(new URL(input).origin!==endpoint.origin)throw new Fault(403,'MCP credentials cannot leave the approved origin');const r=await this.fetcher(input,{...options,redirect:'error'});if(r.status===401||r.status===403){await r.body?.cancel();throw new Fault(r.status,'Source read denied or connection expired; reconnect in Connections')}return boundedResponse(r,maxBytes)},reconnectionOptions:{maxRetries:0,maxReconnectionDelay:0,initialReconnectionDelay:0,reconnectionDelayGrowFactor:1}});entry={client,transport,users:0};this.sessions.set(key,entry);entry.ready=client.connect(transport,{signal,timeout:15000})}
  clearTimeout(entry.timer);entry.users++;try{await entry.ready;return await fn(entry.client)}catch(e){await this.drop(key,entry);if(e instanceof Fault)throw e;if(/not authorized|denied|\b403\b/i.test(e.message))throw new Fault(403,'Source denied the file read');if(/\b404\b|no downloadable original/i.test(e.message))throw new Fault(404,'Source file unavailable');throw new Fault(502,'Remote MCP read failed; reconnect or retry')}finally{entry.users--;if(this.sessions.get(key)===entry&&!entry.users){entry.timer=setTimeout(()=>void this.drop(key,entry),this.idleMs);entry.timer.unref()}}
 }
 async drop(key,e){if(this.sessions.get(key)===e)this.sessions.delete(key);clearTimeout(e.timer);await e.client.close().catch(()=>{});await e.transport.close().catch(()=>{})}
 async inventory(p,credentials,signal){return this.run(p,credentials,async client=>{const r=await client.listTools(undefined,{signal,timeout:15000});if(r.nextCursor||!Array.isArray(r.tools)||r.tools.length>100||Buffer.byteLength(JSON.stringify(r))>1000000)throw new Fault(502,'Remote tool inventory exceeds review limits');return r.tools},signal)}
 async call(p,credentials,name,args,schemaHash,signal){return this.run(p,credentials,async client=>{const tools=await client.listTools(undefined,{signal,timeout:15000}),tool=tools.tools.find(t=>t.name===name);if(!tool||remoteToolHash(tool)!==schemaHash)throw new Fault(409,'Connector tool schema changed; administrator review required');const r=await client.callTool({name,arguments:args},undefined,{signal,timeout:p.toolTimeouts?.[name]??45000});if(Buffer.byteLength(JSON.stringify(r))>2000000)throw new Fault(413,'Source response exceeds 2 MB');return r},signal)}
 async readResource(p,credentials,uri,signal){if((this.fileReads??0)>=4)throw new Fault(429,'File download capacity reached; retry shortly');this.fileReads=(this.fileReads??0)+1;try{return await this.run(p,credentials,client=>client.readResource({uri},{signal,timeout:60000}),signal,24*1024*1024)}finally{this.fileReads--}}
 async close(){await Promise.allSettled([...this.sessions].map(([key,e])=>this.drop(key,e)))}
}
export class ConnectorRunner{
 constructor(stdio,http=new HttpMcpRunner()){this.stdio=stdio;this.http=http}
 inventory(p,credentials,signal){return p.transport==='http'?this.http.inventory(p,credentials,signal):this.stdio.inventory(p)}
 call(p,credentials,...args){return (p.transport==='http'?this.http:this.stdio).call(p,credentials,...args)}
 readResource(p,credentials,uri,signal){if(p.transport!=='http')throw new Fault(415,'This connector does not support binary file resources');return this.http.readResource(p,credentials,uri,signal)}
 close(){return this.http.close()}
}
