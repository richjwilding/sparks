import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../src/server/store.mjs';
import {OAuthBroker} from '../src/server/connectors/oauth-broker.mjs';
import {ModelSettings,classes,catalogReasoning} from '../src/server/model-settings.mjs';
import {analysisFor,useModelSettings,selectedModel,providerKey,authorizeModel,proxyModel} from '../src/server/model-gateway.mjs';

test('task routes and encrypted credentials survive restart, enforce policy and support key rotation',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'spark-routes-'));
 t.after(()=>{useModelSettings(undefined);rmSync(dir,{recursive:true,force:true})});
 function reopen(){const store=new Store(dir);return new ModelSettings({store,vault:new OAuthBroker({store,key:'ab'.repeat(32)}),admin:{require(user){if(user!=='admin')throw Error('Forbidden')}}})}
 const service=reopen(),routes={build:{provider:'anthropic',id:'build'},chat:{provider:'openai',id:'chat'},explanation:{provider:'fireworks',id:'accounts/fireworks/models/narrator',vendor:'example'},extraction:{provider:'openrouter',id:'example/vision',vision:true},analysis:{provider:'openai',id:'analyse'}};
 for(const model of Object.values(routes))model.reasoning=true;
 const keys=Object.fromEntries(Object.values(routes).map(r=>[r.provider,'private-fixture-'+r.provider]));
 keys.openai='sk-'+ 'a'.repeat(40);
 const rotated='sk-proj-'+ 'b'.repeat(40);
 const input={routes,keys,expectedVersion:0};
 await assert.rejects(service.save('reader',input),/Forbidden/);
 for(const policy of [{denyModels:['CHAT']},{allowModels:['build']},{denyVendors:['Example']},{allowVendors:['anthropic']}]){
  await assert.rejects(service.save('admin',{...input,policy}),/blocked/);
 }
 await service.save('admin',input);
 const restarted=reopen();useModelSettings(restarted);
 assert(!readFileSync(join(dir,'state.json'),'utf8').includes('private-fixture'));
 assert(!JSON.stringify(await restarted.view('admin')).includes('private-fixture'));
 await assert.rejects(restarted.save('admin',input),/reload/i);
 for(const task of classes){
  const model=await selectedModel(task);
  assert.equal(model.id,routes[task].id);
  let called=false;
  const gateway=analysisFor(task,{fetcher:async(url,options)=>{
   const body=JSON.parse(options.body),native=model.provider==='anthropic';
   assert.equal(body.model,model.id);assert.equal(url,model.baseUrl+(native?'/v1/messages':'/chat/completions'));
   assert.equal(native?options.headers['x-api-key']:options.headers.Authorization,native?keys.anthropic:'Bearer '+keys[model.provider]);
   assert.ok(body[model.provider==='openai'?'max_completion_tokens':'max_tokens']);
   called=true;return Response.json(native?{content:[{type:'text',text:'verified'}]}:{choices:[{message:{content:'verified'}}]});
  }});
  assert.equal((await gateway({instructions:'read',model:{provider:'untrusted',id:'stale-preference'}})).output,'verified');assert(called);
  if(task!=='build'){
   await assert.rejects(proxyModel({model:model.id},{},{model}),/for this task/);
   continue;
  }
  let finished=false;
  await proxyModel({model:model.id,stream:true,max_tokens:2048},{writeHead(status){assert.equal(status,200)},end(){finished=true}},
   {model,controller:new AbortController()},{},{fetcher:async(url,options)=>{
    const request=JSON.parse(options.body);
    assert.equal(url,model.baseUrl+(model.provider==='anthropic'?'/v1/messages':'/chat/completions'));
    assert.equal(request.stream,true);assert.equal(request[model.provider==='openai'?'max_completion_tokens':'max_tokens'],2048);
    return new Response(null);
   }});
  assert(finished);
 }
 await assert.rejects(restarted.catalog('reader',{provider:'openai'}),/Forbidden/);
 const items=await restarted.catalog('admin',{provider:'fireworks'},async(url,options)=>{
  assert.equal(url,'https://api.fireworks.ai/v1/accounts/fireworks/models?pageSize=200');
  assert.equal(options.headers.Authorization,'Bearer '+keys.fireworks);
  return Response.json({models:[{name:'accounts/fireworks/models/small',contextLength:32768}]});
 });
 assert.equal(items[0].contextWindow,32768);
 const previous=await selectedModel('chat');
 await restarted.save('admin',{routes:{...routes,chat:{provider:'openai',id:'replacement',reasoning:true}},keys:{openai:rotated},expectedVersion:1});
 await assert.rejects(authorizeModel(previous),/no longer configured/);
 assert.equal(await providerKey('openai'),rotated);
 assert.equal(await providerKey('anthropic'),keys.anthropic);
 const view=await restarted.view('admin'),assignments={...view.assignments,build:['anthropic:build','openai:replacement'],chat:['openai:replacement','anthropic:build']};
 await restarted.save('admin',{expectedVersion:view.version,models:view.models,assignments});
 assert.deepEqual((await restarted.choices('build')).map(m=>m.selectionId),assignments.build);
 assert.equal((await restarted.model('chat','anthropic:build')).provider,'anthropic');
 const reply=await analysisFor('chat',{fetcher:async(url,options)=>{
  assert.equal(url,'https://api.anthropic.com/v1/messages');
  assert.equal(JSON.parse(options.body).model,'build');
  return Response.json({content:[{type:'text',text:'alternate selected'}]});
 }})({instructions:'Answer',modelRef:'anthropic:build'});
 assert.equal(reply.output,'alternate selected');
 await assert.rejects(restarted.model('chat','openai:analyse'),/unavailable/);
 await assert.rejects(restarted.save('admin',{expectedVersion:view.version+1,models:view.models,assignments:{...assignments,chat:['openai:unknown']}}),/Choose available/);
 await assert.rejects(authorizeModel({...previous,baseUrl:'https://example.org'}),/Unsupported/);
});

