import {webResearchPage} from './connectors/exa.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {Fault} from './data.mjs';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Native files contain captured values. Research bodies remain in trusted object storage;
// neither source credentials nor live data clients are installed in the file worker.
export class PresentationDataAccess{
 constructor({store,gateway,objects,now=Date.now}){Object.assign(this,{store,gateway,objects,now});this.proofs=new Map()}
 async put(value){const bytes=Buffer.from(JSON.stringify(value));if(bytes.length>16*1024*1024)throw new Fault(413,'Presentation research exceeds 16 MB; use a narrower scope');return this.objects.put(bytes,'application/json')}
 async read(ref){return JSON.parse((await this.objects.get(ref)).toString())}
 async merge(a,b){if(!a)return b;if(!b||a.manifest.sha256===b.manifest.sha256)return a;if(a.owner!==b.owner)throw new Fault(403,'Private presentation research belongs to another user');const old=await this.read(a.manifest),next=await this.read(b.manifest),entries=[...new Map([...old.entries,...next.entries].map(e=>[hash(e),e])).values()];return {...b,manifest:await this.put({version:1,entries}),sourceCount:entries.length}}
 async verify(user,id,research){await this.store.authorize(user,id);if(research.owner!==user)throw new Fault(403,'Connected native files are private to their creator; native publishing is not enabled.');
  const a=await this.store.artefact(id),bundle=await this.read(research.manifest);if(bundle.version!==1||!Array.isArray(bundle.entries)||bundle.entries.length>1000)throw new Fault(409,'Invalid presentation source manifest');let signature='';
  for(const entry of bundle.entries){if(entry.kind==='brain'){await this.store.authorize(user,'knowledge');await this.gateway.base.identity?.token(user)}if(entry.kind==='mcp'){const grant=await this.gateway.connectors.access(user,entry.manifest.connector,entry.manifest.query.tool);const status=await this.gateway.connectors.broker.status(user,entry.manifest.connector);if(!status.connected)throw new Fault(403,'Reconnect this presentation’s source in Connections');signature+=grant.version+':'+entry.manifest.connector;}}
  const key=hash({user,id,manifest:research.manifest.sha256,version:a.dataVersion??0,signature}),hit=this.proofs.get(key);if(hit>this.now())return;
  const documents=new Map(),tables=new Map(),datasets=new Set(),metadata=new Set(),mcp=new Map();
  for(const entry of bundle.entries){
   if(entry.kind==='brain'){
    if(entry.query?.dataset==='ccbrain-metadata'){for(const name of entry.datasetNames??[])metadata.add(name);if(!entry.datasetNames?.length)metadata.add('')}
    else if(entry.query?.dataset==='ccbrain-dataset')datasets.add(entry.query.name);
    else if(entry.query?.dataset==='ccbrain-table'){const q={dataset:'ccbrain-table',base:entry.query.base,table:entry.query.table},k=hash(q),group=tables.get(k)??{query:q,documents:new Map()};for(const d of entry.documents)group.documents.set(d.id,d);tables.set(k,group)}
    else for(const d of entry.documents)documents.set(d.source+':'+d.id,d);
   }else if(entry.kind==='mcp')mcp.set(this.gateway.connectors.data.verificationKey({manifest:entry.manifest,query:entry.manifest.query}),entry.manifest);
   else if(entry.kind==='fixture'){await this.store.authorize(user,entry.source);for(const row of entry.rows)await this.gateway.base.get(user,entry.source,row,entry.query?.dataset)}
   else if(entry.kind==='upload')await this.gateway.files.verify(user,id,entry.file.id,entry.file.sha256);
   else if(entry.kind!=='web')throw new Fault(409,'Unsupported presentation source receipt');
  }
  if(documents.size)await this.gateway.base.verifyDocuments(user,'knowledge',[...documents.values()],{signal:AbortSignal.timeout(60000)});
  for(const {query,documents:docs}of tables.values())await this.gateway.base.verifyTableDocuments(user,query,[...docs.values()],{signal:AbortSignal.timeout(60000)});
  for(const name of metadata)await this.gateway.inspectDataset(user,id,name?{name}:{},AbortSignal.timeout(60000));
  for(const name of datasets)await this.gateway.query(user,id,{dataset:'ccbrain-dataset',name,limit:1},undefined,undefined,{live:true,register:false,readOnly:true,signal:AbortSignal.timeout(60000)});
  for(const manifest of mcp.values())await this.gateway.connectors.verify(user,id,manifest,{snapshot:true,readScope:'native:'+randomUUID()});
  await this.store.authorize(user,id);while(this.proofs.size>128)this.proofs.delete(this.proofs.keys().next().value);this.proofs.set(key,this.now()+30000);
 }
}
export class PresentationResearch{
 constructor(access,turn,{onCapture=async()=>{}}={}){this.access=access;this.store=access.store;this.turn=turn;this.onCapture=onCapture;this.id=turn.checkpoint?.presentationSources??randomUUID();this.entries=null}
 async load(){if(this.entries)return;const saved=await this.store.recordRead('operation',this.turn.user,'presentation-research:'+this.id);if(saved&&(saved.artefact!==this.turn.artefact||saved.user!==this.turn.user))throw new Fault(403,'Presentation research belongs to another scope');this.entries=saved?.entries??[]}
 async capture(query,result,{search=false}={}){if(query.dataset==='typed')throw new Fault(409,'Presentation research does not yet capture typed source access dependencies');if(query.dataset==='exa')result=webResearchPage(result);await this.load();const a=await this.store.artefact(this.turn.artefact),rows=result.rows??[];let entry;
  if(query.dataset==='mcp'){const grant=await this.access.gateway.connectors.access(this.turn.user,query.connector,query.tool);entry={kind:'mcp',manifest:{connector:query.connector,query,schemaHash:grant.tool.schemaHash,provenance:result.provenance}}}
  else if(query.dataset==='exa')entry={kind:'web',query};
  else if(query.dataset==='uploaded-file')entry={kind:'upload',file:result.provenance.file,query};
  else if(a.sourceArtefact==='knowledge'){entry={kind:'brain',query,documents:[...new Map(rows.filter(r=>(r.documentId||search&&r.id)&&r.source).map(r=>{const d={id:r.documentId??r.id,source:r.source};return[d.source+':'+d.id,d]})).values()]}}
  else entry={kind:'fixture',source:a.sourceArtefact,query,rows:rows.map(r=>r.id)};
  if(query.dataset==='ccbrain-metadata'){
   const names=query.name?[query.name]:(result.datasets??[]).map(d=>d.dataset_id??d.id??d.name);
   if(names.some(name=>typeof name!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,159}$/.test(name)))throw new Fault(502,'The dataset catalog did not provide verifiable dataset identifiers');entry.datasetNames=[...new Set(names)];
  }
  const next={...entry,capturedAt:new Date().toISOString(),response:await this.access.put(result),complete:result.complete??false};if(!this.entries.some(e=>hash(e)===hash(next)))this.entries.push(next);if(this.entries.length>1000)throw new Fault(413,'Presentation research contains too many distinct reads; narrow the requested scope');
  await this.store.recordTransaction(this.turn.artefact,this.turn.user,async c=>{await this.store.authorize(this.turn.user,this.turn.artefact,'edit',c);await this.store.recordWrite('operation',this.turn.user,'presentation-research:'+this.id,{version:1,user:this.turn.user,artefact:this.turn.artefact,entries:this.entries},c)});await this.onCapture(this.id);return result;
 }
 async inspect({offset=0,limit=8,read,rowOffset=0,rowLimit=10}={}){
  await this.store.authorize(this.turn.user,this.turn.artefact,'edit');await this.load();if(!Number.isSafeInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>20||!Number.isInteger(rowOffset)||rowOffset<0||!Number.isInteger(rowLimit)||rowLimit<1||rowLimit>100)throw new Fault(400,'Choose bounded research and row pages');
  if(read===undefined)return {capturedReads:this.entries.length,reads:this.entries.slice(offset,offset+limit).map((e,i)=>({index:offset+i,source:e.kind,dataset:e.query?.dataset??e.manifest?.query.dataset,connector:e.manifest?.connector,label:String(e.query?.name??e.query?.query??e.query?.search?.query??e.manifest?.query.tool??e.query?.dataset??'Source read').slice(0,200),capturedAt:e.capturedAt,complete:e.complete,bytes:e.response.bytes})),nextOffset:offset+limit<this.entries.length?offset+limit:null,guidance:'Read an index with rowOffset/rowLimit to reuse captured evidence. This does not issue another source search. Upstream paging and completeness remain separate.'};
  if(!Number.isSafeInteger(read)||read<0||read>=this.entries.length)throw new Fault(404,'Captured research read unavailable');await this.access.verify(this.turn.user,this.turn.artefact,await this.lineage());const saved=await this.access.read(this.entries[read].response),result=this.entries[read].kind==='web'?webResearchPage(saved):saved,{rows=[],nextCursor,...metadata}=result,out={...metadata,rows:rows.slice(rowOffset,rowOffset+rowLimit),captureIndex:read,rowOffset,nextRowOffset:rowOffset+rowLimit<rows.length?rowOffset+rowLimit:null,capturedRowCount:rows.length,sourceComplete:metadata.complete??false,complete:rowOffset===0&&rowOffset+rowLimit>=rows.length&&metadata.complete===true,capturedAt:this.entries[read].capturedAt,upstreamHasMore:!!nextCursor||metadata.nextOffset!=null||metadata.nextRow!=null||metadata.nextCharacterOffset!=null,captured:true,nextCursor:null};if(Buffer.byteLength(JSON.stringify(out))>256*1024)throw new Fault(413,'Captured research page is too large; choose fewer rows');return out;
 }
 async lineage(){await this.load();if(!this.entries.length)return null;return {owner:this.turn.user,mode:'captured',capturedAt:new Date().toISOString(),sourceCount:this.entries.length,manifest:await this.access.put({version:1,entries:this.entries})}}
}
