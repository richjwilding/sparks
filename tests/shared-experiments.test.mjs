import {createHash} from 'node:crypto';
import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {Store} from '../src/server/store.mjs';import {experimentSnapshot,sharedExperiment,validateReviewedMessage} from '../src/server/shared-experiments.mjs';
test('explicit shared experiment snapshots exclude other private state and do not follow later chat writes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'builder-shared-'));const store=new Store(dir);try{
 await store.message('full','dashboard',{id:'old',role:'user',text:'Original test request',secret:'do-not-publish',toolPayload:{token:'do-not-publish'}});const snapshot=experimentSnapshot('dashboard',await store.messages('full','dashboard'));assert.ok(!JSON.stringify(snapshot).includes('do-not-publish'));await store.publishSharedExample('dashboard',snapshot);
 await store.message('full','dashboard',{role:'user',text:'Later private message'});await store.message('restricted','dashboard',{role:'user',text:'Viewer private message'});
 assert.deepEqual((await sharedExperiment(store,'restricted','dashboard')).messages.map(m=>m.text),['Original test request']);assert.equal((await store.messages('restricted','dashboard')).length,1);assert.equal(await sharedExperiment(store,'full','knowledge'),null);assert.throws(()=>experimentSnapshot('knowledge',[]),/original fixture/);await assert.rejects(sharedExperiment(store,'unknown','dashboard'),e=>e.status===403);
 let allowed=true;const policy={authorize:async()=>{if(!allowed)throw Error('Access revoked')},sharedExample:async()=>{allowed=false;return snapshot}};await assert.rejects(sharedExperiment(policy,'viewer','dashboard'),/revoked/);
 }finally{await store.close();await rm(dir,{recursive:true,force:true})}
});

test('reviewed publication refuses changed content, post-sign-in messages and Google-backed owners',()=>{
 const data={id:'reviewed',artefact:'dashboard',role:'user',text:'Build the synthetic demo'},entry={artefact:'dashboard',sha256:createHash('sha256').update(JSON.stringify(data)).digest('hex')},row={owner:'full',sequence:'100',data};
 assert.equal(validateReviewedMessage(row,entry,'200'),data);
 for(const altered of [{...row,owner:'oidc-private-user'},{...row,sequence:'200'},{...row,data:{...data,text:'Unreviewed private content'}}])assert.throws(()=>validateReviewedMessage(altered,entry,'200'),/Reviewed message/);
 assert.throws(()=>validateReviewedMessage(row,{...entry,artefact:'knowledge'},'200'),/Reviewed message/);
});
