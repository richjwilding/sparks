import {literalUploadedDatasetNames} from '../src/server/compiler.mjs';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {ArtefactFiles,localFileObjects,matchPdfTextRegion,selectedPdfTable} from '../src/server/artefact-files.mjs';
import {DataGateway} from '../src/server/data.mjs';
import {ExperimentGateway} from '../src/server/experiments.mjs';
import {runtimeBroker} from '../src/server/runtime-broker.mjs';
import {Store} from '../src/server/store.mjs';

test('uploaded source reads and structured snapshots stay scoped to the Spark',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sparks-files-'));
 const store=new Store(dir),objects=localFileObjects(join(dir,'objects'));
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const files=new ArtefactFiles(store,objects),gateway=new ExperimentGateway(new DataGateway('base'),store,'gateway');
 gateway.files=files;
 const original=Buffer.from('Name,Amount\r\n"Alpha, Ltd",12.5\r\nBeta,invalid\r\nTotal,12.5\r\n');
 const input={artefact:'dashboard',name:'amounts.csv',bytes:original.toString('base64')};
 await assert.rejects(files.upload('restricted','dashboard',input),{status:403});
 const file=await files.upload('full','dashboard',input);
 assert.deepEqual(await files.upload('full','dashboard',input),file);
 assert.deepEqual(file.sections,[{label:'CSV',rows:4}]);
 assert.equal((await files.list('full','table')).files.length,0);
 await assert.rejects(files.raw('full','table',{fileId:file.id}),{status:404});
 const page=await files.raw('full','dashboard',{fileId:file.id,section:1,startRow:2,limit:1});
 assert.deepEqual(page.rows[0].cells,['Alpha, Ltd','12.5']);
 assert.equal(page.nextRow,3);
 const search=await files.raw('full','dashboard',{fileId:file.id,query:'ALPHA',context:1});
 assert.equal(search.matches[0].row,2);
 assert.deepEqual(search.matches[0].around.map(row=>row.row),[1,2,3]);
 const line=await files.raw('full','dashboard',{fileId:file.id,section:1,row:2});
 assert.equal(line.text,'Alpha, Ltd | 12.5');

 const spec={section:1,startRow:2,endRow:4,headerRow:1,excludeLabels:['Total'],columns:[
  {key:'name',column:1,type:'text',header:'Name'},{key:'amount',column:2,type:'number',header:'Amount'}
 ]};
 const recipe={fileId:file.id,name:'amounts',expectedVersion:0,mode:'snapshot',spec};
 const preview=await files.configure('full','dashboard',{...recipe,preview:true});
 assert.equal(preview.status,'degraded');
 assert.equal(preview.invalidCells,1);
 assert.deepEqual(preview.rows.map(row=>row.amount),[12.5,null]);
 assert.equal((await files.list('full','dashboard')).datasets.length,0);
 const saved=await files.configure('full','dashboard',recipe);
 assert.ok(saved.capturedAt);
 const pinned=(await store.recordRead('operation','','artefact-files:dashboard')).datasets;
 await assert.rejects(files.configure('full','dashboard',recipe),{status:409});
 const query={dataset:'uploaded-file',name:'amounts',limit:1};
 assert.equal((await gateway.schema('full','dashboard')).uploadedDatasets[0].name,'amounts');
 const broker=runtimeBroker({frames:{resolve:async()=>({artefact:'dashboard',user:'full'})},
  publications:{binding:(_binding,fn)=>fn()},scopeForCheck:(user,id)=>store.authorize(user,id),gateway});
 const snapshot=await broker({user:'full'},'frame','query',query);
 assert.equal(snapshot.rows[0].amount,12.5);
 assert.equal(snapshot.rows[0].source.row,2);
 assert.equal(snapshot.nextOffset,1);
 assert.equal(snapshot.provenance.dataMode,'snapshot');
 assert.equal((await gateway.query('full','dashboard',{...query,offset:1})).nextOffset,null);
 const changed=await files.configure('full','dashboard',{...recipe,expectedVersion:1,mode:'live',
  spec:{...spec,startRow:3}});
 assert.equal(changed.version,2);
 assert.equal((await gateway.query('full','dashboard',query)).rows[0].name,'Beta');
 assert.equal((await files.query('full','dashboard',query,pinned)).rows[0].name,'Alpha, Ltd');
 await assert.rejects(gateway.query('full','table',query),{status:404});
});

