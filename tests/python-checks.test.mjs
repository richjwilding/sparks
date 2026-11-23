import test from 'node:test';
import assert from 'node:assert/strict';
import {PythonChecks,inputShapes,compareRows,validateContract} from '../src/server/python-checks.mjs';
const bindings=[{name:'data',query:{dataset:'uploaded-file',name:'private_input'}}],columns=[{key:'value',type:'number'}];
const contract=()=>({referenceSource:'def analyse(inputs, parameters):\n    return [{"value": row["value"] * 2} for row in inputs["data"]]\n',summary:'Double each value.',requirements:[{id:'double',text:'Multiply every value by two.'}],cases:[{id:'positive',label:'Positive values',covers:['double'],inputs:{data:[{value:3}]},expected:[{value:6}]},{id:'negative',label:'Negative and zero values',covers:['double'],inputs:{data:[{value:-2},{value:0}]},expected:[{value:-4},{value:0}]}],questions:[]});
function fixture(){
 const records=new Map(),requests=[],executions=[];let wrong=false;
 const checker=new PythonChecks({store:{recordRead:async(_,user,key)=>records.get(user+key),recordWrite:async(_,user,key,value)=>records.set(user+key,value)},objects:{get:async()=>Buffer.from('PRIVATE CODE')},model:async request=>{requests.push(request);return {output:contract(),model:{id:'test'}}},worker:{run:async job=>{executions.push(job);return {rows:job.checks.map(check=>({id:check.id,actual:check.inputs.data.map(row=>({value:row.value*(wrong?3:2)}))}))}}}});
 const recipe={name:'output',intent:'Double each value.',inputs:bindings,columns,parameters:{},file:{sha256:'a'}},data={data:[{value:987654321,id:'private-id',source:{secret:'PRIVATE SOURCE'}}]},runtime={id:'pinned',checks:true};
 return {checker,requests,executions,recipe,data,runtime,setWrong:()=>{wrong=true}};
}
test('independent contract receives schemas and request, never source code or observations; cached across code edits',async()=>{
 const x=fixture(),first=await x.checker.verify('full','spark',x.recipe,x.data,x.runtime);
 assert.equal(first.status,'passed');assert.equal(x.requests.length,2);const sent=JSON.stringify(x.requests);assert.ok(!sent.includes('PRIVATE'));assert.ok(!sent.includes('987654321'));assert.equal(x.requests[0].input.inputs.data.rows.properties.value.type,'number');assert.equal(x.requests[0].input.inputs.data.rows.properties.id,undefined);
 assert.ok(x.requests[1].input.candidateContract);assert.equal(x.executions[1].checks[0].expected,undefined);
 await x.checker.verify('full','spark',x.recipe,x.data,x.runtime);assert.equal(x.executions.length,2);
 x.setWrong();const failed=await x.checker.verify('full','spark',{...x.recipe,file:{sha256:'b'}},x.data,x.runtime);
 assert.equal(failed.status,'failed');assert.equal(x.requests.length,2);assert.deepEqual(failed.results[0].expected,[{value:6}]);assert.deepEqual(failed.results[0].actual,[{value:9}]);
 await x.checker.verify('full','spark',{...x.recipe,intent:'Triple each value.'},x.data,x.runtime);assert.equal(x.requests.length,4);
});
test('comparison ignores order but preserves duplicates, nulls, fields and numeric tolerances',()=>{
 assert.ok(compareRows([{value:4},{value:2+1e-10}],[{value:2},{value:4}],columns));
 for(const actual of [[{value:2},{value:2}],[{value:'2'},{value:4}],[{value:2,extra:1},{value:4}],[{value:null},{value:4}]])assert.equal(compareRows(actual,[{value:2},{value:4}],columns),false);
});
test('invalid or uncovered contracts fail closed; ambiguity is explicit',()=>{
 const bad=contract();bad.requirements.push({id:'missing',text:'A missing requirement.'});assert.throws(()=>validateContract(bad,bindings,columns),/cover every requirement/);
 const question={...contract(),cases:[],questions:['Which date should be used?']};assert.equal(validateContract(question,bindings,columns),question);
 const wrong=contract();wrong.cases[0].expected=[{value:'6'}];assert.throws(()=>validateContract(wrong,bindings,columns),/types/);
 const pollution=contract();pollution.cases[0].inputs.data=[JSON.parse('{"constructor":"bad"}')];assert.throws(()=>validateContract(pollution,bindings,columns),/Invalid acceptance/);
});
test('declared column types preserve shapes with null observations; nested business IDs remain visible',()=>{
 const receipts=[{name:'data',definition:{spec:{columns:[{key:'value',type:'number'}]}}}];
 assert.equal(inputShapes({data:[{value:null}]},bindings,receipts).data.rows.properties.value.type,'number');
 const nested=inputShapes({data:[{value:1,detail:{id:'nested'}}]},bindings);assert.equal(nested.data.rows.properties.detail.properties.id.type,'string');
});
test('legacy recipes stay explicitly unchecked; absent worker capability does not silently bypass checks',async()=>{
 const x=fixture();assert.equal((await x.checker.verify('full','spark',{...x.recipe,intent:undefined},x.data,x.runtime)).status,'unchecked');assert.equal(x.requests.length,0);
 await assert.rejects(x.checker.verify('full','spark',x.recipe,x.data,{id:'old'}),{status:503});
});

