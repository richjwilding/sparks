import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {randomUUID,randomBytes} from 'node:crypto';
import {Store} from '../src/server/store.mjs';import {Publications} from '../src/server/publications.mjs';import {PublishedChat,discussionDataset} from '../src/server/published-chat.mjs';import {FrameAssociations} from '../src/server/frame-associations.mjs';import {ExperimentGateway} from '../src/server/experiments.mjs';import {DataGateway} from '../src/server/data.mjs';import {recordRequest} from '../src/server/records.mjs';
const defs={settings:{version:1,schema:{type:'object',properties:{text:{type:'string',maxLength:100}},required:['text'],additionalProperties:false}}},build={code:'export default 1',runtime:{id:'a'.repeat(24)},recordSchemas:defs,timings:{}};
async function setup(t){const dir=mkdtempSync(join(tmpdir(),'published-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const base=new Store(dir),p=new Publications(base),store=p.store,a=await store.createExperiment('full',{title:'Published fixture',sourceArtefact:'technology',requestId:randomUUID()}),r=store.commit(a.id,null,'Version one',build);await base.message('full',a.id,{role:'user',text:'OWNER PRIVATE CHAT'});const publish=(version=0,revision=r.id,dataVersion=0)=>({action:'publish',expectedVersion:version,expectedRevision:revision,expectedDataVersion:dataVersion,requestId:randomUUID()});return {dir,base,p,store,a,r,publish}}
test('publication is idempotent, owner-controlled, CAS fenced and pins source/data independently of draft',async t=>{const x=await setup(t),input=x.publish();const first=await x.p.update('full',x.a.id,input);assert.deepEqual(await x.p.update('full',x.a.id,input),first);await assert.rejects(x.p.update('restricted',x.a.id,x.publish()),e=>e.status===403);await x.p.share('full',x.a.id,{expectedVersion:0,members:[{user:'restricted',write:false}],requestId:randomUUID()});await assert.rejects(x.store.authorize('restricted',x.a.id),e=>e.status===403);const next=x.store.commit(x.a.id,x.r.id,'Version two',build);x.base.state.experiments[x.a.id].documents=[{id:'later',source:'gmail'}];x.base.state.experiments[x.a.id].dataVersion=1;await x.p.run('restricted',x.a.id,null,async()=>{assert.equal(await x.store.head(x.a.id),x.r.id);assert.deepEqual((await x.store.artefact(x.a.id)).documents,[]);await assert.rejects(x.store.authorize('restricted',x.a.id,'edit'),e=>e.status===403);await assert.rejects(x.store.authorize('restricted',x.a.id,'source'),e=>e.status===403)});assert.equal(await x.store.head(x.a.id),next.id);await assert.rejects(x.p.update('full',x.a.id,x.publish(0,next.id,1)),e=>e.status===409);await assert.rejects(x.p.update('full',x.a.id,x.publish(1,x.r.id,1)),e=>e.status===409);const outcomes=await Promise.allSettled([x.p.update('full',x.a.id,x.publish(1,next.id,1)),x.p.update('full',x.a.id,x.publish(1,next.id,1))]);assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);const fresh=new Publications(new Store(x.dir));assert.equal((await fresh.pointer(x.a.id)).version,2)});
test('viewer frames survive draft edits but stop after revocation, republishing or unpublishing',async t=>{const x=await setup(t);await x.p.update('full',x.a.id,x.publish());await x.p.share('full',x.a.id,{expectedVersion:0,members:[{user:'restricted',write:false}],requestId:randomUUID()});const frames=new FrameAssociations({store:x.store,framePort:4311,checkAccess:(u,a)=>x.store.authorize(u,a),runRelease:(u,a,id,fn)=>x.p.run(u,a,id,fn)}),session={id:'viewer-session',user:'restricted',expires:Date.now()+3600000},f=await x.p.run('restricted',x.a.id,null,()=>frames.issue(session,x.a.id));const newer=x.store.commit(x.a.id,x.r.id,'newer',build);assert.equal((await frames.resolve(session,f.binding)).revision,x.r.id);await x.p.share('full',x.a.id,{expectedVersion:1,members:[],requestId:randomUUID()});await assert.rejects(frames.resolve(session,f.binding),e=>e.status===403);await x.p.share('full',x.a.id,{expectedVersion:2,members:[{user:'restricted',write:false}],requestId:randomUUID()});await x.p.update('full',x.a.id,x.publish(1,newer.id));await assert.rejects(frames.resolve(session,f.binding),e=>e.status===409);await x.p.update('full',x.a.id,{action:'unpublish',expectedVersion:2,requestId:randomUUID()});await assert.rejects(x.p.run('restricted',x.a.id,null,()=>{}),e=>e.status===404)});
test('personal state/chat stay caller-owned and published schemas cannot be invalidated by draft changes',async t=>{const x=await setup(t);await x.p.update('full',x.a.id,x.publish());await x.p.share('full',x.a.id,{expectedVersion:0,members:[{user:'restricted',write:false}],requestId:randomUUID()});await recordRequest(x.store,'full',x.a.id,x.r.id,{action:'save',type:'settings',id:'main',value:{text:'OWNER PERSONAL'},expectedVersion:0,requestId:randomUUID()});await x.p.run('restricted',x.a.id,null,async()=>{assert.equal(await recordRequest(x.store,'restricted',x.a.id,x.r.id,{action:'read',type:'settings',id:'main'}),null);await recordRequest(x.store,'restricted',x.a.id,x.r.id,{action:'save',type:'settings',id:'main',value:{text:'VIEWER PERSONAL'},expectedVersion:0,requestId:randomUUID()})});assert.throws(()=>x.store.commit(x.a.id,x.r.id,'drop schema',{...build,recordSchemas:{}}),/published version/);const gateway=new ExperimentGateway(new DataGateway(randomBytes(32)),x.store,randomBytes(32)),chat=new PublishedChat({publications:x.p,gateway,model:async({input})=>({output:'Answer: '+input.question})});t.after(()=>chat.close());const id=randomUUID();await x.p.run('restricted',x.a.id,null,async()=>{await chat.start('restricted',x.a.id,{text:'PRIVATE VIEWER QUESTION',requestId:id});for(let n=0;n<1000;n++){const j=await chat.get('restricted',x.a.id,id);if(j.status==='completed')break;if(j.status==='failed')throw Error(j.error);await new Promise(r=>setTimeout(r,2))}const messages=await chat.messages('restricted',x.a.id);assert.equal(messages.length,2);assert.ok(!JSON.stringify(messages).includes('OWNER PRIVATE CHAT'))});await x.p.run('full',x.a.id,null,async()=>assert.deepEqual(await chat.messages('full',x.a.id),[]));assert.equal((await x.base.messages('full',x.a.id))[0].text,'OWNER PRIVATE CHAT')});

test('release context is isolated across concurrent requests and current source revocation is enforced',async t=>{const x=await setup(t);await x.p.update('full',x.a.id,x.publish());await x.p.share('full',x.a.id,{expectedVersion:0,members:[{user:'restricted',write:false}],requestId:randomUUID()});const newer=x.store.commit(x.a.id,x.r.id,'new draft',build);await Promise.all([x.p.run('restricted',x.a.id,null,async()=>{await new Promise(r=>setTimeout(r,5));assert.equal(await x.store.head(x.a.id),x.r.id)}),(async()=>{await new Promise(r=>setTimeout(r,2));assert.equal(await x.store.head(x.a.id),newer.id)})()]);await x.base.ensureIdentity({id:'restricted',active:true,editor:false},[]);await assert.rejects(x.p.run('restricted',x.a.id,null,()=>{}),e=>e.status===403)});
test('private viewer requests are idempotent and another user cannot retrieve them',async t=>{const x=await setup(t);await x.p.update('full',x.a.id,x.publish());await x.p.share('full',x.a.id,{expectedVersion:0,members:[{user:'restricted',write:false}],requestId:randomUUID()});let calls=0,release;const gate=new Promise(r=>release=r),chat=new PublishedChat({publications:x.p,gateway:new ExperimentGateway(new DataGateway(randomBytes(32)),x.store,randomBytes(32)),model:async()=>{calls++;await gate;return {output:'A private answer'}}});t.after(()=>{release();chat.close()});const input={text:'A private question',requestId:randomUUID()};await x.p.run('restricted',x.a.id,null,async()=>{await Promise.all([chat.start('restricted',x.a.id,input),chat.start('restricted',x.a.id,input)]);for(let n=0;n<100&&!calls;n++)await new Promise(r=>setTimeout(r,2));assert.equal(calls,1);await assert.rejects(chat.start('restricted',x.a.id,{...input,text:'Different'}),e=>e.status===409)});await x.p.run('full',x.a.id,null,async()=>{await assert.rejects(chat.get('full',x.a.id,input.requestId),e=>e.status===404);assert.deepEqual(await chat.messages('full',x.a.id),[])});release();await x.p.run('restricted',x.a.id,null,async()=>{for(let n=0;n<1000&&(await chat.get('restricted',x.a.id,input.requestId)).status!=='completed';n++)await new Promise(r=>setTimeout(r,2));await chat.start('restricted',x.a.id,input);assert.equal(calls,1);assert.equal((await chat.messages('restricted',x.a.id)).length,2)})});

test('stopping private viewer chat fences late model output',async t=>{const x=await setup(t);await x.p.update('full',x.a.id,x.publish());let release,started=false;const gate=new Promise(r=>release=r),chat=new PublishedChat({publications:x.p,gateway:new ExperimentGateway(new DataGateway(randomBytes(32)),x.store,randomBytes(32)),model:async()=>{started=true;await gate;return {output:'Late answer'}}});t.after(()=>{release();chat.close()});await x.p.run('full',x.a.id,null,async()=>{const j=await chat.start('full',x.a.id,{text:'Stop this reply',requestId:randomUUID()});for(let n=0;n<100&&!started;n++)await new Promise(r=>setTimeout(r,2));assert.equal(started,true);await chat.stop('full',x.a.id,j.id);release();for(let n=0;n<100&&chat.running.size;n++)await new Promise(r=>setTimeout(r,2));assert.equal((await chat.get('full',x.a.id,j.id)).status,'cancelled');assert.equal((await chat.messages('full',x.a.id)).length,1)})});

test('email access is pending until a verified workspace identity signs in, persists and can be revoked',async t=>{
 const x=await setup(t);await x.p.update('full',x.a.id,x.publish());
 const input={expectedVersion:0,members:[{email:'  BOB@Example.test ',write:false}],requestId:randomUUID()};
 const saved=await x.p.share('full',x.a.id,input);assert.equal(saved.members[0].email,'bob@example.test');assert.deepEqual(await x.p.share('full',x.a.id,input),saved);
 const fresh=new Publications(new Store(x.dir),{allowMember:p=>p.workspace===true||p.id==='full'});
 await fresh.base.ensureIdentity({id:'bob',label:'bob@example.test',active:true,workspace:true},['technology']);
 await assert.rejects(fresh.run('bob',x.a.id,null,()=>{}),e=>e.status===403); // A display label is not identity evidence.
 await fresh.base.ensureIdentity({id:'bob',active:true,workspace:true,verifiedEmail:'other@example.test'},['technology']);
 await assert.rejects(fresh.run('bob',x.a.id,null,()=>{}),e=>e.status===403);
 await fresh.base.ensureIdentity({id:'bob',active:true,workspace:true,verifiedEmail:'bob@example.test'},['technology']);
 await fresh.run('bob',x.a.id,null,async()=>{await fresh.store.authorize('bob',x.a.id);await assert.rejects(fresh.store.authorize('bob',x.a.id,'data-write'),e=>e.status===403)});
 await fresh.base.ensureIdentity({id:'outsider',active:true,verifiedEmail:'bob@example.test'},['technology']);
 await assert.rejects(fresh.run('outsider',x.a.id,null,()=>{}),e=>e.status===403);
 await fresh.base.ensureIdentity({id:'bob',active:true,workspace:true,verifiedEmail:'bob@example.test'},[]);
 await assert.rejects(fresh.run('bob',x.a.id,null,()=>{}),e=>e.status===403);
 await fresh.base.ensureIdentity({id:'bob',active:true,workspace:true,verifiedEmail:'bob@example.test'},['technology']);
 await fresh.share('full',x.a.id,{expectedVersion:1,members:[],requestId:randomUUID()});
 await assert.rejects(fresh.run('bob',x.a.id,null,()=>{}),e=>e.status===403);
 await assert.rejects(fresh.share('full',x.a.id,{expectedVersion:2,members:[{email:'not an address',write:false}],requestId:randomUUID()}),e=>e.status===400);
 await assert.rejects(fresh.share('full',x.a.id,{expectedVersion:2,members:[{email:'bob@example.test',write:false},{email:'BOB@example.test',write:true}],requestId:randomUUID()}),e=>e.status===400);
});
test('a published release does not inherit a new draft MCP connector binding',async t=>{const x=await setup(t);await x.p.update('full',x.a.id,x.publish());x.base.state.experiments[x.a.id].mcpSources=['xero'];await x.p.run('full',x.a.id,null,async()=>assert.deepEqual((await x.store.artefact(x.a.id)).mcpSources,[]));assert.deepEqual((await x.store.artefact(x.a.id)).mcpSources,['xero'])});

test('private conversations preserve the original, isolate edit transcripts and reject cross-chat request replays',async t=>{
 const {chatList,newChat,getChat,editBucket}=await import('../src/server/spark-chats.mjs');
 const x=await setup(t),id=x.a.id;
 const edit=await newChat(x.store,'full',id,'edit','Follow-up edit'),qa=await newChat(x.store,'full',id,'discuss','Check the figures');
 assert.deepEqual((await chatList(x.store,'full',id)).map(c=>c.id),['original',edit.id,qa.id]);
 await assert.rejects(getChat(x.store,'full',id,edit.id,true),e=>e.status===404);
 await assert.rejects(getChat(x.store,'restricted',id,edit.id),e=>e.status===403);
 const key=randomUUID(),{turn}=x.store.turn('full',id,'private prompt',key,{chatId:edit.id});
 assert.equal((await x.store.messages('full',editBucket(id,edit.id)))[0].text,'private prompt');
 assert.equal((await x.store.messages('full',id)).length,1);
 assert.equal((await x.store.turns('full',id,'original')).length,0);
 assert.equal((await x.store.turns('full',id,edit.id))[0].id,turn.id);
 assert.throws(()=>x.store.turn('full',id,'private prompt',key,{chatId:'original'}),/identity already used/);
});

test('independent release chat modes never confer a draft edit grant',async t=>{
 const x=await setup(t),a=x.a.id;
 await x.p.share('full',a,{expectedVersion:0,members:[{user:'restricted',write:true}],requestId:randomUUID()});
 const service=new PublishedChat({publications:x.p,model:async()=>{throw Error('unexpected model call')}});
 let v=0;
 for(const discuss of [false,true])for(const edit of [false,true]){
  await x.p.update('full',a,{...x.publish(v++),chatModes:{discuss,edit}});
  await x.p.run('restricted',a,null,async()=>{
   assert.deepEqual((await x.store.artefact(a)).chatModes,{discuss,edit});
   if(discuss)await service.allowed('restricted',a);
   else await assert.rejects(service.start('restricted',a,{text:'Ask',requestId:randomUUID()}),e=>e.status===403);
  });
  await assert.rejects(x.base.authorize('restricted',a,'edit'),e=>e.status===403);
 }
});

test('discussion follows up with private context, keeps different chats separate and leaves the draft untouched',async t=>{
 const x=await setup(t),id=x.a.id,seen=[];
 const chat=new PublishedChat({publications:x.p,gateway:new ExperimentGateway(new DataGateway(randomBytes(32)),x.store,randomBytes(32)),draft:true,
  model:async({input})=>{seen.push(input);return {output:'Answered privately'}}});
 t.after(()=>chat.close());
 await x.store.recordWrite('operation','full','draft-chats:'+id,[{id:'one',type:'discuss'},{id:'two',type:'discuss'}]);
 for(const [chatId,text] of [['one','Our reporting year starts in June'],['two','What data is available?'],['one','What did I say?']]){
  const job=await chat.start('full',id,{chatId,text,requestId:randomUUID()});
  for(let n=0;n<1000;n++){const j=await chat.get('full',id,job.id);if(j.status==='completed')break;if(j.status==='failed')throw Error(j.error);await new Promise(r=>setTimeout(r,2))}
 }
 assert.equal(seen.length,3);assert.ok(!JSON.stringify(seen[1].history).includes('June'));
 assert.ok(JSON.stringify(seen[2].history).includes('June'));
 assert.equal((await chat.messages('full',id,{chatId:'one'})).length,4);
 assert.equal(await x.base.head(id),x.r.id);assert.equal((await x.base.messages('full',id)).length,1);
});

test('discussion includes later groups in a small table and reports partial coverage for oversized evidence',()=>{
 const rows=Array.from({length:30},(_,i)=>({group:Math.floor(i/10),period:i%10,value:i}));
 const full=discussionDataset('groups',{rows,totalRows:30});
 assert.equal(full.complete,true);
 assert.deepEqual(full.rows,rows);
 const partial=discussionDataset('groups',{rows:[...rows,{note:'a'.repeat(25000)}],totalRows:31});
 assert.equal(partial.complete,false);
 assert.equal(partial.returned,30);
 assert.deepEqual(partial.rows,rows);
});

test('chat calculation promotion requires draft edit access and the current owner policy for that mode',async t=>{
 const x=await setup(t),a=x.a.id;
 assert.equal(await x.p.canSaveAnalysis('full',a,'discuss'),true);
 await assert.rejects(x.p.update('full',a,{...x.publish(),analysisSaving:{edit:true}}),e=>e.status===400);
 await x.p.update('full',a,{...x.publish(),analysisSaving:{edit:false,discuss:true}});
 assert.deepEqual((await x.p.status('full',a)).analysisSaving,{edit:false,discuss:true});
 assert.equal(await x.p.canSaveAnalysis('restricted',a,'discuss'),false);
 // Simulate a second draft editor after checking the underlying view-only identity above.
 const authorize=x.base.authorize.bind(x.base);
 x.base.authorize=(user,id,action,...rest)=>authorize(user==='second-editor'?'full':user,id,action,...rest);
 assert.equal(await x.p.canSaveAnalysis('second-editor',a,'discuss'),true);
 assert.equal(await x.p.canSaveAnalysis('second-editor',a,'edit'),false);
 await x.p.update('full',a,{...x.publish(1),analysisSaving:{edit:true,discuss:false}});
 assert.equal(await x.p.canSaveAnalysis('second-editor',a,'discuss'),false);
 assert.equal(await x.p.canSaveAnalysis('second-editor',a,'edit'),true);
});
test('private calculations read all authorized input pages and retain the executed recipe',async()=>{
 const {runChatCalculation}=await import('../src/server/chat-calculation.mjs');
 const data=Array.from({length:123},(_,value)=>({value}));
 const plan={datasets:['scores'],name:'high_score',intent:'Highest score',columns:[{key:'highest',type:'number'}],source:'def analyse(inputs, parameters):\n return [{"highest": max(r["value"] for r in inputs["table_1"])}]'};
 const manifest={samples:[]},gateway={query:async(user,id,q)=>({rows:data.slice(q.offset,q.offset+100),totalRows:123,nextOffset:q.offset?null:100})};
 const python={worker:{run:async({inputs,source})=>{assert.equal(source,plan.source);assert.equal(inputs.table_1.length,123);return {rows:[{highest:122}]}}},validateRows:r=>r};
 const result=await runChatCalculation({python,gateway,user:'viewer',artefact:'demo',plan,signal:new AbortController().signal,manifest});
 assert.equal(result.inputCount,123);assert.deepEqual(result.rows,[{highest:122}]);assert.equal(result.recipe.inputs[0].query.name,'scores');
 assert.deepEqual(manifest.samples.map(s=>s.query.offset),[0,100]);
});

test('chat trash preserves history through restore and purges only the selected private thread',async t=>{
 const {newChat,chatList,chatTrash,manageChat,editBucket}=await import('../src/server/spark-chats.mjs');
 const x=await setup(t),a=x.a.id,u='full';
 const edit=await newChat(x.store,u,a,'edit','Working'),bucket=editBucket(a,edit.id);
 const change=(action,id=edit.id,confirmed=true)=>manageChat(x.store,u,a,{id,action,confirmed});
 const {turn}=x.store.turn(u,a,'Private prompt',randomUUID(),{chatId:edit.id});
 await assert.rejects(change('trash'),{status:409});await x.store.finishTurn(turn,'succeeded');
 await assert.rejects(change('trash','original'),{status:400});
 await assert.rejects(change('purge'),{status:409});await assert.rejects(change('trash',edit.id,false),{status:400});
 await change('trash');await newChat(x.store,u,a,'discuss','Another');
 assert.equal((await chatTrash(x.store,u,a))[0].id,edit.id);
 assert.ok(!(await chatList(x.store,u,a)).some(c=>c.id===edit.id));
 await change('restore');assert.equal((await x.store.messages(u,bucket))[0].text,'Private prompt');
 await change('trash');await assert.rejects(change('purge',edit.id,false),{status:400});
 await change('purge');assert.deepEqual(await x.store.messages(u,bucket),[]);
 assert.equal(await x.store.getTurn(turn.id),null);assert.deepEqual(await chatTrash(x.store,u,a),[]);
 assert.equal((await x.store.messages(u,a))[0].text,'OWNER PRIVATE CHAT');
 assert.deepEqual((await chatList(x.store,u,a)).map(c=>c.title),['Original chat','Another']);
});

test('connected record inspection is scoped to the verified reply and thread',async t=>{
 const x=await setup(t),id=x.a.id,rows=Array.from({length:30},(_,value)=>({value}));
 const {createHash}=await import('node:crypto');
 const sample={query:{dataset:'uploaded-file',name:'metrics',limit:100},totalRows:30,returned:25,digest:createHash('sha256').update(JSON.stringify(rows)).digest('hex')};
 const service=new PublishedChat({publications:x.p,draft:true,gateway:{query:async()=>({rows,totalRows:30})}});
 const reply={id:randomUUID(),role:'assistant',text:'Answer',contextRows:[{id:'source-row'}],manifest:{samples:[sample]},coverage:{records:25}};
 await x.store.message('full',service.bucket(id,'example'),reply);
 const get=()=>service.connectedRecords('full',id,'example',reply.id);
 assert.deepEqual(await get(),[{id:'source-row'}]);
 await assert.rejects(service.connectedRecords('full',id,'other',reply.id),{status:404});
 rows[0].value=999;
 await assert.rejects(get(),{status:409});
});

test('arithmetic forces Python and an ambiguous routing decision defaults to calculation',async()=>{
 const {needsPython}=await import('../src/server/chat-calculation.mjs');
 assert.equal(await needsPython('Calculate the average hours',[],()=>{throw Error('Unexpected model call')}),true);
 assert.equal(await needsPython('How much more did we sell?',[],async()=>({output:{route:'calculate'}})),true);
 assert.equal(await needsPython('And for the prior period?',[],async()=>({output:{}})),true);
 assert.equal(await needsPython('Which reported share is higher?',[],async()=>({output:{route:'direct'}})),false);
});

test('ordinary chart request retries a truncated recipe once and renders from executed rows',async t=>{
 const x=await setup(t),artefact=x.a.id;
 const gateway=new ExperimentGateway(new DataGateway(randomBytes(32)),x.store,randomBytes(32));
 const query=gateway.query.bind(gateway);
 const rows=[{month:'Jan',revenue:3},{month:'Feb',revenue:4}];
 gateway.query=(user,id,input)=>input.dataset==='uploaded-file'?{rows,totalRows:rows.length,nextOffset:null}:query(user,id,input);
 const plan={presentation:'bar',name:'monthly_revenue',intent:'Monthly revenue',datasets:['revenue'],
  columns:[{key:'month',type:'text'},{key:'revenue',type:'number'}],
  source:'def analyse(inputs, parameters):\n return inputs["table_1"]'};
 let attempts=0,executions=0;
 const chat=new PublishedChat({publications:x.p,gateway,draft:true,
  context:async()=>({spark:{datasets:[{name:'revenue',returned:2,totalRows:2}]},manifest:{samples:[]}}),
  model:async request=>{
   assert.equal(request.outputSchema?.properties?.name?.type,'string');
   assert.match(request.instructions,/Sparks renders the chart/);
   if(++attempts===1)throw Object.assign(Error('Output truncated'),{code:'MODEL_OUTPUT_LIMIT'});
   assert.match(request.instructions,/shortest valid recipe/);
   return {output:plan};
  }});
 chat.classify=async()=>{throw Error('Plain chart request should not need classification')};
 chat.python={worker:{run:async()=>{executions++;return {rows}}},validateRows:value=>value};
 t.after(()=>chat.close());
 const job=await chat.start('full',artefact,{text:'add a graph of revenue',requestId:randomUUID()});
 for(let i=0;i<100&&['queued','running'].includes((await chat.get('full',artefact,job.id)).status);i++)await new Promise(resolve=>setTimeout(resolve,2));
 const result=await chat.get('full',artefact,job.id);
 assert.equal(result.status,'completed',result.error);
 const reply=(await chat.messages('full',artefact)).at(-1);
 assert.equal(reply.text,'Monthly revenue');
 assert.deepEqual(reply.calculation.rows,rows);
 assert.equal(reply.calculation.presentation,'bar');
 assert.equal(attempts,2);
 assert.equal(executions,1);
});

test('Dashboard starters open in Ask and keep a separate Edit chat',async t=>{
 const {chatList,newChat}=await import('../src/server/spark-chats.mjs');
 const x=await setup(t);
 const dashboard=await x.store.createExperiment('full',{title:'Dashboard fixture',kind:'dashboard',sourceArtefact:'none',requestId:randomUUID()});
 assert.equal(dashboard.kind,'dashboard');
 assert.equal(await x.store.head(dashboard.id),null);
 assert.equal((await chatList(x.store,'full',dashboard.id))[0].type,'discuss');
 assert.equal((await chatList(x.store,'full',x.a.id))[0].type,'edit');
 assert.equal((await newChat(x.store,'full',dashboard.id,'edit','Edit dashboard')).type,'edit');
 assert.equal((await newChat(x.store,'full',dashboard.id,'discuss','Explore data')).type,'discuss');
 const {configureCollaboration,collaborationSettings}=await import('../src/server/collaboration.mjs');
 await configureCollaboration(x.store,'full',dashboard.id,{expectedVersion:0,requestId:randomUUID(),policies:[],members:[{user:'restricted',write:false}]});
 assert.deepEqual((await collaborationSettings(x.store,'full',dashboard.id)).members,[{user:'restricted',write:false}]);
 assert.equal((await x.store.authorize('restricted',dashboard.id)).view,true);
 await assert.rejects(x.store.authorize('restricted',dashboard.id,'source'),{status:403});

});

test('an empty Dashboard records useful source guidance instead of a Python failure',async t=>{
 const x=await setup(t);
 const {id:artefact}=await x.store.createExperiment('full',{title:'Empty dashboard',kind:'dashboard',sourceArtefact:'none',requestId:randomUUID()});
 const chat=new PublishedChat({publications:x.p,draft:true,gateway:{},model:async()=>{throw Error('No calculation should run without data')}});
 chat.classify=async()=>({output:{route:'calculate'}});
 t.after(()=>chat.close());
 const job=await chat.start('full',artefact,{text:'How has Walmart’s stock price performed this year?',requestId:randomUUID()});
 for(let i=0;i<100&&['queued','running'].includes((await chat.get('full',artefact,job.id)).status);i++)await new Promise(resolve=>setTimeout(resolve,2));
 const result=await chat.get('full',artefact,job.id);
 assert.equal(result.status,'completed',result.error);
 const reply=(await chat.messages('full',artefact)).at(-1);
 assert.match(reply.text,/Check sources/);
 assert.doesNotMatch(reply.text,/Python/);
 assert.equal(reply.calculation,undefined);
});
