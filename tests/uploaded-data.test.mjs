import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Store} from '../src/server/store.mjs';
import {ArtefactFiles,localFileObjects} from '../src/server/artefact-files.mjs';
import {UploadedData} from '../src/server/uploaded-data.mjs';
import {databaseInspection} from '../src/server/inspection.mjs';
import {Publications} from '../src/server/publications.mjs';

async function setup(t){
 const dir=await mkdtemp(join(tmpdir(),'sparks-upload-policy-'));
 let base,objects,cleanup;
 if(process.env.UPLOADED_DATA_TEST_STORAGE_CONFIG){
  const {PostgresStore}=await import('../src/server/storage/postgres-store.mjs');
  const {ObjectStore}=await import('../src/server/storage/services.mjs');
  const config=JSON.parse(await readFile(process.env.UPLOADED_DATA_TEST_STORAGE_CONFIG,'utf8'));
  if(process.env.UPLOADED_DATA_TEST_HOST){
   for(const [target,key]of [[config.postgres,'url'],[config.s3,'endpoint']]){
    const address=new URL(target[key]);address.hostname=process.env.UPLOADED_DATA_TEST_HOST;target[key]=address.href;
   }
  }
  objects=new ObjectStore(config.s3);
  const schema='upload_test_'+randomUUID().replaceAll('-','');
  base=await new PostgresStore({...config.postgres,schema},objects).init();
  cleanup=async()=>{
   await base.close();
   const {default:pg}=await import('pg');
   const pool=new pg.Pool({connectionString:config.postgres.url});
   try{await pool.query('DROP SCHEMA '+schema+' CASCADE')}finally{await pool.end();objects.close()}
  };
 }else{
  base=new Store(dir);objects=localFileObjects(join(dir,'objects'));
  cleanup=()=>base.close();
 }
 const publications=new Publications(base),store=publications.store;
 t.after(async()=>{await cleanup();await rm(dir,{recursive:true,force:true})});
 const artefact=await store.createExperiment('full',{title:'File data fixture',sourceArtefact:'technology',requestId:randomUUID()});
 const id=artefact.id;
 const files=new ArtefactFiles(store,objects),uploads=new UploadedData(files);
 const file=await files.upload('full',id,{name:'values.csv',bytes:Buffer.from('year,revenue\n2024,10\n2025,20').toString('base64')});
 const spec={section:1,startRow:2,endRow:3,headerRow:1,delimiter:',',columns:[{key:'year',column:1,type:'number'},{key:'revenue',column:2,type:'number'}]};
 await files.configure('full',id,{name:'revenue',fileId:file.id,spec,mode:'snapshot',expectedVersion:0});
 async function policy(input){
  const prepared=await uploads.prepare('full',id,input);
  await store.recordTransaction(id,'full',async c=>{await uploads.validate('full',id,prepared,c);await uploads.write('full',id,prepared,c)});
  return prepared;
 }
 return {dir,base,store,objects,files,uploads,publications,id,file,spec,policy};
}

test('Database and PI catalogue expose the same upload dataset without requiring a source build',async t=>{
 const x=await setup(t);
 const catalogue=await x.files.catalogue('full',x.id);
 const inspection=await databaseInspection(x.store,'full',{artefact:x.id,type:'@file:revenue'},x.files);
 assert.equal(catalogue[0].id,inspection.types[0].id);
 assert.equal(inspection.items.length,2);
 assert.equal(inspection.items[1].value.revenue,20);
 assert.equal(inspection.stats.tableCount,1);
 assert.equal(inspection.types[0].schema.properties.revenue.type,'number');
});

