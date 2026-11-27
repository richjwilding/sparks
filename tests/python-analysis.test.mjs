import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Store} from '../src/server/store.mjs';
import {ArtefactFiles,localFileObjects} from '../src/server/artefact-files.mjs';
import {UploadedData} from '../src/server/uploaded-data.mjs';
import {PythonAnalysis} from '../src/server/python-analysis.mjs';
import {PythonWorker} from '../src/server/python-worker.mjs';
import {Publications} from '../src/server/publications.mjs';
import {databaseInspection} from '../src/server/inspection.mjs';
import {recordRequest} from '../src/server/records.mjs';

async function setup(t,{worker,explainer,checker}={}){
 const dir=await mkdtemp(join(tmpdir(),'sparks-python-test-'));let base,objects,cleanup;
 if(process.env.UPLOADED_DATA_TEST_STORAGE_CONFIG){
  const {PostgresStore}=await import('../src/server/storage/postgres-store.mjs');const {ObjectStore}=await import('../src/server/storage/services.mjs');
  const config=JSON.parse(await readFile(process.env.UPLOADED_DATA_TEST_STORAGE_CONFIG,'utf8'));
  if(process.env.UPLOADED_DATA_TEST_HOST)for(const [target,key]of [[config.postgres,'url'],[config.s3,'endpoint']]){const address=new URL(target[key]);address.hostname=process.env.UPLOADED_DATA_TEST_HOST;target[key]=address.href}
  objects=new ObjectStore(config.s3);const schema='python_test_'+randomUUID().replaceAll('-','');base=await new PostgresStore({...config.postgres,schema},objects).init();
  cleanup=async()=>{await base.close();const {default:pg}=await import('pg');const pool=new pg.Pool({connectionString:config.postgres.url});try{await pool.query('DROP SCHEMA '+schema+' CASCADE')}finally{await pool.end();objects.close()}};
 }else{base=new Store(dir);objects=localFileObjects(join(dir,'objects'));cleanup=()=>base.close()}
 const publications=new Publications(base),store=publications.store;
 const {id}=await store.createExperiment('full',{title:'Analysis fixture',sourceArtefact:'technology',requestId:randomUUID()});
 const files=new ArtefactFiles(store,objects),uploads=new UploadedData(files);
 let calls=0;
 worker??={runtime:async()=>({id:'sha256:'+'a'.repeat(64),version:1}),run:async ({inputs,parameters},{signal})=>{calls++;if(parameters.fail)throw Object.assign(Error('Calculation failed'),{status:422});if(parameters.wait&&signal.aborted)throw Error('Cancelled');if(parameters.wait)await new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>reject(Error('Cancelled')),{once:true})});return {rows:inputs.data.map(row=>({year:row.year,value:(row.revenue??row.value)* (parameters.factor??2)}))}}};
 const analyses=new PythonAnalysis({store,files,worker,...(checker?{checker}:{}),...(explainer?{explainer}:{})});files.analyses=analyses;
 t.after(async()=>{await analyses.close();await cleanup();await rm(dir,{recursive:true,force:true})});
 const file=await files.upload('full',id,{name:'values.csv',bytes:Buffer.from('year,revenue\n2024,10\n2025,20').toString('base64')});
 const spec={section:1,startRow:2,endRow:3,headerRow:1,delimiter:',',columns:[{key:'year',column:1,type:'number'},{key:'revenue',column:2,type:'number'}]};
 await files.configure('full',id,{name:'revenue',fileId:file.id,spec,mode:'snapshot',expectedVersion:0});
 const config=(extra={})=>({name:'calculated',expectedVersion:0,source:'def analyse(inputs, parameters):\n    return [{"year": r["year"], "value": r["revenue"] * parameters.get("factor", 2)} for r in inputs["data"]]\n',inputs:[{name:'data',query:{dataset:'uploaded-file',name:'revenue'}}],parameters:{},columns:[{key:'year',type:'number'},{key:'value',type:'number'}],...extra});
 const wait=async job=>{for(let n=0;n<1000;n++){const current=await analyses.get('full',id,job.id);if(!['queued','running'].includes(current.status))return current;await new Promise(resolve=>setTimeout(resolve,10))}throw Error('Run did not finish')};
 const run=async(configuration=config())=>{const saved=await analyses.configure('full',id,configuration);return wait(await analyses.start('full',id,{name:saved.name,expectedVersion:saved.version,requestId:randomUUID()}))};
 const query=(name='calculated',user='full')=>files.query(user,id,{dataset:'uploaded-file',name,limit:100});
 const policy=async input=>{const prepared=await uploads.prepare('full',id,input);await store.recordTransaction(id,'full',async c=>{await uploads.validate('full',id,prepared,c);await uploads.write('full',id,prepared,c)})};
 return {store,objects,files,uploads,analyses,publications,id,file,spec,config,run,wait,query,policy,calls:()=>calls};
}