test('chart snapshots expose complete nested series and keep flat queries compatible',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sparks-chart-series-'));
 const store=new Store(dir),objects=localFileObjects(join(dir,'objects'));
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const files=new ArtefactFiles(store,objects),fileId='pdf';
 const parsed=await objects.put(Buffer.from(JSON.stringify([{label:'Page 1',rows:[['Chart table']]}])));
 await store.recordWrite('operation','','artefact-files:dashboard',{files:[{id:fileId,name:'chart.pdf',format:'pdf',parsed,original:{sha256:'digest'}}],datasets:[]});
 const rows=[
  {series:'Shares',category:'24',value:141,method:'text',quality:'exact',sourceRow:1},
  {series:'AEX',category:'24',value:182,method:'text',quality:'exact',sourceRow:1},
  {series:'Shares',category:'25',value:133,method:'text',quality:'exact',sourceRow:1},
  {series:'AEX',category:'25',value:null,method:'manual',quality:'unresolved'}
 ];
 await assert.rejects(files.saveChart('full','dashboard',{name:'chart',fileId,page:1,rows,periodUnit:'invalid'}),{status:400});
 await assert.rejects(files.saveChart('full','dashboard',{name:'chart',fileId,page:1,rows,textRegion:[0,0,2,30]}),{status:400});
 const chart=await files.saveChart('full','dashboard',{name:'chart',fileId,page:1,rows,periodUnit:'year',textRegion:[10,20,100,160]});
 assert.deepEqual(chart.textRegion,[10,20,100,160]);
 const query={dataset:'uploaded-file',name:'chart'};
 const series=await files.query('full','dashboard',{...query,shape:'series',limit:1});
 assert.equal(series.provenance.periodUnit,'year');
 assert.deepEqual(series.rows[0].entries.map(point=>point.periodLabel),['2024','2025']);
 assert.equal(series.totalRows,2);
 assert.equal(series.nextOffset,1);
 assert.equal(series.rows[0].label,'Shares');
 assert.deepEqual(series.rows[0].entries.map(({period,value})=>[period,value]),[['24',141],['25',133]]);
 assert.equal(series.rows[0].entries[1].source.row,1);
 const flat=await files.query('full','dashboard',query);
 assert.equal(flat.provenance.periodUnit,'year');
 assert.equal(flat.rows[0].periodLabel,'2024');
 assert.equal(flat.totalRows,4);
 assert.equal(flat.rows[0].category,'24');
 const state=await store.recordRead('operation','','artefact-files:dashboard');
 assert.deepEqual(state.datasets[0].textRegion,chart.textRegion);
 const legacy=await objects.put(Buffer.from(JSON.stringify({rows:flat.rows,status:'ready',warnings:[]})));
 const reopened=await files.query('full','dashboard',{...query,shape:'series'},[{...state.datasets[0],snapshot:legacy}]);
 assert.equal(reopened.provenance.periodUnit,null);
 assert.equal(reopened.rows[0].entries[0].periodLabel,'24');
 assert.equal(reopened.rows.length,2);
 assert.equal(reopened.rows[1].entries[1].value,null);
 const version=state.datasets[0].version;
 await assert.rejects(files.remove('restricted','dashboard',{name:'chart',expectedVersion:version}),{status:403});
 await assert.rejects(files.remove('full','dashboard',{name:'chart',expectedVersion:version+1}),{status:409});
 await files.remove('full','dashboard',{name:'chart',expectedVersion:version});
 await assert.rejects(files.query('full','dashboard',query),{status:404});
 assert.equal((await files.list('full','dashboard')).files[0].id,fileId);
 assert.equal((await files.query('full','dashboard',query,state.datasets)).totalRows,4);
 const replacement=await files.saveChart('full','dashboard',{name:'chart',fileId,page:1,rows});
 assert.ok(replacement.version>version);
 await assert.rejects(files.removeFile('full','dashboard',{fileId}),{status:409});
 const updated=await files.saveChart('full','dashboard',{name:'chart',fileId,page:1,expectedVersion:replacement.version,rows});
 await assert.rejects(files.saveChart('full','dashboard',{name:'chart',fileId,page:1,expectedVersion:replacement.version,rows}),{status:409});
 await files.remove('full','dashboard',{name:'chart',expectedVersion:updated.version});
 await files.removeFile('full','dashboard',{fileId});
 assert.equal((await files.list('full','dashboard')).files.length,0);
 await assert.rejects(files.raw('full','dashboard',{fileId}),{status:404});
 assert.equal((await files.query('full','dashboard',query,state.datasets)).totalRows,4);

});

