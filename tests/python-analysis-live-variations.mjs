// Opt-in perturbation checks on labelled Sparks created by python-analysis-live.mjs.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {analysisCases,caseCsv} from './fixtures/python-analysis-cases.mjs';
const reportPath=process.env.PYTHON_LIVE_REPORT,origin=process.env.PYTHON_LIVE_ORIGIN;
if(!reportPath||!origin||!['127.0.0.1','localhost'].includes(new URL(origin).hostname))throw Error('Set explicit local PYTHON_LIVE_ORIGIN and PYTHON_LIVE_REPORT for the labelled live fixtures.');
const report=JSON.parse(await readFile(reportPath,'utf8'));assert.ok(report.completed&&analysisCases.every(scenario=>report.cases.some(item=>item.name===scenario.name&&item.expectedMatched)),'Finish all base live cases before varying their inputs');const browser=await chromium.launch(),context=await browser.newContext(),request=context.request;
const save=()=>writeFile(reportPath,JSON.stringify(report,null,2)+'\n');
async function api(path,data){const response=await request.fetch(origin+path,{method:data?'POST':'GET',headers:data?{origin}:undefined,data,timeout:65000}),value=await response.json();assert.ok(response.ok(),JSON.stringify(value));return value}
try{
 assert.equal((await api('/api/auth')).mode,'fixture');await api('/api/login',{user:'full'});report.variations??=[];
 for(const scenario of analysisCases.filter(scenario=>process.env.PYTHON_LIVE_ORDERING!=='1'||scenario.name==='sla_by_team')){
  const item=report.cases.find(item=>item.name===scenario.name);assert.ok(item?.expectedMatched,'Finish the base live case first: '+scenario.name);const artefact=item.artefact;
  const ordering=process.env.PYTHON_LIVE_ORDERING==='1';
  const target=ordering?'tickets':scenario.name==='regional_performance'?'fx':scenario.name==='contract_notices'?'amendments':'targets',input=scenario.inputs.find(input=>input.name===target),rows=structuredClone(input.rows),expected=structuredClone(scenario.expected);
  if(ordering){/* expanded fixture includes a later cancelled revision; expected groups stay unchanged */}
  else if(target==='fx'){rows.find(row=>row[0]===2025&&row[1]==='USD')[2]=.9;const row=expected.find(row=>row[0]==='Birch'&&row[1]===2025);row[2]=135;row[3]=45;row[5]=50}
  else if(target==='amendments'){rows.find(row=>row[0]==='C1'&&row[2]==='2026-01-01')[1]='2027-06-30';const row=expected.find(row=>row[0]==='C1');row[2]='2027-06-30';row[3]='2027-04-01';row[4]=424}
  else{rows.find(row=>row[0]==='high')[1]=8;const row=expected.find(row=>row[0]==='Support'&&row[1]==='high');row[5]=0;row[6]=0}
  const inventory=await api('/api/artefact-files?artefact='+artefact),original=inventory.datasets.find(dataset=>dataset.name===target);assert.ok(original);
  const variant=await api('/api/artefact-files',{artefact,name:target+'-variation.csv',bytes:Buffer.from(caseCsv({...input,rows})).toString('base64')});
  const receipt={name:scenario.name,source:target,check:ordering?'latest_eligible_status':'changed_values',piAuthored:item.piAuthored,started:new Date().toISOString()};report.variations.push(receipt);await save();
  async function rerun(){const recipe=await api('/api/python-analysis',{artefact,action:'inspect',name:scenario.name}),job=await api('/api/python-analysis',{artefact,action:'start',name:scenario.name,expectedVersion:recipe.version,requestId:crypto.randomUUID()});for(let i=0;i<200;i++){const result=await api('/api/python-analysis',{artefact,action:'get',id:job.id});if(!['queued','running'].includes(result.status)){assert.equal(result.status,'completed',result.error);return}await new Promise(resolve=>setTimeout(resolve,100))}throw Error('Variation run did not complete')}
  let changed=false;
  try{
   await api('/api/file-datasets',{artefact,name:target,fileId:variant.id,spec:{...original.spec,endRow:rows.length+1},mode:original.mode,expectedVersion:original.version});changed=true;const included=await api('/api/query',{artefact,query:{dataset:'uploaded-file',name:target,limit:100}});assert.equal(included.totalRows,rows.length,'The variation must include every intended input row');receipt.includedRows=included.totalRows;await rerun();
   const output=await api('/api/query',{artefact,query:{dataset:'uploaded-file',name:scenario.name,limit:100}});receipt.actual=output.rows.map(row=>scenario.columns.map(column=>row[column.key]));receipt.expected=expected;assert.deepEqual(receipt.actual,expected);receipt.changedInputMatched=true;
  }finally{
   if(changed){const latest=await api('/api/artefact-files?artefact='+artefact),source=latest.datasets.find(dataset=>dataset.name===target);await api('/api/file-datasets',{artefact,name:target,fileId:original.fileId,spec:original.spec,mode:original.mode,expectedVersion:source.version});await rerun();const restored=await api('/api/query',{artefact,query:{dataset:'uploaded-file',name:scenario.name,limit:100}});assert.deepEqual(restored.rows.map(row=>scenario.columns.map(column=>row[column.key])),scenario.expected);receipt.baselineRestored=true}
   await api('/api/artefact-files/remove',{artefact,fileId:variant.id});await save();
  }
  receipt.completed=new Date().toISOString();await save();console.log(JSON.stringify(receipt));
 }
}finally{await browser.close()}