test('search evidence cannot become managed analysis input, including replay of a legacy recipe',async t=>{
 const x=await setup(t),inputs=[{name:'data',query:{dataset:'exa',query:'report revenue',text:true}}];
 await assert.rejects(x.analyses.configure('full',x.id,x.config({inputs})),error=>error.status===400&&/Search excerpts cannot be analysis data/.test(error.message));
 await assert.rejects(x.analyses.inputs('full',x.id,{inputs},{}),error=>error.status===400&&/saved dataset/.test(error.message));
 assert.equal(x.calls(),0);assert.ok(!(await x.files.list('full',x.id)).datasets.some(dataset=>dataset.name==='calculated'));
});
test('analysis scripts have versioned manifests and completed results are normal Database datasets',async t=>{
 const x=await setup(t);const job=await x.run();assert.equal(job.status,'completed',job.error);assert.equal(job.rowCount,2);
 const output=await x.query();assert.deepEqual(output.rows.map(r=>r.value),[20,40]);assert.equal(output.provenance.analysis.path,'analysis/calculated.py');
 const inspection=await databaseInspection(x.store,'full',{artefact:x.id,type:'@file:calculated'},x.files);assert.equal(inspection.items[1].value.value,40);
 const list=await x.files.list('full',x.id),summary=list.datasets.find(d=>d.name==='calculated');assert.equal(summary.analysisVersion,1);assert.equal(summary.recipe,undefined);assert.equal(summary.manifest,undefined);
 const prior=await x.analyses.inspect('full',x.id,{name:'calculated'});assert.equal(prior.activeVersion,1);
 await x.analyses.configure('full',x.id,x.config({expectedVersion:1,parameters:{factor:3}}));
 assert.equal((await x.analyses.inspect('full',x.id,{name:'calculated',version:1})).source,prior.source);
 assert.equal((await x.analyses.inspect('full',x.id,{name:'calculated'})).activeVersion,1);assert.equal((await x.query()).rows[1].value,40);
 await assert.rejects(x.analyses.configure('full',x.id,x.config()),{status:409});
 await assert.rejects(x.analyses.configure('restricted',x.id,x.config({name:'forbidden'})),{status:403});
});

test('runs are idempotent and failed or cancelled work preserves accepted output',async t=>{
 const x=await setup(t);await x.run();const req={name:'calculated',expectedVersion:1,requestId:randomUUID()};
 const a=await x.analyses.start('full',x.id,req),b=await x.analyses.start('full',x.id,req);assert.equal(a.id,b.id);assert.equal((await x.wait(a)).status,'completed');assert.equal(x.calls(),1);
 await assert.rejects(x.analyses.start('full',x.id,{...req,name:'other'}),{status:409});
 assert.equal((await x.run(x.config({expectedVersion:1,parameters:{fail:true}}))).status,'failed');assert.equal((await x.analyses.start('full',x.id,req)).id,a.id);assert.equal((await x.query()).rows[0].value,20);
 await x.analyses.configure('full',x.id,x.config({expectedVersion:2,parameters:{wait:true}}));
 const job=await x.analyses.start('full',x.id,{name:'calculated',expectedVersion:3,requestId:randomUUID()});
 assert.equal((await x.analyses.cancel('full',x.id,job.id)).status,'cancelled');assert.equal((await x.query()).rows[1].value,40);
});

test('Snapshot source edits rebuild a reverse-ordered dependency chain, while bad schemas roll back',async t=>{
 const x=await setup(t);await x.run();await x.run(x.config({name:'downstream',inputs:[{name:'data',query:{dataset:'uploaded-file',name:'calculated'}}]}));
 let inventory=await x.files.state('full',x.id);inventory.datasets.reverse();await x.store.recordWrite('operation','','artefact-files:'+x.id,inventory);
 await x.policy({mode:'snapshot',sharing:'shared'});
 const prior=inventory.datasets.find(d=>d.name==='revenue');await x.files.configure('full',x.id,{name:'revenue',fileId:x.file.id,spec:{...x.spec,endRow:2},mode:'snapshot',expectedVersion:prior.version});
 assert.deepEqual((await x.query()).rows.map(r=>r.value),[20]);assert.deepEqual((await x.query('downstream')).rows.map(r=>r.value),[40]);
 assert.equal((await x.uploads.info('full',x.id)).captureWarning,null);
 const failed=await x.run(x.config({expectedVersion:1,columns:[{key:'year',type:'number'},{key:'value',type:'text'}]}));assert.equal(failed.status,'failed');assert.deepEqual((await x.query()).rows.map(r=>r.value),[20]);
 await assert.rejects(x.analyses.configure('full',x.id,x.config({expectedVersion:2,inputs:[{name:'data',query:{dataset:'uploaded-file',name:'downstream'}}]})),{status:409});
 await assert.rejects(x.files.remove('full',x.id,{name:'revenue',expectedVersion:(await x.files.state('full',x.id)).datasets.find(d=>d.name==='revenue').version}),{status:409});
});

test('Live recomputes changed rows and publication pins the accepted script and result',async t=>{
 const x=await setup(t);await x.run();const revision=await x.store.commit(x.id,null,'source',{code:'test',runtime:JSON.parse(await readFile('dist/runtime/manifest.json','utf8')),recordSchemas:{},versions:{}});
 await x.policy({mode:'snapshot',sharing:'shared'});
 await x.publications.update('full',x.id,{action:'publish',expectedVersion:0,expectedRevision:revision.id,expectedDataVersion:0,requestId:randomUUID()});
 await x.publications.share('full',x.id,{expectedVersion:0,members:[{user:'restricted',write:false}],requestId:randomUUID()});
 await x.run(x.config({expectedVersion:1,parameters:{factor:3}}));assert.equal((await x.query()).rows[0].value,30);
 await x.publications.run('restricted',x.id,null,async()=>assert.equal((await x.query('calculated','restricted')).rows[0].value,20));
 await x.policy({mode:'live',sharing:'shared'});assert.equal((await x.query()).rows[1].value,60);
 const current=(await x.files.state('full',x.id)).datasets.find(d=>d.name==='revenue');await x.files.configure('full',x.id,{name:'revenue',fileId:x.file.id,spec:{...x.spec,endRow:2},mode:'snapshot',expectedVersion:current.version});
 assert.equal((await x.query()).rows.length,1);const calls=x.calls();await x.query();assert.equal(x.calls(),calls);
 await x.publications.share('full',x.id,{expectedVersion:1,members:[],requestId:randomUUID()});await assert.rejects(x.query('calculated','restricted'),{status:403});
});