test('PDF regions suggest a header for complete table rows and show partial matches explicitly',()=>{
 const pageRows=[
  ['          24   25'],
  ['Dividend'],
  ['Dividend paid   3,003   4,004'],
  ['Share price versus index'],
  ['Price   141   133'],
  ['AEX   182   197']
 ];
 const complete=matchPdfTextRegion(pageRows,['Price  141  133','AEX    182    197']);
 assert.deepEqual(complete.rows.map(row=>row.row),[5,6]);
 assert.deepEqual(complete.suggestion,{header:1,start:5,end:6});
 const partial=matchPdfTextRegion(pageRows,['141   133','AEX  182  197']);
 assert.deepEqual(partial.rows.map(({row,complete})=>({row,complete})),[{row:5,complete:false},{row:6,complete:true}]);
 assert.equal(partial.suggestion,null);
 const separate=matchPdfTextRegion(pageRows,['Dividend paid   3,003   4,004','Price  141  133']);
 assert.equal(separate.suggestion,null);
 const repeated=matchPdfTextRegion([...pageRows,pageRows[4]],['Price  141  133']);
 assert.equal(repeated.rows[0].row,null);
 const selected=selectedPdfTable(pageRows,[{row:5,columns:[0,2]},{row:6,columns:[2]}]);
 assert.deepEqual(selected.suggestion,{header:1,start:5,end:6,columns:[1]});
 assert.deepEqual(selected.table.periods,['25']);
 assert.deepEqual(selected.table.rows.map(row=>row.values),[['133'],['197']]);
 assert.equal(selectedPdfTable(pageRows,[{row:5,columns:[1]},{row:6,columns:[2]}]).suggestion,null);
 const grouped=selectedPdfTable(pageRows,[{row:1,columns:[0,1]},{row:2,columns:[0]},
  {row:3,columns:[1,2]},{row:4,columns:[0]},{row:5,columns:[1,2]},{row:6,columns:[1,2]}]);
 assert.deepEqual(grouped.suggestion,{header:1,start:3,end:6,columns:[0,1],seriesRows:[3,5,6]});
 assert.deepEqual(grouped.table.rows.map(({row,label,values})=>[row,label,values]),[
  [2,'Dividend',null],[3,'Dividend paid',['3,003','4,004']],[4,'Share price versus index',null],
  [5,'Price',['141','133']],[6,'AEX',['182','197']]
 ]);


});

