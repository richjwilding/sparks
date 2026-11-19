import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../src/server/store.mjs';
import {sourceHistory,historicalSource,sourceExport} from '../src/server/history.mjs';

test('history traverses only committed ancestry, pages and exports explicit source-only fields',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'builder-history-'));
 try{
  const store=new Store(dir),build={code:'compiled code must not be exported',map:'private map',timings:{},runtime:{id:'runtime-pin',sdkVersion:'sdk-pin',dependencies:{react:'19.2.0',recharts:'3.10.1',pg:'not-needed'},secret:'never-export'},versions:{typescript:'5.9.3',esbuild:'0.25.12',internal:'never-export'}};
  let base=null;const committed=[];
  for(let i=0;i<23;i++){const r=store.commit('dashboard',base,'source '+i,build);committed.unshift(r);base=r.id;}
  assert.throws(()=>store.commit('dashboard',null,'uncommitted candidate',build),/preserved/);
  const conflict=Object.values(store.state.revisions).find(r=>r.source==='uncommitted candidate');
  const other=store.commit('calculator',null,'other artefact source',build);
  store.message('full','dashboard',{text:'private chat sentinel'});store.save('full','dashboard',{name:'private save sentinel',value:{growth:12},requestId:'private-save-request'});
  const first=await sourceHistory(store,'full','dashboard');assert.equal(first.revisions.length,20);assert.equal(first.revisions[0].current,true);assert.equal(first.revisions[0].id,base);
  const second=await sourceHistory(store,'full','dashboard',{before:first.nextCursor});assert.equal(second.revisions.length,3);assert.equal(second.nextCursor,null);assert.deepEqual([...first.revisions,...second.revisions].map(r=>r.id),committed.map(r=>r.id));
  assert.ok(!JSON.stringify(first).includes('source 22'));
  for(const id of [conflict.id,other.id,'bad-id'])await assert.rejects(historicalSource(store,'full','dashboard',id),/unavailable/);
  await assert.rejects(sourceHistory(store,'full','dashboard',{before:other.id}),/unavailable/);
  await assert.rejects(sourceHistory(store,'full','dashboard',{limit:51}),/page size/);
  const exported=await sourceExport(store,'full','dashboard',committed[22].id);
  assert.equal(exported.files['App.tsx'],'source 0');assert.equal(exported.runtime.id,'runtime-pin');assert.equal(exported.runtime.dependencies.recharts,'3.10.1');assert.equal(store.head('dashboard'),base);
  for(const secret of ['private chat sentinel','private save sentinel','compiled code must not','private map','never-export','not-needed','uncommitted candidate'])assert.ok(!JSON.stringify(exported).includes(secret),secret);
  await assert.rejects(sourceHistory(store,'restricted','dashboard'),/permission/);await assert.rejects(sourceExport(store,'restricted','dashboard',base),/permission/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('source permission is rechecked after fetching object payloads',async()=>{
 let allowed=true;
 const store={authorize:async()=>{if(!allowed)throw Error('permission revoked')},head:async()=>'a',revisionIndex:async()=>[{id:'a',base:null}],revision:async()=>{allowed=false;return {id:'a',artefact:'dashboard',source:'source'}}};
 await assert.rejects(sourceExport(store,'full','dashboard'),/permission revoked/);
});

test('revision names are separate versioned metadata and activation appends validated history without changing scenarios',async()=>{
 const {renameHistoricalRevision,prepareActivation,activateHistoricalRevision}=await import('../src/server/history.mjs');
 const dir=mkdtempSync(join(tmpdir(),'builder-activate-'));
 try{
  const store=new Store(dir),build={code:'compiled',map:'',timings:{}};
  const first=store.commit('calculator',null,'source one',build),second=store.commit('calculator',first.id,'source two',build);
  store.save('full','calculator',{name:'private assumptions',value:{growth:14},requestId:'save-before-activate'});
  const rename={revision:first.id,name:'First useful version',expectedVersion:0,requestId:'rename-first-001'};
  assert.deepEqual(await renameHistoricalRevision(store,'full','calculator',rename),{name:rename.name,nameVersion:1});assert.deepEqual(await renameHistoricalRevision(store,'full','calculator',rename),{name:rename.name,nameVersion:1});
  await assert.rejects(renameHistoricalRevision(store,'full','calculator',{...rename,name:'overwritten',requestId:'rename-first-002'}),/name changed/);
  assert.equal((await sourceHistory(store,'full','calculator')).revisions[1].name,rename.name);assert.equal(store.revision(first.id).source,'source one');
  await assert.rejects(renameHistoricalRevision(store,'full','calculator',{...rename,name:'bad\nname'}),/Invalid/);
  const input={revision:first.id,expectedHead:second.id,requestId:'activate-first-001'};
  const {turn}=await prepareActivation(store,'full','calculator',input);assert.throws(()=>store.turn('full','calculator',turn.prompt,input.requestId),/already used/);assert.equal((await prepareActivation(store,'full','calculator',input)).duplicate,true);
  let compileCalls=0;const activated=await activateHistoricalRevision(store,turn,first.id,async source=>{compileCalls++;assert.equal(source,'source one');return {ok:true,...build}});await store.finishTurn(turn,'succeeded');
  assert.equal(compileCalls,1);assert.notEqual(activated.id,first.id);assert.equal(activated.base,second.id);assert.equal(activated.activationOf,first.id);assert.equal(store.head('calculator'),activated.id);
  const stable=await sourceHistory(store,'full','calculator');assert.deepEqual(stable.revisions.map(r=>r.id),[second.id,first.id]);assert.equal(stable.activeRevision,first.id);assert.equal(stable.revisions[1].current,true);assert.equal(stable.revisions[0].current,false);const firstPage=await sourceHistory(store,'full','calculator',{limit:1});assert.equal(firstPage.activeVersion.id,first.id);assert.equal(firstPage.revisions[0].id,second.id);assert.equal((await store.scenarios('full','calculator'))[0].value.growth,14);
  assert.equal((await prepareActivation(store,'full','calculator',input)).duplicate,true);
  await assert.rejects(prepareActivation(store,'full','calculator',{...input,requestId:'activate-first-002'}),/Draft changed/);
  const restored=new Store(dir);assert.equal((await sourceHistory(restored,'full','calculator')).revisions[1].name,rename.name);
  const again=await prepareActivation(restored,'full','calculator',{revision:second.id,expectedHead:activated.id,requestId:'activate-second-003'});await activateHistoricalRevision(restored,again.turn,second.id,async()=>({ok:true,...build}));const switched=await sourceHistory(restored,'full','calculator');assert.deepEqual(switched.revisions.map(r=>r.id),stable.revisions.map(r=>r.id));assert.equal(switched.activeRevision,second.id);assert.equal(switched.revisions[0].current,true);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('failed validation, cancellation, stale draft and source revocation cannot activate historical code',async()=>{
 const {prepareActivation,activateHistoricalRevision}=await import('../src/server/history.mjs');
 const dir=mkdtempSync(join(tmpdir(),'builder-activate-failure-'));
 try{
  const store=new Store(dir),build={code:'compiled',map:'',timings:{}};
  const first=store.commit('dashboard',null,'old source',build);let head=store.commit('dashboard',first.id,'new source',build).id;
  const start=async id=>(await prepareActivation(store,'full','dashboard',{revision:first.id,expectedHead:head,requestId:id})).turn;
  let turn=await start('activation-failed');await assert.rejects(activateHistoricalRevision(store,turn,first.id,async()=>({ok:false,diagnostics:['Unapproved historical dependency']})),/failed current validation/);assert.equal(store.head('dashboard'),head);await store.finishTurn(turn,'failed');
  turn=await start('activation-cancelled');await assert.rejects(activateHistoricalRevision(store,turn,first.id,async()=>{await store.cancel('full',turn.id);return {ok:true,...build}}),/cancelled/);assert.equal(store.head('dashboard'),head);
  turn=await start('activation-competing');let competing;await assert.rejects(activateHistoricalRevision(store,turn,first.id,async()=>{competing=store.commit('dashboard',head,'concurrent draft',build);return {ok:true,...build}}),/candidate.*preserved/);assert.equal(store.head('dashboard'),competing.id);await store.finishTurn(turn,'failed');head=competing.id;
  await assert.rejects(prepareActivation(store,'restricted','dashboard',{revision:first.id,expectedHead:head,requestId:'activation-denied'}),/permission/);
  turn=await start('activation-revoked');const original=store.authorize.bind(store);await assert.rejects(activateHistoricalRevision(store,turn,first.id,async()=>{store.authorize=async()=>{throw Error('permission revoked')};return {ok:true,...build}}),/revoked/);store.authorize=original;assert.equal(store.head('dashboard'),head);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