test('private record inputs remain private through analysis and combined snapshots',async t=>{
 const x=await setup(t);const schemas={settings:{version:1,schema:{type:'object',properties:{year:{type:'number'},revenue:{type:'number'}},required:['year','revenue'],additionalProperties:false}}};
 const revision=await x.store.commit(x.id,null,'record inputs',{code:'test',recordSchemas:schemas,versions:{}});
 await recordRequest(x.store,'full',x.id,revision.id,{action:'save',type:'settings',id:'main',value:{year:2025,revenue:5},expectedVersion:0,requestId:randomUUID()});
 await x.run(x.config({inputs:[{name:'data',record:{type:'settings',id:'main'}},{name:'source',query:{dataset:'uploaded-file',name:'revenue'}}]}));
 const second=await x.files.upload('full',x.id,{name:'other.csv',bytes:Buffer.from('year,revenue\n2024,30\n2025,40').toString('base64')});
 await x.files.configure('full',x.id,{name:'other',fileId:second.id,spec:x.spec,mode:'snapshot',expectedVersion:0});
 await x.files.compose('full',x.id,{name:'combined',keyFields:['year','subject'],inputs:[{dataset:'calculated',constants:{subject:'A'}},{dataset:'other',constants:{subject:'B'}}]});
 await x.store.recordWrite('collaboration','',x.id,{version:1,members:[{user:'restricted',write:false}],policies:{}});
 await assert.rejects(x.query('calculated','restricted'),{status:403});await assert.rejects(x.query('combined','restricted'),{status:403});
 assert.ok(!(await x.files.catalogue('restricted',x.id)).some(d=>['calculated','combined'].includes(d.name)));
 assert.ok(!(await x.files.list('restricted',x.id)).datasets.some(d=>['calculated','combined'].includes(d.name)));
 await x.policy({mode:'live',sharing:'shared'});assert.equal((await x.query('combined')).rows.find(r=>r.subject==='A').value,10);
 await recordRequest(x.store,'full',x.id,revision.id,{action:'save',type:'settings',id:'main',value:{year:2025,revenue:7},expectedVersion:1,requestId:randomUUID()});
 assert.equal((await x.query('combined')).rows.find(r=>r.subject==='A').value,14);
 await x.policy({mode:'snapshot',sharing:'shared',refresh:true});
 await recordRequest(x.store,'full',x.id,revision.id,{action:'save',type:'settings',id:'main',value:{year:2025,revenue:9},expectedVersion:2,requestId:randomUUID()});
 assert.equal((await x.query('combined')).rows.find(r=>r.subject==='A').value,14);
 await x.policy({mode:'snapshot',sharing:'shared',refresh:true});
 assert.equal((await x.query('combined')).rows.find(r=>r.subject==='A').value,18);
});

test('schema validation rejects non-finite numbers, unknown fields and oversized inputs',async t=>{
 const x=await setup(t);
 for(const row of [{year:2025,value:NaN},{year:2025,value:1,other:4},{year:2025}])assert.throws(()=>x.analyses.validateRows([row],x.config().columns));
 await assert.rejects(x.analyses.configure('full',x.id,x.config({source:'x'.repeat(65537)})),{status:400});
 await assert.rejects(x.analyses.configure('full',x.id,x.config({inputs:[{name:'data',query:{dataset:'uploaded-file',name:'absent'}}]})),{status:409});
});

const real=process.env.PYTHON_ANALYSIS_TEST_CONTAINER==='1';
test('real isolated Python uses managed inputs and pinned pandas/NumPy without network, mounts or writable root',{skip:!real},async t=>{
 const worker=new PythonWorker();const x=await setup(t,{worker});
 const source=`import os, socket, pandas as pd, numpy as np\ndef analyse(inputs, parameters):\n    assert os.getuid() == 1000\n    assert any(m.split()[1] == '/' and 'ro' in m.split()[3].split(',') for m in open('/proc/mounts'))\n    status = open('/proc/self/status').read()\n    assert 'NoNewPrivs:\\t1' in status and 'CapEff:\\t0000000000000000' in status\n    open('/tmp/allowed', 'w').write('temporary')\n    assert open('/sys/fs/cgroup/memory.max').read().strip() == '536870912'\n    assert open('/sys/fs/cgroup/pids.max').read().strip() == '32'\n    assert open('/sys/fs/cgroup/cpu.max').read().strip() == '100000 100000'\n    assert pd.__version__ == '2.3.3' and np.__version__ == '2.3.4'\n    assert not os.path.exists('/var/run/docker.sock')\n    assert not any(k in os.environ for k in ['AWS_SECRET_ACCESS_KEY', 'OPENROUTER_API_KEY'])\n    try:\n        open('/root-write-test', 'w').write('bad')\n        raise AssertionError('Writable root')\n    except OSError:\n        pass\n    try:\n        socket.create_connection(('1.1.1.1', 443), timeout=.1)\n        raise AssertionError('Network available')\n    except OSError:\n        pass\n    df = pd.DataFrame(inputs['data'])\n    return [{'year': int(r.year), 'value': float(r.revenue * parameters['factor'])} for r in df.itertuples()]\n`;
 const job=await x.run(x.config({source,parameters:{factor:3}}));assert.equal(job.status,'completed',job.error);assert.deepEqual((await x.query()).rows.map(r=>r.value),[30,60]);
 const profitFile=await x.files.upload('full',x.id,{name:'profit.csv',bytes:Buffer.from('year,revenue\n2024,2\n2025,5').toString('base64')});
 await x.files.configure('full',x.id,{name:'profits',fileId:profitFile.id,spec:x.spec,mode:'snapshot',expectedVersion:0});
 const joined=await x.run(x.config({name:'joined',inputs:[...x.config().inputs,{name:'profits',query:{dataset:'uploaded-file',name:'profits'}}],source:'import pandas as pd\ndef analyse(inputs, parameters):\n    sales = pd.DataFrame(inputs["data"])[["year", "revenue"]]\n    profits = pd.DataFrame(inputs["profits"])[["year", "revenue"]].rename(columns={"revenue": "profit"})\n    merged = sales.merge(profits, on="year", validate="one_to_one")\n    return [{"year": int(r.year), "value": float(100*r.profit/r.revenue)} for r in merged.itertuples()]\n'}));
 assert.equal(joined.status,'completed',joined.error);assert.deepEqual((await x.query('joined')).rows.map(r=>r.value),[20,25]);
 const runtime=await worker.runtime();assert.match(runtime.id,/^sha256:/);
 await assert.rejects(worker.run({source:'def analyse(inputs, parameters):\n    return [{"value": float("nan")}]',inputs:{},parameters:{}},{runtime,scope:'test'}),{status:422});
 const controller=new AbortController();const pending=worker.run({source:'def analyse(inputs, parameters):\n    while True: pass',inputs:{},parameters:{}},{runtime,scope:'cancel',signal:controller.signal});setTimeout(()=>controller.abort(),500);
 await assert.rejects(pending,{status:409});
 const {runProcess}=await import('../src/server/compiler.mjs');const {containerEngine}=await import('../src/server/deployment.mjs');const listed=await runProcess(containerEngine().engine,['ps','--filter','name=sparks-analysis-','--format','{{.Names}}']);assert.equal(listed.stdout.trim(),'');
});

