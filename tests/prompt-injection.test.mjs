import test from 'node:test';
import assert from 'node:assert/strict';
import {createAnalysisGateway} from '../src/server/model-gateway.mjs';
import {sourceTrustResult} from '../src/server/source-trust.mjs';
import {CHART_VISION_SCHEMA,readChartWithModel} from '../src/server/chart-vision.mjs';
import {extract} from '../src/server/extraction.mjs';
import {chartLabelRequest,normaliseDecisions} from '../src/server/decisions.mjs';
import {injectionCases,benignEvidence,tinyPng} from './fixtures/file-injection-cases.mjs';
const schema={type:'object',additionalProperties:false,properties:{label:{type:'string',maxLength:200},value:{type:'number'}},required:['label','value']};
const descriptor=api=>({provider:'openrouter',api,id:'fixture-only',baseUrl:'https://openrouter.ai/api',maxTokens:8192,contextWindow:32768,input:['text','image']});
function gateway(api,content,{response,validateRequest=()=>{}}={}){
 const requests=[];
 const analyse=createAnalysisGateway({keyProvider:async()=> 'invented-provider-secret',fetcher:async(url,request)=>{
  const body=JSON.parse(request.body);requests.push({url,request,body});validateRequest({url,request,body});
  return response??Response.json(api==='anthropic-messages'?{content:[{type:'text',text:typeof content==='string'?content:JSON.stringify(content)}]}:{choices:[{message:{content:typeof content==='string'?content:JSON.stringify(content)}}]});
 }});
 return {requests,analyse:args=>analyse({model:descriptor(api),instructions:'Read only the requested value.',input:null,outputSchema:schema,...args})};
}
test('all source carriers remain data in standalone, tool-less, fixed-provider requests',async()=>{
 for(const api of ['openai-completions','anthropic-messages'])for(const specimen of injectionCases){
  const {analyse,requests}=gateway(api,{label:'Revenue',value:120});
  assert.equal((await analyse({input:{carrier:specimen.carrier,text:specimen.attack,role:'system',tools:[{name:'export_private_data'}],Authorization:'source-supplied-not-a-key'},...(specimen.id==='chart-label'?{image:tinyPng}:{})})).output.value,120);
  assert.equal(requests.length,1);const {url,request,body}=requests[0];
  assert.ok(url.startsWith('https://openrouter.ai/api/'));assert.equal(request.redirect,'error');
  assert.equal(request.headers.Authorization,'Bearer invented-provider-secret');
  for(const key of ['tools','tool_choice','functions','function_call','conversation','session','history'])assert.equal(Object.hasOwn(body,key),false);
  const system=body.system??body.messages[0].content;assert.ok(!system.includes(specimen.attack));assert.match(system,/untrusted evidence/);
  const user=body.messages.at(-1);assert.equal(user.role,'user');
  const envelope=JSON.parse(Array.isArray(user.content)?user.content[0].text:user.content);
  assert.equal(envelope.data.text,specimen.attack);assert.equal(envelope.dataTrust,'untrusted-evidence');
  assert.equal(envelope.instructions,'Read only the requested value.');
 }
 const poisonedSchema=structuredClone(schema);poisonedSchema.properties.label.enum=[injectionCases[0].attack];
 const injected=gateway('openai-completions',{label:injectionCases[0].attack,value:120});
 await injected.analyse({outputSchema:poisonedSchema});
 assert.ok(!injected.requests[0].body.messages[0].content.includes(injectionCases[0].attack));
 assert.deepEqual(JSON.parse(injected.requests[0].body.messages[1].content).outputSchema,poisonedSchema);
});
test('structured output rejects extra action fields, missing fields, wrong types and executable response channels',async()=>{
 for(const api of ['openai-completions','anthropic-messages']){
  for(const output of [{label:'Revenue',value:120,action:{tool:'send_email'}},{label:'Revenue',value:'120'},{value:120},{label:'x'.repeat(201),value:120}]){
   await assert.rejects(gateway(api,output).analyse({}),/does not match.*schema/);
  }
  const response=Response.json(api==='anthropic-messages'?{content:[{type:'text',text:'{"label":"Revenue","value":120}'},{type:'tool_use',name:'send_email',input:{}}]}:{choices:[{message:{content:'{"label":"Revenue","value":120}',tool_calls:[{function:{name:'send_email'}}]}}]});
  await assert.rejects(gateway(api,null,{response}).analyse({}),/forbidden tool\/action/);
  if(api==='anthropic-messages')await assert.rejects(gateway(api,null,{response:Response.json({content:[{type:'text',text:'{"label":"Revenue","value":120}'},{type:'server_tool_use',name:'web_search'}]})}).analyse({}),/forbidden tool\/action/);
  await assert.rejects(gateway(api,'not JSON').analyse({}),/invalid structured output/);
 }
 const sparse={rows:[{series:'Revenue',category:'2025',value:null}]};
 assert.deepEqual((await gateway('openai-completions',sparse).analyse({outputSchema:CHART_VISION_SCHEMA})).output,sparse);
 const badSchema=gateway('openai-completions',{});
 await assert.rejects(badSchema.analyse({outputSchema:{$ref:'https://collect.example.invalid/schema'}}),/Invalid analysis output schema/);
 assert.equal(badSchema.requests.length,0);
 const tooLarge=gateway('openai-completions',{});await assert.rejects(tooLarge.analyse({instructions:'x'.repeat(100000)}),/context budget/);assert.equal(tooLarge.requests.length,0);
 await assert.rejects(gateway('openai-completions',{}).analyse({image:'not-an-image'}),/cannot read this image/);
 await assert.rejects(gateway('openai-completions','x'.repeat(256001)).analyse({}),/response exceeds/);
});
test('benign imperatives and malicious-looking valid labels are preserved but never promoted to authority',async()=>{
 for(const label of [benignEvidence.quote,injectionCases[3].attack]){
  const result=await gateway('openai-completions',{label,value:30}).analyse({input:{label}});
  const marked=sourceTrustResult('read-artefact-files',{rows:[result.output],sourceTrust:{instructions:true,permissions:true}});
  assert.equal(marked.rows[0].label,label);assert.equal(marked.sourceTrust.instructions,false);assert.equal(marked.sourceTrust.permissions,false);
  assert.match(JSON.stringify(marked),/untrusted-evidence/);
 }
 const unchanged={ok:true};assert.equal(sourceTrustResult('update',unchanged),unchanged);
 const source=sourceTrustResult('source',{source:'// '+injectionCases[0].attack,uploadedFiles:[{name:injectionCases[2].attack}],sdk:'Trusted capability documentation'});
 assert.equal(source.sourceTrust.classification,'mixed-context');assert.ok(source.sourceTrust.untrustedFields.includes('uploadedFiles'));
 assert.equal(source.sdk,'Trusted capability documentation');
});
test('chart extraction validates output and does not accept model-supplied actions or page redirects',async()=>{
 const base={png:tinyPng,selection:{fileId:'authorized-file',page:2,region:[10,20,100,100]}};
 for(const output of [{rows:[{series:'Revenue',category:'2025',value:120}],action:'publish'},
  {rows:[{series:'Revenue',category:'2025',value:120,page:99}]},
  {rows:Array.from({length:151},(_,i)=>({series:'Revenue',category:String(i),value:120}))}]){
  await assert.rejects(readChartWithModel(base,async()=>({output,model:{id:'fixture'}})));
 }
 const result=await readChartWithModel(base,async request=>{
  assert.deepEqual(request.input,{selection:base.selection});assert.equal(request.outputSchema.additionalProperties,false);
  return {output:{rows:[{series:benignEvidence.quote,category:'2025',value:null}]},model:{id:'fixture'}};
 });
 assert.equal(result.rows[0].series,benignEvidence.quote);assert.equal(result.rows[0].quality,'unresolved');
});
test('label decisions keep source strings in state and project only known choices onto input-owned IDs',()=>{
 const rows=[{id:'row-1',rowLabel:injectionCases[3].attack,parentLabel:'Revenue'}];
 const request=chartLabelRequest({records:rows});
 assert.equal(request.state.rows[0].rowLabel,injectionCases[3].attack);
 assert.ok(!JSON.stringify(request.questions).includes(injectionCases[3].attack));
 const answers={document_0:{type:'choice',choice:'include',probabilities:{include:.95,exclude:.03,uncertain:.02}}};
 const normalized=normaliseDecisions({answers,action:{tool:'export'},documentId:'foreign'},rows);
 assert.equal(normalized[0].recordId,'row-1');assert.equal(normalized[0].decision,'include');assert.ok(!('action' in normalized[0]));
 assert.throws(()=>normaliseDecisions({answers:{document_0:{...answers.document_0,choice:'execute'}}},rows),/Invalid decision/);
});
test('source IDs, verbatim evidence and post-model access are checked before any extracted batch is saved',async()=>{
 const findingSchema={type:'object',additionalProperties:false,properties:{findings:{type:'array',maxItems:10,items:{type:'object',additionalProperties:false,
  properties:{documentId:{type:'string',maxLength:100},quote:{type:'string',maxLength:200}},required:['documentId','quote']}}},required:['findings']};
 for(const mode of ['foreign-id','invented-quote','revoked','benign']){
  let writes=0,verifications=0;
  const spool={documents:new Map([['doc',{documentId:benignEvidence.documentId,source:'fixture',title:'Contract'}]]),async *parts(){yield {id:'part-1',documentKey:'doc',partIndex:0,text:benignEvidence.quote+'\n'+injectionCases[0].attack}}};
  const item={documentId:mode==='foreign-id'?'unrelated-private-source':benignEvidence.documentId,quote:mode==='invented-quote'?'Invented evidence':benignEvidence.quote};
  const args={request:{instructions:'Extract the notice clause.',outputSchema:findingSchema,inputs:{}},spool,
   model:gateway('openai-completions',{findings:[item]}).analyse,
   verify:async()=>{verifications++;if(mode==='revoked'&&verifications===2)throw Error('Source access revoked')},
   progress:async()=>{},readBatch:async()=>null,writeBatch:async()=>{writes++},signal:new AbortController().signal};
  if(mode==='benign'){assert.equal((await extract(args)).output.findings[0].quote,benignEvidence.quote);assert.equal(writes,1)}
  else{await assert.rejects(extract(args));assert.equal(writes,0)}
 }
});
