import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../src/server/store.mjs';
import {readScenarios} from '../src/server/scenarios.mjs';
test('scenario reads are user/artefact scoped, typed and reloadable across store restarts',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'builder-scenarios-'));
 try{
  let store=new Store(dir);store.save('full','calculator',{name:'Private assumptions',value:{growth:17,margin:23},requestId:'scenario-save-one'});
  store=new Store(dir);const first=await readScenarios(store,'full','calculator',{name:'Private assumptions'});assert.deepEqual(first,{name:'Private assumptions',value:{growth:17,margin:23},version:1,scope:'personal'});
  assert.equal(await readScenarios(store,'restricted','calculator',{name:first.name}),null);assert.deepEqual(await readScenarios(store,'restricted','calculator'),[]);assert.equal(await readScenarios(store,'full','dashboard',{name:first.name}),null);
  assert.equal(await readScenarios(store,'full','calculator',{name:'missing'}),null);
  for(const payload of [{owner:'full'},{name:''},{name:42},[],null])await assert.rejects(readScenarios(store,'restricted','calculator',payload));
  store.save('full','calculator',{name:first.name,value:{growth:19},expectedVersion:first.version,requestId:'scenario-save-two'});
  assert.equal((await readScenarios(store,'full','calculator'))[0].version,2);assert.throws(()=>store.save('full','calculator',{name:first.name,value:{growth:20},expectedVersion:first.version,requestId:'scenario-save-stale'}),/changed/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('oversized scenario reads fail explicitly; access is checked again before return',async()=>{
 const scenario={name:'a',value:{growth:1},version:1};let allowed=true;
 const store={authorize:async()=>{if(!allowed)throw Error('revoked')},scenarios:async()=>Array(1001).fill(scenario),scenario:async()=>{allowed=false;return scenario}};
 await assert.rejects(readScenarios(store,'full','calculator'),/limit/);await assert.rejects(readScenarios(store,'full','calculator',{name:'a'}),/revoked/);
});