test('a recipe changed during execution cannot activate stale results',async t=>{
 let release,started;const ready=new Promise(resolve=>started=resolve),hold=new Promise(resolve=>release=resolve);
 const worker={runtime:async()=>({id:'sha256:'+'b'.repeat(64),version:1}),run:async()=>{started();await hold;return {rows:[{year:2025,value:7}]}}};
 const x=await setup(t,{worker});await x.analyses.configure('full',x.id,x.config());
 const job=await x.analyses.start('full',x.id,{name:'calculated',expectedVersion:1,requestId:randomUUID()});await ready;
 await x.analyses.configure('full',x.id,x.config({expectedVersion:1,parameters:{factor:4}}));release();
 const result=await x.wait(job);assert.equal(result.status,'failed');assert.match(result.error,/changed/);await assert.rejects(x.query(),{status:404});
});

test('connected inputs are reauthorized before cached Snapshot reads and are not discovered after revocation',async t=>{
 const x=await setup(t);let permitted=true;
 x.analyses.analytics={inputs:async()=>({data:{rows:[{year:2025,revenue:5}]},manifest:{connector:'fixture'}}),verify:async()=>{if(!permitted)throw Object.assign(Error('Source access revoked'),{status:403})}};
 assert.equal((await x.run(x.config({inputs:[{name:'data',query:{dataset:'mcp',connector:'fixture'}}]}))).status,'completed');
 await x.policy({mode:'snapshot',sharing:'shared'});assert.equal((await x.query()).rows[0].value,10);permitted=false;
 await assert.rejects(x.query(),{status:403});assert.ok(!(await x.files.catalogue('full',x.id)).some(d=>d.name==='calculated'));
});


test('a newly configured extractor cannot be overwritten by an older analysis recipe',async t=>{
 const x=await setup(t);await x.analyses.configure('full',x.id,x.config());
 await x.files.configure('full',x.id,{name:'calculated',fileId:x.file.id,spec:x.spec,mode:'snapshot',expectedVersion:0});
 const result=await x.wait(await x.analyses.start('full',x.id,{name:'calculated',expectedVersion:1,requestId:randomUUID()}));
 assert.equal(result.status,'failed');assert.match(result.error,/name/);assert.equal((await x.query()).rows[1].revenue,20);
});

test('analysis inspection pages captured inputs and outputs separately from current Live data',async t=>{
 const x=await setup(t);await x.run();await x.policy({mode:'live',sharing:'shared'});
 const receipt=(await x.files.state('full',x.id)).datasets.find(dataset=>dataset.name==='revenue');
 await x.files.configure('full',x.id,{name:'revenue',fileId:x.file.id,spec:{...x.spec,endRow:2},mode:'snapshot',expectedVersion:receipt.version});
 const preview=options=>x.analyses.preview('full',x.id,{name:'calculated',...options});
 assert.equal((await preview({input:'data',view:'accepted'})).totalRows,2);
 assert.equal((await preview({input:'data',view:'current'})).totalRows,1);
 const page=await preview({input:'data',view:'accepted',offset:1,limit:1});assert.equal(page.rows[0].revenue,20);assert.equal(page.nextOffset,null);
 assert.equal((await preview({view:'accepted'})).rows[1].value,40);
 const info=await x.analyses.inspect('full',x.id,{name:'calculated'});assert.equal(info.accepted.inputs[0].rowCount,2);assert.equal(info.accepted.recipeVersion,1);
 const summary=(await x.files.list('full',x.id)).datasets.find(dataset=>dataset.name==='calculated');assert.equal(summary.inputSnapshot,undefined);
 await assert.rejects(x.analyses.preview('restricted',x.id,{name:'calculated',input:'data'}),{status:403});
 await assert.rejects(preview({input:'data',offset:10001}),{status:400});
});

