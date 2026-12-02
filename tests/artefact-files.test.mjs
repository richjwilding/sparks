import {inflateSync} from 'node:zlib';
import {embeddedUploadedObservations,sourceObservationDiagnostics,literalUploadedDatasetNames,uploadedDatasetDiagnostics} from '../src/server/compiler.mjs';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {ArtefactFiles,chartRows,datedPdfSelection,croppedPdfTable,localFileObjects,matchPdfTextRegion,pdfTableContext,selectedPdfTable,suggestTabularRecipe} from '../src/server/artefact-files.mjs';
import {DataGateway} from '../src/server/data.mjs';
import {ExperimentGateway} from '../src/server/experiments.mjs';
import {runtimeBroker} from '../src/server/runtime-broker.mjs';
import {Store} from '../src/server/store.mjs';

test('PDF table outlines include local caption and footnote while the capture grid stays exact',()=>{
 const capture=[40,80,200,100];
 const rows=[
  {cells:[{text:'HEALTH CARE',box:[42,57,90,12]}]},
  {cells:[{text:'(a) Restated for comparison.',box:[42,183,150,12]}]},
  {cells:[{text:'FABRIC & HOME CARE',box:[42,221,150,12]}]}
 ];
 const context=pdfTableContext(capture,rows);
 assert.equal(context.caption,'HEALTH CARE');
 assert.deepEqual(context.footnotes,['(a) Restated for comparison.']);
 assert.deepEqual(context.captureRegion,capture);
 assert.ok(context.region[1]<80&&context.region[1]+context.region[3]>=195);
});

test('PDF geometry recognises metric groups, headed prose, and labelled circles without images',t=>{
 const env={...process.env,PATH:'/usr/local/bin:/opt/homebrew/bin:'+process.env.PATH};
 if(['pdftohtml','pdftocairo','pdftotext'].some(command=>spawnSync(command,['-v'],{env}).error)){
  t.skip('Poppler readers unavailable');return;
 }
 const item=(x,y,font,value)=>`BT /F1 ${font} Tf ${x} ${y} Td (${value}) Tj ET`;
 function fixture(content){
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
   '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 420] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
   `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
   '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let pdf='%PDF-1.4\n';const offsets=[];
  for(const [index,object] of objects.entries()){offsets.push(pdf.length);pdf+=`${index+1} 0 obj\n${object}\nendobj\n`}
  const xref=pdf.length;
  pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+
   `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
 }
 function detect(content){
  const result=spawnSync(process.env.UPLOAD_PYTHON??'/usr/bin/python3',['-I','scripts/read-upload.py','pdf-layout','1','geometry'],
   {env,input:fixture(content)});
  assert.equal(result.status,0,result.stderr.toString());
  return JSON.parse(result.stdout).regions;
 }
 const banners=content=>detect(content).filter(region=>region.signal==='metric-banner');
 const horizontal=[item(45,290,29,'42%'),item(45,268,11,'Renewal rate'),item(190,290,29,'67%'),item(190,268,11,'Coverage')].join(' ');
 const vertical=[item(45,290,29,'42%'),item(110,296,11,'Renewal rate'),item(45,220,29,'67%'),item(110,226,11,'Coverage')].join(' ');
 const unrelated=[item(45,290,29,'42%'),item(190,290,29,'67%'),item(45,90,11,'Appendix')].join(' ');
 assert.equal(banners(horizontal).length,1);
 assert.equal(banners(vertical).length,1);
 assert.deepEqual(banners(unrelated),[]);
 const paragraph=(top,title)=>[item(65,top,18,title),...[
  'The team investigated how changes affected the results.',
  'The measurements were compared across separate groups.',
  'The analysis found a small improvement in both groups.',
  'Further observations will be recorded during the study.'
 ].map((line,index)=>item(40,top-29-index*14,11,line))].join(' ');
 const prose=detect([paragraph(340,'First section'),paragraph(180,'Second section')].join(' '));
 assert.deepEqual(prose.filter(region=>region.signal==='text-block').map(region=>region.labels),[['First section'],['Second section']]);
 const shortSection=[item(40,300,22,'Research'),item(40,278,22,'Summary'),
  item(40,250,11,'The group compared results across two distinct'),
  item(40,236,11,'test sites.')].join(' ');
 const short=detect(shortSection).find(region=>region.signal==='text-block');
 assert.deepEqual(short?.labels,['Research Summary']);
 assert.match(short.text,/test sites\.$/);
 const circle='0.2 0.3 0.5 rg 320 230 m 320 285 275 330 220 330 c 165 330 120 285 120 230 c '+
  '120 175 165 130 220 130 c 275 130 320 175 320 230 c f';
 const diagram=[circle,item(158,348,18,'Framework overview'),item(160,270,10,'Planning'),item(245,270,10,'Delivery'),
  item(160,240,10,'Testing'),item(245,240,10,'Review'),item(160,200,10,'Feedback'),item(245,200,10,'Release')].join(' ');
 const enclosed=detect(diagram).find(region=>region.signal==='circular-diagram');
 assert.ok(enclosed?.labels.includes('Framework overview'));
 assert.ok(enclosed.labels.includes('Feedback'));
 assert.ok(!detect(circle).some(region=>region.signal==='circular-diagram'));
 const grid=[['Security class','Code','Exchange'],['Common stock','ABC','Example exchange'],
  ['Fixed term notes','ABC28','Example exchange'],['Preferred stock','ABCP','Example exchange']]
  .flatMap((row,i)=>row.map((label,j)=>item(36+j*122,280-i*16,11,label))).join(' ');
 const table=detect(grid).find(region=>region.signal==='column-grid');
 assert.ok(table&&table.region[2]>300);
});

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
 const flag={name:'amounts',expectedVersion:saved.version,flagged:true};
 await assert.rejects(files.flagDataset('restricted','dashboard',flag),{status:403});
 assert.equal((await files.flagDataset('full','dashboard',flag)).flagged,true);
 assert.equal((await files.list('full','dashboard')).datasets[0].flagged,true);
 assert.deepEqual((await files.raw('full','dashboard',{})).datasets,[]);
 assert.equal((await files.query('full','dashboard',{dataset:'uploaded-file',name:'amounts'})).rows[0].amount,12.5);
 assert.equal((await files.flagDataset('full','dashboard',{...flag,flagged:false})).flagged,false);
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
 const emptyRecipe={fileId,name:'empty_pdf',expectedVersion:0,mode:'snapshot',spec:{section:1,startRow:1,endRow:1,columns:[{key:'value',column:2,type:'number'}]}};
 const empty=await files.configure('full','dashboard',{...emptyRecipe,preview:true});
 assert.equal(empty.status,'needs_review');
 assert.match(empty.warnings[0].issue,/No numeric values/);
 await assert.rejects(files.configure('full','dashboard',emptyRecipe),/No numeric values/);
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

