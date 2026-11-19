import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {Store} from '../src/server/store.mjs';import {Presentations} from '../src/server/presentations.mjs';import {LocalNativeObjects,publicProject} from '../src/server/native-files.mjs';import {sourceHistory,prepareActivation} from '../src/server/history.mjs';import {creationInput} from '../src/server/experiments.mjs';
const worker={async run(request,{base}={}){return {native:Buffer.from(JSON.stringify({request,base:base?.toString()})),previews:[Buffer.from('png-preview')],inventory:[{id:'slide-test',index:0,title:request.operation==='edit'?'Changed title':'Original title',text:[{name:'title',text:'Example'}],charts:[]}],validation:{package:true,rendered:true},image:'sha256:worker-fixture',toolchain:'fixture'}}};
async function setup(fn){const dir=await mkdtemp(join(tmpdir(),'sparks-native-test-'));try{const store=new Store(dir),objects=new LocalNativeObjects(dir),service=new Presentations({store,objects,worker}),a=await store.createExperiment('full',{title:'Presentation',sourceArtefact:'none',kind:'presentation',requestId:'create-presentation'});await fn({dir,store,objects,service,a})}finally{await rm(dir,{recursive:true,force:true})}}
async function save(ctx,input){const {store,service,a}=ctx,base=await store.head(a.id),{turn}=await store.turn('full',a.id,'Edit slides',crypto.randomUUID());const update=await service.build('full',a.id,base,input);const r=await store.commit(a.id,base,update.candidate.source,update.candidate.build,turn.id);return {r,turn,file:r.project.files.at(-1)}}

test('browser-native versions need no saved raster; visual review is explicit and native reads remain permission checked',()=>setup(async ctx=>{
 let captures=0;ctx.service.worker={async run(...args){const result=await worker.run(...args);return {...result,previews:[],previewRenderer:'aiden0z',validation:{native:true,rendered:false}}}};
 ctx.service.renderImages=async()=>{captures++;return [{data:'test-image',mimeType:'image/png'}]};
 const {r,file}=await save(ctx,{operation:'create',name:'Native only',plan:{}});assert.deepEqual(file.previews,[]);assert.equal(captures,0);
 const native=await ctx.service.asset('full',ctx.a.id,r.id,file.id,'native');assert.deepEqual(native.bytes,await ctx.objects.get(file.native));
 await assert.rejects(ctx.service.asset('restricted',ctx.a.id,r.id,file.id,'native'),/permission/);
 await ctx.service.inspect('full',ctx.a.id,r.id,file.id);assert.equal(captures,0);
 const review=await ctx.service.inspect('full',ctx.a.id,r.id,file.id,undefined,{images:true});assert.equal(captures,1);assert.equal(review.images.length,1);
 await assert.rejects(ctx.service.asset('full',ctx.a.id,r.id,file.id,'slide-0'),/unavailable/);
}));

test('native files persist independently of chat and survive reopen; edits and restore retain chronological history',()=>setup(async ctx=>{
 const {a,store,service,objects,dir}=ctx;assert.equal(a.kind,'presentation');
 const first=await save(ctx,{operation:'create',name:'Review',plan:{}});assert.equal(first.file.name,'Review.pptx');const original=await objects.get(first.file.native);
 const second=await save(ctx,{operation:'edit',fileId:first.file.id,actions:[{op:'replace_text',slide:'slide-test',old:'Example',new:'Changed'}]});assert.equal(second.file.id,first.file.id);assert.notEqual(second.file.version,first.file.version);
 const reopened=new Store(dir),reloaded=new Presentations({store:reopened,objects:new LocalNativeObjects(dir),worker});
 const download=await reloaded.asset('full',a.id,first.r.id,first.file.id,'download');assert.deepEqual(download.bytes,original);
 assert.equal(publicProject((await reopened.revision(second.r.id)).project).files[0].slides,1);
 const {turn}=await prepareActivation(reopened,'full',a.id,{revision:first.r.id,expectedHead:second.r.id,requestId:'activate-old-native'});await reloaded.restore(turn,first.r.id);
 const history=await sourceHistory(reopened,'full',a.id);assert.deepEqual(history.revisions.map(r=>r.id),[second.r.id,first.r.id]);assert.equal(history.activeRevision,first.r.id);
 const active=await reopened.revision(await reopened.head(a.id));assert.deepEqual(await objects.get(active.project.files[0].native),original);
 assert.equal((await reopened.messages('restricted',a.id)).length,0);
}));

