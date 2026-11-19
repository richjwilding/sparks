import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {Store} from '../src/server/store.mjs';import {manageExperiment} from '../src/server/experiment-management.mjs';
test('owner metadata and recoverable Trash preserve content while fencing access, concurrency and replays',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'manage-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const s=new Store(dir),a=await s.createExperiment('full',{title:'Original',sourceArtefact:'timeline',requestId:'manage-create'});await s.message('full',a.id,{role:'user',text:'Private history'});
 const input={action:'update',title:'Renamed',tags:['Client',' client ','Review'],expectedVersion:0,requestId:'manage-update'};
 await assert.rejects(manageExperiment(s,'restricted',a.id,input),e=>e.status===403);await assert.rejects(manageExperiment(s,'full','timeline',input),e=>e.status===403);
 const updated=await manageExperiment(s,'full',a.id,input);assert.deepEqual(updated.tags,['client','review']);assert.equal(updated.title,'Renamed');assert.deepEqual(await manageExperiment(s,'full',a.id,input),updated);
 await assert.rejects(manageExperiment(s,'full',a.id,{...input,requestId:'different-request'}),e=>e.status===409);await assert.rejects(manageExperiment(s,'full',a.id,{...input,title:'Other'}),e=>e.status===409);
 const {turn}=await s.turn('full',a.id,'Build','manage-turn');const trash={action:'trash',expectedVersion:1,requestId:'manage-trash'};await assert.rejects(manageExperiment(s,'full',a.id,trash),/active request/);await s.cancel('full',turn.id);
 await manageExperiment(s,'full',a.id,trash);await assert.rejects(s.authorize('full',a.id),/Trash/);assert.equal((await s.messages('full',a.id))[0].text,'Private history');
 const reloaded=new Store(dir);assert.ok((await reloaded.artefact(a.id)).deletedAt);await manageExperiment(reloaded,'full',a.id,{action:'restore',expectedVersion:2,requestId:'manage-restore'});await reloaded.authorize('full',a.id);assert.equal((await reloaded.artefact(a.id)).title,'Renamed');
 for(const bad of [{...input,tags:['x'.repeat(25)]},{...input,title:' '},{...input,owner:'other'},{...input,action:'purge'}])await assert.rejects(manageExperiment(reloaded,'full',a.id,bad),e=>e.status===400);
});