test('host credentials count as configured and blocking the last managed model keeps tasks disabled after restart',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'spark-host-policy-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const reopen=()=>new ModelSettings({store:new Store(dir),admin:{require:async()=>{}},vault:{read:async()=>null},hostCredentialSource:async p=>p==='openrouter'?'pi':null});
 const service=reopen(),model={provider:'openrouter',id:'example/one',reasoning:true},choice='openrouter:example/one';
 assert.equal((await service.view('admin')).credentialSources.openrouter,'pi');
 const saved=await service.save('admin',{expectedVersion:0,models:[model],assignments:{chat:[choice]}});
 assert.deepEqual(saved.keyProviders,[]);
 assert.equal((await service.model('chat')).id,model.id);
 await service.save('admin',{expectedVersion:1,models:[],assignments:{},policy:{denyVendors:['example']}});
 const fresh=reopen();
 assert.deepEqual(await fresh.buildChoices(),[]);
 await assert.rejects(fresh.model('chat'),/No eligible model/);
 await assert.rejects(fresh.authorize(model,'chat'),/no longer configured/);
});

test('linked tasks follow general analysis across saves and restart while independent overrides persist',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'spark-analysis-links-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const reopen=()=>new ModelSettings({store:new Store(dir),admin:{require:async()=>{}},vault:{},hostCredentialSource:async()=>'pi'});
 const service=reopen(),models=['one','two'].map(id=>({provider:'openai',id,reasoning:true})),one='openai:one',two='openai:two';
 const before=await service.view('admin');
 assert.deepEqual(before.inheritAnalysis,{extraction:true,explanation:true});
 const independent={extraction:true,explanation:false};
 const save=(version,analysis,extraction,explanation,inheritAnalysis)=>service.save('admin',{expectedVersion:version,models,assignments:{analysis:[analysis],extraction:[extraction],explanation:[explanation]},inheritAnalysis});
 await save(0,one,two,two,independent);
 assert.equal((await reopen().model('extraction')).id,'one');
 assert.equal((await reopen().model('explanation')).id,'two');
 await save(1,two,one,one,independent);
 assert.equal((await reopen().model('extraction')).id,'two');
 assert.equal((await reopen().model('explanation')).id,'one');
 await save(2,two,one,one,{extraction:true,explanation:true});
 assert.equal((await reopen().model('explanation')).id,'two');
});


test('reasoning capability is required for restricted assignments, including inherited choices',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'spark-reasoning-policy-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const service=new ModelSettings({store:new Store(dir),admin:{require:async()=>{}},vault:{},hostCredentialSource:async()=>'pi'});
 const models=[{id:'legacy',provider:'openai',reasoning:false},{id:'think',provider:'openai',reasoning:true}],legacy='openai:legacy';
 const input={expectedVersion:0,models,inheritAnalysis:{explanation:false,extraction:false}};
 for(const task of ['build','chat','explanation','extraction'])await assert.rejects(service.save('admin',{...input,assignments:{[task]:[legacy]}}),/confirmed reasoning/);
 await assert.rejects(service.save('admin',{...input,assignments:{analysis:[legacy]},inheritAnalysis:{explanation:false,extraction:true}}),/reasoning support for extraction/);
 await service.save('admin',{...input,assignments:{analysis:[legacy],chat:['openai:think']}});
 assert.equal((await service.model('analysis')).id,'legacy');
 assert.equal((await service.model('chat')).reasoning,true);
 await assert.rejects(service.authorize(models[0],'chat'),/reasoning support/);
 assert.equal(catalogReasoning({supported_parameters:['tools','reasoning_effort']}),true);
 assert.equal(catalogReasoning({capabilities:{thinking:{supported:false}}},{reasoning:true}),false);
 assert.equal(catalogReasoning({}, {reasoning:true}),true);
 assert.equal(catalogReasoning({}),undefined);
});