test('isolated generic example runner rejects both observed ordering mistakes and accepts the reference calculation',{skip:process.env.PYTHON_ANALYSIS_TEST_CONTAINER!=='1'},async()=>{
 const {PythonWorker}=await import('../src/server/python-worker.mjs');const {slaCase}=await import('./fixtures/python-analysis-cases.mjs');
 const worker=new PythonWorker(),runtime=await worker.runtime();assert.equal(runtime.checks,true);
 const source=slaCase.source;
 const wrongCancel=source.replace("tickets = tickets[tickets['updated_at'] <= as_of]", "tickets = tickets[(tickets['status'] != 'cancelled') & (tickets['updated_at'] <= as_of)]");
 const wrongCutoff=source.replace("tickets = tickets[tickets['updated_at'] <= as_of].sort_values('updated_at').drop_duplicates('ticket_id',keep='last')", "tickets = tickets.sort_values('updated_at').drop_duplicates('ticket_id',keep='last')\n    tickets = tickets[tickets['updated_at'] <= as_of]");
 assert.notEqual(wrongCancel,source);assert.notEqual(wrongCutoff,source);
 const checks=[{id:'request-boundaries',inputs:Object.fromEntries(slaCase.inputs.map(input=>[input.name,input.rows.map(row=>Object.fromEntries(input.columns.map(([key],i)=>[key,row[i]])))]))}];
 const expected=slaCase.expected.map(row=>Object.fromEntries(slaCase.columns.map((column,i)=>[column.key,row[i]])));
 for(const [candidate,passes]of [[source,true],[wrongCancel,false],[wrongCutoff,false]]){
  const result=await worker.run({operation:'check',source:candidate,parameters:slaCase.parameters,checks},{runtime});
  assert.equal(compareRows(result.rows[0].actual,expected,slaCase.columns),passes,result.rows[0].error);
 }
});

test('expected tables come from executing the independent reference; unresolved intent never executes Python',async()=>{
 const x=fixture();let calls=0;
 x.checker.model=async()=>{const output=contract();if(calls++===0)output.cases[0].expected[0].value=999;return {output,model:{id:'independent'}}};
 const result=await x.checker.verify('full','spark',x.recipe,x.data,x.runtime);assert.equal(result.status,'passed');assert.equal(result.results[0].expected[0].value,6);
 x.checker.model=async()=>({output:{...contract(),cases:[],questions:['What unit should the result use?']}});
 const clarification=await x.checker.verify('full','other-spark',x.recipe,x.data,x.runtime);assert.equal(clarification.status,'needs_clarification');assert.equal(x.executions.length,2);
});

test('model failure is a checking-stage error and never runs candidate code',async()=>{
 const x=fixture();x.checker.model=async()=>{throw Error('Private provider detail')};
 await assert.rejects(x.checker.verify('full','spark',x.recipe,x.data,x.runtime),error=>error.status===503&&/acceptance example design\/review/.test(error.message)&&!error.message.includes('Private provider'));
 assert.equal(x.executions.length,0);
});

test('the approved selected model is used independently and changing it invalidates the contract cache',async()=>{
 const x=fixture();let selected='approved-a';x.checker.resolveModel=async()=>({id:selected,provider:'openrouter',authoringSettings:{maxOutputTokens:16000}});
 await x.checker.verify('full','spark',x.recipe,x.data,x.runtime);assert.equal(x.requests[0].model.id,'approved-a');
 selected='approved-b';await x.checker.verify('full','spark',x.recipe,x.data,x.runtime);assert.equal(x.requests.length,4);assert.equal(x.requests[2].model.id,'approved-b');
});

test('accepted checks are reusable by an authorised reader without editor model preferences or new model calls',async()=>{
 const x=fixture();const accepted=await x.checker.verify('full','spark',x.recipe,x.data,x.runtime);
 x.checker.resolveModel=async()=>{throw Error('A reader must not need an editor preference')};
 const replay=await x.checker.verify('reader','spark',x.recipe,{data:[{value:8}]},x.runtime,undefined,[],accepted);assert.equal(replay.status,'passed');assert.equal(x.requests.length,2);assert.equal(x.executions.length,2);
 await assert.rejects(x.checker.verify('reader','spark',{...x.recipe,file:{sha256:'changed'}},x.data,x.runtime,undefined,[],accepted),/must not need/);
});