test('cropped PDF tables recover joined years and multi-line labels without including adjacent chart text',()=>{
 const page=[
  ['Amounts in billions, except per share amounts'],
  ['HIGHLIGHT  2026  2025 2024'],
  ['Net Sales  $87.0  $84.3 $84.0  Adjacent chart'],
  ['Diluted Net Earnings'],
  ['$6.62  $6.51 $6.02'],
  ['per Common Share 1']
 ];
 const lines=['HIGHLIGHT 2026 2025 2024','Net Sales $87.0 $84.3 $84.0','Diluted Net Earnings',
  '$6.62 $6.51 $6.02','per Common Share 1'];
 const {rows}=matchPdfTextRegion(page,lines);
 const points=croppedPdfTable(page,rows);
 assert.equal(points.length,6);
 assert.deepEqual(points.filter(p=>p.category==='2026').map(p=>[p.series,p.value,p.measurement.unit]),[
  ['Net Sales',87000000000,'currency'],['Diluted Net Earnings per Common Share',6.62,'currency-per-share']
 ]);
 assert.deepEqual(croppedPdfTable(page,rows.slice(0,2)),[]);
 for(const [header,sales] of [
  ['HIGHLIGHT 2026 2025 20','Net Sales $87.0 $84.3 $84.0'],
  ['HIGHLIGHT 2026 2025 2024','Net Sales $87.0 $84.3 $84.0']
 ]){
  const input=matchPdfTextRegion(page,[header,sales,'Diluted Net Earnings','$6.62 $6.51 $6.0','per Common Share 1']);
  assert.deepEqual(croppedPdfTable(page,input.rows).map(point=>point.category),['2026','2025','2026','2025']);
  assert.deepEqual(croppedPdfTable(page,input.rows).slice(0,2).map(point=>[point.series,point.sourceValue]),
   [['Net Sales',87],['Net Sales',84.3]]);
 }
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
 const descending=[line([30,'2025'],[40,'2024'],[50,'2023']),line([10,'Sales'],[30,'80'],[40,'75'],[50,'70'])];
 assert.ok(selectedPdfTable(descending,[{row:1,columns:[0,1,2]},{row:2,columns:[0,1,2,3]}]).suggestion);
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
 const region=[5,5,110,50];
 files.pdfLayout=async()=>({rows:[{row:1,cells:[0,1,2].map(column=>({column,box:[65+column*15,10,8,7]}))},
  {row:3,cells:[1,2,3].map(column=>({column,box:[25+column*20,30,8,7]}))}]});
 const selected=await files.selectPdfTable('full','dashboard',{fileId,page:1,region,datasetName:'region_extract',save:true,periodUnit:'year'});
 assert.equal(selected.datasetSaved,true);
 const regionDataset=(await files.list('full','dashboard')).datasets.find(dataset=>dataset.name==='region_extract');
 assert.deepEqual(regionDataset.textRegion,region);
 assert.equal(regionDataset.reviewSource,true);
 const projection={dataset:'uploaded-file',name:'region_extract',shape:'comparison',series:'Group',period:'2025'};
 const metric=await files.query('full','dashboard',projection);
 assert.equal(metric.rows[0].value,50503000000);
 assert.match(metric.rows[0].display,/^€50\.5/);
 assert.equal(metric.nextOffset,null);
 assert.deepEqual((await files.query('full','dashboard',{...projection,period:'2030'})).rows,[]);

 const searchedPages=[];
 const originalContent=files.content;
 files.content=async()=>Array.from({length:5},(_,index)=>({label:'Page '+(index+1),rows:[['Turnover']]}));
 files.pdfLayout=async(_user,_id,{page})=>{
  searchedPages.push(page);
  return {regions:[{signal:'image',region:[10,32,180,100]}],rows:[{row:1,cells:[{text:'Turnover',box:[10,10,75,10]}]},
   {row:2,cells:[{text:'2024 2025',box:[90,32,85,10]}]},
   {row:3,cells:[{text:'Turnover',box:[10,55,75,10]}]}]};
 };
 const candidates=await files.findPdfCandidates('full','dashboard',{fileId,query:'Turnover'});
 assert.deepEqual(searchedPages,[1,2,3]);
 assert.deepEqual(candidates.candidates.filter(candidate=>candidate.kind==='table').map(candidate=>candidate.page),[1,2,3]);
 assert.equal(candidates.moreMatchingPages,true);
 assert.ok(candidates.candidates.some(candidate=>candidate.kind==='figure'&&candidate.signal==='image'));
 assert.ok(candidates.candidates.every(candidate=>Number.isFinite(candidate.score)));
 const tail=await files.findPdfCandidates('full','dashboard',{fileId,query:'Turnover',pageOffset:candidates.nextPageOffset});
 assert.deepEqual(searchedPages,[1,2,3,4,5]);
 assert.equal(tail.nextPageOffset,null);
 const originalTextRegion=files.pdfTextRegion;
 const captured=[];
 files.pdfTextRegion=async(_user,_id,{page})=>{
  captured.push(page);
  return page===2?{points:[{series:'Turnover',category:'2025',value:12}]}:{rows:[]};
 };
 const ranked=await files.findPdfCandidates('full','dashboard',{fileId,query:'Turnover'},{assess:true});
 assert.ok(captured.length>0&&captured.length<=5);
 assert.equal(ranked.candidates[0].page,2);
 assert.deepEqual(ranked.candidates[0].labels,['Turnover']);
 assert.equal(ranked.candidates[0].assessment.status,'readable');
 files.pdfTextRegion=originalTextRegion;
 files.content=originalContent;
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
 const store={authorize:async()=>{},artefact:async()=>({}),recordRead:async()=>({files:[file]})};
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

test('web builds must bind saved extracts from the uploaded source rows read by Pi',()=>{
 const files=[{id:'first',name:'first.pdf'},{id:'second',name:'second.pdf'},{id:'unused',name:'unused.pdf'}];
 const required=new Set(['first','second']);
 const check=(source,datasets=[])=>uploadedDatasetDiagnostics(literalUploadedDatasetNames(source),[],required,{files,datasets});
 const hardcoded='const pgData = [{year:2025,value:123}];';
 assert.equal(check(hardcoded).length,2);
 const bound=`import {useQuery} from '@platform/sdk'; useQuery({dataset:'uploaded-file',name:'performance'});`;
 assert.equal(check(bound).length,3);
 assert.match(check(bound,[{name:'performance',fileId:'first'}]).join(),/second\.pdf/);
 assert.deepEqual(check(bound,[{name:'performance',fileIds:['first','second']}]),[]);
 assert.equal(check(hardcoded,[{name:'performance',fileIds:['first','second']}]).length,2);
 const pdfReview=new Set(['first']);
 const generic={name:'performance',kind:'combined',fileIds:['first','second'],spec:{inputs:[{dataset:'extract'}]}};
 const extract={name:'extract',fileId:'first'};
 const regionCheck=extract=>uploadedDatasetDiagnostics(['performance'],[],required,{files,datasets:[generic,extract]},pdfReview);
 assert.match(regionCheck(extract).join(),/No PDF region extraction/);
 assert.deepEqual(regionCheck({...extract,kind:'chart',textRegion:[5,5,100,80]}),[]);
 const rows={...extract,kind:'chart',reviewSource:true,recipe:{method:'pdf-text',page:3,fileHash:'original',sourceRows:[55]}};
 assert.deepEqual(regionCheck(rows),[]);
 for(const invalid of [{...rows,flagged:true},{...rows,reviewSource:false},{...rows,recipe:{...rows.recipe,sourceRows:[]}}])
  assert.match(regionCheck(invalid).join(),/No PDF region extraction/);
});

test('uploaded-data validation distinguishes embedded observations from view configuration',()=>{
 assert.equal(embeddedUploadedObservations(`const pg = [
  {category:'Revenue',metric:'Net Sales',value:87.0,prior:84.3},
  {category:'Margins',metric:'Net Earnings Margin',value:18.5,prior:19.1}
 ];`),true);
 assert.equal(embeddedUploadedObservations(`const margins = [{name:'Reported margin',data:[
  {year:2025,value:16.8},{year:2024,value:17.4}
 ]}];`),true);
 assert.equal(embeddedUploadedObservations(`const settings = [
  {metric:'Margin target',value:0.15,color:'blue'},
  {metric:'Revenue target',value:100,color:'green'}
 ]; const targetLine = 0.15;
 const rows = result.rows.map(row=>({metric:row.series,period:row.category,value:row.value}));`),false);
});

test('external observation guards cover nested and wide records without banning calculation or view constants',()=>{
 const nested=`const rows=useMemo(()=>[
  {name:'Entity A',period:'2024',metrics:{measureA:123,measureB:45,ratio:36.6}},
  {name:'Entity B',period:'2024',metrics:{measureA:234,measureB:67,ratio:28.6}}
 ],[]);`;
 const wide=`const rows=[{subject:'A',amount:120,change:-2},{subject:'B',amount:150,change:3}];`;
 for(const code of [nested,wide]){
  assert.equal(embeddedUploadedObservations(code),true);
  assert.equal(sourceObservationDiagnostics(code,{hasSourceEvidence:true}).length,1,'web research must engage the guard even before any file read');
  assert.deepEqual(sourceObservationDiagnostics(code),[],'standalone invented examples are not source observations without source context');
 }
 const configuration=`const percentage=100;const scale=1000000;const columns=[{key:'a',width:120},{key:'b',width:200}];
 const options=[{label:'Small',value:1},{label:'Large',value:2}];
 const panels=[{name:'A',style:{width:300,height:200}},{name:'B',style:{width:400,height:200}}];
 const gaps=[{company:'A',year:2025,value:null},{company:'B',year:2025,value:null}];
 const rows=result.rows.map(row=>({...row,margin:row.profit/row.revenue*percentage}));`;
 assert.equal(embeddedUploadedObservations(configuration),false);
 assert.deepEqual(sourceObservationDiagnostics(configuration,{hasSourceEvidence:true}),[]);
 const imports=new Set(['file-a']),inventory={files:[{id:'file-a',name:'report.csv'}],datasets:[]};
 assert.match(uploadedDatasetDiagnostics([],[],imports,inventory)[0],/No dataset has been saved/);
 const dataset={name:'observations',fileId:'file-a'};
 assert.deepEqual(uploadedDatasetDiagnostics(['observations'],[],imports,{...inventory,datasets:[dataset]}),[]);
});

test('combined datasets retain distinct files and review conflicting readings per field',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sparks-combined-'));
 const store=new Store(dir),objects=localFileObjects(join(dir,'objects'));
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const files=new ArtefactFiles(store,objects);
 const columns=[{key:'period',column:1,type:'number'},{key:'turnover',column:2,type:'number'},{key:'margin',column:3,type:'number'}].map(column=>({...column,header:column.key}));
 for(const [name,csv] of [['first','period,turnover,margin\n2025,50503,'],['second','period,turnover,margin\n2025,50504,17.9']]){
  const file=await files.upload('full','dashboard',{name:name+'.csv',bytes:Buffer.from(csv).toString('base64')});
  await files.configure('full','dashboard',{name,fileId:file.id,mode:'snapshot',expectedVersion:0,
   spec:{section:1,startRow:2,endRow:2,headerRow:1,columns}});
 }
 const compose={name:'performance',keyFields:['company','period'],
  inputs:['first','second'].map(dataset=>({dataset,constants:{company:'Unilever'}}))};
 const dataset=await files.compose('full','dashboard',compose);
 assert.equal(dataset.fileIds.length,2);
 const query={dataset:'uploaded-file',name:dataset.name};
 const first=await files.query('full','dashboard',query);
 assert.equal(first.rows[0].turnover,null);
 assert.equal(first.rows[0].margin,17.9);
 const review=await files.reviewCombined('full','dashboard',{name:dataset.name,conflicts:true});
 const row=review.rows[0];
 assert.equal(row.cells.turnover.readings.length,2);
 assert.notEqual(row.cells.turnover.readings[0].source.fileId,row.cells.margin.readings[0].source.fileId);
 assert.equal(row.cells.margin.readings[0].source.column,3);
 const choice={name:dataset.name,rowId:row.id,field:'turnover',readingId:row.cells.turnover.readings[0].id,expectedVersion:dataset.version};
 const decided=await files.reviewCombined('full','dashboard',choice);
 await assert.rejects(files.reviewCombined('full','dashboard',choice),{status:409});
 assert.equal((await files.query('full','dashboard',query)).rows[0].turnover,50503);
 const recomposed=await files.compose('full','dashboard',{...compose,expectedVersion:decided.version});
 assert.equal((await files.query('full','dashboard',query)).rows[0].turnover,50503);
 assert.equal((await files.reviewCombined('full','dashboard',{name:recomposed.name,conflicts:true})).rows.length,0);
 const chartFile='chart-file';
 const chartParsed=await objects.put(Buffer.from(JSON.stringify([{label:'Page 1',rows:[['2025'],['Example']]}])));
 const state=await store.recordRead('operation','','artefact-files:dashboard');
 await store.recordWrite('operation','','artefact-files:dashboard',{...state,files:[...state.files,
  {id:chartFile,name:'example.pdf',format:'pdf',parsed:chartParsed,original:{sha256:'digest'}}]});
 await files.saveChart('full','dashboard',{name:'chart',fileId:chartFile,page:1,periodUnit:'year',rows:[
  {series:'Example',category:'25',value:50503,method:'text',quality:'exact',sourceRow:2}]});
 const mixed={name:'mixed',inputs:[{dataset:'chart',fields:{company:'series',period:'category',turnover:'value'}},
  {dataset:'first',fields:{turnover:'turnover'},constants:{company:'Example',period:'2025'}}]};
 await assert.rejects(files.compose('full','dashboard',{...mixed,keyFields:['company']}),/Include period/);
 const correct=await files.compose('full','dashboard',{...mixed,keyFields:['company','period']});
 assert.deepEqual(correct.spec.columns.map(column=>column.key),['company','period','turnover']);
 await assert.rejects(files.removeFile('full','dashboard',{fileId:dataset.fileIds[0]}),{status:409});
 await assert.rejects(files.reviewCombined('restricted','dashboard',{name:dataset.name}),{status:403});
 const third=await files.upload('full','dashboard',{name:'third.csv',bytes:Buffer.from('period,turnover,margin\n2025,50600,17.9\n2026,51000,18.1').toString('base64')});
 const unclear=await files.extendCombined('full','dashboard',{fileId:third.id,name:'performance'});
 assert.equal(unclear.status,'needs_review');
 const extension={fileId:third.id,name:'performance',constants:{company:'Unilever'}};
 const proposal=await files.extendCombined('full','dashboard',{...extension,templateDataset:'performance'});
 assert.equal(proposal.status,'preview');
 assert.equal(proposal.newRows,1);
 assert.equal(proposal.conflicts,1);
 assert.equal((await files.query('full','dashboard',query)).totalRows,1);
 const apply={...extension,expectedVersion:proposal.version,templateDataset:proposal.templateDataset,proposal:proposal.proposal,apply:true};
 await assert.rejects(files.extendCombined('full','dashboard',{...apply,proposal:'stale'}),{status:409});
 const extended=await files.extendCombined('full','dashboard',apply);
 assert.equal(extended.status,'saved');
 assert.equal((await files.query('full','dashboard',query)).totalRows,2);
 assert.equal((await files.query('full','dashboard',query)).rows[0].turnover,50503);
 assert.equal((await files.extendCombined('full','dashboard',apply)).status,'already_added');
});

test('tabular suggestions detect headers and keep year match keys as text',()=>{
 const recipe=suggestTabularRecipe([['series','category','value'],['Group','2025','3.8'],['Group','2026','4.2']],1);
 assert.equal(recipe.headerRow,1);
 assert.equal(recipe.startRow,2);
 assert.deepEqual(recipe.columns.map(({key,type})=>[key,type]),[['series','text'],['category','text'],['value','number']]);
 assert.equal(suggestTabularRecipe([['Group','2025','3.8'],['Group','2026','4.2']],1).startRow,1);
});

test('wide tabular recipes preserve every field, sparse cells and the last column through saved paging',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sparks-wide-grid-'));
 const store=new Store(dir),objects=localFileObjects(join(dir,'objects'));
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const files=new ArtefactFiles(store,objects);
 const headers=['asset_code',...Array.from({length:255},(_,i)=>'field_'+(i+1))];
 const rows=Array.from({length:105},(_,r)=>['SYN'+r,...Array.from({length:255},(_,c)=>c===254?r+1000:c%3===0?'':r+c)]);
 const csv=[headers,...rows].map(row=>row.join(',')).join('\n');
 const file=await files.upload('full','dashboard',{name:'wide.csv',bytes:Buffer.from(csv).toString('base64')});
 const raw=await files.raw('full','dashboard',{fileId:file.id,section:1,limit:1});
 assert.equal(raw.rows[0].columnCount,256);
 assert.equal(raw.rows[0].cellsTruncated,true);
 const spec=await files.suggestRecipe('full','dashboard',{fileId:file.id,section:1});
 assert.equal(spec.columns.length,256);assert.equal(spec.columns.at(-1).key,'field_255');
 await files.configure('full','dashboard',{name:'wide',fileId:file.id,mode:'snapshot',expectedVersion:0,spec});
 const page=await files.query('full','dashboard',{dataset:'uploaded-file',name:'wide',offset:100,limit:100});
 assert.equal(page.totalRows,105);assert.equal(page.rows.length,5);assert.equal(page.rows[4].field_255,1104);
 assert.equal(page.rows[4].field_1,null);assert.equal(page.rows[4].asset_code,'SYN104');
 assert.throws(()=>suggestTabularRecipe([[...headers,'overflow'],[...rows[0],42]],1),{status:413});
});

