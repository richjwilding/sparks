import test from 'node:test';
import assert from 'node:assert/strict';
import {reportComparison,isPdfComparison,comparisonBindings,comparisonReading} from '../src/server/report-comparison.mjs';
import {comparisonSourceStrings,hasStaticComparisonFigures} from '../src/server/compiler.mjs';

const files=[{id:'first',name:'First.pdf'},{id:'second',name:'Second.pdf'}];
const datasets=files.map(({id})=>({name:id,fileId:id,kind:'chart',textRegion:[10,20,30,40],version:1,spec:{section:2}}));
const point=(periodLabel,value,unit,currency=null)=>({periodLabel,value,measurement:{unit,currency}});
const rows={
 first:[{label:'Operating income',entries:[point('2025',25,'currency','USD')]},{label:'Net sales',entries:[point('2025',100,'currency','USD')]},
  {label:'EPS',entries:[point('2025',3,'currency-per-share','USD')]}],
 second:[{label:'Operating margin',entries:[point('2025',15,'percent')]},{label:'Turnover',entries:[point('2025',80,'currency','EUR')]}]};
const context={files,datasets,query:async ({name})=>({rows:rows[name],nextOffset:null,provenance:{recipeVersion:1}})};
const plan={sourceIds:files.map(({id})=>id),measures:[
 {label:'Operating margin',period:'2025',cells:[
  {fileId:'first',basis:'Derived from the fiscal year ending June',dataset:'first',series:'Operating income',denominator:'Net sales'},
  {fileId:'second',basis:'Reported for calendar year',dataset:'second',series:'Operating margin'}]},
 {label:'Sales',period:'2025',cells:[
  {fileId:'first',basis:'June fiscal year, USD',dataset:'first',series:'Net sales'},
  {fileId:'second',basis:'Calendar year, EUR',dataset:'second',series:'Turnover'}]}]};

test('explicit multi-PDF comparisons require preparation, while single-report and styling edits do not',()=>{
 assert.ok(isPdfComparison('Build a dashbaord that compares these two annual reports side by side',files));
 assert.equal(isPdfComparison('Build a dashboard comparing two annual reports',files.slice(0,1)),false);
 assert.equal(isPdfComparison('Change the dashboard palette',files),false);
});

test('comparison preparation verifies saved metrics, compatible ratios and currency provenance',async()=>{
 const inventory=await reportComparison(context,{datasets:['first']});
 assert.deepEqual(inventory.extracts[0].series.map(({label})=>label),['Operating income','Net sales','EPS']);
 const result=await reportComparison(context,plan);
 assert.equal(result.ok,true);
 assert.equal(result.plan.measures[0].cells[0].unit,'percent');
 assert.deepEqual(result.plan.measures[1].cells.map(cell=>cell.currency),['USD','EUR']);
 const queries=result.plan.measures.flatMap(measure=>measure.cells.map(cell=>cell.query));
 const combined={name:'report_comparison',kind:'combined',comparison:true};
 assert.deepEqual(comparisonBindings({...result.plan,combinedDataset:combined.name},[...datasets,combined],
  [{dataset:'uploaded-file',name:combined.name,limit:100}],new Set()),[]);
 assert.ok(comparisonBindings({...result.plan,combinedDataset:combined.name},[...datasets,combined],
  [],new Set()).length>0);

 assert.deepEqual(comparisonBindings(result.plan,datasets,queries,comparisonSourceStrings('["Operating income","Net sales","Operating margin","Turnover"]')),[]);
 assert.match(comparisonBindings(result.plan,datasets,[],new Set())[0],/shape":"comparison/);
 assert.match(comparisonBindings(result.plan,[datasets[0],{...datasets[1],version:2}],queries,new Set())[0],/changed/);
 const extras=[...datasets,{...datasets[1],name:'second_eps'}];
 assert.match(comparisonBindings(result.plan,extras,[...queries,{name:'second_eps'}],new Set())[0],/second_eps/);
 assert.match(comparisonBindings(result.plan,datasets,[...queries,{name:'first'}],new Set())[0],/paged raw rows/);
 assert.match(comparisonBindings(result.plan,datasets,queries,new Set(['EPS']))[0],/EPS/);
});

test('scope gaps are allowed alongside shared metrics, with invalid selectors and unit mismatches rejected',async()=>{
 const changed=structuredClone(plan);
 changed.measures[1].cells[1]={fileId:'second',basis:'Unavailable',gap:true};
 assert.equal((await reportComparison(context,changed)).ok,true);
 changed.measures[0].cells[1].series='Turnover';
 const partial=await reportComparison(context,changed);
 assert.match(partial.diagnostics.join(' '),/comparable units/);
 assert.equal(partial.verifiedMeasures,undefined);
 changed.measures[0].period='2026';
 assert.match((await reportComparison(context,changed)).diagnostics.join(' '),/numeric reading/);
 const flagged={...context,datasets:[datasets[0],{...datasets[1],flagged:true}]};
 assert.equal((await reportComparison(flagged,plan)).ok,false);
});

test('a reported reading can support multiple explicitly named mappings',async()=>{
 const repeated=structuredClone(plan);
 repeated.measures.push({...repeated.measures[1],label:'Sales reference'});
 assert.equal((await reportComparison(context,repeated)).ok,true);
});

test('static comparison figure diagnostics ignore runtime values and layout percentages',()=>{
 assert.ok(hasStaticComparisonFigures('<p>↑ 3% vs 2025</p>'));
 assert.ok(hasStaticComparisonFigures('<p>{"$84.3bn"}</p>'));
 assert.equal(hasStaticComparisonFigures('<p style={{width:"100%"}}>{format(value)}%</p>'),false);
});

test('period projections match the full year and format normalized currency exactly once',()=>{
 const projected=comparisonReading([{label:'Revenue',entries:[{
  period:'25',periodLabel:'2025',value:84300000000,measurement:{unit:'currency',sourceUnit:'$ billions',scale:1e9}
 }]}],{series:'Revenue',period:'2025'});
 assert.equal(projected.value,84300000000);
 assert.match(projected.display,/^\$84\.3/);
 assert.equal(comparisonReading(rows.first,{series:'Net sales',period:'2024'}),null);
 assert.equal(comparisonReading(rows.first,{series:'Operating income',period:'2025',denominator:'Net sales'}).display,'25%');
});