test('accepted recipe edits immediately update the draft snapshot and invalidate pending captures',async t=>{
 const x=await setup(t);
 await x.policy({mode:'snapshot',sharing:'shared'});
 const current=(await x.files.list('full',x.id)).datasets[0];
 await x.files.configure('full',x.id,{name:'revenue',fileId:x.file.id,spec:{...x.spec,endRow:2},mode:'snapshot',expectedVersion:current.version});
 const read=()=>x.files.query('full',x.id,{dataset:'uploaded-file',name:'revenue'});
 assert.equal((await read()).rows.length,1);
 assert.equal((await x.uploads.info('full',x.id)).captureWarning,null);
 await x.policy({mode:'snapshot',sharing:'shared',refresh:true});
 assert.equal((await read()).rows.length,1);
 const prepared=await x.uploads.prepare('full',x.id,{mode:'snapshot',sharing:'shared'});
 const latest=(await x.files.list('full',x.id)).datasets[0];
 await x.files.configure('full',x.id,{name:'revenue',fileId:x.file.id,spec:x.spec,mode:'snapshot',expectedVersion:latest.version});
 await assert.rejects(x.uploads.validate('full',x.id,prepared),{status:409});
 assert.equal((await read()).rows.length,2);
 const controller=new AbortController();controller.abort();
 await assert.rejects(x.uploads.prepare('full',x.id,{mode:'live',sharing:'shared'},controller.signal),{status:409});
 assert.equal((await read()).rows.length,2);
});

test('Live reuses unchanged extraction results and private policy hides rows, files and discovery from collaborators',async t=>{
 const x=await setup(t);
 await x.store.recordWrite('collaboration','',x.id,{version:1,members:[{user:'restricted',write:false}],policies:{}});
 await x.policy({mode:'live',sharing:'personal'});
 assert.deepEqual(await x.files.catalogue('restricted',x.id),[]);
 assert.deepEqual((await x.files.raw('restricted',x.id,{})).files,[]);
 await assert.rejects(x.files.query('restricted',x.id,{dataset:'uploaded-file',name:'revenue'}),{status:403});
 const one=await x.files.query('full',x.id,{dataset:'uploaded-file',name:'revenue'});
 const two=await x.files.query('full',x.id,{dataset:'uploaded-file',name:'revenue'});
 assert.deepEqual(one.rows,two.rows);
 assert.equal(one.provenance.dataMode,'live');
 await x.policy({mode:'snapshot',sharing:'shared'});
 assert.equal((await x.files.query('restricted',x.id,{dataset:'uploaded-file',name:'revenue'})).rows.length,2);
 await x.store.recordWrite('collaboration','',x.id,{version:2,members:[],policies:{}});
 await assert.rejects(x.files.query('restricted',x.id,{dataset:'uploaded-file',name:'revenue'}),{status:403});
});

test('published upload snapshots pin definitions and respect the captured sharing policy and viewer revocation',async t=>{
 const x=await setup(t);
 const build={code:'test',runtime:JSON.parse(await readFile('dist/runtime/manifest.json','utf8')),recordSchemas:{},versions:{}};
 const revision=await x.store.commit(x.id,null,'source',build);
 await x.policy({mode:'snapshot',sharing:'shared'});
 await x.publications.update('full',x.id,{action:'publish',expectedVersion:0,expectedRevision:revision.id,expectedDataVersion:0,requestId:randomUUID()});
 await x.publications.share('full',x.id,{expectedVersion:0,members:[{user:'restricted',write:false}],requestId:randomUUID()});
 const current=(await x.files.list('full',x.id)).datasets[0];
 await x.files.configure('full',x.id,{name:'revenue',fileId:x.file.id,spec:{...x.spec,endRow:2},mode:'snapshot',expectedVersion:current.version});
 await x.policy({mode:'snapshot',sharing:'personal',refresh:true});
 await x.publications.run('restricted',x.id,null,async()=>{
  const a=await x.store.artefact(x.id);
  const result=await x.files.query('restricted',x.id,{dataset:'uploaded-file',name:'revenue'},a.uploadedDatasets);
  assert.equal(result.rows.length,2);
  const inspection=await databaseInspection(x.store,'restricted',{artefact:x.id,type:'@file:revenue'},x.files);
  assert.equal(inspection.total,2);
 });
 await x.publications.share('full',x.id,{expectedVersion:1,members:[],requestId:randomUUID()});
 await assert.rejects(x.publications.run('restricted',x.id,null,()=>x.files.query('restricted',x.id,{dataset:'uploaded-file',name:'revenue'})),{status:403});
});

