import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import {containerEngine} from '../deployment.mjs';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {Fault} from '../data.mjs';
export const toolHash=t=>createHash('sha256').update(JSON.stringify(t.inputSchema)).digest('hex');
export class McpRunner{
 constructor({timeoutMs=45000,container=false}={}){this.timeoutMs=timeoutMs;this.container=container;this.active=0}
 async run(definition,credentials,fn,signal){
  if(this.active>=4)throw new Fault(429,'Connector worker capacity reached');if(this.container&&!definition.containerEntry)throw new Fault(503,'Connector container entry is not configured');
  const dir=await mkdtemp(join(tmpdir(),'sparks-mcp-'));this.active++;const client=new Client({name:'sparks-gateway',version:'1.0'});
  const env={HOME:dir,USER:'sparks',PATH:dirnameNode(),TMPDIR:dir,...credentials},name='sparks-source-'+randomUUID();let command=definition.command,args=definition.args,engine;
  if(this.container){const cfg=containerEngine();engine=cfg.engine;if(!definition.containerEntry)throw new Fault(503,'Connector container entry is not configured');command=engine;args=['run','--rm','--name',name,'-i','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--memory=256m','--cpus=1','--pids-limit=64','--tmpfs=/tmp:rw,nosuid,size=32m','--user','1000:1000','--workdir','/tmp','--env','HOME=/tmp',...Object.keys(credentials).flatMap(k=>['--env',k]),'--entrypoint=node',cfg.image,definition.containerEntry];if(process.env.DOCKER_CONFIG)env.DOCKER_CONFIG=process.env.DOCKER_CONFIG;if(process.env.DOCKER_HOST)env.DOCKER_HOST=process.env.DOCKER_HOST;}
  const transport=new StdioClientTransport({command,args,cwd:dir,stderr:'pipe',env});
  // Never forward stderr: providers may include credentials or document contents.
  transport.stderr?.on('data',()=>{});
  const controller=new AbortController(),abort=()=>{controller.abort();void client.close().catch(()=>{})};signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,this.timeoutMs);timer.unref();
  try{if(signal?.aborted)throw new Fault(409,'Connector request cancelled');await client.connect(transport);transport.stderr?.on('data',()=>{});if(controller.signal.aborted)throw new Fault(504,'Connector request timed out');return await fn(client,AbortSignal.any([controller.signal,...(signal?[signal]:[])]),{containerName:this.container?name:null})}catch(e){if(e instanceof Fault)throw e;throw new Fault(502,'The connector could not complete the read. Reconnect or retry.')}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);await client.close().catch(()=>{});await transport.close().catch(()=>{});if(engine)await promisify(execFile)(engine,['rm','--force',name],{env,timeout:5000}).catch(()=>{});await rm(dir,{recursive:true,force:true}).catch(()=>{});this.active--}
 }
 async inventory(definition){return this.run(definition,definition.inventoryEnv,async client=>{const r=await client.listTools();if(r.nextCursor||r.tools.length>100)throw new Fault(502,'Unsupported connector tool inventory');return r.tools})}
 async call(definition,credentials,tool,args,schemaHash,signal){return this.run(definition,credentials,async(client,s)=>{const inventory=await client.listTools(),t=inventory.tools.find(t=>t.name===tool);if(!t||toolHash(t)!==schemaHash)throw new Fault(409,'Connector tool schema changed; administrator review required');const r=await client.callTool({name:tool,arguments:args},undefined,{signal:s,timeout:this.timeoutMs});if(Buffer.byteLength(JSON.stringify(r))>2000000)throw new Fault(413,'Connector response exceeds 2 MB');if((r.isError||r.content?.some(c=>c.type==='text'&&/^Error (listing|fetching)/i.test(c.text)))&&r.content?.some(c=>c.type==='text'&&/too many requests|rate limit reached/i.test(c.text)))throw new Fault(429,'The source rate limit was reached; wait before retrying. This is not a connection or consent failure.');if(r.isError||r.content?.some(c=>c.type==='text'&&/^Error (listing|fetching)/i.test(c.text)))throw new Fault(502,'The source rejected this read. Check connection and read scopes.');return r},signal)}
}
function dirnameNode(){return process.execPath.slice(0,process.execPath.lastIndexOf('/'))+':/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin'}