test('numeric column metadata scales values and retains source keys and titles',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sparks-column-units-'));
 const store=new Store(dir),objects=localFileObjects(join(dir,'objects'));
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const files=new ArtefactFiles(store,objects);
 const file=await files.upload('full','dashboard',{name:'sales.csv',bytes:Buffer.from('Year,Sales\n2025,3.8').toString('base64')});
 const suggested=await files.suggestRecipe('full','dashboard',{fileId:file.id,section:1});
 const measurement={unit:'currency',currency:'GBP',scale:1000000,sourceUnit:''};
 const spec={...suggested,columns:[suggested.columns[0],{...suggested.columns[1],title:'Net sales',measurement}]};
 await files.configure('full','dashboard',{name:'sales',fileId:file.id,mode:'snapshot',expectedVersion:0,spec});
 const saved=await files.query('full','dashboard',{dataset:'uploaded-file',name:'sales'});
 assert.equal(saved.rows[0].sales,3800000);
 assert.equal(saved.rows[0]['Net sales'],undefined);
 assert.deepEqual(saved.provenance.columns[1],{key:'sales',title:'Net sales',header:'Sales',type:'number',column:2,measurement});
});

test('extraction coverage persists across readers and requires evidence before declaring gaps',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sparks-extraction-plan-'));
 const store=new Store(dir),objects=localFileObjects(join(dir,'objects'));
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const files=new ArtefactFiles(store,objects);
 const file=await files.upload('full','dashboard',{name:'report.md',bytes:Buffer.from('Revenue is reported in the financial table.').toString('base64')});
 const plan=await files.extractionPlan('full','dashboard',{action:'start',expectedVersion:0,brief:'Compare revenue',target:'comparison',
  fields:[{id:'revenue',label:'Revenue'}],sources:[{fileId:file.id,subject:'Example company'}]});
 assert.equal(plan.coverage[0].status,'not-searched');
 await assert.rejects(files.extractionPlan('full','dashboard',{action:'resolve',expectedVersion:plan.version,
  fieldId:'revenue',fileId:file.id,status:'unavailable',reason:'Not found'}),{status:409});
 await files.extractionEvidence('full','dashboard',{fieldId:'revenue',fileId:file.id,search:{query:'Revenue',readable:true,candidates:[{candidateId:'saved-candidate',page:1}]}});
 const restored=await new ArtefactFiles(store,objects).extractionPlan('full','dashboard');
 assert.equal(restored.coverage[0].searches[0].candidates[0].candidateId,'saved-candidate');
 await assert.rejects(files.extractionPlan('full','dashboard',{action:'resolve',expectedVersion:restored.version,
  fieldId:'revenue',fileId:file.id,status:'unavailable',reason:'Not found'}),{status:409});
 await files.extractionEvidence('full','dashboard',{fieldId:'revenue',fileId:file.id,capture:{saved:false,readable:false,page:1}});
 const failed=await files.extractionPlan('full','dashboard');
 assert.equal(failed.coverage[0].status,'capture-failed');
 const resolved=await files.extractionPlan('full','dashboard',{action:'resolve',expectedVersion:failed.version,
  fieldId:'revenue',fileId:file.id,status:'unavailable',reason:'Candidate contains no readable values'});
 assert.equal(resolved.coverage[0].status,'unavailable');
 await assert.rejects(files.extractionPlan('full','dashboard',{action:'start',expectedVersion:0}),{status:409});
 assert.equal((await files.list('full','dashboard')).extractionPlan.version,resolved.version);
});

