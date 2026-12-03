import {typedContext,typedPage} from './typed-http.mjs';
import {createHash} from 'node:crypto';
import {UPLOAD_MAX} from '../artefact-files.mjs';
import {remoteCatalog,inventoryKey} from './remote-catalog.mjs';
import {McpDataCache} from './data-cache.mjs';
import {Fault} from '../data.mjs';
import {canonical} from '../../worker/record-schemas.mjs';
// Treat metadata as reported facts, never as permission or a replacement resource identity.
export function decodeFileResource(result,uri){
 if(!Array.isArray(result?.contents)||result.contents.length!==1)throw new Fault(415,'Source must return one file resource');
 const content=result.contents[0];if(!content||content.uri!==uri)throw new Fault(502,'Source returned a different file resource');
 const blob=typeof content.blob==='string',text=typeof content.text==='string';
 if(blob===text)throw new Fault(415,'Source must return either binary bytes or UTF-8 text');
 const mimeType=content.mimeType??(text?'text/plain':'');
 if(typeof mimeType!=='string'||mimeType.length>200||/[\x00-\x1f\x7f]/.test(mimeType))throw new Fault(502,'Source returned an invalid file MIME type');
 if(text&&!/^text\//i.test(mimeType))throw new Fault(415,'Text resources must declare a text MIME type');
 if(blob&&(content.blob.length>Math.ceil(UPLOAD_MAX/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(content.blob)))throw new Fault(413,'Source returned an invalid or oversized binary file');
 const bytes=blob?Buffer.from(content.blob,'base64'):Buffer.from(content.text,'utf8');
 if(text&&bytes.toString('utf8')!==content.text)throw new Fault(502,'Source text is not valid Unicode');
 if(bytes.length>UPLOAD_MAX||blob&&bytes.toString('base64')!==content.blob)throw new Fault(413,'Source file exceeds 32 MiB or has invalid encoding');
 const meta=content._meta??{};
 if(typeof meta!=='object'||Array.isArray(meta))throw new Fault(502,'Source returned invalid file metadata');
 for(const [key,limit] of [['filename',200],['source',128],['doc_id',2000]])if(meta[key]!==undefined&&(typeof meta[key]!=='string'||!meta[key].trim()||meta[key].length>limit||/[\x00-\x1f\x7f]/.test(meta[key])))throw new Fault(502,'Source returned invalid '+key+' metadata');
 if(meta.size!==undefined){if(!Number.isSafeInteger(meta.size)||meta.size<0)throw new Fault(502,'Source returned an invalid file size');if(meta.size>UPLOAD_MAX)throw new Fault(413,'Source file exceeds 32 MiB');if(meta.size!==bytes.length)throw new Fault(502,'Source file size does not match the downloaded bytes')}
 const sha256=createHash('sha256').update(bytes).digest('hex');
 if(meta.sha256!==undefined&&(typeof meta.sha256!=='string'||!/^[a-f0-9]{64}$/i.test(meta.sha256)||meta.sha256.toLowerCase()!==sha256))throw new Fault(502,'Source checksum does not match the downloaded bytes');
 return {bytes,mimeType:mimeType.split(';')[0].trim().toLowerCase(),name:meta.filename,resource:{...(meta.filename?{filename:meta.filename}:{}),size:bytes.length,sha256,checksumVerified:meta.sha256!==undefined,...(meta.source?{source:meta.source}:{}),...(meta.doc_id?{documentId:meta.doc_id}:{}),representation:text?'text':'blob'}};
}
export class ConnectorRegistry{
 constructor({admin,broker,runner,providers,store,services=new Map()}){Object.assign(this,{admin,broker,runner,providers,store,services});this.data=new McpDataCache(this)}
 async verifyFileResourceAccess(user,id,connector,uri,receipt){
  await this.store.authorize(user,id);const artefact=await this.store.artefact(id),provider=this.providers.get(connector),policy=provider?.fileResources;
  if(!artefact.mcpSources?.includes(connector)||typeof policy?.accepts!=='function'||!policy.accepts(uri))throw new Fault(403,'Imported file source is no longer enabled');
  const grant=await this.access(user,connector,policy.accessTool);
  if(!receipt||grant.version!==receipt.policyVersion||artefact.mcpTenants?.[connector]!==receipt.tenantId||(await this.broker.application(connector)).version!==receipt.appVersion||(await this.broker.read(user,'auth:'+connector))?.generation!==receipt.generation)throw new Fault(403,'Source access changed during this operation');
 }
 async readFileResource(user,id,connector,uri,{signal}={}){
  await this.store.authorize(user,id);const artefact=await this.store.artefact(id),provider=this.providers.get(connector),policy=provider?.fileResources;
  if(!artefact.mcpSources?.includes(connector)||typeof policy?.accepts!=='function'||typeof uri!=='string'||uri.length>2000||/[\x00-\x20]/.test(uri)||!policy.accepts(uri))throw new Fault(403,'Choose an approved file resource from a source bound to this Spark');
  const grant=await this.access(user,connector,policy.accessTool),tenantId=artefact.mcpTenants?.[connector];
  if(provider.resourceSelection!=='none'&&(!tenantId||!grant.tenantIds.includes(tenantId)))throw new Fault(403,'Choose an approved source organisation');
  return this.broker.withToken(user,connector,async token=>{
   const result=await this.runner.readResource(provider,provider.credentials(token.accessToken,tenantId,{user,generation:token.generation}),uri,signal);
   const current=await this.access(user,connector,policy.accessTool),now=await this.store.artefact(id);await this.store.authorize(user,id);
   if(current.version!==grant.version||!now.mcpSources?.includes(connector)||now.mcpTenants?.[connector]!==tenantId||(await this.broker.application(connector)).version!==token.appVersion||(await this.broker.read(user,'auth:'+connector))?.generation!==token.generation)throw new Fault(403,'Source access changed during download');
   return {...decodeFileResource(result,uri),access:{policyVersion:grant.version,tenantId,generation:token.generation,appVersion:token.appVersion}};
  });
 }
 async reloadInventories(){for(const [id,p]of this.providers){if(p.transport!=='http')continue;const saved=await this.store.recordRead('operation','',inventoryKey(id));if(saved)this.admin.definitions.set(id,remoteCatalog(p,saved.tools))}}
 async reviewInventory(user,id){await this.admin.require(user);const p=this.providers.get(id);if(p?.transport!=='http'||!Array.isArray(p.readTools))throw new Fault(400,'This source has no reviewable remote inventory');const tools=await this.broker.withToken(user,id,async t=>this.runner.inventory(p,p.credentials(t.accessToken,null,{user,generation:t.generation})));const catalog=remoteCatalog(p,tools);await this.store.recordTransaction('platform-admin','platform-admin',async c=>{await this.admin.require(user,c);await this.store.recordWrite('operation','',inventoryKey(id),{tools:catalog.tools.map(t=>({name:t.name,inputSchema:t.inputSchema})),observedAt:new Date().toISOString()},c)});this.admin.definitions.set(id,catalog);await this.admin.recordAudit(user,id,'review-tool-inventory');return {tools:catalog.tools.length,reviewRequired:true}}
 async access(user,id,tool){if(!this.admin.isMember(await this.store.principal(user)))throw new Fault(403,'Workspace access is no longer available');const s=await this.admin.state(),d=this.admin.definitions.get(id),policy=s.connectors[id];if(!d||!policy?.enabled||!policy.users.includes(user)||policy.reviewHash!==this.admin.definitionHash(d))throw new Fault(403,'This connector is not enabled for your account');if(tool&&(!policy.tools.includes(tool)||!d.tools.some(t=>t.name===tool&&t.effect==='read')))throw new Fault(403,'This read tool is not approved for your account');return{version:s.version,tenantIds:policy.tenantIds??[],tool:tool?d.tools.find(t=>t.name===tool):undefined}}
 async list(user){const rows=[];for(const[id,d]of this.admin.definitions){try{await this.access(user,id);rows.push({id,label:d.label,...await (this.services.get(id)?.status(user)??this.broker.status(user,id))})}catch(e){if(e.status!==403)throw e}}return rows}
 async withTypedAccess(user,a,id,operation,signal,read){
  const provider=this.providers.get(id);
  if(provider?.transport!=='typed-http'||!a.mcpSources?.includes(id))throw new Fault(403,'Typed source is not enabled for this Spark');
  await this.store.authorize(user,a.id);
  const grant=await this.access(user,id,operation);
  return this.broker.withToken(user,id,async token=>{
   const context=typedContext(provider,token,this.broker.fetcher,signal,operation);
   const result=await read(provider,context,grant);
   const current=await this.store.artefact(a.id),fresh=await this.access(user,id,operation);
   await this.store.authorize(user,a.id);
   if(context.signal.aborted||fresh.version!==grant.version||fresh.tool.schemaHash!==grant.tool.schemaHash||!current.mcpSources?.includes(id)||(current.sourceEpoch??0)!==(a.sourceEpoch??0)||(await this.broker.application(id)).version!==token.appVersion||(await this.broker.read(user,'auth:'+id))?.generation!==token.generation)throw new Fault(409,'Typed source access changed or the request expired');
   return result;
  });
 }
 async discoverTyped(user,a,id,tools,connected){
  const capabilities=[],signal=AbortSignal.timeout(45000);
  for(const tool of tools){
   const capability={operation:tool.name,inputSchema:tool.inputSchema,rowSchema:this.providers.get(id).operations.get(tool.name).rowSchema};
   if(connected){
    const resources=await this.withTypedAccess(user,a,id,tool.name,signal,(provider,context)=>provider.dataBinding.discover(context));
    if(!Array.isArray(resources)||resources.length>250||Buffer.byteLength(JSON.stringify(resources))>256000||resources.some(r=>!r||typeof r.id!=='string'||!r.id||typeof r.label!=='string'||!r.label))throw new Fault(502,'Typed source returned invalid discovery metadata');
    capability.resources=resources;
   }
   capabilities.push(capability);
  }
  return capabilities;
 }
 async discover(user,a){const out=[];for(const id of a.mcpSources??[]){try{const p=await this.access(user,id),d=this.admin.definitions.get(id),c=await this.broker.status(user,id);out.push({id,label:d.label,...(this.providers.get(id)?.fileResources?{fileImports:this.providers.get(id).fileResources.description}:{}),connected:c.connected,organisationId:a.mcpTenants?.[id]??null,tools:d.tools.filter(t=>this.admin.definitions.get(id)&&t.effect==='read').filter(t=>!!t),query:{dataset:'mcp',connector:id,tool:'an approved tool name',arguments:{}},paging:'Tool-specific page arguments; results are MCP text blocks, not universal database rows',liveOnly:this.providers.get(id)?.snapshotSupport===false,dataPolicy:await this.data.info(user,a)});const policy=(await this.admin.state()).connectors[id],entry=out.at(-1);entry.tools=entry.tools.filter(t=>policy.tools.includes(t.name));if(this.providers.get(id)?.transport==='typed-http'){entry.query={dataset:'typed',connector:id,tool:'an approved operation',arguments:{}};entry.paging='Pass nextCursor in the operation arguments using its declared schema';entry.capabilities=await this.discoverTyped(user,a,id,entry.tools,c.connected)}}catch(e){if(e.status!==403)throw e;if(out.at(-1)?.id===id)out.pop()}}return out}
 async validateBindings(user,ids,bindings={},prior={}){for(const id of ids??[]){if(this.services.has(id))throw new Fault(400,'Configure web search through the Spark Exa settings, not native MCP queries');const p=await this.access(user,id),tenantId=bindings[id];if(this.providers.get(id)?.resourceSelection==='none'){const status=await this.broker.status(user,id);if(!status.connected)throw new Fault(409,'Connect this source in Connections first');continue}if(!tenantId||!p.tenantIds.includes(tenantId))throw new Fault(403,'Select an approved organisation for each connector');if(prior[id]===tenantId)continue;const status=await this.broker.status(user,id);if(!status.connected||status.tenant?.id!==tenantId)throw new Fault(409,'Connect and select this organisation in Connections before binding the Spark')}}
 schemaCompatible(connector,tool,stored,current){return stored===current||!!this.providers.get(connector)?.compatibleSnapshotSchemas?.[tool]?.includes(stored)}
 async verify(user,a,manifest,{snapshot=false,readScope,live=false}={}){
  await this.store.authorize(user,a);const value=await this.store.artefact(a),id=manifest.connector;
  if(!value.mcpSources?.includes(id))throw new Fault(403,'This source is no longer enabled for the Spark');
  if(manifest.query.dataset==='typed'){
   if(!snapshot&&!live)throw new Fault(409,'Typed results require managed snapshot verification before reuse');
   return this.withTypedAccess(user,value,id,manifest.query.tool,undefined,async(provider,context,grant)=>{
    if(manifest.schemaHash!==grant.tool.schemaHash||manifest.provenance?.adapterVersion!==provider.version)throw new Fault(409,'Typed source schema changed; recapture the snapshot');
    if(snapshot&&(!manifest.dependencies?.length||!provider.snapshotSupport||await provider.dataBinding.verifyRetainedAccess(context,structuredClone(manifest.dependencies))!==true))throw new Fault(403,'Current access to the captured source data could not be verified');
    return {checkedAt:new Date().toISOString(),proofReused:false};
   });
  }
  const policy=await this.access(user,id,manifest.query.tool),tenantId=manifest.provenance?.organisation?.id;if(this.providers.get(id)?.resourceSelection==='none'){if(snapshot||!live)throw new Fault(409,'Retained native tool results require an access verifier; use the source data capability binding');return this.broker.withToken(user,id,async t=>{const fresh=await this.access(user,id,manifest.query.tool),current=await this.store.artefact(a),auth=await this.broker.read(user,'auth:'+id);await this.store.authorize(user,a);if(fresh.version!==policy.version||!current.mcpSources?.includes(id)||auth?.generation!==t.generation||(await this.broker.application(id)).version!==t.appVersion)throw new Fault(403,'Source settings changed during the cache check');return {checkedAt:new Date().toISOString(),proofReused:false}})};
  if(manifest.schemaHash&&!this.schemaCompatible(id,manifest.query.tool,manifest.schemaHash,policy.tool.schemaHash))throw new Fault(409,'Source tool schema changed; reload or recapture');
  return this.broker.withToken(user,id,async(t,p)=>{
   if(!tenantId||value.mcpTenants?.[id]!==tenantId||!policy.tenantIds.includes(tenantId))throw new Fault(403,'The retained source organisation is no longer authorised');
   // The scope comes only from a resolved server-side frame binding. A new load
   // gets a new binding; administrative/token changes also fence every page.
   const proofKey=snapshot&&readScope&&p.snapshotAccessScope==='organisation-tool'?canonical({user,readScope,artefact:a,id,tool:manifest.query.tool,tenantId,policy:policy.version,generation:t.generation,appVersion:t.appVersion,capture:manifest.captureId??null,schema:manifest.schemaHash??null,epoch:value.sourceEpoch??0,version:value.dataVersion??0,release:value.releaseId??null}):null;
   this.snapshotProofs??=new Map();const now=(this.proofNow??Date.now)(),prior=proofKey&&this.snapshotProofs.get(proofKey),reuse=prior&&prior.expires>now;
   if(!reuse){
    if(!(await p.tenants(t.accessToken,this.broker.fetcher)).some(x=>x.id===tenantId))throw new Fault(403,'The retained source organisation is no longer authorised');
    if(snapshot){if(!p.verifySnapshotAccess)throw new Fault(409,'This connector cannot verify snapshot source rights yet');await p.verifySnapshotAccess(t.accessToken,tenantId,manifest.query.tool,this.broker.fetcher)}
   }
   const fresh=await this.access(user,id,manifest.query.tool);await this.store.authorize(user,a);const current=await this.store.artefact(a);
   if(fresh.version!==policy.version||!fresh.tenantIds.includes(tenantId)||(await this.broker.application(id)).version!==t.appVersion||(await this.broker.read(user,'auth:'+id))?.generation!==t.generation||!current.mcpSources?.includes(id)||current.mcpTenants?.[id]!==tenantId)throw new Fault(403,'Source access changed during the retained result check');
   const checkedAt=reuse?prior.checkedAt:new Date(now).toISOString();
   if(proofKey&&!reuse){if(this.snapshotProofs.size>=512)this.snapshotProofs.delete(this.snapshotProofs.keys().next().value);this.snapshotProofs.set(proofKey,{expires:now+60000,checkedAt})}
   return{checkedAt,proofReused:!!reuse};
  });
 }
 async query(user,a,q,options={}){return this.data.query(user,a,q,options)}
 validateQuery(a,q){if(!q||typeof q!=='object'||Array.isArray(q)||!['mcp','typed'].includes(q.dataset)||Object.keys(q).some(k=>!['dataset','connector','tool','arguments'].includes(k))||typeof q.connector!=='string'||typeof q.tool!=='string'||!q.arguments||typeof q.arguments!=='object'||Array.isArray(q.arguments))throw new Fault(400,'MCP queries accept dataset, connector, tool and arguments only. Put tool-specific pagination inside arguments, for example arguments:{page:1}.');if(this.services.has(q.connector))throw new Fault(400,'Use dataset exa for the web-search capability');if(!a.mcpSources?.includes(q.connector))throw new Fault(403,'Enable this connector in the Spark data settings first');let nodes=0;function bounded(v,depth=0){if(++nodes>2000||depth>8||typeof v==='string'&&v.length>10000||Array.isArray(v)&&v.length>100)throw new Fault(413,'Connector arguments exceed the read limit');if(v&&typeof v==='object')for(const[k,x]of Object.entries(v)){if(['__proto__','constructor','prototype'].includes(k))throw new Fault(400,'Invalid connector argument');bounded(x,depth+1)}}bounded(q.arguments);const provider=this.providers.get(q.connector);if((q.dataset==='typed')!==(provider?.transport==='typed-http'))throw new Fault(400,'Use the query dataset declared by this connector');if(q.dataset==='typed'&&!provider.operations.get(q.tool)?.input(q.arguments))throw new Fault(400,'Arguments do not match the typed operation schema');provider?.validateArguments?.(q.arguments);if(canonical(q.arguments).length>30000)throw new Fault(413,'Connector arguments exceed the read limit');}
 async fetchTypedQuery(user,a,q,signal){
  this.validateQuery(a,q);
  return this.withTypedAccess(user,a,q.connector,q.tool,signal,async(provider,context)=>typedPage(provider,q,await provider.dataBinding.read(context,structuredClone(q.arguments))));
 }
 async fetchQuery(user,a,q,{signal}={}){await this.store.authorize(user,a.id);this.validateQuery(a,q);const p=await this.access(user,q.connector,q.tool);const {token,provider}=await this.broker.withToken(user,q.connector,async(token,provider)=>({token,provider}));const tenantId=a.mcpTenants?.[q.connector];if(provider.resourceSelection!=='none'&&(!tenantId||!p.tenantIds.includes(tenantId)))throw new Fault(403,'Choose an approved source organisation');if((await this.access(user,q.connector,q.tool)).version!==p.version||!(await this.store.artefact(a.id)).mcpSources?.includes(q.connector))throw new Fault(409,'Connector access changed before dispatch');const generation=token.generation,r=await this.runner.call(provider,provider.credentials(token.accessToken,tenantId,{user,generation:token.generation}),q.tool,q.arguments,p.tool.schemaHash,signal);if(r.isError){const detail=(r.content??[]).filter(c=>c.type==='text').map(c=>c.text).join(' ');throw new Fault(/403|denied|not authorized/i.test(detail)?403:/401|expired/i.test(detail)?401:503,'Source rejected the read; check its connection and read permissions')}const current=await this.access(user,q.connector,q.tool);await this.store.authorize(user,a.id);if(!(await this.store.artefact(a.id)).mcpSources?.includes(q.connector)||provider.resourceSelection!=='none'&&(await this.store.artefact(a.id)).mcpTenants?.[q.connector]!==tenantId)throw new Fault(409,'Spark data sources changed during the read');if((await this.broker.application(q.connector)).version!==token.appVersion||current.version!==p.version||(await this.broker.read(user,'auth:'+q.connector))?.generation!==generation)throw new Fault(409,'Connector access changed during the read; retry with current settings');const rows=(r.content??[]).filter(c=>c.type==='text').map((c,i)=>({id:'mcp-'+i,source:q.connector,text:c.text}));return{rows,totalRows:null,nextCursor:null,complete:false,provenance:{connector:q.connector,tool:q.tool,...(tenantId?{organisation:{id:tenantId}}:{}),observedAt:new Date().toISOString(),dataMode:'live',...(r.structuredContent?.pagination?{pagination:r.structuredContent.pagination}:{}),coverage:'One approved read-tool response. Tool-specific paging; no exhaustive history claim.'}}}
}
