import {test} from 'node:test';import assert from 'node:assert/strict';import {Writable} from 'node:stream';import {once} from 'node:events';
import {reasoningCapabilities,authoringReasoningPolicy,authoringTurnBudget,authoringThinkingLevel} from '../src/server/authoring-reasoning.mjs';import {catalogModels,AuthoringModels} from '../src/server/authoring-models.mjs';import {proxyModel,modelOutputLimit} from '../src/server/model-gateway.mjs';
const row=(id,reasoning)=>({id,name:id,architecture:{input_modalities:['text'],output_modalities:['text']},supported_parameters:['tools','reasoning'],context_length:200000,top_provider:{max_completion_tokens:16000},pricing:{},reasoning});
const glm=row('z-ai/glm-5.3',{mandatory:true,default_enabled:true,supported_efforts:['max','high','low'],default_effort:'max'}),qwen=row('qwen/qwen3.8-max-0902',{mandatory:true,default_enabled:true,supported_efforts:['xhigh','high','medium','low','minimal'],default_effort:'xhigh'});
test('reasoning metadata survives catalog resolution and balanced mode uses medium or the middle supported effort',async()=>{const catalog=new AuthoringModels({fetcher:async()=>Response.json({data:[glm,qwen]})});const g=await catalog.resolve(glm.id),q=await catalog.resolve(qwen.id);assert.equal(g.reasoningConfig.mandatory,true);assert.equal(g.reasoningConfig.defaultEffort,'max');assert.equal(g.reasoningProfile.effort,'high');assert.equal(q.reasoningProfile.effort,'medium');assert.equal(g.turnTimeoutSeconds,600);assert.equal(q.turnTimeoutSeconds,600);assert.deepEqual(authoringReasoningPolicy(g),{mode:'required',effort:'high',request:{effort:'high'}});assert.deepEqual(authoringReasoningPolicy(q),{mode:'required',effort:'medium',request:{effort:'medium'}});});
test('optional reasoning is allowed at balanced effort and native APIs use the SDK medium setting',()=>{const optional=catalogModels([row('openai/fixture',{mandatory:false,supported_efforts:['high','medium','none']})])[0];assert.deepEqual(authoringReasoningPolicy(optional),{mode:'enabled',effort:'medium',request:{effort:'medium'}});assert.deepEqual(authoringReasoningPolicy({...optional,reasoningConfig:undefined}),{mode:'enabled',effort:'medium',request:{effort:'medium'}});assert.deepEqual(authoringReasoningPolicy({...optional,api:'anthropic-messages'}),{mode:'native-sdk',effort:'medium'});assert.equal(authoringTurnBudget(optional),180000);assert.equal(authoringThinkingLevel(optional),'medium');assert.equal(authoringThinkingLevel({reasoning:false}),'off');assert.equal(authoringTurnBudget(catalogModels([glm])[0]),600000);assert.equal(authoringTurnBudget(catalogModels([qwen])[0]),600000);assert.equal(reasoningCapabilities({mandatory:'true'}),undefined);});
test('authenticated gateway forwards balanced effort to OpenRouter and preserves model pinning and streaming',async()=>{for(const raw of [glm,qwen]){const model=catalogModels([raw])[0],chunks=[],events=[];let sent;const res=new Writable({write(chunk,_e,done){chunks.push(chunk);done()}});res.writeHead=(status,headers)=>{assert.equal(status,200);assert.match(headers['Content-Type'],/event-stream/)};const finished=once(res,'finish'),context={model,controller:new AbortController(),onModelRequest:e=>events.push(e)};await proxyModel({model:model.id,stream:true,max_tokens:10000,messages:[{role:'user',content:'Build'}],reasoning:{effort:'max'},reasoning_effort:'high'},res,context,{}, {keyProvider:async()=> 'test-key',fetcher:async(url,options)=>{assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');sent=JSON.parse(options.body);assert.equal(options.headers.Authorization,'Bearer test-key');return new Response('data: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}})}});await finished;assert.deepEqual(sent.reasoning,{effort:raw===glm?'high':'medium'});assert.equal(sent.reasoning_effort,undefined);assert.equal(sent.stream,true);assert.equal(Buffer.concat(chunks).toString(),'data: [DONE]\n\n');assert.equal(events[0].reasoningEffort,raw===glm?'high':'medium');assert.equal(events[0].reasoningMode,'required');await assert.rejects(proxyModel({model:'unselected'},res,context),/differs/);}});

