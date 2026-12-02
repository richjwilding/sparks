import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Store} from '../src/server/store.mjs';
import {recordRequest} from '../src/server/records.mjs';
import {configureCollaboration,collaborationSettings,copyPersonalRecord,personalRecordPreview} from '../src/server/collaboration.mjs';
export const defs={playbook:{version:1,schema:{type:'object',properties:{checkedIds:{type:'array',items:{type:'string',maxLength:100},maxItems:100}},required:['checkedIds'],additionalProperties:false}},checklist:{version:1,schema:{type:'object',properties:{title:{type:'string',maxLength:100}},required:['title'],additionalProperties:false}}};
async function fixture(t){const dir=mkdtempSync(join(tmpdir(),'collaboration-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const store=new Store(dir),a=await store.createExperiment('full',{title:'Team playbook',sourceArtefact:'timeline',requestId:randomUUID()}),revision=store.commit(a.id,null,'record source',{code:'export default 1',recordSchemas:defs,timings:{}});return {dir,store,a,revision}}
const config=(store,a,expectedVersion,scope,write=false)=>configureCollaboration(store,'full',a.id,{expectedVersion,requestId:randomUUID(),policies:[{type:'playbook',scope}],members:[{user:'restricted',write}]});
const read=(store,user,a,rev,policy)=>recordRequest(store,user,a.id,rev.id,{action:'read',type:'playbook',id:'main'},policy===undefined?{}:{policyVersions:{playbook:policy}});
const save=(store,user,a,rev,value,version=0,policy)=>recordRequest(store,user,a.id,rev.id,{action:'save',type:'playbook',id:'main',value:{checkedIds:value},expectedVersion:version,requestId:randomUUID()},policy===undefined?{}:{policyVersions:{playbook:policy}});
test('owner selects personal/shared per type, preserves private records and independently grants shared-data writes',async t=>{
 const {store,a,revision}=await fixture(t);await save(store,'full',a,revision,['owner-private']);await config(store,a,0,'personal');await save(store,'restricted',a,revision,['viewer-private']);await assert.rejects(store.authorize('restricted',a.id,'edit'),/permission/);await assert.rejects(configureCollaboration(store,'restricted',a.id,{expectedVersion:1,requestId:randomUUID(),policies:[],members:[]}),/owner/);
 await config(store,a,1,'shared');assert.equal(await read(store,'full',a,revision,1),null);assert.equal(await read(store,'restricted',a,revision,1),null);
 await assert.rejects(save(store,'full',a,revision,['stale scope'],1,0),/settings changed/);await save(store,'full',a,revision,['team'],0,1);assert.deepEqual((await read(store,'restricted',a,revision,1)).value.checkedIds,['team']);assert.equal((await read(store,'restricted',a,revision,1)).canWrite,false);await assert.rejects(save(store,'restricted',a,revision,['forbidden'],1,1),/write permission/);
 await config(store,a,2,'shared',true);assert.equal((await read(store,'restricted',a,revision,1)).canWrite,true);await save(store,'restricted',a,revision,['team-done'],1,1);await assert.rejects(store.authorize('restricted',a.id,'source'),/permission/);
 await config(store,a,3,'personal',true);assert.deepEqual((await read(store,'full',a,revision,2)).value.checkedIds,['owner-private']);assert.deepEqual((await read(store,'restricted',a,revision,2)).value.checkedIds,['viewer-private']);await assert.rejects(save(store,'restricted',a,revision,['old shared frame'],2,1),/settings changed/);
 await config(store,a,4,'shared',true);assert.deepEqual((await read(store,'restricted',a,revision,3)).value.checkedIds,['team-done']);const restored=new Store(store.dir);assert.equal((await restored.collaboration(a.id)).version,5);
 const settings=await collaborationSettings(store,'full',a.id);assert.equal(settings.types.find(t=>t.type==='checklist').scope,'personal');assert.equal(settings.types.find(t=>t.type==='playbook').scope,'shared');
});
test('shared writers race by expected version; owner-copy is explicit, private and never overwrites shared data',async t=>{
 const {store,a,revision}=await fixture(t);await save(store,'full',a,revision,['initial']);await config(store,a,0,'shared',true);const preview=await personalRecordPreview(store,'full',a.id,'playbook');assert.deepEqual(preview[0].value.checkedIds,['initial']);await assert.rejects(personalRecordPreview(store,'restricted',a.id,'playbook'),/owner/);
 const copy={type:'playbook',id:'main',expectedPersonalVersion:1,policyVersion:1,requestId:randomUUID()};const seeded=await copyPersonalRecord(store,'full',a.id,copy);assert.equal(seeded.scope,'shared');assert.deepEqual(await copyPersonalRecord(store,'full',a.id,copy),seeded);await assert.rejects(copyPersonalRecord(store,'full',a.id,{...copy,requestId:randomUUID()}),/already exists/);
 const outcomes=await Promise.allSettled([save(store,'full',a,revision,['owner'],1,1),save(store,'restricted',a,revision,['collaborator'],1,1)]);assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);assert.equal(outcomes.filter(r=>r.status==='rejected'&&r.reason.status===409).length,1);
 const old=await read(store,'full',a,revision);await assert.rejects(Promise.resolve().then(()=>store.commit(a.id,revision.id,'incompatible',{code:'x',recordSchemas:{},timings:{}})),/incompatible/);assert.deepEqual(await read(store,'full',a,revision),old);
 await assert.rejects(recordRequest(store,'restricted',a.id,revision.id,{action:'read',type:'playbook',id:'main',owner:'full'}),/Invalid/);
 const cfg=await store.collaboration(a.id);await configureCollaboration(store,'full',a.id,{expectedVersion:cfg.version,requestId:randomUUID(),policies:[],members:[]});await assert.rejects(read(store,'restricted',a,revision),/permission/);
});

test('settings and copy request identities cannot be replayed across artefacts',async t=>{
 const {store,a,revision}=await fixture(t),b=await store.createExperiment('full',{title:'Another team',sourceArtefact:'timeline',requestId:randomUUID()}),other=store.commit(b.id,null,'other source',{code:'export default 1',recordSchemas:defs,timings:{}});const settings={expectedVersion:0,requestId:randomUUID(),policies:[{type:'playbook',scope:'shared'}],members:[]};await configureCollaboration(store,'full',a.id,settings);await assert.rejects(configureCollaboration(store,'full',b.id,settings),/already used/);await configureCollaboration(store,'full',b.id,{...settings,requestId:randomUUID()});
 // Personal data remains independently addressed even when both artefacts use the same type/id.
 await store.recordWrite('record','full',JSON.stringify([a.id,'playbook','main']),{user:'full',artefact:a.id,type:'playbook',id:'main',value:{checkedIds:['private']},version:1,schemaVersion:1,schemaHash:(await import('../src/worker/record-schemas.mjs')).schemaHash(defs.playbook.schema),scope:'personal'});
 const copy={type:'playbook',id:'main',expectedPersonalVersion:1,policyVersion:1,requestId:randomUUID()};await copyPersonalRecord(store,'full',a.id,copy);await assert.rejects(copyPersonalRecord(store,'full',b.id,copy),/already used/);assert.equal(await read(store,'full',b,other,1),null);
});

test('authoring scope metadata reflects current policy without exposing record values, including absent records',async t=>{
 const {authoringRecordPolicies}=await import('../src/server/collaboration.mjs');const dir=mkdtempSync(join(tmpdir(),'policy-metadata-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const store=new Store(dir),a=await store.createExperiment('full',{title:'Policy metadata',sourceArtefact:'technology',requestId:randomUUID()}),r=store.commit(a.id,null,'export default 1',{code:'ok',runtime:{id:'a'.repeat(24)},recordSchemas:defs,timings:{}});let info=await authoringRecordPolicies(store,'full',a.id,r.id);assert.equal(info.types[0].scope,'personal');await configureCollaboration(store,'full',a.id,{expectedVersion:0,requestId:randomUUID(),members:[],policies:[{type:'playbook',scope:'shared'}]});info=await authoringRecordPolicies(store,'full',a.id,r.id);assert.equal(info.types.find(x=>x.type==='playbook').scope,'shared');assert.equal(info.types[0].canWrite,true);assert.equal((await recordRequest(store,'full',a.id,r.id,{action:'read',type:'playbook',id:'absent'})),null);assert.ok(info.types.every(x=>!Object.hasOwn(x,'value')));await assert.rejects(authoringRecordPolicies(store,'restricted',a.id,r.id),e=>e.status===403);
 const {RECORD_REFERENCE}=await import('../src/server/sdk-reference.mjs');assert.ok(RECORD_REFERENCE.includes("scope:'personal'|'shared'"));assert.ok(RECORD_REFERENCE.includes('loadRecordInfo alongside loadRecord'));assert.ok(!RECORD_REFERENCE.includes('Show private save destination/status'));
});

test('Original chat invitations grant only named transcript access and optionally replies',async t=>{
 const {originalChatSharing,sharedOriginalChat}=await import('../src/server/spark-chats.mjs');
 const {store,a}=await fixture(t),options={allowMember:p=>!!p.id};
 await store.message('full',a.id,{role:'user',text:'Build a rooms view',activity:{private:'secret'}});
 await store.message('full',a.id,{role:'assistant',text:'The build reached an output limit.'});
 await store.message('full','thread/'+a.id+'/separate',{role:'user',text:'Separate private chat'});
 await assert.rejects(sharedOriginalChat(store,'restricted',a.id,options),{status:404});
 await assert.rejects(originalChatSharing(store,'restricted',a.id,options),{status:403});
 const update=(expectedVersion,mode)=>originalChatSharing(store,'full',a.id,options,{expectedVersion,
  grants:mode?[{user:'restricted',mode}]:[]});
 await update(0,'read');
 const read=await sharedOriginalChat(store,'restricted',a.id,options);
 assert.equal(read.mode,'read');
 assert.deepEqual(read.messages.map(({text})=>text),['Build a rooms view','The build reached an output limit.']);
 assert.ok(read.messages.every(m=>!Object.hasOwn(m,'activity')));
 await assert.rejects(store.authorize('restricted',a.id,'view'),{status:403});
 await assert.rejects(sharedOriginalChat(store,'restricted',a.id,options,{reply:'Can I help?',requestId:randomUUID()}),{status:403});
 await assert.rejects(update(0,'write'),{status:409});
 await update(1,'write');
 const reply={reply:'Can I help?',requestId:randomUUID()};
 const added=await sharedOriginalChat(store,'restricted',a.id,options,reply);
 assert.equal(added.replies[0].text,reply.reply);
 await sharedOriginalChat(store,'restricted',a.id,options,reply);
 assert.equal((await sharedOriginalChat(store,'full',a.id,options)).replies.length,1);
 await assert.rejects(store.authorize('restricted',a.id,'edit'),{status:403});
 await update(2);
 await assert.rejects(sharedOriginalChat(store,'restricted',a.id,options,reply),{status:404});
 assert.equal((await sharedOriginalChat(store,'full',a.id,options)).replies.length,1);
});
