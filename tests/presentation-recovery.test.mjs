import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {Store} from '../src/server/store.mjs';import {Presentations} from '../src/server/presentations.mjs';import {PresentationRecovery,PresentationDecision} from '../src/server/presentation-recovery.mjs';import {PresentationLayoutError,validateLayoutDiagnostics} from '../src/server/presentation-layout.mjs';import {publicTurn} from '../src/server/build-checkpoint.mjs';
const diagnostics={version:1,status:'needs_repair',totalIssues:1,issues:[{code:'TEXT_OVERFLOW',name:'caption',objectId:4,slideIndex:0,inputPath:'plan/slides/0/elements/0',provisionalIds:true,availableWidth:2,availableHeight:.2,requiredHeight:.4,requestedFontSize:9,minimumFontSize:6,wrappedLines:3,message:'Needs more room'}]};
const input=()=>({operation:'create',name:'Prepared',plan:{mode:'canvas',slides:[{title:'Crowded',elements:[{type:'text',name:'caption',x:1,y:2,w:2,h:.2,fontSize:9,text:'Keep these source facts and numbers 123'}]},{title:'Unrelated',elements:[{type:'text',x:1,y:2,w:2,h:1,text:'Keep me unchanged'}]}]}});
async function setup(fn){const dir=await mkdtemp(join(tmpdir(),'slide-recovery-'));try{let store=new Store(dir),a=await store.createExperiment('full',{title:'Recovery',kind:'presentation',sourceArtefact:'none',requestId:crypto.randomUUID()}),{turn}=await store.turn('full',a.id,'Create a readable comparison',crypto.randomUUID());let calls=0;const worker={async run(req){calls++;assert.ok((await store.getTurn(turn.id)).checkpoint?.presentationDraft,'prepared input persisted before worker execution');if(req.plan.slides[0].elements[0].h<.4)throw new PresentationLayoutError(diagnostics);return {native:Buffer.from(JSON.stringify(req)),previews:[],previewRenderer:'aiden0z',inventory:req.plan.slides.map((s,i)=>({id:'slide-'+i,index:i,title:s.title,objects:[],notes:'Preserved notes',text:[]})),validation:{native:true},image:'test',toolchain:'test'}}};
 const ctx={dir,a,worker,get calls(){return calls},get store(){return store},get turn(){return turn},service:null,recovery:null};function bind(){ctx.service=new Presentations({store,worker});ctx.recovery=new PresentationRecovery(ctx.service,turn,{onCheckpoint:async id=>{turn.checkpoint={version:1,originalPrompt:'Create a readable comparison',dataVersion:0,presentationDraft:id,...(turn.checkpoint?.presentationReply?{presentationReply:turn.checkpoint.presentationReply}:{})};await store.saveBuildCheckpoint(turn,turn.checkpoint)}})}bind();ctx.resume=async(reply)=>{await store.finishTurn(turn,'paused','layout');store=new Store(dir);({turn}=await store.turn('full',a.id,'Continue',crypto.randomUUID(),{resumeOf:turn.id,expectedBase:null}));if(reply)turn.checkpoint.presentationReply=reply;bind();await ctx.recovery.restore()};await fn(ctx)}finally{await rm(dir,{recursive:true,force:true})}}