test('the common data policy service includes uploaded datasets and atomically switches their mode and sharing',async t=>{
 const x=await setup(t);
 const {RetainedDataService}=await import('../src/server/retained-data.mjs');
 const connectors={data:{policy:async()=>({version:0}),info:async()=>null,clear:()=>{}},
  providers:new Map(),admin:{state:async()=>({version:0})}};
 const service=new RetainedDataService({store:x.store,gateway:{},connectors,uploads:x.uploads});
 const info=await service.info('full',x.id);
 assert.deepEqual(info.groups.map(group=>group.id),['uploads']);
 assert.equal(info.canSnapshot,true);
 const saved=await service.update('full',x.id,{mode:'live',sharing:'personal',expectedVersion:info.version});
 assert.equal(saved.mode,'live');
 assert.equal(saved.sharing,'personal');
 await assert.rejects(service.update('full',x.id,{mode:'snapshot',sharing:'shared',expectedVersion:info.version}),{status:409});
 const snapshot=await service.update('full',x.id,{mode:'snapshot',sharing:'shared',expectedVersion:saved.version,refresh:true});
 assert.equal(snapshot.mode,'snapshot');
 assert.ok(snapshot.groups[0].snapshot.capturedAt);
});

test('combined Live reads refresh their dependencies and keep their stable query name',async t=>{
 const x=await setup(t);
 const file=await x.files.upload('full',x.id,{name:'more.csv',bytes:Buffer.from('year,revenue\n2024,30\n2025,40').toString('base64')});
 await x.files.configure('full',x.id,{name:'other',fileId:file.id,spec:x.spec,mode:'snapshot',expectedVersion:0});
 await x.files.compose('full',x.id,{name:'combined',keyFields:['year','subject'],
  inputs:[{dataset:'revenue',constants:{subject:'First'}},{dataset:'other',constants:{subject:'Second'}}]});
 await x.policy({mode:'live',sharing:'shared'});
 const query=()=>x.files.query('full',x.id,{dataset:'uploaded-file',name:'combined',limit:100});
 assert.equal((await query()).rows.length,4);
 const current=(await x.files.list('full',x.id)).datasets.find(dataset=>dataset.name==='revenue');
 await x.files.configure('full',x.id,{name:'revenue',fileId:x.file.id,spec:{...x.spec,endRow:2},mode:'snapshot',expectedVersion:current.version});
 const updated=await query();
 assert.equal(updated.rows.length,3);
});

test('vision extraction caches its versioned model receipt and Live reuses the reviewed result',async t=>{
 const x=await setup(t);
 const inventory=await x.files.state('full',x.id,'edit');
 const source=inventory.files.find(file=>file.id===x.file.id);
 source.format='pdf';
 inventory.datasets=[];
 source.parsed=await x.objects.put(Buffer.from(JSON.stringify([{label:'Page 1',rows:[['Sales 2025']]}])));
 await x.store.recordWrite('operation','','artefact-files:'+x.id,inventory);
 const selection={fileId:source.id,page:1,region:[10,10,100,100]};
 assert.equal(await x.files.visionCache('full',x.id,selection),null);
 const receipt=await x.files.visionCache('full',x.id,selection,{
  rows:[{series:'Sales',category:'2025',value:25}],model:{provider:'fixture',id:'vision-model'}});
 assert.equal(receipt.promptVersion,'chart-vision-v1');
 assert.equal((await x.files.visionCache('full',x.id,selection)).model.id,'vision-model');
 let [saved]=await x.files.saveCharts('full',x.id,{...selection,datasets:[{name:'vision_sales',
  rows:[{series:'Sales',category:'2025',value:26,method:'vision',quality:'estimated'}]}],periodUnit:'year'});
 assert.equal(saved.recipe.model.id,'vision-model');
 await x.policy({mode:'snapshot',sharing:'shared'});
 [saved]=await x.files.saveCharts('full',x.id,{...selection,datasets:[{name:'vision_sales',expectedVersion:saved.version,
  rows:[{series:'Sales',category:'2025',value:27,method:'vision',quality:'estimated'}]}],periodUnit:'year'});
 assert.equal((await x.files.query('full',x.id,{dataset:'uploaded-file',name:'vision_sales'})).rows[0].value,27);

 x.files.selectPdfTable=async()=>{throw Error('Vision re-read unexpectedly invoked text extraction')};
 await x.policy({mode:'live',sharing:'shared'});
 const result=await x.files.query('full',x.id,{dataset:'uploaded-file',name:'vision_sales'});
 assert.equal(result.rows[0].value,27);
 assert.equal((await x.files.visionCache('full',x.id,{...selection,region:[20,20,100,100]})),null);
});