test('uncommitted candidates and foreign files cannot be downloaded; cancellation and conflicts do not advance native heads',()=>setup(async ctx=>{
 const {a,store,service}=ctx,first=await save(ctx,{operation:'create',name:'One',plan:{}});
 const candidate=await service.build('full',a.id,first.r.id,{operation:'create',name:'Other',plan:{}});
 await assert.rejects(store.authorize('restricted',a.id),/permission/);await assert.rejects(service.asset('restricted',a.id,first.r.id,first.file.id,'download'),/permission/);
 let conflict;try{await store.commit(a.id,null,candidate.candidate.source,candidate.candidate.build)}catch(e){assert.equal(e.status,409);conflict=Object.values(store.state.revisions).find(r=>r.base===null&&r.id!==first.r.id)}
 await assert.rejects(service.asset('full',a.id,conflict.id,conflict.project.files.at(-1).id,'download'),/unavailable/);
 const {turn}=await store.turn('full',a.id,'Cancelled update','cancel-native-request');await store.cancel('full',turn.id);
 assert.throws(()=>store.commit(a.id,first.r.id,candidate.candidate.source,candidate.candidate.build,turn.id),/eligible/);assert.equal(await store.head(a.id),first.r.id);
 await assert.rejects(service.asset('full',a.id,first.r.id,'foreign-file','download'),/unavailable/);
}));

test('download checks permission again after reading bytes',()=>setup(async ctx=>{
 const first=await save(ctx,{operation:'create',name:'One',plan:{}}),get=ctx.objects.get.bind(ctx.objects);let revoke=false;
 ctx.objects.get=async ref=>{const b=await get(ref);if(revoke)ctx.store.state.operations[':platform-policy-v1']={disabledUsers:['full']};return b};revoke=true;
 await assert.rejects(ctx.service.asset('full',ctx.a.id,first.r.id,first.file.id,'download'),/unavailable/);
}));

test('presentation creation supports configured sources without changing web defaults or accepting unknown types',()=>{
 const base={title:'Example',sourceArtefact:'none',requestId:'creation-request'};assert.equal(creationInput(base).kind,undefined);assert.equal(creationInput({...base,kind:'presentation'}).kind,'presentation');
 assert.throws(()=>creationInput({...base,kind:'document'}),/Choose/);assert.equal(creationInput({...base,kind:'presentation',sourceArtefact:'knowledge',documents:[]}).sourceArtefact,'knowledge');assert.equal(creationInput({...base,kind:'presentation',exa:{enabled:true,searchTypes:['auto']}}).exa.enabled,true);assert.deepEqual(creationInput({...base,kind:'presentation',mcpSources:['xero'],mcpTenants:{xero:'org1'}}).mcpSources,['xero']);
});

test('native authoring rejects JSON strings before spending document worker time',()=>setup(async({service,a})=>{await assert.rejects(service.build('full',a.id,null,{operation:'create',name:'Bad shape',plan:'{"slides":[],"footer":"test"}'}),/JSON object/)}));