test('PDF tables align sparse values and dash placeholders with the printed year columns',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sparks-sparse-table-'));
 const store=new Store(dir),objects=localFileObjects(join(dir,'objects'));
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const files=new ArtefactFiles(store,objects),fileId='pdf';
 const line=(...cells)=>[cells.reduce((result,[end,value])=>result+value.padStart(end-result.length),'')];
 const rows=[
  line([30,'23'],[40,'24'],[50,'25']),
  ['Turnover (€ million)'],
  line([1,'l'],[8,'Group'],[40,'45,092'],[50,'50,503']),
  line([1,'l'],[16,'Group with ice'],[30,'59,604'],[40,'—'],[50,'—']),
  ['By product area as % of total turnover'],
  line([1,'l'],[8,'Foods'],[40,'25'],[50,'26'])
 ];
 const parsed=await objects.put(Buffer.from(JSON.stringify([{label:'Page 1',rows}])));
 await store.recordWrite('operation','','artefact-files:dashboard',{files:[{id:fileId,name:'chart.pdf',format:'pdf',parsed,original:{sha256:'digest'}}],datasets:[]});
 const picked=selectedPdfTable(rows,[{row:1,columns:[0,1,2]},{row:3,columns:[1,2,3]},
  {row:4,columns:[1,2,3,4]},{row:6,columns:[1,2,3]}]);
 assert.deepEqual(picked.suggestion.seriesRows,[3,4,6]);
 const {rows:points}=await files.pdfTable('full','dashboard',{fileId,page:1,...picked.suggestion});
 assert.deepEqual(points.map(({category,value})=>[category,value]),[
  ['23',null],['24',45092000000],['25',50503000000],
  ['23',59604000000],['24',null],['25',null],
  ['23',null],['24',25],['25',26]
 ]);
 assert.equal(points[0].quality,'unresolved');
 assert.equal(points[7].measurement.unit,'percent');
 const sections=[{datasetName:'turnover',seriesRows:[3,4]},{datasetName:'products',seriesRows:[6]}];
 await files.stageChart('full','dashboard',{fileId,page:1,header:1,start:3,end:6,sections});
 assert.deepEqual((await files.chartDraft('full','dashboard',fileId)).sections,sections);
 assert.deepEqual((await files.list('full','dashboard',{includeDrafts:true})).chartDrafts,[{fileId,page:1,names:['turnover','products']}]);
 assert.equal((await files.list('restricted','dashboard',{includeDrafts:true})).chartDrafts,undefined);
 const datasets=sections.map(({datasetName:name,seriesRows})=>({name,rows:points.filter(point=>seriesRows.includes(point.sourceRow))}));
 const source={fileId,page:1,textRegion:[8,12,100,100]};
 await assert.rejects(files.saveCharts('full','dashboard',{...source,datasets:[datasets[0],{...datasets[1],rows:datasets[0].rows}]}),{status:422});
 await assert.rejects(files.saveCharts('full','dashboard',{...source,datasets:[datasets[0],{...datasets[1],expectedVersion:1}]}),{status:409});
 assert.equal((await files.list('full','dashboard')).datasets.length,0);
 const saved=await files.saveCharts('full','dashboard',{...source,datasets});
 assert.deepEqual(saved.map(({sourceRows})=>sourceRows),[[3,4],[6]]);
 assert.deepEqual(saved[1].textRegion,source.textRegion);
 const products=await files.query('full','dashboard',{dataset:'uploaded-file',name:'products',shape:'series'});
 assert.deepEqual(products.rows.map(row=>row.label),['Foods']);
 assert.deepEqual(products.rows[0].entries.map(point=>point.period),['23','24','25']);
 assert.deepEqual((await files.list('full','dashboard',{includeDrafts:true})).chartDrafts,[]);
 const request={fileId,page:1,header:1,start:3,end:4,datasetName:'saved_by_pi',periodUnit:'year',save:true};
 await assert.rejects(files.stageChart('restricted','dashboard',request),{status:403});
 const confirmed=await files.stageChart('full','dashboard',request);
 assert.equal(confirmed.datasetSaved,true);
 const metadata=(await files.list('full','dashboard')).datasets.find(dataset=>dataset.name==='saved_by_pi');
 assert.equal(metadata.reviewSource,true);
 const auto=await files.query('full','dashboard',{dataset:'uploaded-file',name:'saved_by_pi'});
 assert.equal(auto.rows[1].periodLabel,'2024');
 await assert.rejects(files.stageChart('full','dashboard',request),{status:409});

});