test('legacy snapshots without a reproducible recipe stay readable and report why Live is unavailable',async t=>{
 const x=await setup(t);
 const state=await x.files.state('full',x.id,'edit');
 const snapshot=await x.objects.put(Buffer.from(JSON.stringify({series:[{id:'one',label:'Sales',entries:[
  {period:'2025',value:7,quality:'exact'}]}],periodUnit:'year'})));
 state.datasets.push({name:'legacy',kind:'chart',fileId:x.file.id,mode:'snapshot',version:100,snapshot,
  spec:{section:1,columns:[{key:'series',type:'text'},{key:'category',type:'text'},{key:'value',type:'number'}]}});
 await x.store.recordWrite('operation','','artefact-files:'+x.id,state);
 const info=await x.uploads.info('full',x.id);
 assert.equal(info.canLive,false);
 assert.match(info.liveReason,/legacy/);
 assert.equal((await x.files.query('full',x.id,{dataset:'uploaded-file',name:'legacy'})).rows[0].value,7);
 await assert.rejects(x.policy({mode:'live',sharing:'shared'}),{status:409});
});

test('comparison display strings follow the accepted reading after conflict review',async t=>{
 const x=await setup(t),state=await x.files.state('full',x.id,'edit');
 const measurement={unit:'currency',currency:'USD',scale:1,sourceUnit:'USD'};
 const snapshot=await x.objects.put(Buffer.from(JSON.stringify({rows:[{id:'row',keys:{measure:'Revenue',period:'2025',subject:'Example'},cells:{
  value:{accepted:'one',conflict:true,readings:[{id:'one',value:100,measurement,source:{fileId:x.file.id}},
   {id:'two',value:200,measurement,source:{fileId:x.file.id}}]},
  display:{accepted:'old',readings:[{id:'old',value:'$100',source:{fileId:x.file.id}}]}
 }}]})));
 state.datasets.push({name:'comparison',kind:'combined',comparison:true,mode:'snapshot',fileIds:[x.file.id],version:100,snapshot,
  spec:{keyFields:['measure','period','subject'],inputs:[{dataset:'revenue'}],columns:['measure','period','subject','value','display'].map(key=>({key}))}});
 await x.store.recordWrite('operation','','artefact-files:'+x.id,state);
 await x.policy({mode:'snapshot',sharing:'shared'});
 await x.files.reviewCombined('full',x.id,{name:'comparison',rowId:'row',field:'value',readingId:'two',expectedVersion:100});
 const result=await x.files.query('full',x.id,{dataset:'uploaded-file',name:'comparison'});
 assert.equal(result.rows[0].value,200);
 assert.match(result.rows[0].display,/200/);
 assert.doesNotMatch(result.rows[0].display,/100/);
});