test('failed creation is durable before generation, survives restart and repairs only an affected region',()=>setup(async c=>{
 const first=await c.recovery.build(input());assert.equal(first.status,'needs_repair');assert.equal(first.issues[0].minimumFontSize,6);assert.equal(await c.store.head(c.a.id),null);const ref=first.draftId;await c.resume();assert.equal(c.recovery.ref,ref);const read=await c.recovery.summary({path:'/plan/slides/0/elements/0'});assert.equal(read.region.text,'Keep these source facts and numbers 123');assert.equal(c.calls,1);
 const fixed=await c.recovery.invoke({action:'repair',draftId:ref,expectedVersion:read.expectedVersion,patches:[{op:'replace',path:'/plan/slides/0/elements/0/h',value:.5}]});assert.ok(fixed.candidate);assert.equal(c.calls,2);assert.equal(fixed.candidate.build.project.files[0].inventory[1].title,'Unrelated');assert.equal(c.recovery.unresolved,false);assert.equal(await c.store.head(c.a.id),null);
 const saved=await c.store.commit(c.a.id,null,fixed.candidate.source,fixed.candidate.build,c.turn.id);assert.equal(await c.store.head(c.a.id),saved.id);
}));
test('two bounded repairs lead to a specific durable decision; timeout resume does not reset allowance',()=>setup(async c=>{
 let result=await c.recovery.build(input());result=await c.recovery.invoke({action:'repair',draftId:result.draftId,expectedVersion:result.expectedVersion,patches:[{op:'replace',path:'/plan/slides/0/elements/0/h',value:.21}]});assert.equal(result.remainingRepairs,1);
 await assert.rejects(c.recovery.invoke({action:'repair',draftId:result.draftId,expectedVersion:result.expectedVersion,patches:[{op:'replace',path:'/plan/slides/0/elements/0/h',value:.22}]}),PresentationDecision);assert.equal(c.calls,3);assert.equal(c.recovery.state.repairs,2);assert.equal(c.recovery.state.status,'needs_decision');await c.resume();assert.equal(c.recovery.state.repairs,2);await assert.rejects(c.recovery.invoke({action:'retry',draftId:c.recovery.ref,expectedVersion:c.recovery.state.revision}),PresentationDecision);assert.equal(c.calls,3);
 await c.resume('Split the comparison into more slides, preserving the facts');assert.equal(c.recovery.state.repairs,2);assert.equal(c.recovery.state.repairLimit,4);assert.equal(c.recovery.state.userDirection,'Split the comparison into more slides, preserving the facts');
}));
test('no-progress, stale versions, unrelated slide changes and unsafe patch paths cannot waste or corrupt a build',()=>setup(async c=>{
 const r=await c.recovery.build(input()),base={action:'repair',draftId:r.draftId,expectedVersion:r.expectedVersion};await assert.rejects(c.recovery.invoke({...base,expectedVersion:1,patches:[]}),/changed/);
 await assert.rejects(c.recovery.invoke({...base,patches:[{op:'replace',path:'/plan/slides/1/title',value:'Unexpected redesign'}]}),/unaffected/);await assert.rejects(c.recovery.invoke({...base,patches:[{op:'add',path:'/plan/__proto__/x',value:true}]}),/bounded|Unsafe/);assert.equal(c.calls,1);
 await assert.rejects(c.recovery.invoke({...base,patches:[{op:'replace',path:'/plan/slides/0/elements/0/h',value:.2}]}),PresentationDecision);assert.equal(c.calls,1);
}));
test('prepared work stays private, permission/version fenced and out of public turn payloads',()=>setup(async c=>{
 await c.recovery.build(input());const t=publicTurn({...c.turn,checkpoint:{...c.turn.checkpoint,presentationDecision:{summary:'Choose a layout',options:['Split','Shorten']}}});assert.equal(t.checkpoint,undefined);assert.equal(t.preparedPresentation,true);assert.equal(t.layoutDecision.summary,'Choose a layout');assert.ok(!JSON.stringify(t).includes('source facts'));
 const foreign=new PresentationRecovery(c.service,{...c.turn,user:'restricted'});await assert.rejects(foreign.restore(),/permission|unavailable|access/i);
 const original=c.service.store.head.bind(c.store);c.store.head=async()=> 'changed';await assert.rejects(c.recovery.summary(),/Spark changed/);c.store.head=original;
 const leaked=structuredClone(diagnostics);leaked.issues[0].message='x'.repeat(1001);assert.throws(()=>validateLayoutDiagnostics(leaked),/Invalid/);
}));
test('a later rejected edit keeps the last checked pending project but cannot silently publish it',()=>setup(async c=>{
 const valid=input();valid.plan.slides[0].elements[0].h=.5;const first=await c.recovery.build(valid);const checked=first.candidate.build.project;const next=await c.recovery.build(input(),{project:checked});assert.equal(next.status,'needs_repair');assert.equal(c.recovery.unresolved,true);assert.equal(await c.store.head(c.a.id),null);await c.resume();const restored=await c.recovery.restore();assert.deepEqual(restored,checked);assert.equal(c.recovery.unresolved,true);
}));
test('decided repairs preserve supplied scores and notes, and an old choice never silently grants another allowance',()=>setup(async c=>{
 const original=input();original.plan.slides[0].notes='Exact source notes';original.plan.slides[0].elements[0].type='box';original.plan.slides[0].elements[0].rating=4;let r=await c.recovery.build(original);
 await assert.rejects(c.recovery.invoke({action:'repair',draftId:r.draftId,expectedVersion:r.expectedVersion,patches:[{op:'replace',path:'/plan/slides/0/notes',value:'Dropped notes'}]}),/notes/);
 await assert.rejects(c.recovery.invoke({action:'repair',draftId:r.draftId,expectedVersion:r.expectedVersion,patches:[{op:'replace',path:'/plan/slides/0/elements/0/rating',value:1}]}),/ratings/);
 await assert.rejects(c.recovery.decision('Need a clearer layout',['Reflow','Split']),PresentationDecision);await c.resume('Reflow');assert.equal(c.turn.checkpoint.presentationReply,undefined);const limit=c.recovery.state.repairLimit;await assert.rejects(c.recovery.decision('Another material choice',['Reflow','Split']),PresentationDecision);await c.resume();assert.equal(c.recovery.state.repairLimit,limit);assert.equal(c.recovery.state.status,'needs_decision');
}));
test('cancellation retains prepared input but never commits or resumes without an explicit request',()=>setup(async c=>{
 const controller=new AbortController();c.service.worker={async run(){controller.abort();await c.store.cancel('full',c.turn.id);throw Error('Worker interrupted')}};await assert.rejects(c.recovery.build(input(),{signal:controller.signal}),/interrupted/);assert.equal((await c.store.getTurn(c.turn.id)).status,'cancelled');assert.ok(c.turn.checkpoint.presentationDraft);assert.equal(await c.store.head(c.a.id),null);await c.resume();const prepared=await c.recovery.summary({path:'/plan/slides/0/elements/0'});assert.equal(prepared.status,'prepared');assert.match(prepared.region.text,/123/);assert.equal(await c.store.head(c.a.id),null);
}));

