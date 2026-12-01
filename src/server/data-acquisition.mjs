import {createHash,randomUUID} from 'node:crypto';
import {Fault} from './data.mjs';
import {requestsStructuredOutput,needsAssembledComparison,comparisonIntent,fallbackGaps,recoveryRoute,sourceChoice,acquisitionActions,coverageStatus} from './acquisition-workflow.mjs';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const key=id=>'data-acquisition:'+id;
const text=(value,max)=>typeof value==='string'&&!!value.trim()&&value.length<=max;
const name=value=>typeof value==='string'&&/^[a-z][a-z0-9_]{0,59}$/.test(value)&&!['id','source','__proto__','constructor','prototype'].includes(value);
const empty=()=>({version:0,receipts:[],plan:null,proposals:[]});
const publicState=state=>({...state,receipts:state.receipts.map(({excerpts,...receipt})=>({...receipt,excerptCount:excerpts.length})),proposals:state.proposals.filter(proposal=>proposal.status==='pending')});
const numericMatches=quote=>[...quote.matchAll(/\(?[€£$]?\s*[-+−]?\d[\d,]*(?:\.\d+)?\)?/g)].map(match=>{const raw=match[0].replace(/[€£$\s,]/g,'').replace('−','-');return {index:match.index,text:match[0],value:/^\(.*\)$/.test(raw)?-Number(raw.slice(1,-1)):Number(raw.replace(/[()]/g,''))}});
const numericTokens=quote=>numericMatches(quote).map(match=>match.value);