test('dated PDF columns retain dates and source units and exclude numeric note references',()=>{
 const rows=[['€ millions','30.06.2024','30.06.2025','Notes'],['Sales','120','105','2'],['Cost','(32)','—','2.1'],['Earnings per share (€)','2.20','1.50','4']]
  .map((values,r)=>({row:r+1,cells:values.map((text,column)=>({column,text,box:[column*100,r*20,40,12]}))}));
 const picks=rows.map(r=>({row:r.row,columns:r.cells.map(c=>c.column)}));
 const {points}=datedPdfSelection(rows,picks);
 assert.equal(chartRows(points,true).length,6);
 assert.deepEqual(points.map(p=>p.value),[120000000,105000000,-32000000,null,2.2,1.5]);
 assert.deepEqual(points.slice(0,2).map(p=>p.category),['30.06.2024','30.06.2025']);
 assert.equal(points[0].sourceValue,120);assert.equal(points[0].measurement.currency,'EUR');
 assert.equal(datedPdfSelection(rows,picks.slice(1)),null);
});

test('offline document readers retain filing text and reported fact identity',()=>{
 const read=(format,input)=>{const proc=spawnSync('python3',['-I','scripts/read-upload.py',format],{input,encoding:'utf8'});assert.equal(proc.status,0,proc.stderr);return JSON.parse(proc.stdout)[0].rows};
 const html=read('html','<head><title>Ignore</title></head><script>discard()</script><ix:hidden>duplicate</ix:hidden><p>Market <b>risk</b> disclosure</p>');
 assert.deepEqual(html,[['Market risk disclosure']]);
 const grid=read('json',JSON.stringify({cik:57,entityName:'Sample',facts:{taxonomy:{Sales:{label:'Sales',units:{EUR:[{end:'2025-12-31',val:0,accn:'filing-id'}]}}}}}));
 assert.equal(grid[1][grid[0].indexOf('val')],0);assert.equal(grid[1][grid[0].indexOf('accn')],'filing-id');
 assert.deepEqual(read('json','[{"label":"a"},{"value":0}]'),[['label','value'],['a',null],[null,0]]);
});