test('mandatory reasoning gets separate room for code within the configured/provider output cap',()=>{const model=catalogModels([glm])[0],old=process.env.MODEL_MAX_OUTPUT_TOKENS;delete process.env.MODEL_MAX_OUTPUT_TOKENS;try{assert.equal(modelOutputLimit({...model,maxTokens:128000}),65536);assert.equal(modelOutputLimit({...model,maxTokens:12000}),12000);assert.equal(modelOutputLimit({...model,reasoningConfig:{mandatory:false},maxTokens:64000}),32768);process.env.MODEL_MAX_OUTPUT_TOKENS='8192';assert.equal(modelOutputLimit(model),8192)}finally{if(old===undefined)delete process.env.MODEL_MAX_OUTPUT_TOKENS;else process.env.MODEL_MAX_OUTPUT_TOKENS=old}});
test('response exhaustion and turn timeout are reported distinctly from an unspecified failure',async()=>{const {failureMessage}=await import('../src/client/failure-message.mjs');assert.match(failureMessage('Model output token limit reached before a complete source update was produced'),/response-length limit/);assert.match(failureMessage('Pi turn exceeded 359 second budget'),/time limit/)});

test('saved allowances override defaults, respect provider/operator caps and invalidate same-model worker settings',async()=>{
 const {applyAuthoringSettings,validateAuthoringSettings}=await import('../src/server/authoring-reasoning.mjs'),{authoringSessionSignature}=await import('../src/server/pi.mjs');
 const model={...catalogModels([glm])[0],maxTokens:100000},custom=applyAuthoringSettings(model,{timeoutSeconds:840,maxOutputTokens:65536,reasoningEffort:'low'});
 assert.equal(authoringTurnBudget(custom),840000);assert.equal(modelOutputLimit(custom),65536);assert.deepEqual(authoringReasoningPolicy(custom).request,{effort:'low'});assert.notEqual(authoringSessionSignature(model),authoringSessionSignature(custom));assert.equal(modelOutputLimit({...custom,maxTokens:12000}),12000);
 const old=process.env.MODEL_MAX_OUTPUT_TOKENS;try{process.env.MODEL_MAX_OUTPUT_TOKENS='8192';assert.equal(modelOutputLimit(custom),8192)}finally{if(old===undefined)delete process.env.MODEL_MAX_OUTPUT_TOKENS;else process.env.MODEL_MAX_OUTPUT_TOKENS=old}
 for(const settings of [{timeoutSeconds:901},{timeoutSeconds:29},{maxOutputTokens:131073},{maxOutputTokens:0},{timeoutSeconds:60.5},{unexpected:true}])assert.throws(()=>validateAuthoringSettings(settings),e=>e.status===400);
 assert.throws(()=>applyAuthoringSettings(model,{reasoningEffort:'none'}),e=>e.status===400);assert.throws(()=>applyAuthoringSettings(model,{reasoningEffort:'medium'}),e=>e.status===400);
 const native=applyAuthoringSettings({...model,api:'anthropic-messages',reasoningConfig:{mandatory:false,supportedEfforts:['none','low','medium','high']}},{reasoningEffort:'high'});assert.equal(authoringThinkingLevel(native),'high');assert.equal(authoringThinkingLevel({...native,authoringSettings:{reasoningEffort:'none'}}),'off');
});

test('OpenRouter native workers send ordinary top-level effort and retain the advertised effort mappings',async()=>{
 const {workerModelDescriptor}=await import('../src/server/pi.mjs');const map={off:'none',low:'low',medium:'medium',high:'high'},model={provider:'openrouter',id:'anthropic/fixture',api:'anthropic-messages',reasoning:true,maxTokens:32768,thinkingLevelMap:map,compat:{forceAdaptiveThinking:true,supportsMidConvoEffort:true}};
 const descriptor=workerModelDescriptor(model);assert.equal(descriptor.compat.supportsMidConvoEffort,false);assert.equal(descriptor.compat.forceAdaptiveThinking,true);assert.deepEqual(descriptor.thinkingLevelMap,map);assert.equal(model.compat.supportsMidConvoEffort,true);
 assert.equal(workerModelDescriptor({...model,provider:'anthropic'}).compat.supportsMidConvoEffort,true);assert.equal(workerModelDescriptor({...model,api:'openai-completions'}).compat.supportsMidConvoEffort,true);
});