function canonicalQuote(value){let out='',map=[];for(let i=0;i<value.length;i++){const char=value[i];if(/[\s|$€£`*]/.test(char)){if(out&&!out.endsWith(' ')){out+=' ';map.push(i)}}else{out+=char.toLowerCase();map.push(i)}}if(out.endsWith(' ')){out=out.slice(0,-1);map.pop()}return {out,map}}
function locateQuote(excerpts,quote){const normalized=canonicalQuote(quote).out;if(!normalized)return null;for(const excerpt of excerpts){const exact=excerpt.indexOf(quote);if(exact>=0)return {excerpt,quote};const source=canonicalQuote(excerpt),index=source.out.indexOf(normalized);if(index>=0)return {excerpt,quote:excerpt.slice(source.map[index],source.map[index+normalized.length-1]+1)}}return null}
function validateUnits(fields){for(const field of fields){const measurement=field.measurement;if(!measurement)continue;if(measurement.currency&&measurement.sourceUnit?.trim().toUpperCase()===measurement.currency&&measurement.scale!==1)throw new Fault(400,field.title+' declares unscaled '+measurement.currency+' as its source unit. Use scale 1 or specify the actual scaled source unit.');
 const unit=/^(?:[A-Z]{3}|[$€£])?\s*(?:in\s+)?(thousand|million|billion)s?$/i.exec(measurement.sourceUnit??'');if(unit&&measurement.scale!=={thousand:1000,million:1000000,billion:1000000000}[unit[1].toLowerCase()])throw new Fault(400,field.title+': source units '+measurement.sourceUnit+' require scale '+({thousand:1000,million:1000000,billion:1000000000}[unit[1].toLowerCase()])+' for a raw reported value. Revise the plan before proposing or approving.')}}

function readingEvidence(receipt,field,cell,{allowLabel=false}={}){
 const identity=field.type==='text'&&[receipt.title,receipt.url].some(value=>value?.toLowerCase().includes(cell.value?.toLowerCase()));
 let excerpt,quote,kind='excerpt';
 if(cell.quote!==undefined){
  if(!text(cell.quote,2000))throw new Fault(400,field.title+': quote must be a short exact substring, or omit it for trusted evidence location.');
  const located=locateQuote(receipt.excerpts,cell.quote);excerpt=located?.excerpt;quote=located?.quote??cell.quote;
  if(!excerpt&&identity&&receipt.title?.includes(cell.quote)){excerpt=receipt.title;kind='source-identity'}
  if(!excerpt&&field.type==='text'&&allowLabel){excerpt=receipt.excerpts[0];quote=receipt.title||excerpt.slice(0,200);kind='proposed-label'}
  if(!excerpt)throw new Fault(400,field.title+': quote was not found verbatim. Omit quote to let the server locate the reported value; never reconstruct table markup.');
 }else if(field.type==='number'){
  for(const candidate of receipt.excerpts){
   const match=numericMatches(candidate).find(match=>match.value===cell.value);
   if(match){excerpt=candidate;quote=candidate.slice(Math.max(0,match.index-100),Math.min(candidate.length,match.index+match.text.length+100));break}
  }
 }else{
  excerpt=receipt.excerpts.find(value=>value.toLowerCase().includes(cell.value.toLowerCase()));
  if(excerpt){const index=excerpt.toLowerCase().indexOf(cell.value.toLowerCase());quote=excerpt.slice(Math.max(0,index-80),Math.min(excerpt.length,index+cell.value.length+80))}
  else if(identity){excerpt=receipt.title||receipt.url;quote=excerpt;kind='source-identity'}
  else if(allowLabel){excerpt=receipt.excerpts[0];quote=receipt.title||excerpt?.slice(0,200);kind='proposed-label'}
 }
 if(!excerpt||field.type==='number'&&!numericTokens(quote).includes(cell.value)||field.type==='text'&&kind!=='proposed-label'&&![quote,receipt.title,receipt.url].some(source=>source?.toLowerCase().includes(cell.value.toLowerCase())))
  throw new Fault(400,field.title+': the reported value does not occur in this retained evidence. Use the raw source-scale value and declare units/scale in the plan.');
 return {quote,excerpt,kind};
}

// Approval is deliberately absent from PI's tool interface. A proposal is not data.
export class DataAcquisition{
 constructor({store,files,readerVersion=(process.env.DOCUMENT_WORKER_IMAGE??'local')+':pdf-selection-v2'}){Object.assign(this,{store,files,readerVersion})}
 async state(user,id,c){await this.store.authorize(user,id,'view',c);return await this.store.recordRead('operation',user,key(id),c)??empty()}
 async inspect(user,id){return publicState(await this.state(user,id))}
 async verifyDataset(user,id,name){
  const inventory=await this.files.list(user,id),dataset=inventory.datasets.find(item=>item.name===name&&!item.flagged);
  if(!dataset)throw new Fault(404,'Saved dataset unavailable');
  const page=await this.files.query(user,id,{dataset:'uploaded-file',name,limit:3});
  if(!page.rows.length)throw new Fault(422,'Saved dataset '+name+' has no queryable rows. Return to extraction.');
  const verified={name,version:dataset.version,origin:dataset.kind==='provisional'?'approved-search':dataset.fileId?'original-file':dataset.kind??'managed',fileId:dataset.fileId,totalRows:page.totalRows,checkedAt:new Date().toISOString()};
  await this.store.recordTransaction(id,user,async c=>{await this.store.authorize(user,id,'edit',c);const state=await this.state(user,id,c);await this.store.recordWrite('operation',user,key(id),{...state,verifiedDatasets:[...(state.verifiedDatasets??[]).filter(item=>item.name!==name),verified].slice(-20)},c)});
  return {...verified,columns:page.provenance.columns,provenance:page.provenance,rows:page.rows};
 }
 async bind(user,id,input,{approvedRowIds,allowMissing=false}={}){
  const state=await this.state(user,id),plan=state.plan;
  const req=plan?.requirements?.find(r=>r.id===input.requirementId);
  if(!req||input.expectedVersion!==state.version)throw new Fault(409,'Inspect current requirements and version before binding.');
  const columns=input.columns,match=input.match??{};
  if(req.shortlist&&!approvedRowIds){
   const outstanding=sourceChoice(req,state.originals);
   if(outstanding)throw new Fault(422,'Before binding this source: '+outstanding.guidance+' '+JSON.stringify(outstanding.arguments));
  }
  if(!Array.isArray(columns)||!columns.length||columns.length>256||columns.some(key=>!text(key,120))||
   !match||typeof match!=='object'||Array.isArray(match)||Object.keys(match).length>8||
   Object.values(match).some(v=>!['number','string','boolean'].includes(typeof v)))throw new Fault(400,'Supply saved column keys and optional exact row matches.');
  const verification=await this.verifyDataset(user,id,input.dataset);
  const inventory=await this.files.list(user,id),definition=inventory.datasets.find(d=>d.name===input.dataset);
  // A combined dataset can contain cells from several files. Its file list alone
  // cannot prove that a particular value came from one of those originals.
  const fromOriginal=!!definition?.fileId&&state.originals?.some(o=>o.fileId===definition.fileId&&(req.urls.includes(o.url)||req.recovery?.leads.some(l=>!l.dismissed&&l.url===o.url)));
  const combined=definition?.kind==='combined'&&!definition.comparison;
  const scope=new Set([...(req.fileIds??[]),...(state.originals??[]).filter(o=>req.urls.includes(o.url)||req.recovery?.leads?.some(l=>!l.dismissed&&l.url===o.url)).map(o=>o.fileId).filter(Boolean)]);
  const rejectedFiles=new Set(req.shortlist?.filter(c=>c.assessment?.fit==='unsuitable').map(c=>c.assessment.fileId));
  if(!approvedRowIds&&rejectedFiles.has(definition?.fileId))throw new Fault(422,'This original was assessed as unsuitable. Inspect an alternative.');
  for(const fileId of rejectedFiles)scope.delete(fileId);
  const fields=combined&&!plan.fields.length?definition.spec.columns.filter(c=>c.type==='number'&&!definition.spec.keyFields.includes(c.key)):plan.fields;
  if(!scope.size&&combined)throw new Fault(422,'The requirement '+req.id+' has no attached source. Use acquire_data plan with expectedVersion '+state.version+', keep the existing IDs and labels, and add the source URLs or fileIds for this item. Then retry bind.');
  if(combined&&!fields.some(f=>f.type==='number'))throw new Fault(422,'Declare the numeric measures for this comparison before binding.');
  const required=new Map((fields??[]).map(field=>[field.key,field.type]));
  const evidenceColumns=new Set([...columns,...Object.keys(match)]);
  const missing=[...required.keys()].filter(key=>!evidenceColumns.has(key));
  if(missing.length){
   const saved=definition?.spec?.columns??[],savedKeys=saved.map(column=>column.key);
   const unselected=missing.filter(key=>savedKeys.includes(key)),absent=missing.filter(key=>!savedKeys.includes(key));
   const select=unselected.length?' Include these existing keys in bind.columns: '+unselected.join(', ')+'.':'';
   const repair=absent.length?' The dataset has '+savedKeys.join(', ')+'. If a saved column represents the same measure and unit, amend the plan to that exact key while preserving its requirement, or re-save the same verified extraction with the planned key. Otherwise locate the missing measure in the original. Use a pivot only if the measures actually appear as row labels.':'';
   throw new Fault(422,'The saved dataset must supply the planned fields: '+missing.join(', ')+'.'+select+repair);
  }
  const gaps=new Map();
  let offset=0;
  const pending=new Set([...columns,...required.keys()]),witnesses=new Map(),remainingRows=new Set(approvedRowIds);
  do{
   const page=await this.files.query(user,id,{dataset:'uploaded-file',name:input.dataset,offset,limit:100},undefined,undefined,combined);
   if(page.provenance.type==='uploaded-file'&&page.provenance.recipeVersion!==verification.version)throw new Fault(409,'Dataset changed during coverage verification.');
   for(const [index,row] of page.rows.entries()){
    if(approvedRowIds){
     if(!remainingRows.has(row.id))continue;
     if(!columns.every(key=>row[key]!=null&&req.urls.includes(row.source?.evidence?.[key]?.url)))throw new Fault(409,'Approved source rows changed before coverage verification.');
     remainingRows.delete(row.id);
    }
    if(!Object.entries(match).every(([k,v])=>Object.hasOwn(row,k)&&row[k]===v))continue;
    if(combined&&!row.sourceFileIds.some(file=>scope.has(file)))continue;
    if(combined&&row.unresolvedFields?.some(key=>required.has(key)))throw new Fault(422,'Resolve conflicting comparison readings in the dataset reviewer before binding.');
    const absent=combined&&allowMissing?fields.filter(f=>f.type==='number'&&Object.hasOwn(row,f.key)&&row[f.key]===null):[];
    if(combined&&absent.length&&!fields.some(f=>f.type==='number'&&Number.isFinite(row[f.key])))throw new Fault(422,'This comparison row contains no verified measure.');
    for(const field of absent)gaps.set(field.key,(gaps.get(field.key)??0)+1);
    const invalid=(fields??[]).find(({key,type,measurement})=>!validField(key,type,measurement));
    function validField(key,type,measurement){
     if(absent.some(f=>f.key===key))return true;
     if(!Object.hasOwn(row,key)||typeof row[key]!== (type==='number'?'number':'string')||row[key]==='')return false;
     if(combined){
      const evidence=row.cellEvidence?.[key];
      if(!scope.has(evidence?.fileId)||!evidence.field&&!(type==='text'&&definition.spec.keyFields.includes(key)))return false;
     }
     if(!measurement)return true;
     const units=row.cellEvidence?.[key]?.measurement??page.provenance.columns?.find(c=>c.key===key)?.measurement??(key==='value'?row.measurement:null);
     if(units)return units.unit===measurement.unit&&(!measurement.currency||units.currency===measurement.currency);
     // In a long-format dataset the unit belongs to each observation. Only
     // associate it implicitly when this binding has one numeric measure.
     return measurement.unit==='currency'&&measurement.scale===1&&!!measurement.currency&&
      fields.filter(f=>f.type==='number').length===1&&['unit','currency'].some(column=>
       evidenceColumns.has(column)&&Object.hasOwn(row,column)&&row[column]===measurement.currency);
    }
    if(invalid&&combined){
     const identity=JSON.stringify(Object.fromEntries(definition.spec.keyFields.map(k=>[k,row[k]])));
     const evidence=row.cellEvidence?.[invalid.key];
     const detail=row[invalid.key]==null?'missing or unresolved':!scope.has(evidence?.fileId)?'belongs to a different source':
      invalid.measurement?'expected '+JSON.stringify(invalid.measurement)+'; source measurement is '+JSON.stringify(evidence?.measurement??null):'check the source column and type';
     throw new Fault(422,'Incomplete comparison row '+identity+', field '+invalid.key+': '+detail+'. Correct the original extraction and recompose.');
    }
    if(invalid)continue;
    const unscoped=!req.urls.length&&!req.fileIds?.length;
    for(const key of pending){
     const excerpt=definition?.kind==='provisional'&&req.urls.includes(row.source?.evidence?.[key]?.url);
     if(combined&&!scope.has(row.cellEvidence?.[key]?.fileId))continue;
     if(!combined&&!unscoped&&!fromOriginal&&!excerpt&&!req.fileIds?.includes(definition?.fileId))continue;
     if(!Object.hasOwn(row,key)||!['number','string','boolean'].includes(typeof row[key])||row[key]==='')continue;
     pending.delete(key);witnesses.set(key,row.id??(offset+index));
    }
   }
   if(!combined&&!pending.size&&!remainingRows.size||page.nextOffset==null)break;
   if(page.nextOffset<=offset||page.nextOffset>=10000)throw new Fault(413,'Coverage lookup reached its scan limit. Narrow the source dataset.');
   offset=page.nextOffset;
  }while(true);
  if(remainingRows.size)throw new Fault(409,'Some approved rows are unavailable in this saved revision.');
  for(const key of gaps.keys())pending.delete(key);
  if(pending.size)throw new Fault(422,'No row from the specified source matches these fields and values: '+[...pending].join(', ')+'. Check row filters, field types, units and currency in the dataset preview.');
  return this.store.recordTransaction(id,user,async c=>{
   await this.store.authorize(user,id,'edit',c);const current=await this.state(user,id,c);
   if(current.version!==state.version)throw new Fault(409,'Acquisition changed. Inspect before retrying.');
   const snapshot=await this.files.state(user,id,'view',c,{metadataOnly:true});
   const active=snapshot.dataPolicy?.mode==='snapshot'?snapshot.dataPolicy.datasets:snapshot.datasets;
   if(!active.some(d=>d.name===input.dataset&&d.version===verification.version&&!d.flagged))throw new Fault(409,'The checked dataset revision is no longer available. Inspect it before binding.');
   const binding={dataset:input.dataset,version:verification.version,columns,match,...(gaps.size?{missingValues:Object.fromEntries(gaps)}:{}),fieldTypes:Object.fromEntries(required),...(approvedRowIds?{rowIds:approvedRowIds}:{}),witnesses:Object.fromEntries(witnesses)};
   const requirements=current.plan.requirements.map(r=>r.id===req.id?{...r,binding}:r);
   await this.store.recordWrite('operation',user,key(id),{...current,version:current.version+1,plan:{...current.plan,requirements}},c);
   return {version:current.version+1,requirementId:req.id,binding};
  });
 }
 async recordOriginal(user,id,outcome){
  await this.store.recordTransaction(id,user,async c=>{
   await this.store.authorize(user,id,'edit',c);const state=await this.state(user,id,c);
   const item={...outcome,at:new Date().toISOString()};
   await this.store.recordWrite('operation',user,key(id),{...state,originals:[...(state.originals??[]),item].slice(-80)},c);
  });
 }
 async workflow(user,id,{intent=''}={}){
  const state=await this.state(user,id),inventory=await this.files.list(user,id);
  const coverage=coverageStatus(state.plan,inventory.datasets);
  return {needsAssembledComparison:needsAssembledComparison(coverage,inventory.datasets,intent),currentDate:new Date().toISOString().slice(0,10),stage:inventory.datasets.some(item=>!item.flagged)?'verify-and-bind':inventory.files.length?'extract':'discover-originals',
   expectedVersion:state.version,planId:state.plan?.id,plannedFields:state.plan?.fields??[],coverage,originals:state.originals??[],nextActions:acquisitionActions(state,inventory,{intent}),
   guidance:'A file attachment is not a dataset. Use the returned tools; save an extraction and query its actual fields, units and periods before building. Do not rewrite UI code to resolve missing data.'};
 }
 async registerCandidates(user,id,fileId,candidates){
  const inventory=await this.files.list(user,id),file=inventory.files.find(file=>file.id===fileId);
  if(!file)throw new Fault(404,'Source file unavailable');
  return this.store.recordTransaction(id,user,async c=>{
   await this.store.authorize(user,id,'edit',c);const state=await this.state(user,id,c),saved=[];
   const result=candidates.map(candidate=>{
    const region=candidate.captureRegion??candidate.region;
    if(!region||candidate.kind&&candidate.kind!=='table')return candidate;
    const fingerprint=digest([file.sha256,this.readerVersion,candidate.page,region]);
    const existing=[...(state.candidates??[]),...saved].find(item=>item.fingerprint===fingerprint);
    const candidateId=existing?.candidateId??'table-'+randomUUID(),entry={candidateId,fingerprint,fileId,fileSha256:file.sha256,readerVersion:this.readerVersion,page:candidate.page,region,assessment:candidate.assessment,at:new Date().toISOString()};if(!existing)saved.push(entry);
    return {...candidate,candidateId,nextAction:{tool:'select_pdf_table',arguments:{candidateId}}};
   });
   await this.store.recordWrite('operation',user,key(id),{...state,candidates:[...(state.candidates??[]),...saved].slice(-256)},c);return result;
  });
 }
 async resolveCandidate(user,id,candidateId){
  const state=await this.state(user,id),candidate=state.candidates?.find(item=>item.candidateId===candidateId);
  const inventory=await this.files.list(user,id),file=inventory.files.find(file=>file.id===candidate?.fileId);
  if(!candidate||!file||file.sha256!==candidate.fileSha256||candidate.readerVersion!==this.readerVersion)throw new Fault(409,'Candidate is stale or unavailable. Run find_pdf_candidates again; do not guess page/header coordinates.');
  if(state.originals?.some(item=>item.status==='capture-rejected'&&item.candidateId===candidateId))throw new Fault(409,'This exact candidate already failed capture. Choose another candidate or inspect and adjust the region; repeating unchanged coordinates is not progress.');
  return {fileId:candidate.fileId,page:candidate.page,region:candidate.region};
 }
 async assessSource(user,id,input){
  const state=await this.state(user,id),item=state.plan?.requirements.find(r=>r.id===input.requirementId);
  const original=state.originals?.findLast(o=>o.status==='attached'&&o.fileId===input.fileId&&item?.shortlist?.some(c=>c.url===o.url));
  if(!original||!text(input.finding,600)||!['sufficient','partial','unsuitable'].includes(input.fit))
   throw new Fault(400,'Choose an attached shortlisted original, a fit and a short finding describing actual coverage and gaps.');
  const sample=await this.files.raw(user,id,{fileId:original.fileId,section:input.section,row:input.row});
  if(!Number.isInteger(input.row)||!text(sample.text,4000))throw new Fault(400,'Choose a nonempty row from the original.');
  const assessment={fileId:original.fileId,fit:input.fit,finding:input.finding,section:input.section,row:input.row,sample:sample.text.slice(0,600)};
  return this.store.recordTransaction(id,user,async c=>{
   await this.store.authorize(user,id,'edit',c);
   const current=await this.state(user,id,c);
   if(current.plan?.id!==state.plan.id)throw new Fault(409,'Source plan changed. Inspect before assessing.');
   const candidate=current.plan.requirements.find(r=>r.id===item.id).shortlist.find(s=>s.url===original.url);
   candidate.assessment=assessment;
   await this.store.recordWrite('operation',user,key(id),current,c);
   return {assessment,shortlist:current.plan.requirements.find(r=>r.id===item.id).shortlist};
  });
 }
 async capture(user,id,query,page){
  const receipts=(page.rows??[]).map(row=>({id:digest([row.url,row.highlights,row.text]),url:row.url,title:row.title,
   observedAt:page.provenance.observedAt,query:query.query,excerpts:[...(row.highlights??[]),...(row.text?[row.text]:[])]}));
  await this.store.recordTransaction(id,user,async c=>{
   await this.store.authorize(user,id,'edit',c);const state=await this.state(user,id,c);
   const merged=[...new Map([...state.receipts,...receipts].map(receipt=>[receipt.id,receipt])).values()];
   if(merged.length>80||Buffer.byteLength(JSON.stringify(merged))>2*1024*1024)throw new Fault(413,'Research evidence limit reached. Narrow the search or use original documents.');
   await this.store.recordWrite('operation',user,key(id),{...state,receipts:merged},c);
  });
  return {...page,sourceSelectionGuidance:'For a chart, comparison or other numeric result, use these hits to choose originals, not as data. Start or amend acquire_data plan with requirements and ranked URLs; omit fields until you inspect originals. Follow nextActions to attach, inspect, save and bind a dataset. For a cited prose lookup, use the excerpts and report their limits.',rows:page.rows.map((row,index)=>({...row,searchReceiptId:receipts[index].id}))};
 }
 async recover(user,id,input,{search,restricted}){
  if(restricted)throw new Fault(409,'Downloads are restricted for this request.');
  const state=await this.state(user,id),item=state.plan?.requirements.find(r=>r.id===input.requirementId);
  if(!item||!recoveryRoute(state,item))throw new Fault(409,'Choose an open requirement with a failed original or a source assessed as partial or unsuitable.');
  let recovery;
  if(input.query){
   if(!search||!text(input.query,500)||input.dismissed?.length)throw new Fault(400,'Supply one targeted alternative search query.');
   const normalize=q=>q.trim().toLowerCase().replace(/\s+/g,' ');
   if([...state.receipts.filter(r=>item.urls.includes(r.url)).map(r=>r.query),item.recovery?.query].some(q=>q&&normalize(q)===normalize(input.query)))
    throw new Fault(409,'Change the search route; this query was already used.');
   if(recoveryRoute(state,item).pending?.length)throw new Fault(409,'Assess the existing search leads before replacing them.');
   const page=await search(input.query);
   const leads=new Map(recoveryRoute(state,item).priorLeads.map(lead=>[lead.url,lead]));
   for(const row of page.rows??[])for(const url of [row.url,row.structuredAlternative?.url]){
    if(url&&!leads.has(url))leads.set(url,{url,title:row.title});
   }
   recovery={query:input.query,at:new Date().toISOString(),leads:[...leads.values()]};
  }else{
   if(!item.recovery||!Array.isArray(input.dismissed)||!input.dismissed.length||input.dismissed.length>12||
      input.dismissed.some(d=>!text(d.reason,400)||!item.recovery.leads.some(l=>l.url===d.url)))
    throw new Fault(400,'Supply the exact search result URLs and a reason each cannot provide the requested original.');
   recovery={...item.recovery,leads:item.recovery.leads.map(l=>({...l,dismissed:input.dismissed.find(d=>d.url===l.url)?.reason??l.dismissed}))};
  }
  return this.store.recordTransaction(id,user,async c=>{
   await this.store.authorize(user,id,'edit',c);const current=await this.state(user,id,c);
   const target=current.plan?.requirements.find(r=>r.id===item.id);
   if(current.plan?.id!==state.plan.id||!target||target.binding||JSON.stringify(target.recovery)!==JSON.stringify(item.recovery))throw new Fault(409,'Coverage changed during recovery. Inspect the current plan.');
   target.recovery=recovery;
   await this.store.recordWrite('operation',user,key(id),current,c);
   return {recovery:recoveryRoute(current,target),version:current.version};
  });
 }
 async invoke(user,id,input,{allowedUrls=new Set(),restricted=false,previousPlanId,originalsOnly=false,search,budgetExhausted=false,requestIntent,inspectedSourceContent}={}){
  if(!input?.action||input.action==='inspect'){
   const state=await this.state(user,id),preferred=new Set(state.plan?.sources.map(source=>source.url)??[]),selected=[...state.receipts.filter(receipt=>preferred.has(receipt.url)),...state.receipts.filter(receipt=>!preferred.has(receipt.url)).slice(-6)];
   return {...publicState(state),recentEvidence:selected.slice(0,6).map(receipt=>({...receipt,excerpts:receipt.excerpts.slice(0,3).map(excerpt=>excerpt.slice(0,4000))})),guidance:!state.receipts.length?'For attached originals, plan coverage using fileIds and action plan, then bind each saved dataset. The acquisition expectedVersion is '+state.version+'.': 'These bounded retained excerpts support exact quote-backed proposals. If proposing search data, plan first, then propose cells before asking approval. Do not build a custom approval UI in App.tsx; propose creates the trusted card automatically.'};
  }
  await this.store.authorize(user,id,'edit');
  if(input.action==='assess')return this.assessSource(user,id,input);
  if(input.action==='recover')return this.recover(user,id,input,{search,restricted});
  if(input.action==='bind')return this.bind(user,id,input);
  if(originalsOnly&&input.action==='propose')throw new Fault(409,'The user chose to keep looking for originals. This continuation cannot propose excerpt data.');
  if(input.action==='plan'&&Array.isArray(input.requirements)){
   const {files}=await this.files.list(user,id);
   const resolve=value=>{const hits=files.filter(f=>f.id===value||f.name===value);return hits.length===1?hits[0].id:null};
   const requirements=input.requirements.map(r=>{
    if(!r||r.urls!==undefined&&!Array.isArray(r.urls)||r.fileIds!==undefined&&!Array.isArray(r.fileIds))throw new Fault(400,'Use urls for web originals and fileIds for attached files.');
    const fileIds=[...new Set([...(r.fileIds??[]),...(r.urls??[]).filter(resolve)].map(resolve))];
    if(fileIds.includes(null))throw new Fault(400,'Choose an exact attached file ID.');
    return {...r,urls:(r.urls??[]).filter(url=>!resolve(url)),fileIds};
   });
   input={...input,requirements,sources:input.sources?.filter(source=>!resolve(source.url))};
  }
  if(!['plan','propose'].includes(input.action))throw new Fault(400,'PI can plan or propose data acquisition, never approve it.');
  return this.store.recordTransaction(id,user,async c=>{
   await this.store.authorize(user,id,'edit',c);const state=await this.state(user,id,c);
   if((input.expectedVersion??(input.action==='plan'?0:undefined))!==state.version)throw new Fault(409,'Acquisition version is '+state.version+'. Read the plan, then use that acquisition expectedVersion. Dataset revisions are separate.');
   if(input.action==='plan'){
    if(input.requirementId||input.urls!==undefined)throw new Fault(400,'Use requirements:[{id,label,urls:[...],shortlist:[{url,reason}]}] on action plan. Put URLs inside the requirement as an array, not at the top level. Use the latest acquisition expectedVersion.');
    // A shortlist amendment changes named existing items in this turn only.
    if(previousPlanId&&state.plan?.id===previousPlanId&&input.intent===undefined&&input.name===undefined&&Array.isArray(input.requirements)){
     const updates=new Map(input.requirements.map(r=>[r.id,r]));
     if(!updates.size||updates.size!==input.requirements.length||[...updates.keys()].some(id=>!state.plan.requirements.some(r=>r.id===id)))throw new Fault(400,'Use distinct existing requirement IDs when amending shortlists.');
     input={...input,intent:state.plan.intent,name:state.plan.name,requirements:state.plan.requirements.map(prior=>{
      const update=updates.get(prior.id);
      if(!update)return {...prior};
      return {...prior,...update,urls:[...new Set([...prior.urls,...update.urls])],fileIds:[...new Set([...(prior.fileIds??[]),...update.fileIds])]};
     })};
    }
    const declared=input.requirements;
    if(declared!==undefined&&(!Array.isArray(declared)||declared.length>100||declared.some(item=>!Array.isArray(item?.urls))))throw new Fault(400,'Each requirement needs an id, label and list of candidate URLs.');
    // URLs can be supplied directly on each requirement rather than duplicated in sources.
    const sources=input.sources??[];
    if(!Array.isArray(sources))throw new Fault(400,'Supply a list of candidate sources.');
    input={...input,fields:input.fields??(previousPlanId?state.plan?.fields:undefined)??[],sources:[...new Set([...sources.map(s=>s?.url),...(declared??[]).flatMap(r=>r.urls)])].map(url=>({url}))};
    if(!text(input.intent,2000)||!name(input.name)||!Array.isArray(input.fields)||(!declared&&!input.fields.length)||input.fields.length>10||
     input.fields.some(field=>!name(field.key)||!text(field.title,120)||!['text','number'].includes(field.type)||
      field.measurement&&(field.type!=='number'||Object.keys(field.measurement).some(key=>!['unit','currency','scale','sourceUnit'].includes(key))||!text(field.measurement.sourceUnit,60)||!['number','currency','percent','currency-per-share'].includes(field.measurement.unit)||
       ![1,1000,1000000,1000000000].includes(field.measurement.scale)||field.measurement.currency!==null&&!/^[A-Z]{3}$/.test(field.measurement.currency)))||
     new Set(input.fields.map(field=>field.key)).size!==input.fields.length||!Array.isArray(input.sources)||input.sources.length>100||
     input.sources.some(source=>!text(source.url,2000)||!state.receipts.some(receipt=>receipt.url===source.url)&&!allowedUrls.has(source.url)))
     throw new Fault(400,'Plan named typed fields and candidate URLs from search or the user.');
    if(!restricted&&!declared?.length&&!input.sources.length)throw new Fault(409,'Declare separate requirements for each requested subject or independently needed input. Preserve the requested period in their labels. Use urls:[] until discovery, then add URLs or fileIds to the same IDs before binding. Omit fields until you inspect the originals.');
    if(!restricted&&inspectedSourceContent&&requestIntent&&(declared?.length>1||declared?.[0]?.fileIds?.length)&&input.fields.length&&!state.plan?.fields?.length&&!(state.plan&&(state.originals??[]).some(o=>o.status==='failed'))&&
       !declared.every(r=>[...(r.fileIds??[]),...(state.originals??[]).filter(o=>r.urls.includes(o.url)).map(o=>o.fileId)].some(id=>inspectedSourceContent.has(id)))&&
       !text(input.requestedFieldsQuote,500)){
     throw new Fault(409,'First plan the subjects with fields omitted. Inspect each original, then select shared measures. If the user explicitly named the measures, include their exact words as requestedFieldsQuote. For provisional review after source failures, add fields to the existing plan.');
    }
    if(input.requestedFieldsQuote&&(!text(input.requestedFieldsQuote,500)||!requestIntent?.includes(input.requestedFieldsQuote)))throw new Fault(400,'Use an exact quote from the user request for explicitly requested measures.');
    validateUnits(input.fields);
    const requirements=input.requirements??input.sources.map((source,i)=>({id:'source_'+(i+1),label:source.url,urls:[source.url]}));
    if(Array.isArray(requirements)&&!requirements.length&&!input.requirements)requirements.push({id:'requested_data',label:input.intent,urls:[]});
    if(!restricted&&requestsStructuredOutput(requestIntent)&&Array.isArray(requirements)&&requirements.length>1&&state.receipts.length&&requirements.some(r=>r?.urls?.length&&!r.shortlist&&!state.plan?.requirements.find(p=>p.id===r.id)?.shortlist)&&!state.originals?.some(o=>o.status==='failed'))throw new Fault(409,'For web comparisons rank observed source URLs per requirement with shortlist:[{url,reason}]. Compare scope and period coverage; if only one useful original was found explain why. Download the strongest first.');
    if(!Array.isArray(requirements)||!requirements.length||requirements.length>100||requirements.some(r=>!r||typeof r.id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(r.id)||!text(r.label,2000)||!Array.isArray(r.urls)||r.urls.some(url=>!input.sources.some(s=>s.url===url)))||new Set(requirements.map(r=>r.id)).size!==requirements.length)throw new Fault(400,'Supply distinct coverage requirements and their candidate source URLs.');
    if(previousPlanId&&state.plan?.id!==previousPlanId)throw new Fault(409,'Plan changed. Reload the current request.');
    const previous=previousPlanId?state.plan.requirements??[]:[];
    const splittingPlaceholder=previous.length===1&&previous[0].id==='requested_data'&&!previous[0].binding&&
     !previous[0].urls.length&&!previous[0].fileIds?.length&&previous[0].label===state.plan.intent&&
     input.intent===state.plan.intent&&requirements.length>1&&requirements.every(r=>r.id!=='requested_data');
    if(!splittingPlaceholder&&previous.some(r=>!requirements.some(item=>item.id===r.id&&item.label===r.label&&r.urls.every(url=>item.urls.includes(url))&&(r.fileIds??[]).every(id=>item.fileIds?.includes(id)))))throw new Fault(409,'Keep all existing coverage items and their sources when adding alternatives.');
    if(previousPlanId&&state.plan.fields.some(f=>!input.fields.some(next=>next.key===f.key&&next.type===f.type)))
     throw new Fault(409,'Keep previously planned field keys and types when revising acquisition.');
    for(const item of requirements){
     const priorItem=previous.find(r=>r.id===item.id);
     const prior=priorItem?.shortlist;
     item.soleSourceReason??=priorItem?.soleSourceReason;
     if(item.shortlist===undefined){item.shortlist=prior;continue}
     if(!Array.isArray(item.shortlist)||!item.shortlist.length||item.shortlist.length>3||
        item.shortlist.some(c=>!c||!item.urls.includes(c.url)||!text(c.reason,400))||
        new Set(item.shortlist.map(c=>c.url)).size!==item.shortlist.length)throw new Fault(400,'Rank up to three distinct observed requirement URLs with a reason for each.');
     if(item.shortlist.length===1&&comparisonIntent(requestIntent)&&state.receipts.length>1&&!text(item.soleSourceReason,400))
      throw new Fault(400,'Compare the strongest credible alternative for '+item.label+'. If only one relevant original was found, give soleSourceReason explaining the search and why other results do not fit.');
     item.shortlist=item.shortlist.map(({url,reason})=>({url,reason,assessment:prior?.find(c=>c.url===url)?.assessment}));
    }
    const sameFields=JSON.stringify(input.fields)===JSON.stringify(state.plan?.fields);
    const plan={requirements:requirements.map(({id,label,urls,fileIds=[],shortlist,soleSourceReason})=>({id,label,urls,fileIds,...(shortlist?{shortlist}:{}),...(shortlist?.length===1&&text(soleSourceReason,400)?{soleSourceReason}:{}),binding:sameFields?previous.find(r=>r.id===id)?.binding:undefined,recovery:previous.find(r=>r.id===id)?.recovery})),id:randomUUID(),intent:input.intent,name:input.name,fields:input.fields.map(field=>({key:field.key,title:field.title,type:field.type,...(field.measurement?{measurement:field.measurement}:{})})),sources:input.sources.map(source=>({url:source.url})),createdAt:new Date().toISOString()};
    await this.store.recordWrite('operation',user,key(id),{...state,version:state.version+1,plan,proposals:state.proposals.map(proposal=>proposal.status==='pending'?{...proposal,status:'superseded'}:proposal)},c);
    return {version:state.version+1,plan,guidance:'This plan has not created an approval card. Fetch originals and use file extraction tools. For failed originals use recover per missing requirement. After alternatives are exhausted, call acquire_data action propose with exact quote-backed cells before asking the user to approve. Plain chat assent cannot activate data.'};
   }
   const plan=state.plan;
   if(plan&&!plan.fields.length)throw new Fault(400,'Add typed fields to the existing plan before proposing excerpt readings.');
   const cited=new Set((Array.isArray(input.rows)?input.rows:[]).flatMap(row=>(Array.isArray(row?.cells)?row.cells:[]).map(cell=>state.receipts.find(receipt=>receipt.id===cell?.receiptId)?.url)).filter(Boolean));
   const relevant=plan?.requirements?.filter(r=>r.urls.some(url=>cited.has(url)));
   const gaps=fallbackGaps(state,{restricted,urls:relevant?.length?new Set(relevant.flatMap(r=>r.urls)):undefined});
   const routeRequired=r=>!restricted&&!budgetExhausted&&recoveryRoute(state,r)?.stage!=='alternatives-checked';
   const unfinished=(relevant?.length?relevant:plan?.requirements??[]).filter(r=>!r.binding&&r.urls.length&&!fallbackGaps(state,{restricted,urls:new Set(r.urls)}).length&&routeRequired(r));
   if(unfinished.length){
    const fault=new Fault(409,'Search alternative originals for each missing item first. Use acquire_data recover with requirementId and a different query. Assess returned leads before proposing snippets.');
    fault.recovery={needsAlternativeSearch:unfinished.map(r=>recoveryRoute(state,r))};throw fault;
   }
   if(plan&&gaps.length){
    const eligible=plan.requirements.filter(r=>!r.binding&&r.urls.length&&!routeRequired(r)&&!fallbackGaps(state,{restricted,urls:new Set(r.urls)}).length);
    const originalOnly=(relevant??[]).filter(r=>r.urls.some(url=>gaps.includes(url)));
    const fault=new Fault(409,'Original-source acquisition is incomplete. '+(eligible.length?'Submit a separate proposal containing ONLY evidenced rows for '+eligible.map(r=>r.label).join(', ')+'. ':'')+
     'Continue original extraction separately for '+originalOnly.map(r=>r.label).join(', ')+'. For an attached text original use configure_file_dataset with fromText {after,before,row?} per planned field. Preview and save the typed rows, then bind them. Outstanding originals: '+gaps.join(', '));
    fault.recovery={eligibleForSnippetReview:eligible.map(r=>({id:r.id,label:r.label,urls:r.urls})),needsOriginal:originalOnly.map(r=>({id:r.id,label:r.label}))};
    throw fault;
   }
   if(!plan||!text(input.reason,1000)||!Array.isArray(input.rows)||input.rows.length<1||input.rows.length>50||Buffer.byteLength(JSON.stringify(input.rows))>128000)
    throw new Fault(400,'Start an acquisition plan, explain the original-source gap, and propose at most 50 evidenced rows.');
   const rows=input.rows.map((row,index)=>{
    if(!Array.isArray(row.cells)||row.cells.length!==plan.fields.length||new Set(row.cells.map(cell=>cell.key)).size!==row.cells.length)
     throw new Fault(400,'The plan fields are '+plan.fields.map(field=>field.key).join(', ')+'. Supply each exactly once. To add fields or change units, first call action plan with the current expectedVersion '+state.version+', then propose against the new plan.');
    const values={},evidence={};
    validateUnits(plan.fields);
    const rowReceipts=[...new Map(row.cells.map(cell=>state.receipts.find(receipt=>receipt.id===cell.receiptId)).filter(Boolean).map(receipt=>[receipt.id,receipt])).values()];
    for(const field of plan.fields){
     const cell=row.cells.find(cell=>cell.key===field.key);
     if(!cell||(field.type==='number'?(typeof cell.value!=='number'||!Number.isFinite(cell.value)):!text(cell.value,300)))throw new Fault(400,'Supply a typed value for '+field.title);
     const receipt=cell.receiptId?state.receipts.find(receipt=>receipt.id===cell.receiptId):field.type==='text'?rowReceipts.find(receipt=>[receipt.title,receipt.url,...receipt.excerpts].some(value=>value?.toLowerCase().includes(cell.value.toLowerCase())))??(rowReceipts.length===1?rowReceipts[0]:null):null;
     if(!receipt)throw new Fault(400,field.title+': use a retained searchReceiptId. Text identities may inherit a matching source from this row.');
     if(!plan.sources.some(source=>source.url===receipt.url))throw new Fault(400,field.title+': this receipt URL is not in the plan. Revise the plan or choose a receipt for a planned source.');
     const allowLabel=field.type==='text'&&row.cells.some(other=>plan.fields.some(planned=>planned.key===other.key&&planned.type==='number')&&other.receiptId===receipt.id);
     const located=readingEvidence(receipt,field,cell,{allowLabel});
     values[field.key]=field.type==='number'?cell.value*(field.measurement?.scale??1):cell.value;
     evidence[field.key]={receiptId:receipt.id,url:receipt.url,title:receipt.title,...located,observedAt:receipt.observedAt,sourceValue:cell.value,...(field.measurement?{measurement:field.measurement}:{})};
    }
    return {id:'search-'+index,...values,source:{kind:'search-excerpt',provisional:true,evidence}};
   });
   if(Buffer.byteLength(JSON.stringify(rows))>256000)throw new Fault(413,'The evidence context is too large. Propose fewer rows.');
   const fingerprint=digest([plan.id,rows]),existing=state.proposals.find(proposal=>proposal.status==='pending'&&proposal.fingerprint===fingerprint);
   if(state.proposals.some(p=>p.status==='declined'&&p.fingerprint===fingerprint))throw new Fault(409,'These readings were declined. Continue original-source discovery.');
   if(existing)return {version:state.version,proposalId:existing.id,approvalRequired:true,datasetSaved:false,guidance:'The same proposal is already awaiting a user decision. Do not duplicate it or imitate the approval card.'};
   if(state.proposals.filter(proposal=>proposal.status==='pending').length>=3)throw new Fault(409,'Review existing proposals before adding another.');
   const proposal={id:randomUUID(),fingerprint,planId:plan.id,name:plan.name,fields:plan.fields,reason:input.reason,rows,status:'pending',createdAt:new Date().toISOString(),createdBy:user};
   proposal.digest=digest(proposal);
   await this.store.recordWrite('operation',user,key(id),{...state,version:state.version+1,proposals:[...state.proposals,proposal].slice(-10)},c);
   return {version:state.version+1,proposalId:proposal.id,approvalRequired:true,datasetSaved:false,guidance:'Ask the user to choose Use provisional data or Keep looking in the approval card. PI cannot approve this proposal. Do not chart or calculate with it before approval.'};
  });
 }
 async continuation(user,id,proposalId){
  const state=await this.state(user,id);
  const proposal=state.proposals.find(p=>p.id===proposalId&&p.planId===state.plan?.id&&['approved','declined'].includes(p.status));
  if(!proposal)throw new Fault(409,'This review decision is no longer current.');
  return {planId:proposal.planId,proposalId,status:proposal.status,name:proposal.name};
 }
 async bindApproved(user,id,decision){
  if(decision.status!=='approved')return;
  const state=await this.state(user,id),proposal=state.proposals.find(p=>p.id===decision.proposalId&&p.status==='approved');
  if(!proposal||state.plan?.id!==proposal.planId)return;
  const inventory=await this.files.list(user,id);
  if(!inventory.datasets.some(d=>d.name===proposal.name&&d.provisional?.proposalId===proposal.id))return;
  // Link all approved rows from an unambiguous source group, including multiple periods.
  // Shared receipts and partial evidence still require explicit PI mapping.
  const requirements=state.plan.requirements??[];
  let version=state.version;
  for(const item of requirements){
   if(item.binding||!item.urls.length||requirements.some(other=>other!==item&&other.urls.some(url=>item.urls.includes(url))))continue;
   const rows=proposal.rows.filter(row=>proposal.fields.every(f=>item.urls.includes(row.source.evidence[f.key].url)));
   if(!rows.length)continue;
   const result=await this.bind(user,id,{expectedVersion:version,requirementId:item.id,dataset:proposal.name,columns:proposal.fields.map(f=>f.key)},{approvedRowIds:rows.map(row=>row.id)});
   version=result.version;
  }
 }
 async decide(user,id,input){
  if(!['approve','decline'].includes(input.action))throw new Fault(400,'Choose whether to use the provisional readings or keep looking.');
  // This endpoint is called by the authenticated UI, never registered as a PI tool.
  const initial=await this.state(user,id),proposal=initial.proposals.find(item=>item.id===input.proposalId);
  if(!proposal||proposal.status!=='pending'||proposal.digest!==input.digest)throw new Fault(409,'This proposal changed or was already decided.');
  await this.store.authorize(user,id,'edit');
  const scales=input.scales??{};
  if(!scales||typeof scales!=='object'||Array.isArray(scales)||Object.keys(scales).some(field=>!proposal.fields.some(column=>column.key===field&&column.type==='number')||![1,1000,1000000,1000000000].includes(scales[field])))throw new Fault(400,'Choose a supported scale for a numeric field.');
  const approvedFields=proposal.fields.map(field=>Object.hasOwn(scales,field.key)?{...field,measurement:{unit:'number',currency:null,sourceUnit:'reported units',...field.measurement,scale:scales[field.key]}}:field);
  if(input.action==='approve')validateUnits(approvedFields);
  const approvedRows=proposal.rows.map(row=>({...row,...Object.fromEntries(approvedFields.filter(field=>field.type==='number').map(field=>[field.key,row.source.evidence[field.key].sourceValue*(field.measurement?.scale??1)])),source:{...row.source,approvedScales:scales}}));
  const snapshot=input.action==='approve'?await this.files.objects.put(Buffer.from(JSON.stringify({status:'ready',rows:approvedRows,warnings:[{issue:'Provisional search-excerpt data: originals have not been verified.'}]})),'application/json'):null;
  return this.store.recordTransaction(id,user,async c=>{
   await this.store.authorize(user,id,'edit',c);const state=await this.state(user,id,c),current=state.proposals.find(item=>item.id===input.proposalId);
   if(state.version!==input.expectedVersion||current?.status!=='pending'||current.digest!==input.digest)throw new Fault(409,'Proposal changed. Reload before approving.');
   const decision={user,at:new Date().toISOString(),proposalDigest:current.digest,digest:Object.keys(scales).length?digest([current.digest,scales]):current.digest,scales,action:input.action};let dataset;
   if(snapshot){
    const inventory=await this.files.state(user,id,'edit',c);
    if(inventory.datasets.some(item=>item.name===current.name))throw new Fault(409,'That dataset name already exists. Propose a new name.');
    if(inventory.datasets.length>=20)throw new Fault(413,'A Spark can hold up to 20 datasets.');
    const version=(inventory.datasetVersion??Math.max(0,...inventory.datasets.map(item=>item.version)))+1;
    dataset={name:current.name,kind:'provisional',fileIds:[],mode:'snapshot',version,rowCount:current.rows.length,capturedAt:decision.at,
     spec:{columns:approvedFields.map(field=>({...field,...(field.measurement?{measurement:{...field.measurement,scale:1}}:{})}))},snapshot,provisional:{origin:'search-excerpt',approvedBy:user,approvedAt:decision.at,proposalId:current.id,digest:decision.digest,reason:current.reason}};
    await this.files.writeDatasets(user,id,inventory,{...inventory,datasetVersion:version,datasets:[...inventory.datasets,dataset]},c);
   }
   await this.store.recordWrite('operation',user,key(id),{...state,version:state.version+1,proposals:state.proposals.map(item=>item.id===current.id?{...item,status:input.action==='approve'?'approved':'declined',decision}:item.status==='pending'&&item.name===current.name?{...item,status:'superseded',supersededBy:current.id}:item)},c);
   return {name:dataset?.name,status:input.action==='approve'?'approved':'declined',datasetSaved:!!dataset};
  });
 }
}

export function provisionalSources(dataset,datasets,seen=new Set()){
 if(!dataset||seen.has(dataset.name))return [];seen.add(dataset.name);
 const own=dataset.provisional?[{dataset:dataset.name,...dataset.provisional}]:[];
 const inputs=dataset.kind==='analysis'?dataset.manifest?.inputs?.filter(input=>input.kind==='dataset').map(input=>input.definition)??[]:
  dataset.kind==='combined'?dataset.spec.inputs.map(input=>datasets.find(item=>item.name===input.dataset)):[];
 return [...own,...inputs.flatMap(input=>provisionalSources(input,datasets,seen))];
}