test('native object details are paged and selected on demand rather than injected into normal inspection',()=>setup(async ctx=>{
 const first=await save(ctx,{operation:'create',name:'Inspectable',plan:{}}),file=(await ctx.store.revision(first.r.id)).project.files[0];file.inventory[0].objects=[{id:2,name:'title',kind:'text'},{id:3,name:'panel',kind:'box'},{id:4,name:'label',kind:'text'}];file.inventory[0].objectCount=3;file.frameworks=[{id:'delivery',name:'Delivery',values:[{id:'draft',label:'Draft',fill:'FFFFFF',color:'000000',count:3}],links:[2,3,4].map(objectId=>({slide:'slide-test',objectId,frameworkId:'delivery',valueId:'draft'}))}];
 const summary=await ctx.service.inspect('full',ctx.a.id,first.r.id);assert.equal(summary.inventory[0].objects,undefined);assert.equal(summary.objects,undefined);assert.equal(summary.frameworks[0].linkCount,3);assert.equal(summary.frameworks[0].links,undefined);
 const page=await ctx.service.inspect('full',ctx.a.id,first.r.id,undefined,undefined,{slideId:'slide-test',limit:2});assert.deepEqual(page.objects.items.map(x=>x.id),[2,3]);assert.equal(page.objects.nextOffset,2);assert.deepEqual(page.frameworks[0].links.map(l=>l.objectId),[2,3]);
 const selected=await ctx.service.inspect('full',ctx.a.id,first.r.id,undefined,undefined,{slideId:'slide-test',objectIds:[4]});assert.equal(selected.objects.total,1);assert.equal(selected.objects.items[0].id,4);assert.deepEqual(selected.frameworks[0].links.map(l=>l.objectId),[4]);
 await assert.rejects(ctx.service.inspect('full',ctx.a.id,first.r.id,undefined,undefined,{slideId:'slide-test',limit:81}),/1–80/);await assert.rejects(ctx.service.inspect('full',ctx.a.id,first.r.id,undefined,undefined,{slideId:'slide-test',objectIds:[99]}),/Object unavailable/);await assert.rejects(ctx.service.inspect('restricted',ctx.a.id,first.r.id,undefined,undefined,{slideId:'slide-test'}),/permission/);
}));

test('older native revisions acquire object inventory lazily from their bytes without a project rewrite',()=>setup(async ctx=>{
 const first=await save(ctx,{operation:'create',name:'Older native',plan:{}});let validations=0;ctx.service.worker={async run(request){assert.equal(request.operation,'validate');validations++;return {inventory:[{id:'slide-test',index:0,title:'Older native',objects:[{id:2,name:'original-native-text',kind:'text'}]}]}}};
 const page=await ctx.service.inspect('full',ctx.a.id,first.r.id,undefined,undefined,{slideId:'slide-test'});assert.equal(page.objects.items[0].name,'original-native-text');await ctx.service.inspect('full',ctx.a.id,first.r.id,undefined,undefined,{slideId:'slide-test'});assert.equal(validations,1);assert.equal(await ctx.store.head(ctx.a.id),first.r.id);
}));

test('historical raster assets stay readable after a browser-only native edit without re-uploading or weakening permissions',()=>setup(async ctx=>{
 const first=await save(ctx,{operation:'create',name:'Historical preview',plan:{}}),file=(await ctx.store.revision(first.r.id)).project.files[0];let pngWrites=0;const put=ctx.objects.put.bind(ctx.objects);ctx.objects.put=async(b,type)=>{if(type==='image/png')pngWrites++;return put(b,type)};
 ctx.service.renderImages=async()=>[{data:Buffer.from('png-preview').toString('base64'),mimeType:'image/png'}];ctx.service.worker={async run(request,options){assert.equal(options.previewCache,undefined);return {native:Buffer.from('New native notes bytes'),previews:[],previewRenderer:'aiden0z',inventory:file.inventory,validation:{native:true,rendered:false},image:'test-image',toolchain:'test',timings:{officeInvocations:0}}}};
 const {turn}=await ctx.store.turn('full',ctx.a.id,'Change notes','browser-native-notes');const update=await ctx.service.build('full',ctx.a.id,first.r.id,{operation:'edit',fileId:file.id,actions:[{op:'set_notes',slide:'slide-test',notes:'Updated'}]},{images:true});const r=await ctx.store.commit(ctx.a.id,first.r.id,update.candidate.source,update.candidate.build,turn.id);assert.deepEqual(r.project.files[0].previews,[]);assert.notEqual(r.project.files[0].native.sha256,file.native.sha256);assert.equal(pngWrites,0);assert.equal(update.result.images[0].data,Buffer.from('png-preview').toString('base64'));assert.deepEqual((await ctx.service.asset('full',ctx.a.id,first.r.id,file.id,'slide-0')).bytes,Buffer.from('png-preview'));await assert.rejects(ctx.service.asset('restricted',ctx.a.id,first.r.id,file.id,'slide-0'),/permission/);
}));