test('model request exhaustion signals a resumable pause before contacting the provider',async()=>{
 const model=catalogModels([glm])[0];let paused;
 const context={model,modelRequests:48,modelRequestLimit:48,onModelBudget:error=>{paused=error}};
 await assert.rejects(proxyModel({model:model.id},null,context,{}, {
  keyProvider:async()=>assert.fail('request should never get a key'),
  fetcher:async()=>assert.fail('request should never reach the provider')
 }),{code:'BUILD_MODEL_REQUEST_PAUSED'});
 assert.equal(paused?.code,'BUILD_MODEL_REQUEST_PAUSED');
});

test('only a temporary OpenRouter credit reservation produces a resumable budget pause',async()=>{
 const {temporaryProviderBudgetPause}=await import('../src/server/model-gateway.mjs');
 const message='402: '+JSON.stringify({metadata:{reason:'in_flight_budget_exhausted',headers:{'Retry-After':'120'}}});
 const before=Date.now();
 const pause=temporaryProviderBudgetPause('openrouter',message);
 assert.ok(pause.modelRetryAt>=before+120000&&pause.modelRetryAt<=Date.now()+120000);
 assert.equal(pause.code,'BUILD_MODEL_REQUEST_PAUSED');
 assert.match(pause.message,/Resume after 120 seconds/);
 assert.equal(temporaryProviderBudgetPause('openrouter','402: {"message":"Insufficient credits"}'),null);
 assert.equal(temporaryProviderBudgetPause('openai',message),null);
});

test('authoring usage sums calls and prices normal and cached tokens independently',async()=>{
 const {addAuthoringUsage}=await import('../src/server/model-gateway.mjs');
 const rates={input:4,output:20,cacheRead:0.2,cacheWrite:5};
 let usage=addAuthoringUsage(undefined,{input:400000,output:1000},rates);
 usage=addAuthoringUsage(usage,{input:2000,output:500,cacheRead:1000,cacheWrite:500},rates);
 assert.deepEqual({...usage,estimatedCostUsd:Math.round(usage.estimatedCostUsd*1e6)/1e6},
  {input:402000,output:1500,cacheRead:1000,cacheWrite:500,estimatedCostUsd:1.6407});
 assert.equal(addAuthoringUsage(usage,{output:10},{}).estimatedCostUsd,undefined);
 assert.equal(addAuthoringUsage(usage,{output:0},rates),usage);
});

test('the next authoring request gets bounded plain chat excerpts and excludes tool payloads',async()=>{
 const {recentAuthoringChat}=await import('../src/server/turn-input.mjs');
 const chat=[
  {role:'user',text:'Old request'},
  {role:'assistant',text:'Old answer'},
  {role:'user',text:'Keep this chart'},
  {role:'toolResult',text:'RAW SOURCE '.repeat(40000)},
  {role:'assistant',text:'Updated it. '+ 'a'.repeat(80000),activity:{notes:'RAW SOURCE'}},
  {role:'assistant',text:'Failed debug',outcome:'failed'},
  {role:'user',text:'Make its line dashed',turnId:'current'},
 ];
 const context=recentAuthoringChat(chat,'current');
 assert.match(context,/Keep this chart/);
 assert.match(context,/Updated it/);
 assert.doesNotMatch(context,/RAW SOURCE|Failed debug|Make its line dashed/);
 assert.ok(context.length<1500+chat[0].text.length+chat[1].text.length);
});