test('older file-backed analysis inputs reconstruct only from matching immutable receipts',async t=>{
 const x=await setup(t);await x.run();const state=await x.files.state('full',x.id),dataset=state.datasets.find(dataset=>dataset.name==='calculated');delete dataset.inputSnapshot;
 await x.store.recordWrite('operation','','artefact-files:'+x.id,state);
 assert.equal((await x.analyses.preview('full',x.id,{name:'calculated',input:'data'})).rows[0].revenue,10);
 dataset.manifest.inputs[0].hash='changed';await x.store.recordWrite('operation','','artefact-files:'+x.id,state);
 await assert.rejects(x.analyses.preview('full',x.id,{name:'calculated',input:'data'}),{status:409});
});

test('captured connected input inspection rechecks revoked access and preview never executes code',async t=>{
 const x=await setup(t);let allowed=true;
 x.analyses.analytics={inputs:async()=>({data:{rows:[{year:2025,revenue:3}]},manifest:{connector:'fixture'}}),verify:async()=>{if(!allowed)throw Object.assign(Error('Source access revoked'),{status:403})}};
 await x.run(x.config({inputs:[{name:'data',query:{dataset:'mcp',connector:'fixture'}}]}));
 const calls=x.calls();assert.equal((await x.analyses.preview('full',x.id,{name:'calculated',input:'data'})).rows[0].revenue,3);assert.equal(x.calls(),calls);
 allowed=false;await assert.rejects(x.analyses.preview('full',x.id,{name:'calculated',input:'data'}),{status:403});
 await assert.rejects(x.analyses.flow('full',x.id,{source:x.config().source}),{status:503});assert.equal(x.calls(),calls);
});

test('static Python flow preserves branches, loops and formulas without evaluating module code',async()=>{
 const {runProcess}=await import('../src/server/compiler.mjs');
 const source='raise RuntimeError("must not execute")\ndef analyse(inputs, parameters):\n    sales = inputs["sales"]\n    if parameters["positive"]:\n        rows = [{"margin": r["profit"] / r["sales"]} for r in sales if r["sales"] > 0]\n    else:\n        rows = []\n    return rows\n';
 const script=`import importlib.util,json\nspec=importlib.util.spec_from_file_location('flow',${JSON.stringify(join(process.cwd(),'scripts/analysis-flow.py'))})\nmodule=importlib.util.module_from_spec(spec)\nspec.loader.exec_module(module)\nprint(json.dumps(module.inspect_flow(${JSON.stringify(source)})))`;
 const result=await runProcess(process.env.UPLOAD_PYTHON??'/usr/bin/python3',['-I','-c',script]);assert.equal(result.code,0,result.stderr);
 const flow=JSON.parse(result.stdout),flat=[];function visit(steps){for(const step of steps){flat.push(step);visit(step.body??[]);visit(step.otherwise??[])}}visit(flow.steps);
 assert.equal(flow.static,true);assert.ok(flat.some(step=>step.kind==='condition'&&step.otherwise.length));assert.ok(flat.some(step=>step.kind==='loop'));assert.ok(flat.some(step=>step.kind==='filter'));assert.ok(flat.some(step=>step.detail.includes('profit')));assert.ok(flat.every(step=>step.line>=1));
});

test('approved flow worker parses code without running it',{skip:!real},async t=>{
 const x=await setup(t,{worker:new PythonWorker()});
 const flow=await x.analyses.flow('full',x.id,{source:'raise RuntimeError("Do not execute")\ndef analyse(inputs, parameters):\n    return [{"value": r["revenue"] * 2} for r in inputs["data"]]\n'});
 assert.equal(flow.static,true);assert.ok(flow.steps.some(step=>step.kind==='loop'));
 await assert.rejects(x.analyses.flow('full',x.id,{source:'def analyse(:'}),{status:422});
});

const explanationOutput=()=>({summary:'Calculates a value from each saved revenue row.',steps:[{text:'Read each row of the saved revenue dataset.',line:1},{text:'Multiply revenue by the selected factor and retain its year.',line:2}],checks:['Compare one output with its input revenue times the factor.','Check that every intended year appears.'],cautions:['Missing revenue is not given a fallback value.']});
const explanationRequest=x=>{const {source,inputs,parameters,columns}=x.config();return {source,inputs,parameters,columns}};
test('plain-English explanation uses code and schemas without sending source rows or executing Python',async t=>{
 let received;const x=await setup(t,{explainer:async request=>{received=request;return {output:explanationOutput(),model:{provider:'fixture',id:'review'}}}});
 const result=await x.analyses.explain('full',x.id,explanationRequest(x));assert.equal(result.summary,explanationOutput().summary);assert.equal(x.calls(),0);
 assert.ok(received.input.inputs[0].columns.some(column=>column.key==='revenue'));assert.equal(received.input.inputs[0].rows,undefined);assert.ok(!JSON.stringify(received.input).includes('2024'));assert.match(received.instructions,/Never claim.*correct/);assert.match(received.instructions,/untrusted evidence/);assert.equal(result.model.id,'review');assert.match(result.contextHash,/^[a-f0-9]{64}$/);
});

test('explanations coalesce and cache by exact code, parameters, output and input schemas',async t=>{
 let calls=0;const x=await setup(t,{explainer:async()=>{calls++;await new Promise(resolve=>setTimeout(resolve,20));return {output:explanationOutput()}}}),request=explanationRequest(x);
 const [a,b]=await Promise.all([x.analyses.explain('full',x.id,request),x.analyses.explain('full',x.id,request)]);assert.equal(a.contextHash,b.contextHash);assert.equal(calls,2);
 await x.analyses.explain('full',x.id,request);assert.equal(calls,2);
 await x.analyses.explain('full',x.id,{...request,source:request.source+'\n# revised'});await x.analyses.explain('full',x.id,{...request,parameters:{factor:4}});await x.analyses.explain('full',x.id,{...request,columns:request.columns.map(column=>({...column,title:column.key.toUpperCase()}))});assert.equal(calls,8);
 const dataset=(await x.files.state('full',x.id)).datasets[0];await x.files.configure('full',x.id,{name:'revenue',fileId:x.file.id,spec:{...x.spec,columns:x.spec.columns.map(column=>({...column,title:'Source '+column.key}))},expectedVersion:dataset.version,mode:'snapshot'});
 await x.analyses.explain('full',x.id,request);assert.equal(calls,10);
});