test('published Live datasets replay their pinned recipes and source bindings after draft edits and removal',async t=>{
 const x=await setup(t);
 const build={code:'test',runtime:JSON.parse(await readFile('dist/runtime/manifest.json','utf8')),recordSchemas:{},versions:{}};
 const revision=await x.store.commit(x.id,null,'source',build);
 await x.policy({mode:'live',sharing:'shared'});
 await x.publications.update('full',x.id,{action:'publish',expectedVersion:0,expectedRevision:revision.id,expectedDataVersion:0,requestId:randomUUID()});
 await x.publications.share('full',x.id,{expectedVersion:0,members:[{user:'restricted',write:false}],requestId:randomUUID()});
 let dataset=(await x.files.list('full',x.id)).datasets[0];
 await x.files.configure('full',x.id,{name:'revenue',fileId:x.file.id,spec:{...x.spec,endRow:2},mode:'snapshot',expectedVersion:dataset.version});
 assert.equal((await x.files.query('full',x.id,{dataset:'uploaded-file',name:'revenue'})).rows.length,1);
 await x.publications.run('restricted',x.id,null,async()=>{
  assert.equal((await x.files.query('restricted',x.id,{dataset:'uploaded-file',name:'revenue'})).rows.length,2);
 });
 dataset=(await x.files.list('full',x.id)).datasets[0];
 await x.files.remove('full',x.id,{name:dataset.name,expectedVersion:dataset.version});
 await x.files.removeFile('full',x.id,{fileId:x.file.id});
 await x.publications.run('restricted',x.id,null,async()=>{
  assert.equal((await x.files.query('restricted',x.id,{dataset:'uploaded-file',name:'revenue'})).rows.length,2);
 });
});


test('snapshot source edits rebuild dependent combined data in the same revision',async t=>{
 const x=await setup(t);
 const file=await x.files.upload('full',x.id,{name:'other.csv',bytes:Buffer.from('year,revenue\n2024,30\n2025,40').toString('base64')});
 await x.policy({mode:'snapshot',sharing:'shared'});
 await x.files.configure('full',x.id,{name:'other',fileId:file.id,spec:x.spec,mode:'snapshot',expectedVersion:0});
 await x.files.compose('full',x.id,{name:'combined',keyFields:['year','subject'],
  inputs:[{dataset:'revenue',constants:{subject:'First'}},{dataset:'other',constants:{subject:'Second'}}]});
 const query=()=>x.files.query('full',x.id,{dataset:'uploaded-file',name:'combined',limit:100});
 assert.equal((await query()).rows.length,4);
 let current=(await x.files.list('full',x.id)).datasets.find(dataset=>dataset.name==='revenue');
 await x.files.configure('full',x.id,{name:'revenue',fileId:x.file.id,spec:{...x.spec,endRow:2},mode:'snapshot',expectedVersion:current.version});
 assert.equal((await query()).rows.length,3);
 const before=await x.files.state('full',x.id);
 current=before.datasets.find(dataset=>dataset.name==='revenue');
 // Removing an identity required by the combined recipe must leave both revisions intact.
 await assert.rejects(x.files.configure('full',x.id,{name:'revenue',fileId:x.file.id,
  spec:{...x.spec,columns:[x.spec.columns[1]]},mode:'snapshot',expectedVersion:current.version}),{status:422});
 assert.deepEqual(await x.files.state('full',x.id),before);
 await assert.rejects(x.files.remove('full',x.id,{name:'revenue',expectedVersion:current.version}),{status:409});
 assert.equal((await query()).rows.length,3);
});