test('PDF table notes link selected definitions to series and stay outside chart values',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sparks-footnotes-'));
 const store=new Store(dir),objects=localFileObjects(join(dir,'objects'));
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const files=new ArtefactFiles(store,objects),fileId='pdf';
 const rows=[
  ['24   25'],['(a)'],['Earnings per share'],['Diluted   2   3'],
  ['Underlying[b]   4   5'],['(a) Combined earnings per share.'],
  ['[b] Adjusted earnings per share,'],['    before non-underlying items.'],['']
 ];
 const parsed=await objects.put(Buffer.from(JSON.stringify([{label:'Page 1',rows}])));
 await store.recordWrite('operation','','artefact-files:dashboard',{
  files:[{id:fileId,name:'chart.pdf',format:'pdf',parsed,original:{sha256:'digest'}}],datasets:[]
 });
 const marks=[{row:1,columns:[0,1]},{row:2,columns:[0]},{row:3,columns:[0]},
  {row:4,columns:[0,1,2]},{row:5,columns:[0,1,2]}];
 const absent=selectedPdfTable(rows,marks);
 assert.equal(absent.footnotes.find(note=>note.marker==='a').text,null);
 const partial=selectedPdfTable(rows,[...marks,{row:7,columns:[0]}]);
 assert.equal(partial.footnotes.find(note=>note.marker==='b').complete,false);
 const picked=selectedPdfTable(rows,[...marks,{row:6,columns:[0]},{row:7,columns:[0]},{row:8,columns:[0]}]);
 assert.equal(picked.table.rows.length,3);
 assert.deepEqual(picked.table.rows[0].markers,['a']);
 const preview=await files.pdfTable('full','dashboard',{fileId,page:1,...picked.suggestion});
 await files.saveChart('full','dashboard',{name:'earnings',fileId,page:1,rows:preview.rows,noteRows:picked.noteRows});
 const saved=await files.query('full','dashboard',{dataset:'uploaded-file',name:'earnings',shape:'series'});
 assert.equal(saved.rows.length,2);
 assert.deepEqual(saved.provenance.footnotes[0].references[0].seriesRows,[4,5]);
 assert.deepEqual(saved.provenance.footnotes[1].sourceRows,[7,8]);
 assert.equal(saved.provenance.footnotes[1].text,'Adjusted earnings per share, before non-underlying items.');
 const suggestions=await files.chartLabelSuggestions('full','dashboard',{fileId,page:1,...picked.suggestion},async({records})=>{
  assert.deepEqual(records.map(record=>[record.heading,record.rowLabel,record.siblings]),[
   ['Earnings per share','Diluted',['Underlying']],['Earnings per share','Underlying',['Diluted']]
  ]);
  return {decisions:[{recordId:4,decision:'include'},{recordId:5,decision:'exclude'}]};
 });
 assert.deepEqual(suggestions.suggestions.map(item=>item.label),['Diluted','Earnings per share — Underlying']);
 assert.equal(saved.rows[0].entries[0].sourceHeading,'Earnings per share');
 assert.equal(saved.rows[0].entries[0].sourceLabel,'Diluted');

});

test('PDF amounts separate display labels from currency and scale while preserving reported values',async()=>{
 const file={id:'pdf',format:'pdf',parsed:{}};
 const page=[{label:'Page 1',rows:[
  ['24    25'],['PLC share price in Amsterdam €'],['High    61.10    63.97'],
  ['Dividend'],['Cash dividend paid (€ million)    3,609    (4,453)'],
  ['Share price versus market index'],['Market index (AEX)    182    197']
 ]}];
 const store={authorize:async()=>{},recordRead:async()=>({files:[file]})};
 const files=new ArtefactFiles(store,{get:async()=>Buffer.from(JSON.stringify(page))});
 const input={fileId:'pdf',page:1,header:1,start:3,end:7,seriesRows:[3,5,7]};
 const {rows}=await files.pdfTable('full','dashboard',input);
 assert.equal(rows[0].sourceHeading,'PLC share price in Amsterdam €');
 assert.deepEqual(rows[0].measurement,{unit:'currency',currency:'EUR',scale:1,sourceUnit:'€'});
 assert.equal(rows[2].series,'Cash dividend paid');
 assert.equal(rows[2].sourceLabel,'Cash dividend paid (€ million)');
 assert.equal(rows[2].sourceValue,3609);
 assert.equal(rows[2].value,3609000000);
 assert.equal(rows[3].value,-4453000000);
 assert.equal(rows[4].measurement,undefined);
 const {suggestions}=await files.chartLabelSuggestions('full','dashboard',input,async({records})=>{
  assert.equal(records[0].heading,'PLC share price in Amsterdam');
  return {decisions:records.map(record=>({recordId:record.id,decision:record.id===3?'exclude':'include'}))};
 });
 assert.equal(suggestions[0].label,'PLC share price in Amsterdam — High');
});

test('uploaded dataset references are detected only in literal SDK calls',()=>{
 assert.deepEqual(literalUploadedDatasetNames(`
  import {useQuery as read} from '@platform/sdk';
  // read({dataset:'uploaded-file',name:'comment'})
  read({name:'sales_growth',dataset:'uploaded-file'});
  read({dataset:'uploaded-file',name:dynamic});
  helper({dataset:'uploaded-file',name:'other'});
 `),['sales_growth']);
});
