// Opt-in real PI test against an explicitly selected local fixture app.
// PREPARATION_LIVE_ORIGIN=http://127.0.0.1:4366 [CLO_FIXTURE_PATH=...] node tests/preparation-live.mjs start|watch|collect
import {chromium} from '@playwright/test';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {comparisonCase,caseCsv} from './fixtures/python-analysis-cases.mjs';
const origin=process.env.PREPARATION_LIVE_ORIGIN;if(!origin||!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin))throw Error('Choose a local fixture app with PREPARATION_LIVE_ORIGIN');
const path=process.env.PREPARATION_LIVE_REPORT??'.phase0/preparation-live.json',action=process.argv[2]??'collect';await mkdir('.phase0',{recursive:true});
let report=action==='start'?{started:new Date().toISOString(),tests:[]}:JSON.parse(await readFile(path,'utf8'));const save=()=>writeFile(path,JSON.stringify(report,null,2)+'\n');
const browser=await chromium.launch();
try{const context=await browser.newContext(),request=context.request;
 const api=async(path,data)=>{const response=await request.fetch(origin+path,{method:data?'POST':'GET',headers:data?{origin}:undefined,data,timeout:65000}),value=await response.json();assert.ok(response.ok(),JSON.stringify(value));return value};
 assert.equal((await api('/api/auth')).mode,'fixture');await api('/api/login',{user:'full'});
 if(action==='start'){
  const cases=[{name:'comparison',title:'Inspectable company performance',prompt:'Build a dashboard comparing company revenue, profit, margins and year-on-year performance in GBP using these sales, cost and exchange-rate files. Make the matching and calculations reviewable and explain important assumptions.',files:comparisonCase.inputs.map(input=>({name:input.name+'.csv',bytes:Buffer.from(caseCsv(input))}))}];
  if(process.env.CLO_FIXTURE_PATH)cases.push({name:'clo',title:'Inspectable CLO positions — 1,500 assets / 40 vehicles',prompt:'Build an interactive CLO positions dashboard from the uploaded workbook. I want to explore the 1,500 assets across all 40 vehicles, inspect individual positions, compare exposure and daily price performance, and see how holdings compare with their benchmarks. Keep the analysis reviewable and explain important assumptions.',files:[{name:'synthetic-clo-positions.xlsx',bytes:await readFile(process.env.CLO_FIXTURE_PATH)}]});
  for(const item of cases){const {id}=await api('/api/experiments',{title:item.title,sourceArtefact:'none',requestId:crypto.randomUUID()}),result={name:item.name,artefact:id,url:origin+'/?artefact='+id,prompt:item.prompt,files:[],followUps:0};report.tests.push(result);await save();
   if(process.env.PREPARATION_LIVE_MODEL)await api('/api/authoring-model',{artefact:id,modelId:process.env.PREPARATION_LIVE_MODEL,expectedVersion:0,requestId:crypto.randomUUID()});
   for(const file of item.files)result.files.push(await api('/api/artefact-files',{artefact:id,name:file.name,bytes:file.bytes.toString('base64')}));
   result.turn=await api('/api/turn',{artefact:id,mode:'pi',prompt:item.prompt,requestId:crypto.randomUUID()});await save();console.log(JSON.stringify({name:item.name,url:result.url,turn:result.turn}));
  }
 }else if(action==='activate-runtime'){
  for(const item of report.tests){const before=await api('/api/source?artefact='+item.artefact);item.runtimeActivation=await api('/api/history/activate',{artefact:item.artefact,revision:before.id,expectedHead:before.id,requestId:crypto.randomUUID()});await save();for(let i=0;i<60;i++){const w=await api('/api/workspace?artefact='+item.artefact),turn=w.turns.find(t=>t.id===item.runtimeActivation.id);if(turn&&!['queued','running'].includes(turn.status)){assert.equal(turn.status,'succeeded',turn.error);assert.equal(w.source,before.source);assert.deepEqual(w.modules,before.project.modules);item.head=w.head;item.runtimeActivation={...item.runtimeActivation,status:turn.status,sourceUnchanged:true};await save();break}await new Promise(r=>setTimeout(r,500))}console.log(JSON.stringify({name:item.name,runtimeActivation:item.runtimeActivation}));}
 }else if(action==='resume'){
  for(const item of report.tests){item.previousTurns??=[];item.previousTurns.push(item.turn);item.turn=await api('/api/turn/resume',{id:item.turn.id,requestId:crypto.randomUUID()});await save();console.log(JSON.stringify({name:item.name,resumed:item.turn}));}
 }else for(let n=0;n<(action==='watch'?120:1);n++){
  let active=false;
  for(const item of report.tests){const w=await api('/api/workspace?artefact='+item.artefact);item.status=w.turns.find(t=>t.id===item.turn.id);active||=['queued','running'].includes(item.status?.status);item.messages=w.chat;item.modules=w.modules;item.source=w.source;item.head=w.head;item.inventory=await api('/api/artefact-files?artefact='+item.artefact);item.preparation=await api('/api/preparation-review',{artefact:item.artefact,action:'inspect'});item.analysis=await api('/api/python-analysis',{artefact:item.artefact,action:'inspect'});console.log(JSON.stringify({name:item.name,status:item.status?.status,lastTool:item.status?.events?.filter(e=>e.type==='activity').at(-1)?.text,modules:Object.keys(item.modules??{}),steps:item.preparation.definitions.map(d=>({id:d.id,steps:d.steps.length})),error:item.status?.error}));}
  await save();if(!active)break;await new Promise(r=>setTimeout(r,6000));
 }
}finally{await browser.close()}