// Real Excel bytes exercise the approved isolated reader, not mocked parsed rows.
function legacyWorkbook(){
 // BIFF8 workbook inside its normal OLE container. Sheet Metrics contains
 // Year/Revenue headers and the invented rows [2024,10] and [2025,20].
 const compressed=[
  'H4sIAAAAAAAC/+1YTWgTQRT+ZpM0P7TppqZCK9RQsGrsRbx4aVcF7aml5uIPgqbtHkpLKtsf0IvVmqMgeFK8VIrgperF',
  'H1TUmwehogdBEBI9ehIUemizvvd2F9PaQwO2/jDfMm/evvlm5iXz5u3OvllIlWbvt5axCt0IoeLGUVdlU1TiwY0Jandd',
  'VoM6RsXV+KcQj9FC1kXwpOF1lNeQ17sMA/fCL0kCn6icwln0jRXszCbikPiQV+xDF0mFm2RJokW8ahI5KHKLyLvCfCry',
  'gFiuiOwibkmdxILVl93vR/Fxo13akuBxH0qfD2LZi2a84ii+cFV53AgOOsP50b+zoS1cjznQuvXYBdvJj5aQpgWcw3c3',
  'A3wLduqLjLZvrl2B7Isr7dE17NeMMDAN94wEeBGNeB7ilih67QlneHB8yY93LkQ9YecdWu2cPWUXJu0Ep2PZvuaK7dsg',
  'YV1PcohGZD0lA5iUoJfufH3bO9BvnRbLtKRsL7HvYF/g4iL3oM5JaRF3hJsVuUfkJRl1m+itItMUklR39Df7ypEZ4VyW',
  '1g6aZ5/gnbWzSt9FevHL0Udtxc/WbtLne8rn0/PvrVm004NmiPrzNYNO1aluXGc8toJa+Ungo8iWXxJCzDB9313/6dWI',
  'ZSRETYn07vjfUT5freI/ozmU8G9tZ5kVPjONNZiGMG8LMyfMbqMJD9hMKeknEtDQ0NDQ0NDQ0ND4Q1D+633IO2HQ27t3',
  'iIj633WWqVT0Z5L/FjmM0TVBB9PDKFDt4FxN8bMVERWMpdbZJ/heyDhGszsYwYD4MVJz/NKxS1X/nnV3NH/fFqp1/kot',
  'fm7w/D8A8VNYQQAWAAA=',
 ].join('');
 return gunzipSync(Buffer.from(compressed,'base64'));
}
for(const format of ['xls','xlsx'])test(format+' shares detected recipes, snapshot edits, combination and Database reads',
 {skip:!process.env.UPLOADED_DATA_TEST_EXCEL},async t=>{
 const x=await setup(t);
 x.files.isolated=true;
 let bytes=legacyWorkbook();
 if(format==='xlsx'){
  const {default:ExcelJS}=await import('exceljs');
  const book=new ExcelJS.Workbook();
  book.addWorksheet('Metrics').addRows([['Year','Revenue'],[2024,10],[2025,20]]);
  book.addWorksheet('Notes').addRow(['Not the selected worksheet']);
  bytes=Buffer.from(await book.xlsx.writeBuffer());
 }
 const file=await x.files.upload('full',x.id,{name:'metrics.'+format,bytes:bytes.toString('base64')});
 const detected=await x.files.suggestDataset('full',x.id,{fileId:file.id,section:1});
 assert.equal(detected.datasetSaved,false);
 assert.equal(detected.spec.headerRow,1);
 assert.equal(detected.spec.columns[1].type,'number');
 assert.equal(detected.rows[1].revenue,20);
 assert.equal(detected.rows[1].source.fileId,file.id);
 const spec={...detected.spec,columns:detected.spec.columns.map(column=>column.key==='revenue'?{...column,title:'Sales',
  measurement:{unit:'currency',currency:'GBP',scale:1000000,sourceUnit:'£ million'}}:column)};
 await x.policy({mode:'snapshot',sharing:'shared'});
 const saved=await x.files.configure('full',x.id,{name:'excel_sales',fileId:file.id,spec,mode:'snapshot',expectedVersion:0});
 const read=()=>x.files.query('full',x.id,{dataset:'uploaded-file',name:'excel_sales'});
 assert.equal((await read()).rows[1].revenue,20000000);
 await x.files.compose('full',x.id,{name:'excel_combined',keyFields:['year','subject'],inputs:[
  {dataset:'revenue',constants:{subject:'CSV'}},{dataset:'excel_sales',constants:{subject:'Excel'}}]});
 await x.files.configure('full',x.id,{name:'excel_sales',fileId:file.id,spec:{...spec,endRow:2},mode:'snapshot',expectedVersion:saved.version});
 assert.equal((await read()).rows.length,1);
 assert.equal((await x.files.query('full',x.id,{dataset:'uploaded-file',name:'excel_combined'})).rows.length,3);
 const inspection=await databaseInspection(x.store,'full',{artefact:x.id,type:'@file:excel_sales'},x.files);
 assert.equal(inspection.total,1);
 assert.equal(inspection.items[0].value.revenue,10000000);
 await x.policy({mode:'live',sharing:'shared'});
 assert.equal((await read()).rows[0].revenue,10000000);
});