test('HTML preserves passages, merged headers and all observations from parallel groups',()=>{
 const html='<table><caption>Site readings</caption><tr><th></th><th colspan="2">North</th><th></th><th>South</th></tr>'+
  '<tr><th></th><th>Current</th><th>Change</th><th></th><th>Current</th></tr>'+
  '<tr><th scope="row" rowspan="2">Water</th><td>10</td><td>(2)%</td><td>Power</td><td>0</td></tr>'+
  '<tr><td>9</td><td>1%</td><td>Heat</td><td>4</td></tr></table>';
 const parsed=spawnSync('python3',['-I','scripts/read-upload.py','html'],{input:html,encoding:'utf8'});
 assert.equal(parsed.status,0,parsed.stderr);
 const [text,table,readings]=JSON.parse(parsed.stdout);
 assert.equal(text.label,'Document text');
 assert.equal(table.label,'Table 1 — Site readings');
 assert.deepEqual(table.rows[3],['Water','9','1%','Heat','4']);
 assert.equal(readings.rows.length,7);
 assert.deepEqual(readings.rows[2],['Water','North / Change','(2)%',-2,'%','ones',3,3]);
 assert.deepEqual(readings.rows[3],['Power','South / Current','0',0,'','ones',3,5]);
 const spec=suggestTabularRecipe(readings.rows,3);
 assert.equal(spec.startRow,2);
 assert.equal(spec.endRow,7);
 assert.equal(spec.columns.find(col=>col.key==='value').type,'number');
});