const manifest=()=>({name:'Durable canvas',footer:'Synthetic',slides:[{title:'Accepted facts',batchCount:2,notesRequired:true}]});
const region=(draftId,batch,text='Facts 123')=>({draftId,slide:0,batch,elements:[{type:'text',x:1,y:2+batch,w:4,h:.5,text,fontSize:14}]});
test('assembly checkpoints before acknowledgement, retains out-of-order work through restart, and builds once at finish',()=>setup(async c=>{
 const begun=await c.recovery.assemble('begin',manifest()),id=begun.draftId;assert.equal(begun.status,'assembling');assert.equal((await c.store.getTurn(c.turn.id)).checkpoint.presentationDraft,id);assert.equal(c.calls,0);
 const later=await c.recovery.assemble('append',region(id,1,'Later'));assert.deepEqual(later.assembly.slides[0].missingBatches,[0]);const again=await c.recovery.assemble('append',region(id,1,'Later'));assert.equal(again.replayed,true);assert.equal(again.expectedVersion,later.expectedVersion);assert.equal(c.calls,0);
 await c.resume();assert.equal(c.recovery.state.status,'assembling');assert.deepEqual((await c.recovery.summary()).assembly.slides[0].acceptedBatches,[1]);assert.equal((await c.recovery.summary({path:'/assembly/slides/0/batches/1/0'})).region.text,'Later');
 await c.recovery.assemble('append',region(id,0,'Earlier'));let r=await c.recovery.summary();await assert.rejects(c.recovery.assemble('finish',{draftId:id,expectedVersion:r.expectedVersion}),/incomplete.*notes required/);assert.equal(c.calls,0);
 r=await c.recovery.assemble('notes',{draftId:id,slide:0,notes:'Exact "quoted" notes C:\\briefs\\plan'});assert.equal(r.assembly.complete,true);
 await assert.rejects(c.recovery.assemble('finish',{draftId:id,expectedVersion:r.expectedVersion-1}),/changed/);
 const update=await c.recovery.assemble('finish',{draftId:id,expectedVersion:r.expectedVersion});assert.ok(update.candidate);assert.equal(c.calls,1);assert.equal(await c.store.head(c.a.id),null);
 const savedInput=await c.recovery.value(c.recovery.state.input);assert.deepEqual(savedInput.plan.slides[0].elements.map(e=>e.text),['Earlier','Later']);assert.equal(savedInput.plan.slides[0].notes,'Exact "quoted" notes C:\\briefs\\plan');
 await c.store.commit(c.a.id,null,update.candidate.source,update.candidate.build,c.turn.id);assert.ok(await c.store.head(c.a.id));
}));
test('assembly rejects invalid/conflicting regions without discarding accepted input or manufacturing trailing completeness',()=>setup(async c=>{
 const start=await c.recovery.assemble('begin',manifest()),id=start.draftId;await c.recovery.assemble('append',region(id,0));const before=await c.recovery.summary();
 await assert.rejects(c.recovery.assemble('append',{...region(id,1),elements:[{type:'text',x:12,y:2,w:2,h:.5,text:'Bad'}]}),/bounds/);
 await assert.rejects(c.recovery.assemble('append',region(id,0,'Conflict')),/different content/);
 await assert.rejects(c.recovery.assemble('append',{...region(id,1),elements:Array(25).fill(region(id,1).elements[0])}),/24/);
 await assert.rejects(c.recovery.assemble('append',region(id,2)),/declared count/);
 assert.equal((await c.recovery.summary()).expectedVersion,before.expectedVersion);
 let r=await c.recovery.assemble('notes',{draftId:id,slide:0,notes:'Keep all source qualifications'});const replay=await c.recovery.assemble('notes',{draftId:id,slide:0,notes:'Keep all source qualifications'});assert.equal(replay.replayed,true);assert.equal(replay.expectedVersion,r.expectedVersion);
 await assert.rejects(c.recovery.assemble('notes',{draftId:id,slide:0,notes:'Drop qualifications'}),/already accepted/);
 await assert.rejects(c.recovery.assemble('finish',{draftId:id,expectedVersion:r.expectedVersion}),/missing batches \[1\]/);
 const duplicate=await c.recovery.assemble('begin',manifest());assert.equal(duplicate.draftId,id);await assert.rejects(c.recovery.assemble('begin',{...manifest(),name:'Restart'}),/already exists/);assert.equal(c.calls,0);
 await assert.rejects(c.recovery.build(input()),/Continue the accepted batches/);assert.equal(c.calls,0);
}));
test('assembly is fenced to author, Spark, base, draft ID and active request; stopped work cannot commit',()=>setup(async c=>{
 const r=await c.recovery.assemble('begin',manifest());const foreign=new PresentationRecovery(c.service,{...c.turn,user:'restricted',checkpoint:{...c.turn.checkpoint}});await assert.rejects(foreign.assemble('append',region(r.draftId,0)),/permission|unavailable|access/i);
 await assert.rejects(c.recovery.assemble('append',region('foreign-draft',0)),/unavailable/);
 const controller=new AbortController();controller.abort();await assert.rejects(c.recovery.assemble('append',region(r.draftId,0),{signal:controller.signal}),/stopped/);
 const head=c.store.head.bind(c.store);c.store.head=async()=> 'changed';await assert.rejects(c.recovery.assemble('append',region(r.draftId,0)),/Spark changed/);c.store.head=head;
 await c.store.cancel('full',c.turn.id);await assert.rejects(c.recovery.assemble('append',region(r.draftId,0)),/stopped/);assert.equal(await c.store.head(c.a.id),null);assert.equal(c.calls,0);
}));
test('completed assembly uses the existing bounded native fitting repair flow without losing notes',()=>setup(async c=>{
 const r=await c.recovery.assemble('begin',{...manifest(),slides:[{title:'Crowded',batchCount:1,notesRequired:true}]});const id=r.draftId,p=region(id,0);p.elements[0].h=.2;
 await c.recovery.assemble('append',p);const notes=await c.recovery.assemble('notes',{draftId:id,slide:0,notes:'Preserve the evidence and 123'});
 const rejected=await c.recovery.assemble('finish',{draftId:id,expectedVersion:notes.expectedVersion});assert.equal(rejected.status,'needs_repair');assert.equal(c.calls,1);
 await assert.rejects(c.recovery.assemble('append',region(id,0)),/native checking/);
 const fixed=await c.recovery.invoke({action:'repair',draftId:id,expectedVersion:rejected.expectedVersion,patches:[{op:'replace',path:'/plan/slides/0/elements/0/h',value:.5}]});assert.ok(fixed.candidate);assert.equal(c.calls,2);assert.equal((await c.recovery.value(c.recovery.state.input)).plan.slides[0].notes,'Preserve the evidence and 123');
}));
test('batch-count corrections are version checked and cannot erase accepted batches, slide identity or required notes',()=>setup(async c=>{
 const m=manifest(),r=await c.recovery.assemble('begin',m);await c.recovery.assemble('append',region(r.draftId,1));const before=await c.recovery.summary();
 await assert.rejects(c.recovery.assemble('begin',{...m,expectedVersion:r.expectedVersion,slides:[{...m.slides[0],batchCount:3}]}),/latest expectedVersion/);
 await assert.rejects(c.recovery.assemble('begin',{...m,expectedVersion:before.expectedVersion,slides:[{...m.slides[0],batchCount:1}]}),/accepted batches/);
 await assert.rejects(c.recovery.assemble('begin',{...m,expectedVersion:before.expectedVersion,slides:[{...m.slides[0],notesRequired:false}]}),/required notes/);
 const corrected=await c.recovery.assemble('begin',{...m,expectedVersion:before.expectedVersion,slides:[{...m.slides[0],batchCount:3}]});assert.equal(corrected.draftId,r.draftId);assert.deepEqual(corrected.assembly.slides[0].acceptedBatches,[1]);assert.deepEqual(corrected.assembly.slides[0].missingBatches,[0,2]);
}));
test('parallel batches through the production dispatch queue never conflict or lose an accepted region',()=>setup(async c=>{
 const {serialTools}=await import('../src/server/serial-tools.mjs');const r=await c.recovery.assemble('begin',manifest()),call=serialTools((operation,payload)=>operation==='source'?c.recovery.summary():c.recovery.assemble(operation.slice('presentation-'.length),payload));
 const results=await Promise.allSettled([call('presentation-append',region(r.draftId,0,'First')),call('presentation-append',region(r.draftId,1,'Second')),call('presentation-notes',{draftId:r.draftId,slide:0,notes:'Both source facts retained'}),call('source',{})]);
 assert.equal(results.every(x=>x.status==='fulfilled'),true);assert.deepEqual(results.at(-1).value.assembly.slides[0].acceptedBatches,[0,1]);assert.equal(results.at(-1).value.assembly.complete,true);assert.equal(c.calls,0);
}));
test('non-layout worker failures retain their concrete error and cannot masquerade as a successful second create',()=>setup(async c=>{
 const original=c.service.worker;c.service.worker={async run(){throw Error('Native worker unavailable')}};
 const valid=input();valid.plan.slides[0].elements[0].h=.5;
 await assert.rejects(c.recovery.build(valid),/worker unavailable/);
 const failed=await c.recovery.summary();assert.equal(failed.status,'prepared');assert.equal(failed.buildError,'Native worker unavailable');assert.match(failed.guidance,/failed, not passed/);
 await assert.rejects(c.recovery.build(valid),/unresolved, not successfully built/);
 await c.resume();const retained=await c.recovery.summary();assert.equal(retained.buildError,failed.buildError);
 c.service.worker=original;const result=await c.recovery.invoke({action:'retry',draftId:retained.draftId,expectedVersion:retained.expectedVersion});assert.ok(result.candidate);assert.equal(c.recovery.state.status,'ready');assert.equal(c.recovery.state.buildError,null);
}));
test('template admission errors do not create a prepared recovery draft',()=>setup(async c=>{
 await assert.rejects(c.recovery.build({operation:'create',plan:{footer:'Test',slides:[{layout:'cover',values:{title:'Test',subtitle:'Test',kicker:'x'.repeat(37)}}]}}),/up to 36/);
 assert.equal(c.recovery.ref,null);assert.equal(c.calls,0);assert.equal(c.turn.checkpoint,undefined);
}));
test('legacy saved drafts expose template admission errors without rewriting retained work',()=>setup(async c=>{
 await c.recovery.build(input());const state=c.recovery.state;
 state.input=await c.recovery.blob({operation:'create',plan:{footer:'Test',slides:[{layout:'cover',values:{title:'Test',subtitle:'Test',kicker:'x'.repeat(37)}}]}});state.diagnostics=null;state.status='needs_decision';delete state.buildError;await c.recovery.save();const version=state.revision;
 const result=await c.recovery.summary();assert.match(result.buildError,/kicker.*up to 36/);assert.match(result.guidance,/named error/);assert.equal(c.recovery.state.revision,version);assert.equal(c.calls,1);
}));