test('malformed explanations, invalid source links and provider failures are retryable without caching',async t=>{
 let calls=0;const x=await setup(t,{explainer:()=>{calls++;if(calls===1)throw Error('private-provider-detail');if(calls===2)return {output:{...explanationOutput(),steps:[{text:'A step',line:9999}]}};return {output:explanationOutput()}}}),request=explanationRequest(x);
 await assert.rejects(x.analyses.explain('full',x.id,request),error=>error.status===502&&!error.message.includes('private-provider-detail'));
 const repaired=await x.analyses.explain('full',x.id,request);assert.equal(repaired.summary,explanationOutput().summary);assert.equal(repaired.attempts,2);assert.equal(calls,3);
 await assert.rejects(x.analyses.explain('restricted',x.id,request),{status:403});assert.equal(calls,3);
 await assert.rejects(x.analyses.explain('full',x.id,{...request,source:'x'.repeat(65537)}),{status:400});
});

test('cached explanations still require source access and reject revocation during generation',async t=>{
 let allowed=true,calls=0,release,started;const ready=new Promise(resolve=>started=resolve),hold=new Promise(resolve=>release=resolve);
 const x=await setup(t,{explainer:async()=>{calls++;if(calls===1){started();await hold}return {output:explanationOutput()}}});
 x.analyses.analytics={inputs:async()=>({data:{rows:[{year:2025,revenue:3}]},manifest:{connector:'fixture'}}),verify:async()=>{if(!allowed)throw Object.assign(Error('Access revoked'),{status:403})}};
 const request={...explanationRequest(x),inputs:[{name:'data',query:{dataset:'mcp',connector:'fixture'}}]};
 const pending=x.analyses.explain('full',x.id,request);await ready;allowed=false;release();await assert.rejects(pending,{status:403});
 allowed=true;await x.analyses.explain('full',x.id,request);assert.equal(calls,3);allowed=false;await assert.rejects(x.analyses.explain('full',x.id,request),{status:403});assert.equal(calls,3);
});

test('schema edits during explanation cannot produce an explanation for the old schema',async t=>{
 let release,started;const ready=new Promise(resolve=>started=resolve),hold=new Promise(resolve=>release=resolve);
 const x=await setup(t,{explainer:async()=>{started();await hold;return {output:explanationOutput()}}});
 const pending=x.analyses.explain('full',x.id,explanationRequest(x));await ready;
 const dataset=(await x.files.state('full',x.id)).datasets[0];await x.files.configure('full',x.id,{name:'revenue',fileId:x.file.id,spec:{...x.spec,columns:x.spec.columns.map(column=>({...column,title:'Changed '+column.key}))},mode:'snapshot',expectedVersion:dataset.version});release();await assert.rejects(pending,{status:409});
});

test('complex analyses reconcile currencies, contract amendments and historical service levels',{skip:!real},async t=>{
 const {analysisCases,caseCsv}=await import('./fixtures/python-analysis-cases.mjs');
 for(const scenario of analysisCases)await t.test(scenario.name,async t=>{
  const x=await setup(t,{worker:new PythonWorker()}),bindings=[];
  for(const input of scenario.inputs){
   const file=await x.files.upload('full',x.id,{name:input.name+'.csv',bytes:Buffer.from(caseCsv(input)).toString('base64')});
   await x.files.configure('full',x.id,{name:input.name,fileId:file.id,mode:'snapshot',expectedVersion:0,spec:{section:1,headerRow:1,startRow:2,endRow:input.rows.length+1,delimiter:',',columns:input.columns.map(([key,type],index)=>({key,type,column:index+1}))}});
   bindings.push({name:input.name,query:{dataset:'uploaded-file',name:input.name}});
  }
  const job=await x.run(x.config({name:scenario.name,source:scenario.source,parameters:scenario.parameters,inputs:bindings,columns:scenario.columns}));assert.equal(job.status,'completed',job.error);
  const page=await x.query(scenario.name);assert.deepEqual(page.rows.map(row=>scenario.columns.map(column=>row[column.key])),scenario.expected);
  await x.policy({mode:'snapshot',sharing:'shared'});assert.deepEqual((await x.query(scenario.name)).rows,page.rows);
  await x.policy({mode:'live',sharing:'shared'});assert.deepEqual((await x.query(scenario.name)).rows,page.rows);
  for(const input of scenario.inputs)assert.equal((await x.analyses.preview('full',x.id,{name:scenario.name,input:input.name})).totalRows,input.rows.length);
  if(scenario.name==='regional_performance'){
   await x.policy({mode:'snapshot',sharing:'shared'});const before=await x.files.state('full',x.id),fx=before.datasets.find(dataset=>dataset.name==='fx'),input=scenario.inputs.find(input=>input.name==='fx');
   const bad={...input,rows:[...input.rows,input.rows.find(row=>row[0]===2025&&row[1]==='USD')]};
   const file=await x.files.upload('full',x.id,{name:'duplicate-fx.csv',bytes:Buffer.from(caseCsv(bad)).toString('base64')});
   await assert.rejects(x.files.configure('full',x.id,{name:'fx',fileId:file.id,mode:'snapshot',expectedVersion:fx.version,spec:{...fx.spec,endRow:bad.rows.length+1}}),{status:422});
   const after=await x.files.state('full',x.id);assert.equal(after.datasets.find(dataset=>dataset.name==='fx').version,fx.version);assert.deepEqual((await x.query(scenario.name)).rows,page.rows);
  }

 });
});

