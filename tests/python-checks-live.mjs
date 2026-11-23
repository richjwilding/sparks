// Explicit opt-in mutation checks against a labelled, completed local test Spark.
// Reuses its independently generated contract, restores its exact PI-authored recipe.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {slaCase} from './fixtures/python-analysis-cases.mjs';
const path=process.env.PYTHON_LIVE_REPORT,origin=process.env.PYTHON_LIVE_ORIGIN;
if(!path||!origin||!['127.0.0.1','localhost'].includes(new URL(origin).hostname))throw Error('Specify local PYTHON_LIVE_ORIGIN and the labelled PYTHON_LIVE_REPORT.');
const report=JSON.parse(await readFile(path,'utf8')),item=report.cases.find(item=>item.name===slaCase.name&&item.expectedMatched&&item.piAuthored);
assert.ok(item&&item.title.startsWith('Analysis review lab · '),'A completed, labelled PI analysis is required');
const browser=await chromium.launch();try{
 const context=await browser.newContext(),request=context.request;
 const api=async(path,data)=>{const r=await request.fetch(origin+path,{method:data?'POST':'GET',headers:data?{origin}:undefined,data}),v=await r.json();assert.ok(r.ok(),JSON.stringify(v));return v};
 assert.equal((await api('/api/auth')).mode,'fixture');await api('/api/login',{user:'full'});
 const artefact=item.artefact,name=slaCase.name,original=await api('/api/python-analysis',{artefact,action:'inspect',name});
 assert.equal(original.accepted.acceptance.status,'passed');
 const before=(await api('/api/query',{artefact,query:{dataset:'uploaded-file',name,limit:100}})).rows;
 const configure=async source=>{const latest=await api('/api/python-analysis',{artefact,action:'inspect',name});return api('/api/python-analysis',{artefact,action:'configure',name,source,inputs:original.inputs,parameters:original.parameters,columns:original.columns,expectedVersion:latest.version})};
 const run=async saved=>{const job=await api('/api/python-analysis',{artefact,action:'start',name,expectedVersion:saved.version,requestId:crypto.randomUUID()});for(let n=0;n<480;n++){const current=await api('/api/python-analysis',{artefact,action:'get',id:job.id});if(!['queued','running'].includes(current.status))return current;await new Promise(resolve=>setTimeout(resolve,500))}throw Error('Mutation job timed out')};
 const parameter=Object.keys(original.parameters).find(key=>original.parameters[key]===slaCase.parameters.as_of);assert.ok(parameter,'No as-of parameter found');
 let source=slaCase.source.replaceAll("parameters['as_of']","parameters["+JSON.stringify(parameter)+"]");
 for(const dataset of ['tickets','targets']){const binding=original.inputs.find(input=>input.query?.name===dataset);assert.ok(binding);source=source.replaceAll("inputs['"+dataset+"']","inputs["+JSON.stringify(binding.name)+"]")}
 const mutations=[['cancelled-filter-before-latest',source.replace("tickets = tickets[tickets['updated_at'] <= as_of]","tickets = tickets[(tickets['status'] != 'cancelled') & (tickets['updated_at'] <= as_of)]")],['latest-before-cutoff',source.replace("tickets = tickets[tickets['updated_at'] <= as_of].sort_values('updated_at').drop_duplicates('ticket_id',keep='last')","tickets = tickets.sort_values('updated_at').drop_duplicates('ticket_id',keep='last')\n    tickets = tickets[tickets['updated_at'] <= as_of]")]];
 report.mutationChecks=[];
 try{for(const [label,candidate]of mutations){assert.notEqual(candidate,source);const result=await run(await configure(candidate));report.mutationChecks.push({label,result});await writeFile(path,JSON.stringify(report,null,2)+'\n');assert.equal(result.status,'failed',label);assert.equal(result.acceptance?.status,'failed',result.error);assert.ok(result.acceptance.results.some(result=>!result.passed));assert.deepEqual((await api('/api/query',{artefact,query:{dataset:'uploaded-file',name,limit:100}})).rows,before);console.log(JSON.stringify({label,rejected:true,acceptedOutputPreserved:true}))}}
 finally{const restored=await run(await configure(original.source));report.restoredPIRecipe=restored.status==='completed';await writeFile(path,JSON.stringify(report,null,2)+'\n');assert.equal(restored.status,'completed',restored.error)}
}finally{await browser.close()}