test('catalog tests a selected credential without changing the active key and redacts upstream errors',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'spark-key-source-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const store=new Store(dir),vault=new OAuthBroker({store,key:'cd'.repeat(32)});
 const saved='sk-'+ 's'.repeat(40),host='sk-'+ 'h'.repeat(40);
 const service=new ModelSettings({store,vault,admin:{require:async()=>{}},hostCredentialSource:async p=>p==='openai'?'environment':null,hostProviderKey:async()=>host});
 await service.save('admin',{expectedVersion:0,models:[],keys:{openai:saved}});
 await assert.rejects(service.save('admin',{expectedVersion:1,models:[],keys:{openai:'incomplete'}}),/complete OpenAI API secret/);
 assert.equal((await service.state()).version,1);
 const fetcher=async(url,options)=>{
  assert.equal(url,'https://api.openai.com/v1/models');
  if(options.headers.Authorization==='Bearer '+host)return Response.json({data:[]});
  assert.equal(options.headers.Authorization,'Bearer '+saved);
  return Response.json({error:{code:'invalid_api_key',message:'sensitive-upstream-message'}},{status:401});
 };
 await assert.rejects(service.catalog('admin',{provider:'openai'},fetcher),e=>e.message.includes('key saved in Sparks')&&e.message.includes('Invalid API key')&&!e.message.includes('sensitive'));
 assert.deepEqual(await service.catalog('admin',{provider:'openai',useHost:true},fetcher),[]);
 assert.equal(await service.key('openai'),saved);
 await service.save('admin',{expectedVersion:1,models:[],useHost:{openai:true}});
 assert.equal(await service.key('openai'),null);
 assert.deepEqual(await service.catalog('admin',{provider:'openai'},fetcher),[]);
 await service.save('admin',{expectedVersion:2,models:[],useHost:{openai:false}});
 assert.equal(await service.key('openai'),saved);
});

test('OpenAI discovery recognises documented 6.2 models without inferring capabilities for variants',async()=>{
 const service=new ModelSettings({admin:{require(){}},store:{recordRead:async()=>null}});
 const ids=['gpt-6.2-sol','gpt-6.2-astra','gpt-6.2-sol-unverified'];
 const rows=await service.catalog('admin',{provider:'openai',apiKey:'sk-'+'a'.repeat(40)},async()=>Response.json({data:ids.map(id=>({id}))}));
 assert.deepEqual(rows.filter(m=>m.reasoning).map(m=>m.id),['gpt-6.2-astra','gpt-6.2-sol']);
 assert.ok(rows.find(m=>m.id==='gpt-6.2-sol').contextWindow>0);
});

test('GPT-6.2 authoring streams local function calls through Responses with stateless reasoning',async()=>{
 const id='gpt-6.2-sol',ref='openai:'+id;
 const settings=new ModelSettings({store:{recordRead:async()=>({models:[{id,provider:'openai',reasoning:true}],assignments:{build:[ref],chat:[ref]}})}});
 const model=await settings.model('build',ref);
 assert.equal(model.api,'openai-responses');
 assert.ok(model.maxTokens>8192);assert.ok(model.contextWindow>32768);
 assert.equal((await settings.model('chat',ref)).api,'openai-completions');
 const body={model:id,input:[{role:'user',content:'Test'}],tools:[{type:'function',name:'lookup',parameters:{type:'object'}}],store:true,stream:true};
 const context={model,controller:new AbortController()};
 await proxyModel(body,{writeHead(){},end(){}},context,{},{
  keyProvider:async()=>'fixture',fetcher:async(url,options)=>{
   assert.equal(url,'https://api.openai.com/v1/responses');
   const request=JSON.parse(options.body);
   assert.equal(request.store,false);assert.equal(request.reasoning.effort,'medium');
   assert.ok(request.max_output_tokens>0);assert.deepEqual(request.tools,body.tools.map(tool=>({...tool,strict:false})));
   return new Response(null);
  }
 });
 await assert.rejects(proxyModel({...body,tools:[{type:'web_search'}]},null,context),/Unsupported Responses/);
});