test('managed OpenRouter builds can estimate usage with public rates without changing model policy',async()=>{
 const id='anthropic/fixture',model={id,provider:'openrouter',cost:{input:0,output:0}};
 const listing={...row(id,{}),pricing:{prompt:'0.000004',completion:'0.000020',input_cache_read:'0.0000002',input_cache_write:'0.000005'}};
 let requests=0;
 const catalog=new AuthoringModels({managed:async()=>[model],fetcher:async()=>{requests++;return Response.json({data:[listing]})}});
 const rates=await catalog.pricing(model);
 assert.deepEqual({...rates,cacheRead:Number(rates.cacheRead.toFixed(2))},{input:4,output:20,cacheRead:0.2,cacheWrite:5});
 assert.equal(await catalog.pricing(model),rates);
 assert.equal(await catalog.resolve(),model);
 assert.equal(requests,1);
});

test('OpenRouter Claude authoring asks for ephemeral caching and stable per-turn routing',async()=>{
 const model=catalogModels([row('anthropic/fixture',{})])[0];
 const context={model,turn:{id:'trusted-turn-id'},controller:new AbortController()};
 const body={model:model.id,messages:[{role:'user',content:'Build'},{role:'tool',content:'Large tool response'}],stream:true,stream_options:{include_usage:false},session_id:'worker-selected'};
 const sent=[];
 const fetcher=async(_url,options)=>{
  sent.push(JSON.parse(options.body));
  return new Response('data: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}});
 };
 for(const request of [context,context,{...context,turn:{id:'different-turn'}},{...context,model:{...model,id:'qwen/fixture'}}]){
  const response=new Writable({write(_chunk,_encoding,done){done()}});
  response.writeHead=()=>{};
  const done=once(response,'finish');
  await proxyModel({...body,model:request.model.id},response,request,{}, {fetcher,keyProvider:async()=> 'test-key'});
  await done;
 }
 assert.deepEqual(sent.slice(0,3).map(item=>[item.messages[0].content[0].cache_control,item.session_id,item.stream_options.include_usage]),[
  [{type:'ephemeral'},'trusted-turn-id',true],
  [{type:'ephemeral'},'trusted-turn-id',true],
  [{type:'ephemeral'},'different-turn',true]
 ]);
 assert.ok(sent.every(item=>!item.cache_control&&item.messages[1].content==='Large tool response'));
 assert.equal(sent[3].messages[0].content,'Build');
});

test('within-turn compaction keeps bindings, exact query rows, errors and the cache prefix',async()=>{
 const {compactAuthoringToolHistory}=await import('../src/server/model-gateway.mjs');
 const messages=[{role:'system',content:'System'},{role:'user',content:'Keep verified source coverage'}];
 function result(name,value){
  const id='call-'+messages.length;
  messages.push({role:'assistant',tool_calls:[{id,function:{name,arguments:'{}'}}]},
   {role:'tool',tool_call_id:id,content:typeof value==='string'?value:JSON.stringify(value)});
  return messages.length-1;
 }
 const bulky='x'.repeat(9000);
 const old=result('acquire_data',{binding:{dataset:'prices',columns:['close']},acquisition:{planId:'plan',expectedVersion:2,coverage:bulky}});
 const unrelated=result('acquire_data',{acquisition:{planId:'other',expectedVersion:3,coverage:bulky}});
 const query=result('query_data',{rows:[{price:30,source:bulky}]});
 const error=result('read_sdk_guidance',{ok:false,diagnostics:[bulky]});
 const guidance=result('read_skill',{name:'charts',instructions:bulky});
 const newest=result('acquire_data',{acquisition:{planId:'plan',expectedVersion:3,coverage:bulky}});
 for(let i=0;i<4;i++)result('query_data',{rows:[{price:i}]});
 const compact=compactAuthoringToolHistory(messages);
 assert.equal(compact.length,messages.length);
 assert.deepEqual(compact.slice(0,2),messages.slice(0,2));
 assert.equal(compact[old].tool_call_id,messages[old].tool_call_id);
 assert.deepEqual(JSON.parse(compact[old].content).binding,{dataset:'prices',columns:['close']});
 assert.match(JSON.parse(compact[old].content).acquisition.note,/newer acquisition snapshot/);
 assert.match(compact[guidance].content,/Reopen/);
 for(const i of [unrelated,query,error,newest])assert.equal(compact[i],messages[i]);
 assert.ok(JSON.stringify(compact).length<JSON.stringify(messages).length-15000);
});