test('dated HTML table recipes align spanning headers to value columns and distinguish changes',async()=>{
 const {datedHtmlRecipe}=await import('../src/server/artefact-files.mjs');
 const recipe=datedHtmlRecipe([['Day','2024','2024','vs 2024','2025','2025'],['Flow','$','20','-5%','$','19'],['Count','8','8','50%','12','12']],2);
 assert.deepEqual(recipe.columns.map(c=>[c.key,c.column]),[['metric',1],['period_2024',3],['period_2025',6]]);
 assert.equal(recipe.startRow,2);
 assert.equal(datedHtmlRecipe([['Metric','2025','vs 2024'],['Count','12','+2%']],2),null);
});

test('late original tables survive section limits dominated by layout markup',()=>{
 const label='<table><tr><td>Index</td><td></td></tr></table>';
 const table='<table><caption>Activity</caption><tr><th>Site</th><th>Count</th></tr><tr><td>West</td><td>12</td></tr><tr><td>East</td><td>14</td></tr></table>';
 const proc=spawnSync('python3',['-I','scripts/read-upload.py','html'],{input:label.repeat(510)+table,encoding:'utf8'});
 assert.equal(proc.status,0,proc.stderr);
 const sections=JSON.parse(proc.stdout);
 assert.ok(sections.length<=500);
 assert.deepEqual(sections.find(s=>s.label.endsWith('— Activity')).rows.at(-1),['East','14']);
});