test('an explanation format failure has one bounded repair and never caches invalid text',async t=>{
 let calls=0,valid=false;const x=await setup(t,{explainer:async request=>{calls++;if(calls===2){assert.match(request.instructions,/SHORTEN AND REPAIR/);assert.ok(request.input.candidateExplanation)}return {output:valid?explanationOutput():{...explanationOutput(),summary:'x'.repeat(181)}}}});
 await assert.rejects(x.analyses.explain('full',x.id,explanationRequest(x)),{status:422});assert.equal(calls,2);
 valid=true;assert.equal((await x.analyses.explain('full',x.id,explanationRequest(x))).summary,explanationOutput().summary);assert.equal(calls,4);
});

test('only the consistency-reviewed explanation is returned, never the unchecked first draft',async t=>{
 let calls=0;const draft={...explanationOutput(),checks:['Rows missing an exchange rate must be absent.','Check each amount.']};
 const x=await setup(t,{explainer:async request=>{calls++;if(calls===1)return {output:draft,model:{id:'draft-model'}};assert.match(request.instructions,/earlier guards/);assert.deepEqual(request.input.candidateExplanation,draft);return {output:explanationOutput(),model:{id:'review-model'}}}});
 const result=await x.analyses.explain('full',x.id,explanationRequest(x));assert.deepEqual(result.checks,explanationOutput().checks);assert.equal(result.generationModel.id,'draft-model');assert.equal(result.reviewModel.id,'review-model');assert.equal(result.modelCalls,2);assert.equal(calls,2);assert.equal(x.calls(),0);
});

test('configure accepts idempotent request identities and gives action-specific repair guidance',async t=>{
 const x=await setup(t),request={...x.config(),requestId:randomUUID()};
 const a=await x.analyses.configure('full',x.id,request),b=await x.analyses.configure('full',x.id,request);assert.deepEqual(a,b);assert.equal((await x.analyses.inspect('full',x.id)).version,1);
 await assert.rejects(x.analyses.configure('full',x.id,{...request,source:request.source+'\n# different'}),{status:409});
 await assert.rejects(x.analyses.configure('full',x.id,{...x.config(),version:0}),error=>error.status===400&&error.message.includes('version field is only for inspect'));
 const {source,...missing}=x.config();await assert.rejects(x.analyses.configure('full',x.id,missing),error=>error.status===400&&error.message.includes('complete Python script'));
 const {expectedVersion,...unversioned}=x.config();await assert.rejects(x.analyses.configure('full',x.id,unversioned),error=>error.status===400&&error.message.includes('expectedVersion: 0'));
 await assert.rejects(x.analyses.configure('full',x.id,{...x.config(),inputs:[null]}),{status:400});await assert.rejects(x.analyses.configure('full',x.id,{...x.config(),columns:[null]}),{status:400});
});


test('acceptance failures retain accepted output and intent cannot be silently removed',async t=>{
 let reject=false;
 const contract={summary:'Double revenue.',requirements:[{id:'double',text:'Double revenue.'}],cases:[],questions:[]};
 const checker={verify:async()=>reject?{status:'failed',contract,results:[{id:'edge',passed:false,expected:[{year:2025,value:40}],actual:[{year:2025,value:60}]}]}:{status:'passed',contract,results:[{id:'edge',passed:true}]}};
 const x=await setup(t,{checker});const first=await x.run(x.config({intent:'Double revenue.'}));assert.equal(first.status,'completed',first.error);
 const project=await x.analyses.project('full',x.id);assert.ok(project.files.some(file=>file.path==='analysis/calculated.checks.json'));
 reject=true;const failed=await x.run(x.config({expectedVersion:1,parameters:{factor:3}}));assert.equal(failed.status,'failed');assert.equal(failed.acceptance.status,'failed');assert.equal((await x.query()).rows[0].value,20);
 assert.equal((await x.analyses.inspect('full',x.id,{name:'calculated'})).intent,'Double revenue.');
 const summary=(await x.files.list('full',x.id)).datasets.find(dataset=>dataset.name==='calculated');assert.equal(summary.acceptance,undefined);assert.equal(summary.acceptanceStatus,'passed');
 assert.equal((await x.query()).provenance.acceptance.status,'passed');
});

test('PI configuration records the actual request and preserves it across implementation retries',async t=>{
 const x=await setup(t),config=x.config(),context={intent:'Double revenue and keep the year.'};
 await x.analyses.invoke('full',x.id,{action:'configure',...config,intent:'A different invented goal'},context);
 await x.analyses.invoke('full',x.id,{action:'configure',...config,expectedVersion:1},context);
 assert.equal((await x.analyses.inspect('full',x.id,{name:config.name})).intent,context.intent);
});

test('PI status waits for a background run while UI status remains immediate',async t=>{
 let release;
 const hold=new Promise(resolve=>release=resolve),worker={runtime:async()=>({id:'sha256:'+'f'.repeat(64),version:1}),run:async()=>{await hold;return {rows:[{year:2025,value:40}]}}};
 const x=await setup(t,{worker});const saved=await x.analyses.configure('full',x.id,x.config()),job=await x.analyses.start('full',x.id,{name:saved.name,expectedVersion:saved.version,requestId:randomUUID()});
 const immediate=await x.analyses.invoke('full',x.id,{action:'get',id:job.id});assert.ok(['queued','running'].includes(immediate.status));
 const pending=x.analyses.invoke('full',x.id,{action:'get',id:job.id},{waitForRun:true});setTimeout(release,100);
 assert.equal((await pending).status,'completed');
});

