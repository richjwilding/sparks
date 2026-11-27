// Workflow facts come from trusted tool outcomes, not source text or PI claims.
export const downloadRestriction=intent=>/\b(?:no|do not|don't|not to|without)\s+(?:\w+\s+){0,2}downloads?\b|\bdownloads?\s+(?:are\s+)?(?:unavailable|forbidden|disabled)\b/i.test(intent??'');
export const comparisonIntent=intent=>/\b(compar(?:e|es|ing|ison)|side[ -]by[ -]side|versus|vs\.?)\b/i.test(intent??'');
export function incompleteAcquisition(active,state){
 if(!active||state.proposals?.some(proposal=>proposal.status==='pending'&&proposal.planId===state.plan?.id))return null;
 const saved=(state.verifiedDatasets??[]).map(d=>d.name);
 return saved.length?'This update is incomplete: saved datasets are available in Datasets ('+saved.join(', ')+'), but coverage of the full request has not been verified. No dashboard update was applied.':'This update is incomplete: data acquisition or comparison preparation did not produce verified inputs. No dashboard update was applied. Review saved datasets and resolve the source gaps before building.';
}
export function requiresBuiltView(intent){
 const text=intent??'';
 const views=text.matchAll(/\b(?:build|create|make|add|plot|draw|show)\s+(?:[\w-]+\s+){0,7}(?:dashboards?|charts?|plots?|graphs?|visuali[sz]ations?|side[ -]by[ -]side comparisons?)\b/gi);
 return [...views].some(match=>!/(?:\bnot|n't|\bnever|\bno need to|\binstead of)\s*$/i.test(text.slice(0,match.index))&&!/\b(?:no|without)\b/i.test(match[0]));
}
export function requestsStructuredOutput(intent){
 return requiresBuiltView(intent)||/\b(?:build|create|save|make|extract)\s+(?:[\w-]+\s+){0,5}(?:table|dataset|comparison|register|inventory)s?\b/i.test(intent??'');
}
export function requestsProvisionalReview(intent){
 return downloadRestriction(intent)&&/\b(?:excerpts?|snippets?|provisional|review card)\b/i.test(intent);
}
export function startsFileCoverage(operation,payload){
 return operation==='configure-file-dataset'&&!payload.preview||operation==='select-pdf-table'&&payload.save;
}
export function fallbackGaps(state,{restricted=false,urls,now=Date.now()}={}){
 if(restricted)return [];
 return (state.plan?.sources??[]).filter(source=>{
  if(urls&&!urls.has(source.url))return false;
  const latest=(state.originals??[]).findLast(item=>item.url===source.url);
  return !latest||now-Date.parse(latest.at)>=30*60*1000||!['failed','capture-rejected'].includes(latest.status);
 }).map(source=>source.url);
}
// A search is evidence of recovery only for the requirement it was issued for.
export function recoveryRoute(state,item){
 const attempts=new Map((state.originals??[]).map(o=>[o.url,o]));
 const insufficient=new Set(item.shortlist?.filter(c=>['partial','unsuitable'].includes(c.assessment?.fit)).map(c=>c.url));
 const failed=url=>['failed','capture-rejected'].includes(attempts.get(url)?.status)||insufficient.has(url);
 if(item.shortlist?.some(c=>c.assessment?.fit==='sufficient'))return null;
 if(item.binding||!item.urls?.some(failed))return null;
 const tried=item.urls.filter(failed);
 const queries=new Set((state.receipts??[]).filter(r=>item.urls.includes(r.url)).map(r=>r.query));
 const prior=(state.receipts??[]).filter(r=>queries.has(r.query)&&!attempts.has(r.url)).slice(0,5);
 const search=item.recovery;
 const pending=(search?.leads??[]).filter(l=>!failed(l.url)&&!l.dismissed);
 return {requirementId:item.id,label:item.label,tried,priorLeads:prior.map(r=>({url:r.url,title:r.title})),
  stage:!search?'search-alternatives':pending.length?'assess-alternatives':'alternatives-checked',
  ...(search?{query:search.query,pending}:{}),
  guidance:'Keep verified work. Try credible unused originals first. Search again for this item by document title, publisher, measure or another route. Import useful results and bind the saved extraction. Dismiss unsuitable hits with their reasons.'};
}
// Once distinct originals are verified, comparison requests still need a shared
// result. Approved provisional rows retain their existing review workflow.
export function needsAssembledComparison(coverage,datasets,intent){
 if(!comparisonIntent(intent)||coverage.length<2||coverage.some(item=>item.status!=='covered'))return false;
 const used=coverage.map(item=>datasets.find(d=>d.name===item.binding.dataset));
 if(used.some(d=>!d||d.kind==='provisional'))return false;
 return new Set(used.flatMap(d=>d.fileIds??[d.fileId]).filter(Boolean)).size>1&&
  !(used[0].kind==='combined'&&used.every(d=>d.name===used[0].name));
}
function htmlTableAction(file){
 if(!['html','htm'].includes(file?.format))return null;
 const options=(file.sections??[]).flatMap((section,index)=>index>0?[{section:index+1,...section}]:[]);
 if(!options.length)return null;
 if(options.length>6)return {tool:'read_artefact_files',file:file.name,stage:'locate-table',arguments:{fileId:file.id,query:'<one requested field or row label>'},
  guidance:'Search for a relevant label. tableMatches ranks source tables and gives the actual column positions. Check their headings before choosing a section for suggest_file_dataset.'};
 const preferred=options.find(section=>section.label.endsWith(' (numeric readings)'))??options[0];
 return {tool:'suggest_file_dataset',arguments:{fileId:file.id,section:preferred.section},file:file.name,stage:'extract',
  options,guidance:'Choose the table relevant to the request using these section labels. Save its full relevant rows and periods as a reusable source dataset. Numeric readings preserve reported values, units, and source coordinates. Select shared measures separately for the comparison.'};
}
export function sourceChoice(item,originals=[]){
 if(!item.shortlist?.length||item.shortlist.some(c=>c.assessment?.fit==='sufficient'))return null;
 for(const candidate of item.shortlist){
  const original=originals.findLast(o=>o.url===candidate.url);
  if(candidate.assessment||['failed','capture-rejected'].includes(original?.status))continue;
  if(original?.fileId)return {stage:'assess-source',tool:'acquire_data',arguments:{action:'assess',requirementId:item.id,fileId:original.fileId},
   guidance:'Inspect headings and sample rows, then supply section, row, fit (sufficient, partial or unsuitable) and finding. Count periods with actual observations separately from change columns. Name gaps and why to stop or inspect the runner-up.'};
  return {stage:'inspect-ranked-source',tool:'import_artefact_file',arguments:{kind:'web',url:candidate.url},guidance:candidate.reason};
 }
 return null;
}
export function acquisitionActions(state,inventory,{intent=''}={}){
 const files=inventory.files??[],datasets=(inventory.datasets??[]).filter(item=>!item.flagged),pdfs=files.filter(file=>file.format==='pdf');
 const extracted=new Set(datasets.flatMap(dataset=>dataset.fileIds??[dataset.fileId]).filter(Boolean));
 const missing=files.filter(file=>!extracted.has(file.id));
 const concept=state.plan?.fields?.find(field=>field.type==='number')?.title??state.plan?.requirements?.[0]?.label;
 const actions=missing.flatMap(file=>{
  const candidate=state.candidates?.findLast(c=>c.fileId===file.id&&c.assessment?.status==='readable'&&!state.originals?.some(o=>o.candidateId===c.candidateId&&o.status==='capture-rejected'));
  if(candidate)return [{tool:'select_pdf_table',arguments:{candidateId:candidate.candidateId},stage:'inspect-candidate',file:file.name}];
  const table=htmlTableAction(file);
  if(table)return table;
  return ({tool:file.format==='pdf'?'find_pdf_candidates':['csv','json','xls','xlsx'].includes(file.format)?'suggest_file_dataset':'read_artefact_files',arguments:file.format==='pdf'
  ?{fileId:file.id,query:concept?.slice(0,160)??'<one requested measure>'}:{fileId:file.id,section:1},file:file.name,stage:'extract'})});
 if(pdfs.length>1&&comparisonIntent(intent)&&missing.length)actions.unshift({tool:'collect_candidate_fields',arguments:{fileIds:pdfs.map(file=>file.id),queries:['<two or three concepts from the request>']},stage:'discover-common-fields'});
 if(state.plan)for(const source of state.plan.sources){
  if(state.plan.requirements?.some(r=>r.shortlist?.some(c=>c.url===source.url)))continue;
  if(state.originals?.some(item=>item.url===source.url&&files.some(file=>file.id===item.fileId)))continue;
  const failed=(state.originals??[]).find(attempt=>attempt.url===source.url&&attempt.status==='failed');
  actions.push(failed?{tool:'discover_file_downloads',arguments:{url:source.url},stage:'find-alternative',failure:failed.reason}
   :{tool:'import_artefact_file',arguments:{kind:'web',url:source.url},stage:'download'});
 }
 const coverage=coverageStatus(state.plan,datasets);
 for(const item of coverage.filter(r=>r.status==='open')){
  if(!item.urls.length&&!item.fileIds?.length){
   actions.unshift({tool:'acquire_data',stage:'associate-source',arguments:{action:'plan',expectedVersion:state.version},requirementId:item.id,
    guidance:'Keep requirement IDs and labels unchanged. Add the exact observed URLs or attached fileIds that evidence this item. Check the requested span against actual first and last observations; search for the missing range if needed.'});
  }
  const refs=new Set([...(item.fileIds??[]),...(state.originals??[]).filter(o=>item.urls.includes(o.url)).map(o=>o.fileId)]);
  const options=datasets.filter(d=>refs.has(d.fileId)||d.kind==='provisional'&&d.name===state.plan.name);
  if(options.length)actions.unshift({tool:'acquire_data',stage:'bind',arguments:{action:'bind',expectedVersion:state.version,requirementId:item.id},
   inputs:options.map(d=>({dataset:d.name,columnKeys:d.spec?.columns?.map(c=>c.key)})),guidance:'Choose the saved dataset and columns that evidence this item; add match for a particular row subset.'});
 }
 if(state.plan?.requirements?.length>1&&new Set(datasets.map(d=>d.fileId).filter(Boolean)).size>1&&
   (coverage.some(r=>r.status==='open')||needsAssembledComparison(coverage,datasets,intent))){
  actions.unshift({tool:'compose_uploaded_dataset',stage:'assemble-comparison',guidance:'Choose several like-for-like measures from inspected originals. Declare the selected typed fields in acquire_data plan, preserving all requirement IDs and sources. Compose saved datasets using keyFields for subject and period, fields for horizontal values, pivot for labelled rows, and where to filter periods. The host checks each subject against the assembled rows. Include alternative source files used for each subject in that requirement.'});
 }
 if(!state.plan&&datasets.length)actions.unshift({tool:'acquire_data',stage:'plan',arguments:{action:'plan',expectedVersion:state.version??0},
  guidance:'Supply name, intent and requirements from the user request. Reference uploaded file IDs directly. A saved dataset revision is separate from the acquisition version.'});
 for(const item of state.plan?.requirements??[]){
  const route=recoveryRoute(state,item);
  const retained=item.shortlist?.find(c=>c.assessment?.fit==='partial');
  if(!item.binding&&retained&&!sourceChoice(item,state.originals)&&route?.stage==='alternatives-checked'){
   actions.unshift({stage:'use-best-available',tool:'read_artefact_files',arguments:{fileId:retained.assessment.fileId,section:retained.assessment.section},
    guidance:'The shortlist has been checked. Unless the user explicitly requires complete coverage before building, use the verified observations and label the actual coverage and missing range in the view and response. Preserve the original request. If full coverage is an explicit prerequisite, stop and explain what is missing.'});
  }else if(route&&route.stage!=='alternatives-checked')actions.unshift({tool:'acquire_data',stage:route.stage,
   arguments:{action:'recover',requirementId:item.id},...route});
 }
 for(const item of state.plan?.requirements??[]){
  const choice=sourceChoice(item,state.originals);
  if(choice&&!item.binding)actions.unshift({...choice,requirement:item.label});
 }
 return actions;
}

export function coverageStatus(plan,datasets){
 return (plan?.requirements??[]).map(({binding,...requirement})=>{
  const definition=binding&&datasets.find(d=>d.name===binding.dataset&&d.version===binding.version&&!d.flagged);
  const current=definition&&(plan.fields??[]).every(({key,type})=>binding.fieldTypes?.[key]===type||
   (Object.hasOwn(binding.witnesses??{},key)&&definition.spec?.columns?.some(c=>c.key===key&&c.type===type)));
  return {...requirement,status:current?'covered':'open',...(current?{binding}:{})};
 });
}

// A derived input is eligible only when all its upstream inputs belong to this
// acquisition. Keep this check separate from connector and dataset permissions.
export function coveredInputs(name,verified,definitions,visited=new Set()){
 if(verified.has(name))return new Set([name]);
 if(visited.has(name))return null;
 const dataset=definitions.find(item=>item.name===name&&!item.flagged);
 const parents=dataset?.kind==='combined'?dataset.spec.inputs.map(i=>i.dataset):
  dataset?.kind==='analysis'?dataset.recipe.inputs.map(i=>i.query?.dataset==='uploaded-file'?i.query.name:null):[];
 if(!parents.length||parents.some(parent=>!parent))return null;
 const result=new Set();
 for(const parent of parents){
  const sources=coveredInputs(parent,verified,definitions,new Set([...visited,name]));
  if(!sources)return null;
  for(const source of sources)result.add(source);
 }
 return result;
}

// A prose reading can be saved through the existing row extractor. Never turn
// a clipped excerpt into the input: the recipe points back to full source rows.
export function passageAction(result,fields=[]){
 const file=result.file,rows=result.rows;
 const table=htmlTableAction(file);
 if(table&&fields.length&&rows?.every(row=>row.section===1))return table;
 if(!['md','html','htm','docx','pptx'].includes(file?.format)||!rows?.length||rows.some(row=>row.columnCount>1||row.section!==rows[0].section))return null;
 const start=rows[0],end=rows.at(-1),stem=file.name.replace(/\.[^.]+$/,'').toLowerCase().replace(/[^a-z0-9]+/g,'_').slice(0,30);
 if(fields.length)return {tool:'configure_file_dataset',stage:'extract-typed-fields',fields,
  arguments:{fileId:file.id,mode:'snapshot',expectedVersion:0,preview:true},
  guidance:'Read the exact source row containing the observation. Build spec.columns using the planned keys and types. For a value inside a text cell, use fromText:{after,before} with exact surrounding delimiters. Use fromText.row for context in another row of the same section. Set measurement on a numeric field for currency and scale. Preview, check the typed values, save, then bind.'};
 return {tool:'configure_file_dataset',arguments:{fileId:file.id,name:'text_'+stem+'_s'+start.section+'_r'+start.row,
  mode:'snapshot',expectedVersion:0,preview:true,spec:{section:start.section,startRow:start.row,endRow:end.row,columns:[{key:'passage',type:'text',title:'Source passage',column:1}]}},
  guidance:'Preview this range, adjust its source bounds or name as needed, then save with preview:false. The extractor reads full text and preserves source row references.'};
}

export function coverageBindingDiagnostics(names,verified,definitions,priorNames=[],unresolvedHelpers=[]){
 const used=new Set(),unverified=[];
 for(const name of names){
  const inputs=coveredInputs(name,verified,definitions);
  if(inputs)for(const input of inputs)used.add(input);
  else if(!priorNames.includes(name))unverified.push(name);
 }
 const missing=[...verified].filter(name=>!used.has(name));
 const diagnostics=[];
 if(missing.length){
  diagnostics.push('Could not verify reads for these saved datasets: '+missing.join(', ')+'.');
  if(unresolvedHelpers.length)diagnostics.push('The source checker could not resolve query inputs inside '+unresolvedHelpers.join(', ')+'. You can keep separate datasets and share paging logic. Put each literal SDK query in its paging callback, for example readAllPages(offset => query({dataset:"uploaded-file",name:'+JSON.stringify(missing[0])+',offset,limit:100})).');
 }
 if(unverified.length)diagnostics.push('Link the new inputs to the acquisition plan before using them: '+unverified.join(', '));
 return diagnostics;
}

export function decisionGuidance(decision){
 if(!decision)return '';
 const action=decision.status==='approved'
  ? 'Use the approved saved dataset internally and preserve its provisional status. If review was the requested outcome, confirm it was saved and tell the user they can inspect it in Datasets.'
  : 'Continue looking for originals. Keep the declined readings out of the result. Explain any remaining source gaps in plain language.';
 return action+' Complete any work the user already requested. Address the person using the Spark. Include implementation instructions or code samples only if the user asked for them. ';
}