test('HTML review edits retain original cells and use the source scale on replay',async()=>{
 const {extractRows}=await import('../src/server/artefact-files.mjs');
 const sections=[{label:'Table 1',rows:[['Item','Revenue'],['North','3'],['South','5']]}];
 const spec={section:1,headerRow:1,startRow:2,endRow:3,columns:[{key:'area',column:1,type:'text'},{key:'value',column:2,type:'number',measurement:{unit:'currency',currency:'GBP',scale:1000000,sourceUnit:'GBP millions'}}],corrections:[{row:2,key:'value',value:'4.5'}]};
 const result=extractRows(sections,spec,{id:'original',format:'html'});
 assert.deepEqual(result.rows.map(r=>r.value),[4500000,5000000]);
 assert.deepEqual(result.rows[0].source.corrections.value,{original:'3',reviewed:'4.5'});
 assert.throws(()=>extractRows(sections,{...spec,corrections:[{row:2,key:'value',value:'wrong'}]},{id:'original'}),/Invalid corrected/);
 assert.equal(sections[0].rows[1][1],'3');
});

test('single HTML table inspection returns bounded source rows and leaves ambiguous pages for search',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sparks-table-inspection-'));
 const store=new Store(dir),files=new ArtefactFiles(store,localFileObjects(join(dir,'objects')));
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const table='<table><tr><th>Month</th><th>Value</th></tr><tr><td>June</td><td>3</td></tr><tr><td>May</td><td>2</td></tr><tr><td>April</td><td>1</td></tr></table>';
 const upload=html=>files.upload('full','dashboard',{name:'observations.html',bytes:Buffer.from(html).toString('base64')});
 const {id}=await upload(table);
 assert.deepEqual(await files.inspectSingleHtmlTable('full','dashboard',id),{fileId:id,section:2,rowCount:4,sampleRows:[
  {row:1,cells:['Month','Value']},{row:2,cells:['June','3']},{row:4,cells:['April','1']}
 ]});
 const multiple=await upload(table+table);
 assert.equal(await files.inspectSingleHtmlTable('full','dashboard',multiple.id),undefined);
 assert.equal((await files.list('full','dashboard')).datasets.length,0);
});

test('review an HTML original, save a correction, reopen it and query the snapshot',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sparks-review-'));
 const store=new Store(dir),files=new ArtefactFiles(store,localFileObjects(join(dir,'objects')));
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const html='<head><style>.report td {padding:4pt} .noise {background-image:url(logo.png)}</style></head><h2>Regional volumes</h2><p>Amounts in thousands</p><table class="report" style="width:480pt;border-collapse:collapse"><caption>Volumes</caption><tr><th></th><th>2025</th><th>2026</th></tr><tr><th scope="row">West</th><td>21</td><td>24</td></tr><tr><th scope="row">East</th><td>13</td><td>16</td></tr></table><p>Figures exclude returns.</p><img src="logo.png">';
 const file=await files.upload('full','dashboard',{name:'volumes.html',bytes:Buffer.from(html).toString('base64')});
 const spec=await files.suggestRecipe('full','dashboard',{fileId:file.id,section:2});
 const review=()=>files.htmlReview('full','dashboard',{fileId:file.id,spec});
 const document=await files.htmlDocument('full','dashboard',{fileId:file.id,section:2,row:2});
 assert.equal(document.stylesheet,'.pub-report td{padding:4pt}');
 assert.match(document.markup,/style="width:480pt;border-collapse:collapse" class="pub-report"/);
 const continuous=await files.htmlDocument('full','dashboard',{fileId:file.id,section:2,row:2,continuous:true});
 assert.equal(continuous.table,document.table);
 const fragment=continuous.fragments[continuous.anchor];
 assert.ok(fragment.first<=2&&fragment.last>=2);
 assert.equal(inflateSync(Buffer.from(fragment.data,'base64')).toString(),document.markup);
 assert.equal(document.table,1);
 assert.equal(document.page,document.anchor);
 assert.match(document.markup,/<h2>Regional volumes<\/h2>/);
 assert.match(document.markup,/Amounts in thousands/);
 assert.match(document.markup,/data-t="1" data-r="2" data-c="3"[^>]*>24<\/td>/);
 assert.match(document.markup,/Figures exclude returns/);
 assert.doesNotMatch(document.markup,/logo.png/);
 await assert.rejects(files.htmlDocument('restricted','dashboard',{fileId:file.id,section:2}),{status:403});
 const passage=await files.htmlDocument('full','dashboard',{fileId:file.id,section:1});
 assert.match(passage.markup,/data-p="1">Regional volumes/);
 const page=await review();
 assert.deepEqual(page.rows[0].positions.period_2026,[2,3]);
 spec.corrections=[{row:2,key:'period_2026',value:'25'}];
 await files.configure('full','dashboard',{fileId:file.id,name:'volumes',expectedVersion:0,mode:'snapshot',spec});
 assert.equal((await files.query('full','dashboard',{dataset:'uploaded-file',name:'volumes'})).rows[0].period_2026,25);
 const reopened=await review();
 assert.equal(reopened.rows[0].values.period_2026,25);
 assert.equal(reopened.source.find(r=>r.row===2).cells[2],'24');
 assert.deepEqual(reopened.rows[0].originals.period_2026,{original:'24',reviewed:'25'});
 await assert.rejects(files.htmlReview('restricted','dashboard',{fileId:file.id,spec}),{status:403});
});

