import {primarySource} from './primary-source.mjs';
import {rememberRuntimeQuery} from './runtime-query-plans.mjs';
import {exaSettings,sourceDescription} from './source-settings.mjs';
import {validateSnapshot,snapshotPage,tableSnapshotPage} from './data-modes.mjs';
import {validateQueries} from './knowledge-query-contract.mjs';
import {DataGateway,Fault} from './data.mjs';

export const MAX_SPARKS_PER_OWNER = 500;

export const EXPERIMENT_SOURCES = [
  {id:'dashboard',example:true,label:'Company financials',description:'Synthetic annual and quarterly company accounts.'},
  {id:'timeline',example:true,label:'Project correspondence',description:'Synthetic emails, Slack messages and documents.'},
  {id:'technology',example:true,label:'Technology financials',description:'Synthetic company accounts within the technology scope.'},
  {id:'none',label:'No data',description:'Build from your brief or pasted content without connecting a data source. Forms, calculations and saved Spark records still work.'},
  {id:'knowledge',label:'CC Brain',description:'Pi can search the documents and messages your CC Brain account can access. Describe what you need in chat; no documents are pre-selected.'},
];
export function runtimeSearch(search){
 if(!search||typeof search!=='object'||Array.isArray(search)||Object.keys(search).some(k=>!['query','sources','retrieval'].includes(k))||typeof search.query!=='string'||!search.query.trim()||search.query.length>300||!Array.isArray(search.sources)||search.sources.length<1||search.sources.length>5||new Set(search.sources).size!==search.sources.length||search.sources.some(s=>typeof s!=='string'||!s))throw new Fault(400,'Enter a search of 1–300 characters and 1–5 distinct source systems');
 if(search.retrieval!==undefined&&!['ranked','collection'].includes(search.retrieval))throw new Fault(400,'Choose ranked or collection retrieval');const terms=[...new Map(search.query.split(',').map(t=>t.trim()).filter(Boolean).map(t=>[t.toLowerCase(),t])).values()];if(!terms.length||terms.length>5)throw new Fault(400,'Enter 1–5 comma-separated search aliases');return validateQueries(terms.flatMap(query=>search.sources.map(source=>({query,source}))),25);
}
export function creationInput(input) {
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['title','sourceArtefact','requestId','documents','exa','mcpSources','mcpTenants','kind'].includes(k)))throw new Fault(400,'Invalid Spark');
  if(input.kind!==undefined&&!['web','dashboard','presentation','workbook'].includes(input.kind))throw new Fault(400,'Choose Web app, Dashboard, Presentation or Spreadsheet');
  const {title,sourceArtefact,requestId}=input;if(input.mcpSources!==undefined&&(!Array.isArray(input.mcpSources)||input.mcpSources.length>10||input.mcpSources.some(id=>typeof id!=='string'||!/^[-a-z0-9]{1,60}$/.test(id))||new Set(input.mcpSources).size!==input.mcpSources.length))throw new Fault(400,'Invalid connector selection');if(input.mcpTenants!==undefined&&(!input.mcpTenants||typeof input.mcpTenants!=='object'||Array.isArray(input.mcpTenants)||Object.entries(input.mcpTenants).some(([id,tenant])=>!input.mcpSources?.includes(id)||typeof tenant!=='string'||!/^[-a-zA-Z0-9]{1,100}$/.test(tenant))))throw new Fault(400,'Invalid connector organisation binding');
  if(typeof title!=='string'||!title.trim()||title.trim().length>100||/[\u0000-\u001f\u007f]/.test(title))throw new Fault(400,'Enter a Spark name of 1–100 characters');
  if(!EXPERIMENT_SOURCES.some(s=>s.id===sourceArtefact))throw new Fault(400,'Choose an available data collection');
  if(typeof requestId!=='string'||!/^[a-zA-Z0-9-]{8,100}$/.test(requestId))throw new Fault(400,'Invalid creation request');
  if(input.documents!==undefined&&(sourceArtefact!=='knowledge'||!Array.isArray(input.documents)||input.documents.length>20||input.documents.some(d=>!d||typeof d!=='object'||Object.keys(d).some(k=>!['id','source'].includes(k))||typeof d.id!=='string'||!d.id||d.id.length>1000||!['google_drive','gmail','slack','granola','calendar','airtable'].includes(d.source))))throw new Fault(400,'Invalid document binding');
  return {title:title.trim(),sourceArtefact,requestId,...(['dashboard','presentation','workbook'].includes(input.kind)?{kind:input.kind}:{}),...(input.mcpSources?.length?{mcpSources:input.mcpSources,mcpTenants:input.mcpTenants??{}}:{}),...(input.documents?{documents:input.documents}:{}),...(input.exa!==undefined?{exa:exaSettings(input.exa)}:{})};
}
export async function availableSources(store,user,{connected=false}={}) {
  const result=[];
  for(const source of [...EXPERIMENT_SOURCES.filter(s=>s.id!=='none'),...EXPERIMENT_SOURCES.filter(s=>s.id==='none')]){if(source.id==='knowledge'&&!connected)continue;try{await store.authorize(user,source.id);result.push(source)}catch(e){if(e.status!==403)throw e}}
  return result;
}
// Resolve the collection separately from the experiment. Source permissions are
// checked on every operation, and continuation tokens cannot cross experiments.
export class ExperimentGateway {
  constructor(base,store,secret,{exa}={}){this.exa=exa;this.base=base;this.store=store;this.baseSigner=new DataGateway(secret);}
  async resolve(user,id){await this.store.authorize(user,id);return (await this.store.artefact(id))?.sourceArtefact??id;}
  async inspectDataset(user,id,input,signal){const source=await this.resolve(user,id);if(source!=='knowledge'||!this.base.inspectDataset)throw new Fault(403,'Named datasets require a connected CC Brain Spark');const base=this.base;
    // An empty optional selector means list. Preserve all other fields for adapter validation.
    const selector=input?.name===''?Object.fromEntries(Object.entries(input).filter(([key])=>key!=='name')):input;
    let result;
    try{result=await base.inspectDataset(user,selector,signal)}catch(error){
      if(selector?.name&&[400,404].includes(error.status))throw new Fault(error.status,'Dataset name unavailable. Call inspect_datasets with {} to list accessible datasets, then use the exact returned ID. If the catalog has no match, ask the user to identify the source.');
      throw error;
    }
    await this.resolve(user,id);if(base!==this.base)throw new Fault(409,'Source routing changed; retry');return result}
  async baseSchema(user,id,documents,queries){const source=await this.resolve(user,id),schema=source==='none'?{datasets:[],defaultDataset:null,noData:true,notice:'No connected data source. Build from the user brief and frontend input; managed saved records remain available. Do not query fixture data or search external sources.'}:await this.base.schema(user,source);const a=(await this.store.artefact(id))??{},docs=documents??a.documents;return {...schema,artefact:{id,title:a.title},...(source==='knowledge'?{runtimeSearch:{available:!schema.sourceUnavailable&&!!a.sourceArtefact&&a.dataMode!=='snapshot',contract:'query({dataset:ccbrain,search:{query,sources},limit,cursor})',selection:'Caller-scoped runtime searches do not change the saved document selection'},sourceDiscovery:{available:!schema.sourceUnavailable&&!!a.sourceArtefact,dataMode:a.dataMode??'live',queries:queries??a.queries??[],selectedCount:(docs??this.base.identity?.config?.documents??[]).length,dataVersion:a.dataVersion??0,documents:docs??this.base.identity?.config?.documents??[],guidance:(queries??a.queries)?.length?'Runtime queries rerun these saved searches and include newly matching documents.':docs?.length===0?'No documents selected. Runtime search and named datasets need no selected documents. For a saved live search use search_sources then set_live_query; select_sources only for a fixed document scope.':'Selected documents define a fixed scope; runtime search can query other permitted matches without changing it. Inspect only a small sample when building a live page.'}}:{})};}
  async schema(user,id,documents,queries){
    const schema=await this.baseSchema(user,id,documents,queries),a=await this.store.artefact(id);
    const uploaded=await this.files?.list(user,id).catch(error=>{if(![400,403].includes(error.status))throw error;return null});
    const uploadedFiles=(uploaded?.files??[]).map(({id,name,format,sections})=>({id,name,format,sections}));
    const recipes=uploaded&&(a?.releaseId?a.uploadedDatasets:uploaded.datasets);
    const uploadedDatasets=this.files?(await this.files.catalogue(user,id,a?.releaseId?a.uploadedDatasets:undefined)).map(dataset=>({
     id:dataset.id,name:dataset.name,mode:dataset.mode,columns:recipes?.find(item=>item.name===dataset.name)?.spec.columns,
     schema:dataset.schema,version:dataset.version,query:{dataset:'uploaded-file',name:dataset.name,offset:0,limit:100,
      ...(dataset.origin==='chart'?{shape:'series'}:{})}})):[];
    const settings=exaSettings(a?.exa),webStatus=this.exa?await this.exa.status(user):{configured:false},mcpConnectors=this.connectors?await this.connectors.discover(user,a):[];return {...schema,uploadedFiles,...(uploadedDatasets?.length?{noData:false,uploadedDatasets}:{}),
     ...(uploadedFiles.length?{noData:false,notice:'Uploaded files are available in this Spark. Use read_artefact_files to inspect their worksheets/pages and find candidate data. For CSV/XLS/XLSX use suggest_file_dataset, then configure_file_dataset to save the reviewed recipe. For PDF tables use select_pdf_table. An upload is raw source material, not a saved dataset; extract only when requested.'}:{}),mcpConnectors,...(mcpConnectors.length?{noData:false,notice:'Additional MCP sources are available through their approved tool contracts.'}:{}),...(settings.enabled&&webStatus.available!==false?{noData:false,notice:schema.noData?'Exa web search is available. No primary data source is connected.':schema.notice,datasets:[...schema.datasets,{id:'exa',label:'Exa web search',searchTypes:settings.searchTypes,query:{dataset:'exa',query:'public web search terms',limit:10},fields:['id','source','url','title','publishedDate','author','highlights','text','rank'],usage:'research-evidence',datasetObservations:false,paging:'Ranked results, limit 1–100, no cursor or exhaustive enumeration',guidance:'Omit type to follow the Spark’s configured default mode. Only pin an explicit type when the user needs it. Queries go to Exa. Use public search terms, not private document bodies or credentials. Excerpts support discovery and cited qualitative research, never dataset observations, calculations or charted figures. Import originals and save extracted datasets for data.'}]}:{}),dataSources:sourceDescription(a??{id}),webSearch:{...settings,...webStatus}}}
  async query(...args){const base=this.base,result=await this.queryInner(...args);if(base!==this.base)throw new Fault(409,'Source routing changed during the read; retry');return result}
  async queryInner(user,id,input={},documents,queries,{live=false,signal,readOnly=false,register=true,sourceScope,connectorReadScope}={}){
    const source=await this.resolve(user,id),a=structuredClone(await this.store.artefact(id));
    if(input?.dataset==='uploaded-file'){
      if(!this.files)throw new Fault(503,'Uploaded datasets unavailable');
      return this.files.query(user,id,input,a?.releaseId?(a.uploadedDatasets??[]):undefined);
    }
    if(input?.dataset==='mcp'){if(!this.connectors)throw new Fault(503,'MCP connectors unavailable');return this.connectors.query(user,a,input,{signal,readScope:connectorReadScope})}if(input?.dataset==='exa'){if(!this.exa)throw new Fault(503,'Exa is not configured');const result=await this.exa.search(user,a,input,{signal,readOnly});await this.resolve(user,id);if(((await this.store.artefact(id)).dataVersion??0)!==(a.dataVersion??0))throw new Fault(409,'Data sources changed during web search; retry with current settings');return result}if(source==='none')throw new Fault(400,'This Spark has no connected data source. Use user-entered content or managed saved records.');let runtimeQueries,submittedSearch;
    if(input&&Object.hasOwn(input,'search')){if(source!=='knowledge'||!a.sourceArtefact)throw new Fault(400,'Runtime search requires a CC Brain Spark');if(a.dataMode==='snapshot')throw new Fault(409,'Switch this Spark to Live before searching other correspondence');runtimeQueries=runtimeSearch(input.search);submittedSearch={query:input.search.query.trim(),sources:input.search.sources,terms:[...new Set(runtimeQueries.map(q=>q.query))],operator:'any',retrieval:input.search.retrieval??'ranked'};const {search,...rest}=input;input={...rest,retrieval:submittedSearch.retrieval};}
    const named=input?.dataset==='ccbrain-dataset'&&primarySource()?.retention?.namedSheetSnapshots===true;
    if(!live&&input?.dataset==='ccbrain-dataset'&&a.dataMode==='snapshot'&&a.snapshot?.namedSheetSnapshots){
      if(!named)throw new Fault(409,'This snapshot requires a source integration with named sheet support');
      return tableSnapshotPage(this,this.store,user,id,input,a,{readScope:connectorReadScope});
    }
    if(!live&&input?.dataset==='ccbrain-table'&&a.dataMode==='snapshot')return tableSnapshotPage(this,this.store,user,id,input,a,{readScope:connectorReadScope});
    if(!live&&a.dataMode==='snapshot'&&!['ccbrain-calendar','ccbrain-dataset'].includes(input?.dataset))return snapshotPage(this,this.store,user,id,input,a);let query=input;
    if(source!==id&&input?.cursor){const c=this.baseSigner.decode(input.cursor);if(c.user!==user||c.artefact!==id||typeof c.cursor!=='string')throw new Fault(403,'Continuation belongs to another Spark');query={...input,cursor:c.cursor};}
    const result=await this.base.query(user,source,query,runtimeQueries?[]:documents??a.documents,runtimeQueries??queries??a.queries,{sourceScope});await this.resolve(user,id);if(['ccbrain-table','ccbrain-calendar','ccbrain-dataset'].includes(input?.dataset)&&((await this.store.artefact(id)).dataVersion??0)!==(a.dataVersion??0))throw new Fault(409,'Data sources changed during the source listing; reload');
    if(runtimeQueries)result.provenance={...result.provenance,scope:'Runtime search supplied in this artefact',search:submittedSearch,selectionChanged:false};
    if((input?.dataset==='ccbrain-table'||named&&a.dataMode!=='snapshot')&&register&&!readOnly)await rememberRuntimeQuery(this.store,user,a,input);
    if(source!==id&&result.nextCursor)return {...result,nextCursor:this.baseSigner.encode({user,artefact:id,cursor:result.nextCursor,expires:Date.now()+60000})};
    return result;
  }
  async get(user,id,...args){const source=await this.resolve(user,id);if(source==='none')throw new Fault(400,'This Spark has no connected data source');const base=this.base,result=await base.get(user,source,...args);await this.resolve(user,id);if(base!==this.base)throw new Fault(409,'Source routing changed; retry');return result;}
}

