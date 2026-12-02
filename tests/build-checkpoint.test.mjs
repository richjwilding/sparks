import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {Store} from '../src/server/store.mjs';import {hasStagedWebModules,resumeCheckpoint,publicTurn,sourceBuildBudget} from '../src/server/build-checkpoint.mjs';
import {EMPTY_SOURCE} from '../src/server/seeds.mjs';
import {updateWebProject,projectSource} from '../src/server/web-project.mjs';
import {connectedSourcePolicy} from '../src/server/source-data-policy.mjs';

test('a resumed connected build can finish its interface after staging only data modules',()=>{
 const legacyHelper={source:EMPTY_SOURCE,modules:{'data/edit.ts':'export const edit = (name: string) => name.trim()'}};
 assert.equal(hasStagedWebModules(legacyHelper,null),true);
 const preparation="import {definePreparation} from '@platform/sdk'; export const prepare=definePreparation({id:'roomRows',inputs:['rows'],steps:[{id:'selected',title:'Select rows',inputs:['rows'],run:({rows})=>rows}],output:'selected'});";
 const draft=updateWebProject({source:EMPTY_SOURCE,modules:{}},{files:{'data/prepare.ts':preparation}},{newProject:true});
 const legacy={source:draft.source,modules:draft.modules};
 assert.equal(draft.stageOnly,true);
 assert.equal(hasStagedWebModules(legacy,null),true);
 assert.equal(hasStagedWebModules(legacy,'existing-revision'),false);
 assert.equal(hasStagedWebModules({...legacy,stagedModules:true},'existing-revision'),true);
 assert.equal(hasStagedWebModules({...legacy,stagedModules:false},null),false);
 assert.equal(hasStagedWebModules({source:EMPTY_SOURCE},null),false);
 assert.equal(connectedSourcePolicy(projectSource(draft.source,draft.modules)).ok,false);

 const source="import {useQuery} from '@platform/sdk'; export default function App(){const result=useQuery({dataset:'fixture'});return <p>{result.data?.rows.length}</p>}";
 const candidate=updateWebProject(draft,{source},{newProject:true});
 assert.equal(candidate.stageOnly,false);
 assert.deepEqual(candidate.modules,draft.modules);
 assert.equal(hasStagedWebModules(candidate,null),false);
 assert.equal(connectedSourcePolicy(projectSource(candidate.source,candidate.modules)).ok,true);
});
test('paused work survives file-store reload and resumes once without changing the preview',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'build-pause-'));try{
 let s=new Store(dir);const {turn}=s.turn('full','calculator','Build a calculator','pause-request');turn.checkpoint={version:1,source:'pending source',originalPrompt:turn.prompt,dataVersion:0,dataSelection:null,uploadedSourceFiles:['source-file']};await s.finishTurn(turn,'paused','time limit');
 s=new Store(dir);const saved=await s.getTurn(turn.id);assert.equal(saved.status,'paused');assert.equal(await s.head('calculator'),null);assert.equal(saved.checkpoint.source,'pending source');assert.equal(publicTurn(saved).checkpoint,undefined);
 assert.throws(()=>s.turn('restricted','calculator','Resume the paused build','cross-user-request',{resumeOf:turn.id}),/unavailable/);
 const input={resumeOf:turn.id,expectedBase:null},resumed=s.turn('full','calculator','Resume the paused build','resume-request',input);assert.equal(resumed.turn.checkpoint.source,'pending source');assert.equal(resumed.turn.base,null);assert.equal((await s.getTurn(turn.id)).resumedBy,resumed.turn.id);
 assert.deepEqual(resumed.turn.checkpoint.uploadedSourceFiles,['source-file']);
 assert.equal(s.turn('full','calculator','Resume the paused build','resume-request',input).duplicate,true);await s.cancel('full',resumed.turn.id);assert.throws(()=>s.turn('full','calculator','Resume the paused build','second-resume',{resumeOf:turn.id}),/already been resumed/);
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('resume fences changed source, changed connectors, missing checkpoints and cross-user access',()=>{
 const parent={user:'owner',artefact:'spark',status:'paused',base:'base',checkpoint:{version:1,dataVersion:3,source:'pending'}};const input={user:'owner',artefact:'spark',base:'base',dataVersion:3};
 assert.equal(resumeCheckpoint(parent,input).source,'pending');assert.throws(()=>resumeCheckpoint(parent,{...input,base:'new'}),/Spark changed/);assert.throws(()=>resumeCheckpoint(parent,{...input,dataVersion:4}),/connectors/);assert.throws(()=>resumeCheckpoint(parent,{...input,user:'other'}),/unavailable/);assert.throws(()=>resumeCheckpoint({...parent,checkpoint:null},input),/no resumable/);
});

test('passing edits reset repair failures and only the larger safety ceiling counts all edits',()=>{
 const budget=sourceBuildBudget({maxEdits:12,maxFailures:4});
 for(let i=0;i<8;i++){
  assert.equal(budget.begin(),true);
  assert.equal(budget.checked(i%2===1),false);
 }
 assert.equal(budget.remainingRepairs,4);
 for(let i=0;i<4;i++){
  assert.equal(budget.begin(),true);
  assert.equal(budget.checked(false),i===3);
 }
 assert.equal(budget.begin(),false);
 assert.equal(budget.remainingRepairs,0);
 assert.equal(publicTurn({checkpoint:{sourceRepairPaused:true,repairDiagnostics:['private']}}).sourceRepairPaused,true);
});

test('automatic continuation consumes a single resume and keeps one user message',async()=>{
 const {canAutoContinue}=await import('../src/server/build-checkpoint.mjs');
 const dir=await mkdtemp(join(tmpdir(),'spark-continue-'));
 try{
  const store=new Store(dir);
  const {turn}=store.turn('full','calculator','Create my report','initial-request');
  turn.checkpoint={version:1,dataVersion:0,originalPrompt:turn.prompt};turn.resumable=true;
  await store.finishTurn(turn,'paused','Time limit');
  assert.ok(canAutoContinue(turn,'BUILD_TIMEOUT',{progress:true}));
  for(const [code,facts] of [['BUILD_TIMEOUT',{progress:false}],['BUILD_TIMEOUT',{progress:true,decisionPending:true}],['BUILD_SOURCE_PAUSED',{progress:true}]]){
   assert.equal(canAutoContinue(turn,code,facts),false);
  }
  const child=store.turn('full','calculator','Continue from saved work','automatic-'+turn.id,{resumeOf:turn.id,expectedBase:null,automaticContinuation:true}).turn;
  assert.ok(child.automaticContinuation);assert.equal(child.checkpoint.originalPrompt,turn.prompt);
  assert.equal((await store.messages('full','calculator')).filter(m=>m.role==='user').length,1);
  assert.equal(canAutoContinue({...child,resumable:true},'BUILD_TIMEOUT',{progress:true}),false);
  await store.close();
 }finally{await rm(dir,{recursive:true,force:true})}
});

test('only the sole declared final call can seal a native request after its checked project is saved',async()=>{
 const {nativeRequestBoundary}=await import('../src/server/native-files.mjs');
 const boundary=nativeRequestBoundary(),call=id=>({type:'toolCall',id,arguments:{requestComplete:true}});
 const observe=content=>boundary.observe({type:'message_end',message:{role:'assistant',content}});
 observe([call('first'),call('second')]);
 await boundary.accept('second',()=>assert.fail('multi-call batch'));
 observe([call('final')]);
 await boundary.accept('first',()=>assert.fail('stale call'));
 await assert.rejects(boundary.accept('final',()=>{throw Error('persistence failed')}),/persistence failed/);
 assert.equal(boundary.closed,false);
 let writes=0;
 await boundary.accept('final',async()=>{writes++});
 await boundary.completed;
 await boundary.accept('final',()=>assert.fail('duplicate'));
 assert.equal(writes,1);
});
test('interrupted native completion can resume under the same revision and data settings',()=>{
 const scope={user:'owner',artefact:'sheet',base:'one',dataVersion:2};
 const parent={...scope,status:'interrupted',checkpoint:{version:1,dataVersion:2,project:{files:[{id:'a'},{id:'b'}]},nativeRequestComplete:true}};
 assert.deepEqual(resumeCheckpoint(parent,scope),parent.checkpoint);
 assert.equal(publicTurn(parent).checkedNativeReady,true);
 for(const change of [{user:'viewer'},{base:'new'},{dataVersion:3}])assert.throws(()=>resumeCheckpoint(parent,{...scope,...change}));
 assert.throws(()=>resumeCheckpoint({...parent,status:'cancelled'},scope));
});

test('public paused turns expose the provider retry deadline without exposing saved work',()=>{
 const modelRetryAt=Date.now()+120000;
 assert.deepEqual(publicTurn({status:'paused',checkpoint:{modelRequestPaused:true,modelRetryAt,source:'draft'}}),
  {status:'paused',modelRequestPaused:true,modelRetryAt});
 const legacy={status:'paused',started:1000,durationMs:2000,
  error:'OpenRouter temporarily declined the next model call because of its in-flight credit limit. Your work is saved. Resume after 120 seconds.',
  checkpoint:{modelRequestPaused:true}};
 assert.equal(publicTurn(legacy).modelRetryAt,123000);
});

test('the public turn exposes the latest per-attempt usage summary',()=>{
 const usage={input:4000,output:50,cacheRead:1000,cacheWrite:0,estimatedCostUsd:0.018};
 const turn=publicTurn({status:'paused',events:[{type:'turn-usage',usage:{input:100}},{type:'turn-usage',usage}]});
 assert.deepEqual(turn.usage,usage);
});

test('Web App plan requires ordered checked changes and complete final verification',async()=>{
 const {makeWebBuildPlan,advanceWebBuildPlan}=await import('../src/server/build-checkpoint.mjs');
 const requirements=['Show a summary','Filter by floor','Reset filters'];
 const steps=[{title:'Summary',requirements:[1],check:'Check total'},{title:'Filters',requirements:[2,3],check:'Check selection and reset'}];
 assert.throws(()=>makeWebBuildPlan({scopeReason:'Validate the data before filtering',requirements,steps:steps.map(s=>({...s,requirements:[1]}))}),/exactly one/);
 assert.throws(()=>makeWebBuildPlan({requirements,steps}),/Explain why/);
 let plan=makeWebBuildPlan({scopeReason:'Validate the summary before connecting filters',requirements,steps});
 const next=(action,extra={})=>advanceWebBuildPlan(plan,{action,evidence:'Observed expected behaviour',...extra},{checkedUpdate:true});
 assert.throws(()=>next('check_step',{step:2}),/next step/);
 assert.throws(()=>advanceWebBuildPlan(plan,{action:'check_step',step:1,evidence:'Claim'}),/new source update/);
 assert.throws(()=>next('verify',{requirements:[1,2,3]}),/every implementation step/);
 plan=next('check_step',{step:1});
 const completed=structuredClone(plan);
 plan=next('check_step',{step:2});
 assert.throws(()=>next('verify',{requirements:[1,2]}),/every requirement/);
 plan=next('repair',{step:2});
 assert.deepEqual(plan.steps[0],completed.steps[0]);
 assert.equal(plan.steps[1].status,'queued');
 plan=next('check_step',{step:2});
 plan=next('verify',{requirements:[1,2,3]});
 assert.equal(plan.review.status,'checked');
 const view=publicTurn({checkpoint:{buildPlan:plan,checkedPlanDraft:{source:'private'}}});
 assert.equal(view.buildPlan.review.status,'checked');
 assert.equal(view.checkedPlanDraft,undefined);
});

test('interrupted staged builds restore the last checked source and preserve unrelated checkpoint fields',()=>{
 const checkpoint={version:1,dataVersion:3,source:'unchecked source',modules:{},repairDiagnostics:['bad edit'],
  buildPlan:{steps:[{status:'checked'},{status:'queued'}]},checkedPlanDraft:{source:'checked source',modules:{'data/prepare.ts':'checked'}},
  planReply:'Keep the floor filters'};
 const parent={user:'full',artefact:'rooms',status:'interrupted',base:'head',checkpoint};
 const restored=resumeCheckpoint(parent,{user:'full',artefact:'rooms',base:'head',dataVersion:3});
 assert.equal(restored.source,'checked source');
 assert.deepEqual(restored.modules,checkpoint.checkedPlanDraft.modules);
 assert.deepEqual(restored.repairDiagnostics,[]);
 assert.equal(restored.planReply,'Keep the floor filters');
 assert.equal(parent.checkpoint.source,'unchecked source');
 assert.throws(()=>resumeCheckpoint(parent,{user:'full',artefact:'rooms',base:'other',dataVersion:3}),/Spark changed/);
});

test('final appearance check flags fixed inline theme colors without flagging chart accents or tokens',async()=>{
 const {fixedInlineThemeDiagnostics}=await import('../src/server/compiler.mjs');
 const code=`export default function App(){return <main style={{color:'#1f2933',padding:16}}>
 <div style={{background:'rgb(240 240 240)',border:'1px solid #d9dee5'}}>Room</div>
 <div style={{color:'var(--foreground)',border:'1px solid var(--border)'}}>OK</div>
 <svg><path fill="#b20" stroke="#fff" /></svg>
 </main>}`;
 const findings=fixedInlineThemeDiagnostics(code);
 assert.equal(findings.length,3);
 assert.match(findings[0],/^App\.tsx:1:\d+: .* inline color/);
 assert.match(findings[1],/^App\.tsx:2:\d+: .* inline background/);
 assert.deepEqual(fixedInlineThemeDiagnostics("<main style={{color:'var(--foreground)',background:'var(--background)'}}/>"),[]);
});