test('continuous HTML review keeps a positioned page and its trailing note together',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sparks-page-layout-'));
 const store=new Store(dir),files=new ArtefactFiles(store,localFileObjects(join(dir,'objects')));
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const lines='<div style="position:absolute;left:12pt;top:24pt">Sample</div>'.repeat(1600);
 const html='<div style="position:relative;width:600pt;height:810pt;--position:absolute">'+lines+
  '<div style="position:var(--position);top:400pt">End note</div></div>'+
  '<div style="position:relative;width:600pt;height:810pt">Next page</div>';
 const file=await files.upload('full','dashboard',{name:'positioned.html',bytes:Buffer.from(html).toString('base64')});
 const result=await files.htmlDocument('full','dashboard',{fileId:file.id,section:1,continuous:true});
 const parts=result.fragments.map(f=>inflateSync(Buffer.from(f.data,'base64')).toString());
 assert.equal(parts.length,2);
 assert.match(parts[0],/position:var\(--position\);top:400pt/);
 assert.match(parts[0],/End note/);assert.match(parts[1],/Next page/);
});

test('saved warning pages locate result cells past the sample and skip missing numeric dashes',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sparks-warning-pages-'));
 const store=new Store(dir),files=new ArtefactFiles(store,localFileObjects(join(dir,'objects')));
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const lines=['Name,Amount','Excluded,n/a','A,—','B,-','C,–','D,-12',...Array.from({length:36},(_,i)=>'Item'+i+',bad')];
 const file=await files.upload('full','dashboard',{name:'amounts.csv',bytes:Buffer.from(lines.join('\n')).toString('base64')});
 const spec={section:1,startRow:2,endRow:lines.length,excludeLabels:['Excluded'],columns:[{key:'name',column:1,type:'text'},{key:'amount',column:2,type:'number'}]};
 await files.configure('full','dashboard',{fileId:file.id,name:'amounts',mode:'snapshot',expectedVersion:0,spec});
 const query={dataset:'uploaded-file',name:'amounts',limit:8};
 const result=await files.query('full','dashboard',query);
 assert.deepEqual(result.rows.slice(0,4).map(r=>r.amount),[null,null,null,-12]);
 assert.equal(result.provenance.warningCount,36);
 const page=await files.query('full','dashboard',query,undefined,undefined,false,{offset:24,version:result.provenance.recipeVersion});
 assert.equal(page.warnings.length,8);
 const selected=page.warnings[0];
 assert.equal(selected.field,'amount');assert.equal(selected.row,31);
 const jump=await files.query('full','dashboard',{...query,offset:selected.resultOffset});
 assert.equal(jump.rows[0].name,'Item24');assert.equal(jump.rows[0].source.row,selected.row);
});

test('embedded observation diagnostics give file-local positions without repeating values',()=>{
 const app="const settings=[{label:'A',width:10},{label:'B',width:20}];\n";
 const preparation="export const rows = [\n {company:'A',revenue:11111},\n {company:'B',revenue:22222}\n];";
 const fallback="export const fallback=[{company:'A',revenue:33333},{company:'B',revenue:44444}];";
 const diagnostics=sourceObservationDiagnostics([app,preparation,fallback].join('\n'),{
  hasSourceEvidence:true,files:{'App.tsx':app,'data/prepare.ts':preparation,'data/fallback.ts':fallback}
 });
 assert.equal(diagnostics.length,1);
 assert.match(diagnostics[0],/data\/prepare\.ts:1:21–4, data\/fallback\.ts:1:23/);
 assert.doesNotMatch(diagnostics[0],/App\.tsx|11111|22222|33333|44444/);
});

test('PDF uploads index multiple ranges while keeping original page numbers and source reads',async t=>{
 const env={...process.env,PATH:'/usr/local/bin:/opt/homebrew/bin:'+process.env.PATH};
 if(['pdfinfo','pdftotext'].some(command=>spawnSync(command,['-v'],{env}).error))return t.skip('Poppler readers unavailable');
 const dir=await mkdtemp(join(tmpdir(),'sparks-pdf-ranges-'));
 const store=new Store(dir),objects=localFileObjects(join(dir,'objects'));
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const files=new ArtefactFiles(store,objects);
 const pageIds=Array.from({length:27},(_,index)=>4+index*2);
 const parts=['<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Count 27 /Kids ['+pageIds.map(id=>id+' 0 R').join(' ')+'] >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 for(const [index,id] of pageIds.entries()){
  const content=index===24?'':`BT /F1 12 Tf 20 200 Td (Record ${index+1}) Tj ET`;
  parts.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 420] /Contents ${id+1} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
  parts.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
 }
 let pdf='%PDF-1.4\n';
 const offsets=parts.map((part,index)=>{
  const offset=Buffer.byteLength(pdf);
  pdf+=`${index+1} 0 obj\n${part}\nendobj\n`;
  return offset;
 });
 const xref=Buffer.byteLength(pdf);
 pdf+=`xref\n0 ${parts.length+1}\n0000000000 65535 f \n${offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size ${parts.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
 const uploaded=await files.upload('full','dashboard',{name:'ranges.pdf',bytes:Buffer.from(pdf).toString('base64')});
 assert.deepEqual(uploaded.pdfCoverage,{pages:27,missing:[]});
 assert.equal(uploaded.sections.length,26);
 assert.equal(uploaded.sections[24].label,'Page 26');
 const saved=(await store.recordRead('operation','','artefact-files:dashboard')).files[0];
 assert.deepEqual(saved.pdfIndex.segments.map(({from,to})=>[from,to]),[[1,25],[26,27]]);
 const result=await files.raw('full','dashboard',{fileId:uploaded.id,query:'Record 26'});
 assert.equal(result.matches[0].section,25);
});
