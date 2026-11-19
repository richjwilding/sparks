import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {Store} from '../src/server/store.mjs';import {recordRequest} from '../src/server/records.mjs';import {compile} from '../src/worker/compile.mjs';import {prepareActivation,activateHistoricalRevision} from '../src/server/history.mjs';
const defs={playbook:{version:1,schema:{type:'object',properties:{checkedIds:{type:'array',items:{type:'string',maxLength:200},maxItems:100}},required:['checkedIds'],additionalProperties:false}}};
const build={code:'compiled',map:'',timings:{},recordSchemas:defs};
test('compiler extracts only static bounded record declarations and checks typed SDK imports',async()=>{
 const source="import React from 'react';import {useRecord,saveRecord} from '@platform/sdk';export const recordSchemas="+JSON.stringify(defs)+" as const;export default function App(){const r=useRecord<{checkedIds:string[]}>('playbook','main');return <p>{r.error||'Ready'}</p>}";
 const result=await compile(source);assert.equal(result.ok,true,JSON.stringify(result.diagnostics));assert.deepEqual(result.recordSchemas,defs);
 for(const replacement of ['(()=>('+JSON.stringify(defs)+'))()',JSON.stringify(defs).replace('"maxItems":100','"maxItems":100000'),JSON.stringify(defs).replace('"additionalProperties":false','"additionalProperties":true')])assert.equal((await compile(source.replace(JSON.stringify(defs)+' as const',replacement))).ok,false);
});
test('typed records persist privately, validate server-side, deduplicate and reject stale writes',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'builder-records-'));try{
  let s=new Store(dir);const r=s.commit('timeline',null,'with schema',build);const read={action:'read',type:'playbook',id:'main'};
  assert.equal(await recordRequest(s,'full','timeline',r.id,read),null);
  const input={...read,action:'save',value:{checkedIds:['discovery:brief']},expectedVersion:0,requestId:'record-save-001'};
  const saved=await recordRequest(s,'full','timeline',r.id,input);assert.equal(saved.version,1);assert.deepEqual(await recordRequest(s,'full','timeline',r.id,input),saved);
  s=new Store(dir);assert.deepEqual(await recordRequest(s,'full','timeline',r.id,read),saved);assert.equal(await recordRequest(s,'restricted','timeline',r.id,read),null);
  await assert.rejects(recordRequest(s,'restricted','timeline',r.id,{...read,owner:'full'}),/Invalid/);
  for(const value of [{checkedIds:[true]},{checkedIds:[],other:'no'},{},null])await assert.rejects(recordRequest(s,'full','timeline',r.id,{...input,value,requestId:'record-invalid-001'}),/Invalid record/);
  await assert.rejects(recordRequest(s,'full','timeline',r.id,{...input,value:{checkedIds:[]},requestId:'record-stale-001'}),/changed/);
  await assert.rejects(recordRequest(s,'full','timeline',r.id,{...read,type:'undeclared'}),/not declared/);
  const other=s.commit('dashboard',null,'other',build);assert.equal(await recordRequest(s,'full','dashboard',other.id,read),null);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('schema drift and historical activation fail closed without modifying data or head',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'builder-record-schema-'));try{
  const s=new Store(dir),old=s.commit('timeline',null,'before storage',{...build,recordSchemas:{}}),current=s.commit('timeline',old.id,'with storage',build);
  const input={action:'save',type:'playbook',id:'main',value:{checkedIds:['workshop:brief']},expectedVersion:0,requestId:'save-before-schema'};
  await recordRequest(s,'full','timeline',current.id,input);
  const changed=structuredClone(defs);changed.playbook.schema.properties.checkedIds.items.maxLength=300;
  assert.throws(()=>s.commit('timeline',current.id,'same version different shape',{...build,recordSchemas:changed}),/cannot change shape/);
  changed.playbook.version=2;assert.throws(()=>s.commit('timeline',current.id,'requires migration',{...build,recordSchemas:changed}),/incompatible/);
  const {turn}=await prepareActivation(s,'full','timeline',{revision:old.id,expectedHead:current.id,requestId:'activate-before-storage'});
  await assert.rejects(activateHistoricalRevision(s,turn,old.id,async()=>({ok:true,...build,recordSchemas:{}})),/incompatible/);assert.equal(s.head('timeline'),current.id);
  assert.deepEqual((await recordRequest(s,'full','timeline',current.id,{action:'read',type:'playbook',id:'main'})).value,input.value);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('outdated preview cannot write even when it has no existing records',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'builder-record-preview-'));try{
  const s=new Store(dir),first=s.commit('timeline',null,'one',build),v2=structuredClone(defs);v2.playbook.version=2;
  s.commit('timeline',first.id,'two',{...build,recordSchemas:v2});
  await assert.rejects(recordRequest(s,'full','timeline',first.id,{action:'save',type:'playbook',id:'main',value:{checkedIds:[]},expectedVersion:0,requestId:'outdated-preview-save'}),/outdated/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('model output budget stays within configured model capacity and finite platform bounds',async()=>{
 const {modelOutputLimit}=await import('../src/server/model-gateway.mjs');const old=process.env.MODEL_MAX_OUTPUT_TOKENS;
 try{delete process.env.MODEL_MAX_OUTPUT_TOKENS;assert.equal(modelOutputLimit({maxTokens:65536}),32768);assert.equal(modelOutputLimit({maxTokens:4096}),4096);assert.equal(modelOutputLimit({}),8192);process.env.MODEL_MAX_OUTPUT_TOKENS='65536';assert.equal(modelOutputLimit({maxTokens:65536}),65536);process.env.MODEL_MAX_OUTPUT_TOKENS='131073';assert.throws(()=>modelOutputLimit({maxTokens:131073}),/128–131072/)}finally{if(old===undefined)delete process.env.MODEL_MAX_OUTPUT_TOKENS;else process.env.MODEL_MAX_OUTPUT_TOKENS=old}
});

test('the same record API supports Gantt task objects and email drafts without special-case storage',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'builder-general-shapes-'));try{
  const text={type:'string',maxLength:1000},object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
  const recordSchemas={gantt:{version:1,schema:object({tasks:{type:'array',maxItems:100,items:object({id:text,title:text,done:{type:'boolean'},progress:{type:'number',minimum:0,maximum:100},dependencies:{type:'array',maxItems:100,items:text}})}})},'email-draft':{version:1,schema:object({to:{type:'array',maxItems:20,items:text},subject:text,body:{type:'string',maxLength:10000}})}};
  const s=new Store(dir),r=s.commit('dashboard',null,'general shapes',{...build,recordSchemas});const request=(type,value)=>({action:'save',type,id:'main',value,expectedVersion:0,requestId:'general-record-'+type});
  const tasks={tasks:[{id:'discovery',title:'Discovery',done:false,progress:20,dependencies:[]}]};assert.deepEqual((await recordRequest(s,'full','dashboard',r.id,request('gantt',tasks))).value,tasks);
  const email={to:['sample@example.test'],subject:'Draft readout',body:'An unsent demonstration draft.'};assert.deepEqual((await recordRequest(s,'full','dashboard',r.id,request('email-draft',email))).value,email);
  await assert.rejects(recordRequest(s,'full','dashboard',r.id,{...request('gantt',{tasks:[{...tasks.tasks[0],done:'yes'}]}),requestId:'general-invalid-save'}),/Invalid record/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