// A redundant mode request must not create a pending empty source selection:
// named datasets and caller-scoped live queries need no saved documents.
export function pendingDataMode(a,selection,mode,expectedVersion){
 if(mode===(selection?.dataMode??a.dataMode??'live'))return selection;
 return {...(selection??{documents:a.documents??[],queries:a.queries??[],expectedVersion}),dataMode:mode};
}

export function selectedExperiment(a,user,selection){
 if(!a||a.owner!==user||a.sourceArtefact!=='knowledge')throw new Fault(403,'Only the owner can select data for a CC Brain Spark');
 if(!selection||!Number.isInteger(selection.expectedVersion)||(a.dataVersion??0)!==selection.expectedVersion)throw new Fault(409,'The selected information changed; discover it again before selecting');
 const documents=selection.documents??a.documents??[],queries=selection.queries??a.queries??[];
 creationInput({title:a.title,sourceArtefact:'knowledge',requestId:'selection-validation',documents});validateQueries(queries);
 if(!documents.length&&!queries.length&&!selection.snapshot?.querySnapshots?.length&&!a.snapshot?.queryPlans?.length)throw new Fault(400,'Select documents or a live query');
 const dataMode=selection.dataMode??a.dataMode??'live';if(!['live','snapshot'].includes(dataMode))throw new Fault(400,'Choose Live or Snapshot');
 if(selection.snapshot)validateSnapshot(selection.snapshot);
 if(dataMode==='snapshot'&&!selection.snapshot)throw new Fault(409,'Capture the snapshot before applying this change');
 if(selection.snapshotSharing!==undefined&&!['personal','shared'].includes(selection.snapshotSharing))throw new Fault(400,'Choose Private or Shared snapshot access');
 return {...a,documents,queries,dataMode,...(selection.snapshotSharing?{snapshotSharing:selection.snapshotSharing}:{}),...(selection.snapshot?{snapshot:{id:selection.snapshot.id,...(selection.snapshot.namedSheetSnapshots?{namedSheetSnapshots:true}:{}),capturedAt:selection.snapshot.capturedAt,...(selection.snapshot.sharing?{sharing:selection.snapshot.sharing}:{}),rowCount:selection.snapshot.rows.length+(selection.snapshot.querySnapshots??[]).reduce((n,q)=>n+q.rows.length,0),...(selection.snapshot.querySnapshots?{queryPlans:selection.snapshot.querySnapshots.map(q=>q.query)}:{})}}:{}),dataVersion:(a.dataVersion??0)+1};
}