test('a reviewed PDF edit updates an active comparison snapshot without rerunning extraction',async t=>{
 const x=await setup(t);
 const other=await x.files.upload('full',x.id,{name:'second.csv',bytes:Buffer.from('year,revenue\n2025,30').toString('base64')});
 const state=await x.files.state('full',x.id,'edit');
 state.datasets=[];
 for(const file of state.files){
  file.format='pdf';
  file.parsed=await x.objects.put(Buffer.from(JSON.stringify([{label:'Page 1',rows:[['Revenue']]}])));
 }
 await x.store.recordWrite('operation','','artefact-files:'+x.id,state);
 const save=(fileId,name,value,expectedVersion=0)=>x.files.saveChart('full',x.id,{fileId,name,page:1,region:[0,0,100,100],
  expectedVersion,periodUnit:'year',rows:[{series:'Revenue',category:'2025',value,method:'vision',quality:'estimated'}]});
 const first=await save(x.file.id,'first',10),second=await save(other.id,'second',30);
 await x.files.saveComparison('full',x.id,{name:'comparison',plan:{sourceSubjects:[{fileId:x.file.id,subject:'First'},
  {fileId:other.id,subject:'Second'}],measures:[{label:'Revenue',period:'2025',cells:[first,second].map(dataset=>({
   fileId:dataset.fileId,dataset:dataset.name,version:dataset.version,series:'Revenue',basis:'reported',
   query:{dataset:'uploaded-file',name:dataset.name,shape:'comparison',series:'Revenue',period:'2025'}
  }))}]}});
 await x.policy({mode:'snapshot',sharing:'shared'});
 x.files.replay=async()=>{throw Error('Accepted edits must not trigger a parser or model re-read')};
 await save(x.file.id,'first',12,first.version);
 const result=await x.files.query('full',x.id,{dataset:'uploaded-file',name:'comparison'});
 assert.equal(result.rows.find(row=>row.subject==='First').value,12);
 assert.equal(result.rows.find(row=>row.subject==='Second').value,30);
 assert.equal(result.provenance.dataMode,'snapshot');
});

test('discovery exposes unextracted uploads on a source-free Spark and respects file access',async t=>{
 const x=await setup(t);
 const {ExperimentGateway}=await import('../src/server/experiments.mjs');
 const {DataGateway}=await import('../src/server/data.mjs');
 const spark=await x.store.createExperiment('full',{title:'Raw upload discovery',sourceArtefact:'none',requestId:randomUUID()});
 const gateway=new ExperimentGateway(new DataGateway('fixture'),x.store,'fixture');gateway.files=x.files;
 assert.equal((await gateway.schema('full',spark.id)).noData,true);
 const file=await x.files.upload('full',spark.id,{name:'financials.csv',bytes:Buffer.from('year,sales\n2024,10\n2025,12').toString('base64')});
 const discovered=await gateway.schema('full',spark.id);
 assert.equal(discovered.noData,false);
 assert.equal(discovered.uploadedFiles[0].id,file.id);
 assert.equal(discovered.uploadedFiles[0].sections[0].rows,3);
 assert.equal(discovered.uploadedDatasets,undefined);
 assert.match(discovered.notice,/suggest_file_dataset/);
 assert.equal((await x.files.list('full',spark.id)).datasets.length,0);
 await assert.rejects(gateway.schema('restricted',spark.id),{status:403});
 // Existing private-data controls must also hide unextracted additional files.
 await x.store.recordWrite('collaboration','',spark.id,{version:1,members:[{user:'restricted',write:false}],policies:{}});
 const spec={section:1,startRow:2,endRow:3,headerRow:1,columns:[{key:'year',column:1,type:'text'},{key:'sales',column:2,type:'number'}]};
 await x.files.configure('full',spark.id,{name:'sales',fileId:file.id,spec,mode:'snapshot',expectedVersion:0});
 const prepared=await x.uploads.prepare('full',spark.id,{mode:'snapshot',sharing:'personal'});
 await x.store.recordTransaction(spark.id,'full',c=>x.uploads.write('full',spark.id,prepared,c));
 const hidden=await gateway.schema('restricted',spark.id);
 assert.deepEqual(hidden.uploadedFiles,[]);
 assert.equal(hidden.noData,true);
});
