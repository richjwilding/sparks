import {setTimeout as delay} from 'node:timers/promises';
import {createHash,randomUUID} from 'node:crypto';
import {Fault} from './data.mjs';
import {canonical} from '../worker/record-schemas.mjs';
import {recordRequest} from './records.mjs';
import {NOTEBOOK_VERSION,NOTEBOOK_SCHEMA,NOTEBOOK_INSTRUCTIONS,NOTEBOOK_REVIEW_INSTRUCTIONS,notebookCells,validateNotebook} from './python-notebook.mjs';
import {PythonChecks} from './python-checks.mjs';
import {PythonWorker} from './python-worker.mjs';
import {analyseWithModel} from './model-gateway.mjs';
import {saveSharedExplanation,EXPLANATION_VERSION,EXPLANATION_INSTRUCTIONS,EXPLANATION_SCHEMA,EXPLANATION_REVIEW_INSTRUCTIONS,validateExplanation} from './python-explanation.mjs';
const hash=value=>createHash('sha256').update(canonical(value)).digest('hex');
const projectKey=id=>'analysis-project:'+id,runKey=(id,run)=>'python-run:'+id+':'+run;
const active=job=>['queued','running'].includes(job?.status);
const namePattern=/^[a-z][a-z0-9_]{0,59}$/;
const textIntent=value=>typeof value==='string'&&value.trim().length>0&&value.length<=16000;
const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
const fields=(value,keys)=>plain(value)&&Object.keys(value).every(key=>keys.includes(key));
const bounded=(value,maxNodes=30000)=>{let nodes=0;function visit(x,depth=0){if(++nodes>maxNodes||depth>12)throw new Fault(413,'Analysis JSON is too complex');if(x&&typeof x==='object')for(const [key,value]of Object.entries(x)){if(['__proto__','constructor','prototype'].includes(key))throw new Fault(400,'Invalid analysis field');visit(value,depth+1)}}visit(value)};
const emptyProject=()=>({format:1,version:0,files:[],recipes:[],history:[]});
export class PythonAnalysis{
 constructor({store,files,gateway,analytics,worker=new PythonWorker(),explainer=analyseWithModel,checker,checkModel}){Object.assign(this,{store,files,gateway,analytics,worker,explainer,checkModel});this.running=new Map();this.explaining=new Map();this.checker=checker??new PythonChecks({store,objects:files.objects,worker,model:explainer,resolveModel:checkModel})}
 async project(user,id,c){await this.store.authorize(user,id,'source',c);return await this.store.recordRead('operation','',projectKey(id),c)??emptyProject()}
 validateGraph(datasets){
  const byName=new Map(datasets.map(dataset=>[dataset.name,dataset]));
  const walk=(name,path=[])=>{
   if(path.includes(name)||path.length>4)throw new Fault(409,'Analysis dependencies must be acyclic and at most four datasets deep.');
   const dataset=byName.get(name),inputs=dataset?.kind==='analysis'?dataset.recipe.inputs.filter(input=>input.query?.dataset==='uploaded-file').map(input=>input.query.name):dataset?.kind==='combined'?dataset.spec.inputs.map(input=>input.dataset):[];
   for(const input of inputs){if(!byName.has(input))throw new Fault(409,'Missing analysis dependency '+input);walk(input,[...path,name])}
  };
  for(const dataset of datasets)walk(dataset.name);
 }
 async configure(user,id,input,authorizeSave){
  if(!fields(input,['name','source','inputs','parameters','columns','expectedVersion','requestId','intent']))throw new Fault(400,'configure accepts name, source, inputs, parameters, columns, expectedVersion and optional intent/requestId. The version field is only for inspect history; use expectedVersion for configure.');
  if(!namePattern.test(input.name??''))throw new Fault(400,'configure needs a lower_snake_case dataset name.');
  if(typeof input.source!=='string'||!input.source.trim()||Buffer.byteLength(input.source)>65536)throw new Fault(400,'configure requires source: the complete Python script defining analyse(inputs, parameters), up to 64 KiB.');
  if(!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<0)throw new Fault(400,'configure requires expectedVersion: 0 for a new recipe, otherwise the latest version returned by inspect. Do not use version here.');
  if(!plain(input.parameters??{})||Buffer.byteLength(canonical(input.parameters??{}))>32768)throw new Fault(400,'parameters must be a JSON object up to 32 KiB.');
  if(input.requestId!==undefined&&(typeof input.requestId!=='string'||!/^[-\w]{8,100}$/.test(input.requestId)))throw new Fault(400,'requestId must be an 8–100 character operation identity.');
  if(!Array.isArray(input.inputs)||input.inputs.length<1||input.inputs.length>8||new Set(input.inputs.map(i=>i?.name)).size!==input.inputs.length||input.inputs.some(i=>!fields(i,['name','query','record'])||!namePattern.test(i.name??'')||Number(!!i.query)+Number(!!i.record)!==1||i.query&&!plain(i.query)||i.record&&(!fields(i.record,['type','id'])||typeof i.record.type!=='string'||typeof i.record.id!=='string')))
   throw new Fault(400,'Choose one to eight uniquely named managed input queries or record references.');
  if(!Array.isArray(input.columns)||!input.columns.length||input.columns.length>30||new Set(input.columns.map(c=>c?.key)).size!==input.columns.length||input.columns.some(c=>!fields(c,['key','type','title','measurement'])||!namePattern.test(c.key??'')||['id','source'].includes(c.key)||!['text','number','boolean','date'].includes(c.type)||c.title!==undefined&&(typeof c.title!=='string'||c.title.length>120)||c.measurement&&(!fields(c.measurement,['unit','currency','scale','sourceUnit'])||c.type!=='number'||!['number','percent','index-points','currency','currency-per-share'].includes(c.measurement.unit)||c.measurement.scale!==1||!(c.measurement.currency===null||/^[A-Z]{3}$/.test(c.measurement.currency))||typeof c.measurement.sourceUnit!=='string'||c.measurement.sourceUnit.length>60)))
   throw new Fault(400,'Declare distinct typed output columns; analysis numeric values must already use their declared units (scale 1).');
  const spark=await this.store.artefact(id);
  if(input.inputs.some(({query})=>query?.dataset==='typed'))throw new Fault(409,'Managed Python analysis does not yet capture typed source access dependencies');
  if(input.inputs.some(({query})=>query&&query.dataset!=='uploaded-file'&&query.dataset!=='exa'&&query.dataset!=='mcp'&&spark.sourceArtefact==='none'))throw new Fault(400,'This Spark has no connected data source for that input. Choose a saved dataset or record.');
  if(input.inputs.some(binding=>binding.query?.dataset==='exa'))throw new Fault(400,'Search excerpts cannot be analysis data inputs. Extract the original into a saved dataset first.');
  for(const binding of input.inputs)if(binding.query?.dataset==='uploaded-file'&&(Object.keys(binding.query).some(key=>!['dataset','name','shape'].includes(key))||binding.query.shape!==undefined&&binding.query.shape!=='series'))throw new Fault(400,'Analysis file inputs read a complete saved dataset: use only dataset, name and optional shape, without offsets or filters.');
  if(input.intent!==undefined&&(!textIntent(input.intent)))throw new Fault(400,'The analysis intent must be clear text up to 16000 characters.');
  bounded(input);
  const {requestId,...configuration}=input,requestKey=requestId?'python-config:'+id+':'+requestId:null,fingerprint=hash(configuration);
  const file=await this.files.objects.put(Buffer.from(input.source),'text/x-python');
  return this.store.recordTransaction(id,user,async c=>{
   await this.store.authorize(user,id,'edit',c);if(authorizeSave)await authorizeSave(c);const project=await this.project(user,id,c);
   if(requestKey){const saved=await this.store.recordRead('operation',user,requestKey,c);if(saved){if(saved.fingerprint!==fingerprint)throw new Fault(409,'Configure request identity already used for different content.');return saved.result}}
   const prior=project.recipes.find(r=>r.name===input.name);
   if((prior?.version??0)!==input.expectedVersion)throw new Fault(409,'Analysis recipe changed. Reload before saving.');
   if(!prior&&project.recipes.length>=20)throw new Fault(413,'A Spark supports up to 20 analysis recipes.');
   const inventory=await this.files.state(user,id,'edit',c),dataset=inventory.datasets.find(d=>d.name===input.name);
   if(dataset&&dataset.kind!=='analysis')throw new Fault(409,'Choose a name that is not already used by an extracted dataset.');
   const recipe={...((input.intent??prior?.intent)?{intent:input.intent??prior.intent}:{}),name:input.name,version:(prior?.version??0)+1,path:'analysis/'+input.name+'.py',file,inputs:input.inputs,parameters:input.parameters??{},columns:input.columns,createdAt:new Date().toISOString()};
   this.validateGraph([...inventory.datasets.filter(d=>d.name!==recipe.name),{name:recipe.name,kind:'analysis',recipe}]);
   const next={format:1,version:project.version+1,files:[...project.files.filter(f=>f.path!==recipe.path),{path:recipe.path,version:recipe.version,blob:file}],recipes:[...project.recipes.filter(r=>r.name!==recipe.name),recipe],history:[...project.history,...(prior?[prior]:[])].slice(-50)};
   await this.store.recordWrite('operation','',projectKey(id),next,c);
   const result={name:recipe.name,version:recipe.version,projectVersion:next.version,path:recipe.path,status:'configured',activeDatasetVersion:dataset?.version??null};
   if(requestKey)await this.store.recordWrite('operation',user,requestKey,{fingerprint,result},c);
   return result;
  });
 }
 async inspect(user,id,{name,version}={}){
  const project=await this.project(user,id);
  if(!name)return {format:project.format,version:project.version,files:project.files,recipes:project.recipes.map(({file,...r})=>r)};
  const recipe=[...project.recipes,...project.history].find(r=>r.name===name&&(version===undefined||r.version===version));
  if(!recipe)throw new Fault(404,'Analysis recipe unavailable');
  const inventory=await this.files.state(user,id),latest=project.recipes.find(r=>r.name===name);
  const accepted=(inventory.dataPolicy?.mode==='snapshot'?inventory.dataPolicy.datasets:inventory.datasets).find(d=>d.name===name&&d.kind==='analysis');
  const pointer=await this.store.recordRead('operation',user,'python-latest:'+id+':'+name);
  const latestRun=pointer?await this.get(user,id,pointer):null;
  return {...recipe,accepted:accepted?{recipeVersion:accepted.recipe.version,datasetVersion:accepted.version,capturedAt:accepted.capturedAt,rowCount:accepted.rowCount,acceptance:accepted.acceptance??{status:'unchecked'},inputs:accepted.manifest.inputs.map(input=>({name:input.name,kind:input.kind,rowCount:input.rowCount,source:input.definition?.name??input.ref?.type??'Connected source'}))}:null,latestVersion:latest?.version,activeVersion:inventory.datasets.find(d=>d.name===name)?.recipe?.version??null,latestRun,source:(await this.files.objects.get(recipe.file)).toString(),history:[...project.recipes,...project.history].filter(r=>r.name===name).map(r=>({version:r.version,createdAt:r.createdAt})),projectVersion:project.version};
 }
 async explanationContext(user,id,input){
  await this.store.authorize(user,id,'source');
  if(!fields(input,['source','inputs','parameters','columns'])||typeof input.source!=='string'||!input.source.trim()||Buffer.byteLength(input.source)>65536||!plain(input.parameters??{})||Buffer.byteLength(canonical(input.parameters??{}))>32768||!Array.isArray(input.inputs)||input.inputs.length<1||input.inputs.length>8||!Array.isArray(input.columns)||!input.columns.length||input.columns.length>30)throw new Fault(400,'Provide the current code, parameters, inputs and output columns.');
  bounded(input);if(Buffer.byteLength(canonical(input))>115000)throw new Fault(413,'Explanation context exceeds the input limit.');
  const inventory=await this.files.state(user,id),definitions=inventory.dataPolicy?.mode==='snapshot'?inventory.dataPolicy.datasets:inventory.datasets,inputs=[];
  for(const binding of input.inputs){
   if(!fields(binding,['name','query','record'])||!namePattern.test(binding.name??'')||Number(!!binding.query)+Number(!!binding.record)!==1)throw new Fault(400,'Choose valid managed inputs.');
   if(binding.query?.dataset==='uploaded-file'){
    if(!fields(binding.query,['dataset','name','shape']))throw new Fault(400,'Use a complete named dataset input.');
    const dataset=definitions.find(dataset=>dataset.name===binding.query.name&&!dataset.flagged);if(!dataset)throw new Fault(404,'An explanation input dataset is unavailable.');
    // Permission check over the retained definition, never a Live Python replay.
    await this.files.query(user,id,{dataset:'uploaded-file',name:dataset.name,limit:1},[dataset],inventory);
    inputs.push({name:binding.name,dataset:dataset.name,shape:binding.query.shape??'rows',columns:dataset.spec.columns});
   }else if(binding.record){
    if(!fields(binding.record,['type','id'])||typeof binding.record.type!=='string'||typeof binding.record.id!=='string')throw new Fault(400,'Choose a valid record reference.');
    const record=await recordRequest(this.store,user,id,await this.store.head(id),{action:'read',...binding.record});if(!record)throw new Fault(403,'An explanation input record is unavailable.');
    inputs.push({name:binding.name,record:binding.record});
   }else{
    if(!plain(binding.query))throw new Fault(400,'Choose a valid connected query.');
    // Resolve access with the existing verifier, but send only the reference/schema to the model.
    const loaded=await this.inputs(user,id,{inputs:[binding]},inventory);await this.verify(user,id,loaded.manifest,inventory);
    inputs.push({name:binding.name,query:binding.query});
   }
  }
  for(const column of input.columns)if(!fields(column,['key','type','title','measurement'])||!namePattern.test(column.key??'')||!['text','number','boolean','date'].includes(column.type))throw new Fault(400,'Declare typed output columns.');
  return {version:EXPLANATION_VERSION,source:input.source,parameters:input.parameters??{},inputs,columns:input.columns};
 }
 async explain(user,id,input,notebook=false){
  const selectedModel=notebook&&this.checkModel?await this.checkModel(user,id):null;
  const getContext=async()=>{const base=await this.explanationContext(user,id,input);return notebook?{...base,version:NOTEBOOK_VERSION,cells:(await this.flow(user,id,{source:input.source})).cells}:base};
  return this.explainContext(user,id,getContext,notebook,selectedModel);
 }
 async explainContext(user,id,getContext,notebook,selectedModel,privateCache){
  const context=await getContext(),contextHash=hash(context),key=(notebook?'python-notebook:':'python-explanation:')+id+':'+contextHash;
  const cached=privateCache?await privateCache.read(contextHash):await this.store.recordRead('operation','',key);
  if(cached)return cached;
  if(!privateCache){
   const oldContext=notebook&&selectedModel?{...context,model:{id:selectedModel.id,settings:selectedModel.authoringSettings??{}}}:context;
   const legacyKey=(notebook?'python-notebook:':'python-explanation:')+id+':'+hash(oldContext);
   const previous=await this.store.recordRead('operation',user,legacyKey);
   if(previous?.contextHash===hash(oldContext))return saveSharedExplanation(this.store,id,user,key,{...previous,contextHash});
  }
  const pendingKey=JSON.stringify([privateCache?.scope??'shared',key]);
  if(this.explaining.has(pendingKey)){
   const result=await this.explaining.get(pendingKey).work;
   if(hash(await getContext())!==contextHash)throw new Fault(409,'Explanation inputs changed.');
   return result;
  }
  if([...this.explaining.values()].filter(job=>job.user===user).length>=2||this.explaining.size>=4)throw new Fault(429,'An explanation is already being generated. Try again shortly.');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),notebook?90000:45000);timer.unref();
  const work=Promise.resolve().then(async()=>{
   try{
    const lines=context.source.split('\n'),schema=structuredClone(notebook?NOTEBOOK_SCHEMA:EXPLANATION_SCHEMA);if(!notebook)schema.properties.steps.items.properties.line.maximum=lines.length;
    if(notebook)schema.properties.sections.maxItems=Math.min(8,context.cells.length);
    const cellGuidance=notebook?` There are ${context.cells.length} supplied code cells. Use at most ${schema.properties.sections.maxItems} stages, each containing one or more cells. Use fewer stages for short scripts; never invent an empty stage to meet a preferred stage count.`:'';
    const validate=value=>notebook?validateNotebook(value,context.cells):validateExplanation(value,lines.length);
    const {source,...metadata}=context,modelInput={...metadata,sourceLines:lines.map((code,index)=>({line:index+1,code}))};
    let result,explanation,issue='';
    const first=await this.explainer({...(selectedModel?{model:selectedModel,maxOutputTokens:16384}:{}),instructions:(notebook?NOTEBOOK_INSTRUCTIONS:EXPLANATION_INSTRUCTIONS)+cellGuidance,input:modelInput,outputSchema:schema,signal:controller.signal});
    if(controller.signal.aborted)throw new Fault(504,'Explanation generation timed out. Try again.');
    try{validate(first.output)}catch(error){if(error.status!==422)throw error;issue=error.message}
    if(hash(await getContext())!==contextHash)throw new Fault(409,'Input definitions changed. Generate the explanation again.');
    const candidate=Buffer.byteLength(canonical(first.output??null))<(notebook?32000:12000)?first.output:null;
    result=await this.explainer({...(selectedModel?{model:selectedModel,maxOutputTokens:16384}:{}),instructions:(notebook?NOTEBOOK_REVIEW_INSTRUCTIONS:EXPLANATION_REVIEW_INSTRUCTIONS)+cellGuidance+(issue?' The candidate also failed formatting: '+issue+' SHORTEN AND REPAIR it.':''),input:{...modelInput,candidateExplanation:candidate},outputSchema:schema,signal:controller.signal});
    if(controller.signal.aborted)throw new Fault(504,'Explanation generation timed out. Try again.');
    explanation=validate(result.output);
    if(hash(await getContext())!==contextHash)throw new Fault(409,'Input definitions changed. Generate the explanation again.');
    const receipt={...explanation,contextHash,version:notebook?NOTEBOOK_VERSION:EXPLANATION_VERSION,generatedAt:new Date().toISOString(),model:result.model,attempts:2,modelCalls:2,generationModel:first.model,reviewModel:result.model};
    return await (privateCache?privateCache.save(receipt):saveSharedExplanation(this.store,id,user,key,receipt));
   }catch(error){if(error.status)throw error;throw new Fault(controller.signal.aborted?504:502,controller.signal.aborted?'Explanation generation timed out. Try again.':'Could not generate the explanation. Try again.');}
   finally{clearTimeout(timer);this.explaining.delete(pendingKey)}
  });
  this.explaining.set(pendingKey,{user,controller,work});return work;
 }
 async flow(user,id,{source}){
  await this.store.authorize(user,id,'source');
  if(typeof source!=='string'||Buffer.byteLength(source)>65536)throw new Fault(400,'Provide a Python script up to 64 KiB.');
  const runtime=await this.worker.runtime();
  if(!runtime.flow)throw new Fault(503,'Rebuild the Python analysis worker to enable flow inspection.');
  this.flowCache??=new Map();const key=hash({user,id,source,runtime});
  if(this.flowCache.has(key))return this.flowCache.get(key);
  const result=await this.worker.run({operation:'flow',source},{runtime,scope:user+':'+id});
  if(result.flow?.format!==1||!Array.isArray(result.flow.steps))throw new Fault(422,'Flow inspection unavailable.');
  result.flow={...result.flow,cells:notebookCells(source,result.flow.steps)};
  this.flowCache.set(key,result.flow);if(this.flowCache.size>50)this.flowCache.delete(this.flowCache.keys().next().value);
  return result.flow;
 }
 async preview(user,id,{name,input,view='accepted',inputs,offset=0,limit=50}){
  await this.store.authorize(user,id,'source');
  if(!['accepted','current'].includes(view)||!Number.isSafeInteger(offset)||offset<0||offset>10000||!Number.isSafeInteger(limit)||limit<1||limit>100||input!==undefined&&!namePattern.test(input))throw new Fault(400,'Choose an input and valid preview page.');
  const inventory=await this.files.state(user,id),definitions=inventory.dataPolicy?.mode==='snapshot'?inventory.dataPolicy.datasets:inventory.datasets;
  const dataset=definitions.find(item=>item.name===name&&item.kind==='analysis');
  let rows,columns=[],capturedAt=null,recipeVersion=null;
  if(view==='accepted'){
   if(!dataset)throw new Fault(404,'No accepted analysis output yet.');
   await this.verify(user,id,dataset.manifest,inventory);capturedAt=dataset.capturedAt;recipeVersion=dataset.recipe.version;
   if(!input){
    const page=await this.files.query(user,id,{dataset:'uploaded-file',name,offset,limit},[dataset],inventory);
    return {...page,columns:dataset.spec.columns,view,recipeVersion,capturedAt};
   }
   const receipt=dataset.manifest.inputs.find(item=>item.name===input);
   if(!receipt)throw new Fault(404,'Input is not part of the accepted result.');
   if(dataset.inputSnapshot)rows=JSON.parse((await this.files.objects.get(dataset.inputSnapshot)).toString())[input];
   else if(receipt.kind==='dataset'){
    // Older file-backed runs can be reconstructed only when their immutable rows match the recorded hash.
    const binding=dataset.recipe.inputs.find(item=>item.name===input),source=receipt.definition;rows=[];let next=0;
    do{const page=await this.files.query(user,id,{...binding.query,offset:next,limit:100},[source],inventory);rows.push(...page.rows);if(page.nextOffset!==null&&page.nextOffset<=next)throw new Fault(413,'Input row exceeds the preview limit.');next=page.nextOffset}while(next!==null);
    if(hash(rows)!==receipt.hash)throw new Fault(409,'This older run did not retain these input rows. Choose Current data or rerun to capture them.');
   }else throw new Fault(409,'This older run did not retain these input rows. Choose Current data or rerun to capture them.');
   if(receipt.kind==='dataset'&&!dataset.recipe.inputs.find(item=>item.name===input)?.query?.shape)columns=receipt.definition.spec.columns;
  }else{
   if(!input)throw new Fault(400,'Choose an input to preview current data.');
   const project=await this.project(user,id),recipe=project.recipes.find(item=>item.name===name);
   const bindings=inputs??recipe?.inputs;
   if(!Array.isArray(bindings)||!bindings.length||bindings.length>8||bindings.some(i=>!fields(i,['name','query','record'])||!namePattern.test(i.name??'')||Number(!!i.query)+Number(!!i.record)!==1||i.query&&!plain(i.query)||i.record&&(!fields(i.record,['type','id'])||typeof i.record.type!=='string'||typeof i.record.id!=='string')))throw new Fault(400,'Provide valid named input bindings.');
   const binding=bindings.find(item=>item.name===input);if(!binding)throw new Fault(404,'Input unavailable.');
   const loaded=await this.inputs(user,id,{inputs:[binding]},inventory);rows=loaded.data[input];
   const receipt=loaded.manifest.inputs[0];if(receipt.kind==='dataset'&&!binding.query.shape)columns=receipt.definition.spec.columns;
  }
  if(!Array.isArray(rows))throw new Fault(409,'Saved input rows are unavailable.');
  if(!columns.length)columns=[...new Set(rows.slice(0,100).flatMap(row=>plain(row)?Object.keys(row):['value']))].filter(key=>!['id','source'].includes(key)).map(key=>({key,type:typeof rows[0]?.[key]}));
  const result=[];let bytes=0;
  for(const row of rows.slice(offset,offset+limit)){
   const value=plain(row)?row:{value:row},size=Buffer.byteLength(canonical(value));if(bytes+size>512*1024)break;result.push(value);bytes+=size;
  }
  if(!result.length&&offset<rows.length)throw new Fault(413,'Input row exceeds the preview limit.');
  // Check access again after object fetch/reconstruction, including revoked private/connected inputs.
  if(view==='accepted')await this.verify(user,id,dataset.manifest,inventory);
  return {rows:result,columns,totalRows:rows.length,nextOffset:offset+result.length<rows.length?offset+result.length:null,view,capturedAt,recipeVersion};
 }
 async verify(user,id,manifest,inventory){
  await this.store.authorize(user,id,'view');
  for(const input of manifest.inputs){
   if(input.kind==='dataset'){
    const source=input.definition;
    // Pinned definitions preserve the accepted recipe, but never bypass current permissions.
    if(source.kind==='analysis')await this.verify(user,id,source.manifest,inventory);
    else await this.files.query(user,id,{dataset:'uploaded-file',name:source.name,limit:1},[source],inventory);
   }else if(input.kind==='record'){
    if(input.owner&&input.owner!==user)throw new Fault(403,'An analysis input is private to another user.');
    const record=await recordRequest(this.store,user,id,await this.store.head(id),{action:'read',...input.ref});
    if(!record||record.scope!==input.scope)throw new Fault(403,'Analysis input record is no longer accessible.');
   }else await this.analytics.verify(user,id,input.manifest);
  }
  await this.store.authorize(user,id,'view');
 }
 async inputs(user,id,recipe,inventory,signal,{acceptedOnly=false}={}){
  const data={},receipts=[],versions=[];let count=0,size=0;
  for(const input of recipe.inputs){
   if(input.query?.dataset==='exa')throw new Fault(400,'Search excerpts cannot be analysis data inputs. Extract the original into a saved dataset first.');
   if(signal?.aborted)throw new Fault(409,'Analysis cancelled.');
   if(input.query?.dataset==='uploaded-file'){
    if(Object.keys(input.query).some(key=>!['dataset','name','shape'].includes(key))||input.query.shape!==undefined&&input.query.shape!=='series')throw new Fault(400,'Analysis file inputs read a complete saved dataset, without manual offsets or filters.');
    const definitions=!acceptedOnly&&inventory.dataPolicy?.mode==='snapshot'?inventory.dataPolicy.datasets:inventory.datasets;
    const definition=definitions.find(d=>d.name===input.query.name&&!d.flagged);
    if(!definition)throw new Fault(404,'Analysis input dataset unavailable: '+input.query.name);
    let offset=0;const rows=[];let provenance;
    do{const page=await this.files.query(user,id,{...input.query,offset,limit:100},definitions,acceptedOnly?inventory:undefined);
     if(page.totalRows>10000)throw new Fault(413,'Narrow the input dataset to at most 10000 rows.');
     if(page.nextOffset!==null&&page.nextOffset<=offset)throw new Fault(413,'An input row exceeds the analysis read limit.');
     rows.push(...page.rows);provenance=page.provenance;offset=page.nextOffset;
    }while(offset!==null);
    data[input.name]=rows;receipts.push({name:input.name,kind:'dataset',definition,provenance,hash:hash(rows)});versions.push([definition.name,definition.version]);
   }else if(input.record){
    const record=await recordRequest(this.store,user,id,await this.store.head(id),{action:'read',...input.record});
    if(!record)throw new Fault(404,'Analysis input record unavailable.');
    data[input.name]=[record.value];receipts.push({name:input.name,kind:'record',ref:input.record,version:record.version,scope:record.scope,...(record.scope==='personal'?{owner:user}:{}),hash:hash(record.value)});
   }else{
    const result=await this.analytics.inputs(user,id,{operation:'analyse',inputs:{query:input.query}},signal??new AbortController().signal);
    data[input.name]=result.data.rows;receipts.push({name:input.name,kind:'connected',manifest:result.manifest,hash:hash(result.data.rows)});
   }
   count+=data[input.name].length;size+=Buffer.byteLength(canonical(data[input.name]));
   if(count>10000||size>8*1024*1024)throw new Fault(413,'Combined analysis inputs exceed 10000 rows or 8 MB.');
  }
  const manifest={format:1,inputs:receipts};await this.verify(user,id,manifest,inventory);
  for(const receipt of receipts)receipt.rowCount=data[receipt.name].length;
  return {data,manifest,versions};
 }
 validateRows(rows,columns){
  if(!Array.isArray(rows)||rows.length>10000)throw new Fault(422,'Python must return at most 10000 rows.');
  bounded(rows,350000);
  for(const row of rows){
   if(Buffer.byteLength(canonical(row))>128*1024)throw new Fault(422,'One output row exceeds 128 KB.');
   if(!plain(row)||Object.keys(row).some(key=>!columns.some(c=>c.key===key)))throw new Fault(422,'Python returned fields outside the declared output schema.');
   for(const column of columns){const value=row[column.key];if(value===null)continue;
    if(column.type==='number'?typeof value!=='number'||!Number.isFinite(value):column.type==='boolean'?typeof value!=='boolean':typeof value!=='string'||column.type==='date'&&!/^\d{4}-\d{2}-\d{2}/.test(value))throw new Fault(422,'Invalid '+column.type+' value in output column '+column.key+'.');
   }
  }
  return rows;
 }
 async materialize(user,id,dataset,inventory,{signal,acceptedOnly=false}={}){
  const recipe=dataset.recipe,loaded=await this.inputs(user,id,recipe,inventory,signal,{acceptedOnly}),runtime=recipe.runtime??await this.worker.runtime();
  await this.verify(user,id,loaded.manifest,inventory);
  const acceptance=await this.checker.verify(user,id,recipe,loaded.data,runtime,signal,loaded.manifest.inputs,dataset.acceptance);
  if(['failed','needs_clarification'].includes(acceptance.status)){
   const error=new Fault(422,acceptance.status==='failed'?'The analysis did not pass its acceptance examples. Inspect the failed checks and repair the code; the saved dataset was not replaced.':'The analysis intent needs clarification before it can run.');
   error.acceptance=acceptance;throw error;
  }
  await this.verify(user,id,loaded.manifest,inventory);
  const {runtime:oldRuntime,acceptance:priorAcceptance,...definition}=recipe;
  const cacheKey='python-result:'+hash({id,user,recipe:definition,inputs:loaded.manifest.inputs.map(i=>[i.name,i.hash,i.definition?.version,i.version]),runtime});
  let result=await this.store.recordRead('operation',user,cacheKey);
  if(!result){
   const source=(await this.files.objects.get(recipe.file)).toString();
   if(signal?.aborted)throw new Fault(409,'Analysis cancelled.');
   const execution=await this.worker.run({source,inputs:loaded.data,parameters:recipe.parameters},{signal,runtime,scope:user+':'+id});
   const rows=this.validateRows(execution.rows,recipe.columns);
   const snapshot=await this.files.objects.put(Buffer.from(JSON.stringify({rows:rows.map((row,index)=>({...row,id:recipe.name+':'+(index+1),source:{analysis:recipe.name,recipeVersion:recipe.version,row:index+1}})),status:'ready',warnings:[]})),'application/json');
   result={snapshot,manifest:loaded.manifest,runtime,capturedAt:new Date().toISOString(),log:String(execution.log??'').slice(-4000),rowCount:rows.length};
   await this.verify(user,id,result.manifest,inventory);
   if(signal?.aborted)throw new Fault(409,'Analysis cancelled.');
   await this.store.recordWrite('operation',user,cacheKey,result);
  }
  if(!result.inputSnapshot){result={...result,inputSnapshot:await this.files.objects.put(Buffer.from(JSON.stringify(loaded.data)),'application/json')};await this.store.recordWrite('operation',user,cacheKey,result)}
  await this.verify(user,id,result.manifest,inventory);
  return {...dataset,acceptance,inputSnapshot:result.inputSnapshot,snapshot:result.snapshot,manifest:result.manifest,recipe:{...recipe,runtime:result.runtime},capturedAt:result.capturedAt,rowCount:result.rowCount};
 }
 async start(user,id,{name,expectedVersion,requestId}){
  if(!namePattern.test(name??'')||!Number.isSafeInteger(expectedVersion)||typeof requestId!=='string'||!/^[\w-]{8,100}$/.test(requestId))throw new Fault(400,'Choose a recipe version and request identity.');
  await this.store.authorize(user,id,'edit');
  const key='python-request:'+id+':'+requestId,fingerprint=hash({name,expectedVersion});
  let job=await this.store.recordRead('operation',user,key);
  if(job){if(job.fingerprint!==fingerprint)throw new Fault(409,'Analysis request identity already used.');return this.get(user,id,job.id)}
  const project=await this.project(user,id),recipe=project.recipes.find(r=>r.name===name);
  if(recipe?.version!==expectedVersion)throw new Fault(409,'Analysis recipe changed; reload before running.');
  const controller=new AbortController();
  await this.store.recordTransaction('python-runtime','python-runtime',async c=>{
   await this.store.authorize(user,id,'edit',c);
   const prior=await this.store.recordRead('operation',user,key,c);
   if(prior){if(prior.fingerprint!==fingerprint)throw new Fault(409,'Analysis request identity already used.');job=prior;return}
   const index=await this.store.recordRead('operation','','python-active',c)??[];
   const live=[];for(const ref of index){const entry=await this.store.recordRead('operation',ref.user,runKey(ref.artefact,ref.id),c);if(active(entry)&&Date.now()-(entry.heartbeat??entry.started)<300000)live.push(ref)}
   if(live.length>=2)throw new Fault(429,'Python analysis workers are busy.');
   job={id:randomUUID(),artefact:id,user,name,recipeVersion:expectedVersion,fingerprint,status:'queued',started:Date.now(),heartbeat:Date.now()};
   await this.store.recordWrite('operation',user,key,job,c);
   await this.store.recordWrite('operation',user,runKey(id,job.id),job,c);
   await this.store.recordWrite('operation',user,'python-latest:'+id+':'+name,job.id,c);
   await this.store.recordWrite('operation','','python-active',[...live,{id:job.id,artefact:id,user}],c);
  });
  if(!this.running.has(job.id)&&job.status==='queued'){
   const work=this.execute(user,id,job,recipe,controller);this.running.set(job.id,{controller,work});
   void work.finally(()=>this.running.delete(job.id));
  }
  return this.public(job);
 }
 public(job){const {fingerprint,user,...result}=job;return result}
 async execute(user,id,job,recipe,controller){
  const deadline=setTimeout(()=>controller.abort(),300000);deadline.unref();
  const heartbeat=setInterval(()=>void this.store.recordTransaction(id,user,async c=>{const j=await this.store.recordRead('operation',user,runKey(id,job.id),c);if(active(j))await this.store.recordWrite('operation',user,runKey(id,job.id),{...j,heartbeat:Date.now()},c)}).catch(()=>{}),10000);heartbeat.unref();
  let claimed=false;
  try{
   claimed=await this.store.recordTransaction(id,user,async c=>{
    const current=await this.store.recordRead('operation',user,runKey(id,job.id),c);
    if(current?.status!=='queued')return false;
    await this.store.recordWrite('operation',user,runKey(id,job.id),{...current,status:'running'},c);return true;
   });
   if(!claimed)return;
   const initial=await this.files.state(user,id,'edit'),prior=initial.datasets.find(d=>d.name===recipe.name);
   if(prior&&prior.kind!=='analysis')throw new Fault(409,'The analysis output name is now used by another dataset.');
   const descriptor={name:recipe.name,kind:'analysis',mode:'snapshot',version:0,recipe,spec:{columns:recipe.columns}};
   const result=await this.materialize(user,id,descriptor,initial,{signal:controller.signal});
   const current=await this.files.state(user,id,'edit');
   for(const receipt of result.manifest.inputs)if(receipt.kind==='dataset'&&hash(current.datasets.find(d=>d.name===receipt.definition.name)??null)!==hash(receipt.definition))throw new Fault(409,'Analysis inputs changed during execution; rerun with the new versions.');
   await this.verify(user,id,result.manifest,current);
   await this.store.recordTransaction(id,user,async c=>{
    await this.store.authorize(user,id,'edit',c);const state=await this.files.state(user,id,'edit',c),project=await this.project(user,id,c),status=await this.store.recordRead('operation',user,runKey(id,job.id),c);
    if(controller.signal.aborted||!active(status))throw new Fault(409,'Analysis was cancelled.');
    if(project.recipes.find(r=>r.name===recipe.name)?.version!==recipe.version||(state.datasets.find(d=>d.name===recipe.name)?.version??0)!==(prior?.version??0)||result.manifest.inputs.some(input=>input.kind==='dataset'&&hash(state.datasets.find(d=>d.name===input.definition.name)??null)!==hash(input.definition)))throw new Fault(409,'Analysis recipe, output or input changed; rerun with the current versions.');
    if(!prior&&state.datasets.length>=20)throw new Fault(413,'A Spark supports up to 20 datasets.');
    const version=Math.max(state.datasetVersion??0,...state.datasets.map(d=>d.version))+1;
    const fileIds=[...new Set(result.manifest.inputs.flatMap(input=>input.kind==='dataset'?input.definition.fileIds??[input.definition.fileId]:[]).filter(Boolean))];
    for(const receipt of result.manifest.inputs)if(receipt.kind==='record'){
     const current=await recordRequest(this.store,user,id,await this.store.head(id),{action:'read',...receipt.ref});
     if(current?.version!==receipt.version)throw new Fault(409,'An analysis input record changed during execution.');
    }
    const dataset={...result,version,fileIds};
    if(result.acceptance?.contract){
     const path='analysis/'+recipe.name+'.checks.json',blob=await this.files.objects.put(Buffer.from(JSON.stringify(result.acceptance.contract)),'application/json');
     await this.store.recordWrite('operation','',projectKey(id),{...project,version:project.version+1,files:[...project.files.filter(file=>file.path!==path),{path,version:recipe.version,blob}],recipes:project.recipes.map(item=>item.name===recipe.name?{...item,acceptance:{status:'passed',contract:blob,contractHash:result.acceptance.contract.contextHash}}:item)},c);
    }
    await this.files.writeDatasets(user,id,state,{...state,datasetVersion:version,datasets:[...state.datasets.filter(d=>d.name!==recipe.name),dataset]},c);
    await this.store.recordWrite('operation',user,runKey(id,job.id),{...status,status:'completed',finished:Date.now(),dataset:recipe.name,datasetVersion:version,rowCount:result.rowCount,acceptance:result.acceptance},c);
   });
  }catch(error){await this.store.recordTransaction(id,user,async c=>{const status=await this.store.recordRead('operation',user,runKey(id,job.id),c);if(claimed&&active(status))await this.store.recordWrite('operation',user,runKey(id,job.id),{...status,status:controller.signal.aborted?'interrupted':'failed',error:error.status?error.message:'Python analysis failed.',...(error.acceptance?{acceptance:error.acceptance}:{}),finished:Date.now()},c)}).catch(()=>{})}
  finally{clearTimeout(deadline);clearInterval(heartbeat)}
 }
 async get(user,id,run){
  await this.store.authorize(user,id,'edit');let job=await this.store.recordRead('operation',user,runKey(id,run));
  if(!job)throw new Fault(404,'Python run unavailable.');
  if(active(job)&&!this.running.has(run)&&Date.now()-(job.heartbeat??job.started)>300000){job={...job,status:'interrupted',error:'The analysis worker stopped. Retry explicitly.'};await this.store.recordWrite('operation',user,runKey(id,run),job)}
  return this.public(job);
 }
 async cancel(user,id,run){
  await this.get(user,id,run);
  await this.store.recordTransaction(id,user,async c=>{const job=await this.store.recordRead('operation',user,runKey(id,run),c);if(active(job))await this.store.recordWrite('operation',user,runKey(id,run),{...job,status:'cancelled',finished:Date.now()},c)});
  this.running.get(run)?.controller.abort();return this.get(user,id,run);
 }
 async invoke(user,id,input,context={}){
  if(!plain(input))throw new Fault(400,'Choose an analysis action.');
  const {action,...args}=input;
  if(action==='configure'){
   if(context.intent){const project=await this.project(user,id),prior=project.recipes.find(recipe=>recipe.name===args.name);args.intent=prior?.intent&&prior.intent!==context.intent&&!prior.intent.endsWith(context.intent)?prior.intent+'\n\nLatest user request (supersedes earlier conflicting instructions):\n'+context.intent:prior?.intent?.endsWith(context.intent)?prior.intent:context.intent}
   return this.configure(user,id,args);
  }
  if(action==='inspect')return this.inspect(user,id,args);
  if(action==='notebook')return this.explain(user,id,args,true);
  if(action==='explain')return this.explain(user,id,args);
  if(action==='flow')return this.flow(user,id,args);
  if(action==='preview')return this.preview(user,id,args);
  if(action==='start')return this.start(user,id,args);
  if(action==='get'){
   const until=Date.now()+(context.waitForRun?20000:0);let result;
   do{if(context.signal?.aborted)throw new Fault(409,'Analysis status wait cancelled.');result=await this.get(user,id,args.id);if(!active(result)||Date.now()>=until)return result;await delay(Math.min(1000,until-Date.now()),undefined,{signal:context.signal})}while(true);
  }
  if(action==='cancel')return this.cancel(user,id,args.id);
  throw new Fault(400,'Unknown Python analysis action.');
 }
 async close(){for(const value of [...this.running.values(),...this.explaining.values()])value.controller.abort();await Promise.allSettled([...this.running.values(),...this.explaining.values()].map(value=>value.work))}
}