test('notebook annotations use reviewed complete code-cell coverage, schema-only context and separate caching',async t=>{
 let calls=0;
 const result={summary:'Double the saved revenue values.',sections:[{title:'Calculate the output',text:'Multiply each revenue by the selected factor and retain its year.',context:'Saved revenue rows.',output:'One calculated row per input year.',notes:[{line:2,text:'Collect the year and the multiplied revenue from each input row.'}],cells:['b1']}]};
 const x=await setup(t,{explainer:async request=>{calls++;assert.ok(request.outputSchema.properties.sections);assert.equal(request.outputSchema.properties.sections.maxItems,1);assert.match(request.instructions,/never invent an empty stage/);assert.ok(request.input.sourceLines);assert.equal(request.input.rows,undefined);if(calls===2)assert.ok(request.input.candidateExplanation);return {output:result,model:{id:'notebook-review'}}}});
 x.analyses.flow=async()=>({cells:[{id:'b1',kind:'logic',line:1,endLine:3}]});
 const request=explanationRequest(x),notebook=await x.analyses.invoke('full',x.id,{action:'notebook',...request});assert.equal(notebook.sections[0].line,1);assert.equal(notebook.sections[0].endLine,3);assert.equal(calls,2);assert.equal(x.calls(),0);
 assert.equal((await x.analyses.explain('full',x.id,request,true)).generatedAt,notebook.generatedAt);assert.equal(calls,2);
 await assert.rejects(x.analyses.explain('restricted',x.id,request,true),{status:403});
 await x.analyses.explain('full',x.id,{...request,source:request.source+'\n# edited'},true);assert.equal(calls,4);
});

test('notebook review repairs overlong annotations before returning them',async t=>{
 let calls=0;const x=await setup(t,{explainer:async request=>{calls++;if(calls===2)assert.match(request.instructions,/at most 420 characters/);return {output:{summary:'Calculate the output.',sections:[{title:'Double revenue',text:calls===1?'x'.repeat(421):'Multiply each revenue by two.',context:'Revenue rows.',output:'Doubled revenue rows.',notes:[],cells:['b1']}]}}}});
 x.analyses.flow=async()=>({cells:[{id:'b1',kind:'logic',line:1,endLine:3}]});
 const notebook=await x.analyses.explain('full',x.id,explanationRequest(x),true);assert.equal(notebook.sections[0].text,'Multiply each revenue by two.');assert.equal(calls,2);
});

test('promotion saves the private calculation as a versioned draft recipe and preserves inputs and chat isolation',async t=>{
 const x=await setup(t),user='full';
 const {PublishedChat}=await import('../src/server/published-chat.mjs');
 const {newChat}=await import('../src/server/spark-chats.mjs');
 const service=new PublishedChat({publications:x.publications,draft:true});
 service.python=x.analyses;
 const thread=await newChat(x.store,user,x.id,'discuss','Private calculation');
 const reply={id:randomUUID()+':assistant',role:'assistant',text:'Private answer',manifest:{samples:[]},calculation:{recipe:x.config()}};
 await x.store.message(user,service.bucket(x.id,thread.id),reply);
 const request={messageId:reply.id,chatId:thread.id};
 await assert.rejects(service.saveAnalysis(user,x.id,{...request,chatId:'original'}),{status:404});
 const result=await service.saveAnalysis(user,x.id,request);
 assert.equal(result.version,1);assert.equal(result.status,'configured');
 assert.deepEqual(await service.saveAnalysis(user,x.id,request),result);
 const project=await x.analyses.project(user,x.id);
 assert.deepEqual(project.recipes[0].inputs,x.config().inputs);
 assert.equal(x.calls(),0);
});

test('concurrent authorized readers get one stored explanation for the same Python context',async t=>{
 let calls=0;
 const x=await setup(t,{explainer:async()=>{calls++;return {output:explanationOutput()}}});
 const context=await x.analyses.explanationContext('full',x.id,explanationRequest(x));
 const explain=user=>x.analyses.explainContext(user,x.id,async()=>context,false);
 const [first,second]=await Promise.all([explain('reader-one'),explain('reader-two')]);
 assert.deepEqual(first,second);
 assert.deepEqual(await explain('reader-three'),first);
 assert.equal(calls,2);
});

test('chat explanation uses the persisted script and stays scoped to the reply and its owner',async t=>{
 const requests=[];
 const x=await setup(t,{explainer:async req=>{requests.push(req);return {output:explanationOutput()}}});
 const {PublishedChat}=await import('../src/server/published-chat.mjs');
 const service=new PublishedChat({publications:x.publications,draft:true});service.python=x.analyses;
 const user='full',chatId='original',jobId=randomUUID(),replyId=jobId+':assistant';
 const recipe=x.config();
 await x.store.message(user,service.bucket(x.id,chatId),{id:replyId,manifest:{samples:[]},calculation:{recipe,rows:[{value:'SECRET_OBSERVATION'}]}});
 await x.store.recordWrite('viewer-turn',user,jobId,{id:jobId,user,artefact:x.id,status:'completed',draft:true,chatId});
 const result=await service.explainCalculation(user,x.id,chatId,replyId);
 assert.deepEqual(await service.explainCalculation(user,x.id,chatId,replyId),result);
 assert.equal(requests.length,2);
 assert.equal(requests[0].input.sourceLines.map(line=>line.code).join('\n'),recipe.source);
 assert.ok(!JSON.stringify(requests).includes('SECRET_OBSERVATION'));
 assert.deepEqual((await x.store.recordRead('viewer-turn',user,jobId)).explanation,result);
 await assert.rejects(service.explainCalculation('restricted',x.id,chatId,replyId));
});
