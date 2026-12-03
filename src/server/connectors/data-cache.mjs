import {createHash,randomUUID} from 'node:crypto';
import {canonical} from '../../worker/record-schemas.mjs';
import {Fault} from '../data.mjs';
const key=q=>createHash('sha256').update(canonical(q)).digest('hex');
const binding=a=>canonical({sources:a.mcpSources??[],tenants:a.mcpTenants??{},epoch:a.sourceEpoch??0});
const legacyBinding=a=>canonical({sources:a.mcpSources??[],tenants:a.mcpTenants??{},epoch:a.sourceEpoch??0,version:a.dataVersion??0});
const matches=(value,a)=>value===binding(a)||value===legacyBinding(a);
const bytes=v=>Buffer.byteLength(JSON.stringify(v));
const defaults=()=>({version:0,mode:'live',sharing:'personal',snapshot:null});
// Source payloads in the live cache are process-local and never shared across users.
export class McpDataCache{
 constructor(registry,{now=Date.now,ttl=60000}={}){this.registry=registry;this.store=registry.store;this.now=now;this.ttl=ttl;this.cache=new Map()}
 async policy(a,c){if(a.releaseId)return a.connectorDataPolicy??defaults();return await this.store.recordRead('operation',a.owner,'mcp-data-policy:'+a.id,c)??defaults()}
 queryVersion(a){return canonical((a.mcpSources??[]).map(id=>[id,this.registry.providers.get(id)?.queryVersion??1]))}
 async plans(a,c){const p=await this.store.recordRead('operation',a.owner,'mcp-query-plans:'+a.id,c);return matches(p?.binding,a)&&p.queryVersion===this.queryVersion(a)?p.queries:[]}
 async info(user,a){if(!a.owner||!a.mcpSources?.length)return null;const p=await this.policy(a),plans=await this.plans(a),tracking=await this.store.recordRead('operation',a.owner,'mcp-query-plans:'+a.id);const liveOnly=(a.mcpSources??[]).filter(id=>this.registry.providers.get(id)?.snapshotSupport===false);return{canSnapshot:(a.mcpSources??[]).some(id=>this.registry.providers.get(id)?.snapshotSupport!==false),liveOnlyConnectors:liveOnly,captureWarning:matches(tracking?.binding,a)&&tracking.queryVersion===this.queryVersion(a)&&tracking.incomplete?'Snapshot query tracking exceeded its metadata budget. Live reads still work. Use Reload live data to reset tracking, then load the intended view before capture.':null,...p,canManage:a.owner===user,queryCount:plans.filter(q=>this.registry.providers.get(q.connector)?.snapshotSupport!==false).length,connectors:a.mcpSources,notice:'Snapshots contain the loaded tool queries/pages, not an automatic export of the whole source. Shared reads require each viewer’s current source rights.'}}
 async remember(user,a,q){if(a.owner!==user||a.releaseId)return;await this.store.recordTransaction(a.id,user,async c=>{await this.store.authorize(user,a.id,'edit',c);const current=await this.store.artefact(a.id,c);if(binding(current)!==binding(a))throw new Fault(409,'Connector bindings changed during the read');const queries=await this.plans(a,c);if(!queries.some(x=>key(x)===key(q))){const next=[...queries,structuredClone(q)],prior=await this.store.recordRead('operation',a.owner,'mcp-query-plans:'+a.id,c),overflow=bytes(next)>2*1024*1024;await this.store.recordWrite('operation',a.owner,'mcp-query-plans:'+a.id,{binding:binding(a),queryVersion:this.queryVersion(a),queries:overflow?queries:next,incomplete:matches(prior?.binding,a)&&prior.queryVersion===this.queryVersion(a)&&!!prior?.incomplete||overflow},c)}})}
 async live(user,a,q,signal,{fresh=false}={}){
  if(q.dataset==='typed')return (await this.registry.fetchTypedQuery(user,a,q,signal)).result;
  const auth=await this.registry.broker.withToken(user,q.connector,async t=>({generation:t.generation,appVersion:t.appVersion}));
  const grant=await this.registry.access(user,q.connector,q.tool);
  const k=key({policy:grant.version,schema:grant.tool.schemaHash,user,spark:a.id,release:a.releaseId??null,binding:binding(a),query:q,...auth}),hit=this.cache.get(k);
  if(!fresh&&hit&&hit.expires>this.now()){await this.registry.verify(user,a.id,hit.manifest,{live:true});return structuredClone({...hit.result,provenance:{...hit.result.provenance,cache:'hit'}})}
  const result=await this.registry.fetchQuery(user,a,q,{signal}),manifest={connector:q.connector,query:q,schemaHash:grant.tool.schemaHash,provenance:result.provenance};
  while(this.cache.size&&(this.cache.size>=128||[...this.cache.values()].reduce((n,x)=>n+bytes(x.result),0)+bytes(result)>16*1024*1024))this.cache.delete(this.cache.keys().next().value);this.cache.set(k,{spark:a.id,expires:this.now()+this.ttl,result:structuredClone(result),manifest});return result;
 }
 async query(user,a,q,{signal,readScope,fresh=false}={}){
  this.registry.validateQuery(a,q);await this.store.authorize(user,a.id);
  const p=await this.policy(a);
  if(p.mode==='snapshot'&&this.registry.providers.get(q.connector)?.snapshotSupport!==false){
   if(p.sharing!=='shared'&&a.owner!==user)throw new Fault(403,'This connector snapshot is private to its owner. Ask the owner to enable snapshot sharing.');
   const normalized=this.registry.providers.get(q.connector)?.normalizeQuery?.(q)??q;
   const s=p.snapshot&&await this.store.recordRead('operation',a.owner,'mcp-snapshot:'+a.id+':'+p.snapshot.id),entry=s?.entries?.find(e=>key(e.query)===key(q))??s?.entries?.find(e=>key(e.query)===key(normalized));
   if(!s||!matches(s.binding,a))throw new Fault(409,'Connector snapshot no longer matches this Spark’s sources; switch to Live and recapture');
   if(!entry)throw new Fault(409,'This query/page is not in the snapshot. Switch to Live, load the required data and recapture.');
   const tool=await this.registry.access(user,q.connector,q.tool);if(!this.registry.schemaCompatible(q.connector,q.tool,entry.schemaHash,tool.tool.schemaHash))throw new Fault(409,'Source tool schema changed; recapture the snapshot');
   const proof=await this.registry.verify(user,a.id,{...entry.manifest,captureId:s.id},{snapshot:true,readScope});
   if((await this.policy(a)).version!==p.version)throw new Fault(409,'Snapshot settings changed during the read; reload');
   return structuredClone({...entry.result,provenance:{...entry.result.provenance,dataMode:'snapshot',capturedAt:s.capturedAt,sourceAccessCheckedAt:proof?.checkedAt??new Date(this.now()).toISOString(),sharing:p.sharing,coverage:q.dataset==='typed'?entry.result.provenance.coverage:'Captured tool response; only the explicitly loaded query/page is included.'}});
  }
  q=this.registry.providers.get(q.connector)?.normalizeQuery?.(q)??q;
  const result=await this.live(user,a,q,signal,{fresh});if((await this.policy(a)).version!==p.version)throw new Fault(409,'Connector data mode changed during the read; reload');await this.remember(user,a,q);return result;
 }
 verificationKey(entry){const p=this.registry.providers.get(entry.manifest.connector);return p?.snapshotAccessScope==='organisation-tool'?canonical({connector:entry.manifest.connector,tool:entry.query.tool,organisation:entry.manifest.provenance.organisation,schema:entry.schemaHash}):key(entry.query)}
 async verifyEntries(user,id,entries){const checked=new Set();for(const e of entries){const k=this.verificationKey(e);if(!checked.has(k)){await this.registry.verify(user,id,e.manifest,{snapshot:true});checked.add(k)}}}
 async replacePlans(user,id,queries,expectedVersion){
  await this.store.authorize(user,id,'edit');const a=await this.store.artefact(id);if(a.owner!==user)throw new Fault(403,'Only the Spark owner can replace the capture scope');
  if(!Array.isArray(queries)||!queries.length||bytes(queries)>2*1024*1024)throw new Fault(400,'Provide a bounded nonempty capture scope');
  const normalized=queries.map(q=>{this.registry.validateQuery(a,q);return this.registry.providers.get(q.connector)?.normalizeQuery?.(q)??q}),unique=[...new Map(normalized.map(q=>[key(q),q])).values()];
  await this.store.recordTransaction(id,user,async c=>{await this.store.authorize(user,id,'edit',c);if(binding(await this.store.artefact(id,c))!==binding(a)||(await this.policy(a,c)).version!==expectedVersion)throw new Fault(409,'Source settings changed while preparing capture');await this.store.recordWrite('operation',a.owner,'mcp-query-plans:'+id,{binding:binding(a),queryVersion:this.queryVersion(a),queries:unique,incomplete:false},c)});
 }
 async prepare(user,id,{mode,sharing,expectedVersion,refresh=false,preferLoaded=false},signal){
  await this.store.authorize(user,id,'edit');const a=await this.store.artefact(id);if(a.owner!==user)throw new Fault(403,'Only the Spark owner can configure connector snapshots');
  if(mode==='snapshot'&&(a.mcpSources??[]).every(id=>this.registry.providers.get(id)?.snapshotSupport===false))throw new Fault(409,'A selected native connector is live-only; its data capability must define snapshot access verification first');
  if(!['live','snapshot'].includes(mode)||!['personal','shared'].includes(sharing)||!Number.isSafeInteger(expectedVersion)||typeof refresh!=='boolean'||typeof preferLoaded!=='boolean')throw new Fault(400,'Choose Live or Snapshot and Personal or Shared');
  if(await this.store.experimentBusy(id))throw new Fault(409,'Wait for the current request to finish');
  const old=await this.policy(a);if(old.version!==expectedVersion)throw new Fault(409,'Connector data settings changed; reload');
  let snapshot=old.snapshot,captured;
  if(mode==='snapshot'&&(refresh||old.mode!=='snapshot'||!snapshot)){
   const plans=(await this.plans(a)).filter(q=>this.registry.providers.get(q.connector)?.snapshotSupport!==false),tracking=await this.store.recordRead('operation',a.owner,'mcp-query-plans:'+id);if(matches(tracking?.binding,a)&&tracking.queryVersion===this.queryVersion(a)&&tracking.incomplete)throw new Fault(413,'Snapshot query tracking is incomplete; use Reload live data, load the intended view and capture again. Live source reads remain available.');if(!plans.length)throw new Fault(409,'Load connector data once before capturing a snapshot');
   captured={id:randomUUID(),binding:binding(a),capturedAt:new Date(this.now()).toISOString(),entries:[]};const checked=new Set(),deadline=this.now()+120000;
   for(const query of plans){if(signal?.aborted||this.now()>deadline)throw new Fault(409,'Snapshot capture cancelled or timed out; previous data is unchanged');const typed=query.dataset==='typed'?await this.registry.fetchTypedQuery(user,a,query,signal):null,result=typed?.result??await this.live(user,a,query,signal,{fresh:refresh&&!preferLoaded}),tool=await this.registry.access(user,query.connector,query.tool),manifest={connector:query.connector,query,schemaHash:tool.tool.schemaHash,provenance:result.provenance,...(typed?{dependencies:typed.dependencies}:{})};const entry={query,result,manifest,schemaHash:tool.tool.schemaHash},proof=this.verificationKey(entry);if(!checked.has(proof)){await this.registry.verify(user,id,manifest,{snapshot:true});checked.add(proof)}captured.entries.push(entry);if(bytes(captured)>16*1024*1024)throw new Fault(413,'Connector snapshot exceeds 16 MB; narrow the view')}
   captured.capturedAt=new Date(this.now()).toISOString();snapshot={id:captured.id,capturedAt:captured.capturedAt,queryCount:captured.entries.length,responseBlocks:captured.entries.reduce((n,e)=>n+e.result.rows.length,0)};
  }
  if(mode==='snapshot'&&!captured){const prior=await this.store.recordRead('operation',a.owner,'mcp-snapshot:'+id+':'+snapshot.id);if(prior&&matches(prior.binding,a)&&prior.binding!==binding(a)){await this.verifyEntries(user,id,prior.entries);captured={...prior,id:randomUUID(),binding:binding(a)};snapshot={...snapshot,id:captured.id}}}
  if(mode==='snapshot'&&sharing==='shared'){
   const retained=captured??await this.store.recordRead('operation',a.owner,'mcp-snapshot:'+id+':'+snapshot.id);
   if(!retained||!matches(retained.binding,a))throw new Fault(409,'Sources changed; recapture before sharing');
   await this.verifyEntries(user,id,retained.entries);
  }
  return {a,old,snapshot,captured,mode,sharing,expectedVersion,refresh};
 }
 async validatePrepared(user,id,p,c){await this.store.authorize(user,id,'edit',c);const current=await this.store.artefact(id,c);if(current.owner!==user||binding(current)!==binding(p.a)||(await this.policy(p.a,c)).version!==p.expectedVersion)throw new Fault(409,'Connector data settings changed during capture')}
 async writePrepared(user,id,p,c){const {a,old,snapshot,captured,mode,sharing,refresh}=p;if(captured)await this.store.recordWrite('operation',a.owner,'mcp-snapshot:'+id+':'+captured.id,captured,c);await this.store.recordWrite('operation',a.owner,'mcp-data-policy:'+id,{version:old.version+1,mode,sharing,snapshot},c);if(mode==='live'&&refresh)await this.store.recordWrite('operation',a.owner,'mcp-query-plans:'+id,{binding:binding(a),queryVersion:this.queryVersion(a),queries:[],incomplete:false},c)}
 clear(id){for(const[k,v]of this.cache)if(v.spark===id)this.cache.delete(k)}
 async update(user,id,settings,signal){const p=await this.prepare(user,id,settings,signal);await this.store.recordTransaction(id,user,async c=>{await this.validatePrepared(user,id,p,c);await this.writePrepared(user,id,p,c)});if(p.mode==='live')this.clear(id);return this.info(user,p.a)}
}
