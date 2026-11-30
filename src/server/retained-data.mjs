import {primarySource} from './primary-source.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {canonical} from '../worker/record-schemas.mjs';
import {Fault} from './data.mjs';
import {captureSnapshot,dataModeInfo,verifyStoredSnapshot,sourceReadContext} from './data-modes.mjs';
import {selectedExperiment} from './experiments.mjs';
import {connectedSourcePolicy} from './source-data-policy.mjs';
const hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
const sourceBinding=a=>hash({source:a.sourceArtefact,epoch:a.sourceEpoch??0,documents:a.documents??[],queries:a.queries??[],connectors:a.mcpSources??[],resources:a.mcpTenants??{}});
// One lifecycle and settings model. Versioned compatibility adapters keep old
// immutable payloads in their existing storage locations; no owner token fallback.
export class RetainedDataService{
 constructor({store,gateway,connectors,uploads}){Object.assign(this,{store,gateway,connectors,uploads})}
 async state(user,id,c){await this.store.authorize(user,id,'view',c);const a=structuredClone(await this.store.artefact(id,c)),native=await this.connectors.data.policy(a,c);return{a,native,version:hash({binding:sourceBinding(a),primary:a.dataVersion??0,native:native.version,uploads:this.uploads?(await this.uploads.state(user,id,c,{metadataOnly:true})).version:null,head:await this.store.head(id,c)})}}
 async info(user,id,{unmanaged=false}={}){
  const {a,version}=await this.state(user,id),primary=await dataModeInfo(this.store,user,id,a),native=await this.connectors.data.info(user,a),scoped=!!primary&&(!!primary.selectedCount||!!primary.queries?.length||!!primary.runtimeQueries?.length||!!primary.snapshot),groups=[];
  if(primary)groups.push({id:'primary',label:'Knowledge source documents and tables',mode:primary.mode,sharing:a.snapshotSharing??(a.snapshot?(a.snapshot.sharing??'shared'):'personal'),eligible:scoped&&!unmanaged,reason:unmanaged?'Ask Pi to connect runtime data before capturing.':!scoped?'Load selected documents, a saved search or a supported table before capture.':null,snapshot:primary.snapshot,queryCount:primary.runtimeQueries?.length??0,selectedCount:primary.selectedCount,scope:primary.scope});
  if(native)groups.push({id:'connectors',label:native.connectors.map(id=>this.connectors.admin.definitions.get(id)?.label??id).join(', '),mode:native.mode,sharing:native.sharing,eligible:native.canSnapshot!==false&&!!(native.queryCount||native.snapshot),reason:native.canSnapshot===false?'Native responses have no approved retained-access verifier. Use a supported data capability.':!native.queryCount&&!native.snapshot?'Load source queries/pages before capture.':null,snapshot:native.snapshot,queryCount:native.queryCount,captureWarning:native.captureWarning});
  const uploads=await this.uploads?.info(user,id);if(uploads)groups.push(uploads);
  if(!groups.length)return null;
  const eligible=groups.filter(g=>g.eligible),modes=new Set(eligible.map(g=>g.mode)),shares=new Set(eligible.map(g=>g.sharing));
  const namedCaptures=primarySource()?.retention?.namedSheetSnapshots&&(a.dataMode!=='snapshot'||a.snapshot?.namedSheetSnapshots);
  return{formatVersion:1,version,mode:modes.size>1?'mixed':eligible[0]?.mode??'live',sharing:shares.size>1?'mixed':eligible[0]?.sharing??'personal',canManage:a.owner===user,canSnapshot:eligible.length>0,groups:a.owner===user?groups:groups.map(({snapshot,queryCount,selectedCount,...g})=>({...g,snapshot:snapshot?{capturedAt:snapshot.capturedAt}:null})),liveOnly:[...(a.exa?.enabled?['Exa web search']:[]),...(a.sourceArtefact==='knowledge'?(namedCaptures?['Calendar']:['Calendar and named sheet datasets']):[]),...(native?.liveOnlyConnectors?.length?native.liveOnlyConnectors.map(id=>id+' native tools'):[])],notice:'Captures include only the declared documents, table scopes or loaded tool queries/pages. Shared readers must pass the source-specific access check with their own account.'};
 }
 async authority(user,a,groups){const contexts=[];if(groups.some(g=>g.id==='primary'))contexts.push(await sourceReadContext(this.gateway.base,user,groups.find(g=>g.id==='primary')?.scope));if(groups.some(g=>g.id==='connectors'))for(const id of (a.mcpSources??[]).filter(id=>this.connectors.providers.get(id)?.snapshotSupport!==false)){const grant=await this.connectors.access(user,id),context=await this.connectors.broker.withToken(user,id,async t=>({generation:t.generation,appVersion:t.appVersion}));contexts.push({id,policy:grant.version,...context})}return hash(contexts)}
 async stamp(user,a,c){const ids=new Set((a.mcpSources??[]).filter(id=>this.connectors.providers.get(id)?.snapshotSupport!==false));if(a.sourceArtefact==='knowledge'&&this.gateway.base.identity?.registry)ids.add(primarySource().connectorId);const state=await this.connectors.admin.state(c),connections=[];for(const id of ids){const t=await this.connectors.broker.read(user,'auth:'+id,c),app=await this.connectors.broker.read('','app:'+id,c);connections.push({id,generation:t?.generation,appVersion:t?.appVersion,currentAppVersion:app?.version,reconnectRequired:t?.reconnectRequired,expires:t?.expires})}return hash({policy:state.version,connections})}
 async updateLegacy(user,id,target,input,signal){
  const state=await this.state(user,id),version=target==='primary'?(state.a.dataVersion??0):state.native.version;
  if(input.expectedVersion!==version)throw new Fault(409,'Data settings changed; reload');
  const sharing=target==='primary'?(state.a.snapshotSharing??state.a.snapshot?.sharing??'shared'):input.sharing;
  await this.update(user,id,{mode:input.mode,sharing,expectedVersion:state.version,...(input.refresh!==undefined?{refresh:input.refresh}:{}),...(target==='primary'&&input.mode==='snapshot'?{refresh:true}:{})},signal,{targets:[target]});
  return target==='primary'?dataModeInfo(this.store,user,id):this.connectors.data.info(user,await this.store.artefact(id));
 }
 async update(user,id,input,signal,{targets}={}){
  if(!input||Object.keys(input).some(k=>!['mode','sharing','expectedVersion','refresh'].includes(k))||!['live','snapshot'].includes(input.mode)||!['personal','shared'].includes(input.sharing)||typeof input.expectedVersion!=='string'||input.refresh!==undefined&&typeof input.refresh!=='boolean')throw new Fault(400,'Choose Live or Snapshot and Private or Shared');
  await this.store.authorize(user,id,'edit');const state=await this.state(user,id),{a}=state;if(a.owner!==user)throw new Fault(403,'Only the Spark owner can change source data settings');if(input.expectedVersion!==state.version)throw new Fault(409,'Data settings changed; reload');if(await this.store.experimentBusy(id))throw new Fault(409,'Wait for the current request to finish');
  const revision=await this.store.revision(await this.store.head(id)),info=await this.info(user,id,{unmanaged:!!revision&&a.sourceArtefact==='knowledge'&&!connectedSourcePolicy(revision.source).ok}),eligible=info?.groups.filter(g=>g.eligible&&(!targets||targets.includes(g.id)))??[];
  if(!eligible.length)throw new Fault(409,'No source capability is ready for capture. Load eligible source data first.');
  const authority=input.mode==='snapshot'?await this.authority(user,a,eligible):null,stamp=await this.stamp(user,a);let selection,native,uploads;const primary=eligible.find(g=>g.id==='primary');
  if(primary){selection={documents:a.documents??[],queries:a.queries??[],dataMode:input.mode,snapshotSharing:input.sharing,expectedVersion:a.dataVersion??0};if(input.mode==='snapshot'){if(a.dataMode==='snapshot'&&a.snapshot&&!input.refresh){const existing=await this.store.dataSnapshot(a.owner,id,a.snapshot.id);if(!existing)throw new Fault(409,'Captured source data is unavailable');selection.snapshot={...structuredClone(existing),id:randomUUID()};delete selection.snapshot.sourceRevision;await verifyStoredSnapshot(this.gateway,user,selection.snapshot);}else selection.snapshot=await captureSnapshot(this.gateway,this.store,user,id,selection,signal);selection.snapshot.sharing=input.sharing;selection.snapshot.retained={formatVersion:1,capability:primarySource().retention.identity.capability,binding:sourceBinding(a),access:'reader-source',coverage:'Declared documents, searches and captured table queries'};}selectedExperiment(a,user,selection)}
  if(eligible.some(g=>g.id==='connectors'))native=await this.connectors.data.prepare(user,id,{mode:input.mode,sharing:input.sharing,expectedVersion:state.native.version,refresh:input.refresh??false},signal);
  if(eligible.some(group=>group.id==='uploads'))uploads=await this.uploads.prepare(user,id,input,signal);
  if(authority!==null&&await this.authority(user,a,eligible)!==authority)throw new Fault(409,'Source permissions or connection changed during capture');if(signal?.aborted)throw new Fault(409,'Capture cancelled; previous data is unchanged');
  // No settings/payload pointer changes until every adapter capture succeeds.
  await this.store.recordTransaction(id,user,async c=>{
   await this.store.authorize(user,id,'edit',c);
   const current=await this.state(user,id,c);if(current.version!==state.version||await this.store.experimentBusy(id,c))throw new Fault(409,'Spark or data settings changed during capture');
   if(await this.stamp(user,current.a,c)!==stamp)throw new Fault(409,'Source permissions or connection changed during capture');if(native)await this.connectors.data.validatePrepared(user,id,native,c);
   if(uploads)await this.uploads.validate(user,id,uploads,c);
   const next=selection?selectedExperiment(current.a,user,selection):current.a;
   if(selection?.snapshot?.sourceRevision!==undefined&&await this.store.head(id,c)!==selection.snapshot.sourceRevision)throw new Fault(409,'Spark source changed during capture');
   if(selection)await this.store.applyDataSelection(user,id,selection,c);
   if(native)await this.connectors.data.writePrepared(user,id,native,c);
   if(uploads)await this.uploads.write(user,id,uploads,c);
   const receipt={formatVersion:1,binding:sourceBinding(next),previousVersion:state.version,at:new Date().toISOString(),mode:input.mode,sharing:input.sharing,adapters:[...(uploads?[{id:'uploaded-files',format:'uploaded-datasets-v1',payloadHash:hash(uploads.inventory.dataPolicy)}]:[]),...(selection?[{id:primarySource().retention.identity.capability,format:primarySource().retention.identity.format,snapshotId:selection.snapshot?.id??null,...(selection.snapshot?{payloadHash:hash(selection.snapshot)}:{})}]:[]),...(native?[{id:'mcp:loaded-queries',format:'mcp-snapshot-v1',snapshotId:native.snapshot?.id??null,...(native.captured?{payloadHash:hash(native.captured)}:{})}]:[])]};
   await this.store.recordWrite('operation',a.owner,'retained-data:'+id,receipt,c);
  });
  this.connectors.data.clear(id);return this.info(user,id);
 }
}
