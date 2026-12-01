import test from 'node:test';import assert from 'node:assert/strict';
import {definePreparation,observePreparations} from '../src/runtime/preparation.mjs';
import {compile} from '../src/worker/compile.mjs';
import {updateWebProject,webModules} from '../src/server/web-project.mjs';
import {PreparationReview,validatePreparationExplanation} from '../src/server/preparation-review.mjs';
import {authoringPage} from '../src/server/authoring-page.mjs';
const module=`import {definePreparation} from '@platform/sdk';
export const prepare=definePreparation<{key:string;amount:number}[]>({id:'joined',inputs:['left','right'],steps:[
 {id:'match',title:'Match amount to its key',inputs:['left','right'],run:({left,right})=>left.map((l:any)=>({key:l.key,amount:right.find((r:any)=>r.key===l.key)?.amount??null}))},
 {id:'included',title:'Exclude unmatched amounts',inputs:['match'],run:({match})=>match.filter((r:any)=>r.amount!==null)}],output:'included'});`;
const app=`import React from 'react';import {prepare} from './data/prepare';export default function App(){const rows=prepare({left:[],right:[]});return <p>{rows.length}</p>}`;
test('data modules compile together, remain inside import policy and keep the UI boundary',async()=>{
 const modules={'data/prepare.ts':module};assert.equal((await compile(app,{modules})).ok,true);
 const interactive=app.replace('const rows=',"const [selected,setSelected]=React.useState('');const rows=").replace('<p>{rows.length}</p>','<><input value={selected} onChange={e=>setSelected(e.target.value)}/><p>{rows.filter(row=>row.key.includes(selected)).length}</p></>');
 assert.equal((await compile(interactive,{modules})).ok,true);
 for(const bad of [module.replace("from '@platform/sdk'","from 'node:fs'"),module.replace('left.map','window.fetch'),module.replace("id:'included'","id:'match'")])assert.equal((await compile(app,{modules:{'data/prepare.ts':bad}})).ok,false);
 assert.equal((await compile(app.replace('rows.length','rows.reduce((n)=>n+1,0)'),{modules})).ok,false);
 assert.equal((await compile(app,{modules:{'../escape.ts':module}})).ok,false);
 assert.equal((await compile(app,{modules:{'data/prepare.ts':module.replace('amount:number','amount:DOES_NOT_EXIST')}})).ok,false);
 const legacy=await compile("import React from 'react';export default function App(){return <p>Legacy</p>}");assert.equal(legacy.ok,true);
 assert.equal((await compile(app,{modules:{'data/prepare.ts':module.replaceAll('right','rightRows')}})).ok,true);
});
test('project edits retain modules on UI patches and reject unsafe paths atomically',()=>{
 const first=updateWebProject({source:app,modules:{}},{files:{'data/prepare.ts':module}});
 assert.equal(updateWebProject(first,{patches:[{old:'<p>',new:'<p title="Count">'}]}).modules['data/prepare.ts'],module);
 assert.deepEqual(webModules({project:{format:'spark-web-project-v1',modules:first.modules}}),first.modules);
 assert.throws(()=>updateWebProject(first,{files:{'data/prepare.ts':null,'../../x.ts':'x'}}));assert.equal(first.modules['data/prepare.ts'],module);
 assert.deepEqual(updateWebProject(first,{files:{'data/prepare.ts':null}}).modules,{});
 assert.equal(updateWebProject(first,{files:{'data/prepare.ts':module},check:false}).stageOnly,true);
 assert.throws(()=>updateWebProject(first,{source:app,check:false}));
 assert.equal(updateWebProject(first,{files:{'data/prepare.ts':module}},{newProject:true}).stageOnly,true);
 assert.equal(updateWebProject(first,{files:{'data/prepare.ts':module}}).stageOnly,false);
});
test('staging rejects the positional preparation API and escaped source reports one repair',async()=>{
 const invalid="import {definePreparation} from '@platform/sdk'; export const run=definePreparation('summary', async rows=>rows)";
 assert.throws(()=>updateWebProject({source:app,modules:{}},{files:{'data/prepare.ts':invalid},check:false}),/takes one literal object/);
 const bad=await compile("import React from 'react';\\nexport default function App(){return <p/>}");
 assert.equal(bad.diagnostics.length,1);assert.match(bad.diagnostics[0],/actual line breaks/);
 const valid=await compile("import React from 'react';export default function App(){return <p>{'first\\nsecond'}</p>}");
 assert.equal(valid.ok,true);
});
test('wide authoring samples retain truthful offsets and do not change runtime or other query shapes',()=>{
 const page={rows:Array.from({length:20},(_,i)=>({id:i,value:'x'.repeat(800)})),totalRows:200,nextOffset:30,complete:false};
 const sample=authoringPage(page,{dataset:'uploaded-file',offset:10,limit:20},2000);
 assert.equal(sample.rows.length,2);assert.equal(sample.nextOffset,12);assert.equal(sample.totalRows,200);assert.equal(sample.complete,false);assert.equal(page.rows.length,20);
 assert.equal(authoringPage(page,{dataset:'other'},2000),page);assert.equal(authoringPage(page,{dataset:'uploaded-file',shape:'series'},2000),page);
});
test('named steps record real input/output counts, preserve missing values, and freeze prior data',()=>{
 const traces=[],stop=observePreparations(t=>traces.push(t));try{
 const run=definePreparation({id:'joined',inputs:['orders','names'],steps:[{id:'matched',title:'Match names',inputs:['orders','names'],run:({orders,names})=>orders.map(order=>({...order,label:names.find(n=>n.key===order.key)?.label??null}))},{id:'kept',title:'Keep matched orders',inputs:['matched'],run:({matched})=>matched.filter(row=>row.label!==null)}],output:'kept'});
 const input={orders:[{key:'a',amount:0},{key:'b',amount:2},{key:'c',amount:5}],names:[{key:'a',label:'Alpha'},{key:'b',label:'Beta'}]};
 assert.deepEqual(run(input),[{key:'a',amount:0,label:'Alpha'},{key:'b',amount:2,label:'Beta'}]);
 const trace=traces[0];assert.equal(trace.inputs[0].count,3);assert.deepEqual(trace.steps.map(s=>s.count),[3,2]);assert.equal(trace.steps[0].sample[2].label,null);assert.equal(trace.status,'completed');assert.ok(Object.isFrozen(input.orders[0]));
 const broken=definePreparation({id:'broken',inputs:['rows'],steps:[{id:'mutate',title:'Bad mutation',inputs:['rows'],run:({rows})=>{rows.push(1);return rows}}],output:'mutate'});assert.throws(()=>broken({rows:[0]}));assert.equal(traces.at(-1).status,'failed');assert.equal(traces.at(-1).steps[0].status,'failed');
 }finally{stop()}
});
test('camelCase preparation names work and explanation validation diagnoses the actual failure',()=>{
 const prepare=definePreparation({id:'currencyView',inputs:['baseCurrency'],steps:[{id:'selectedRows',title:'Report currency',inputs:['baseCurrency'],run:({baseCurrency})=>[{currency:baseCurrency}]}],output:'selectedRows'});
 assert.deepEqual(prepare({baseCurrency:'GBP'}),[{currency:'GBP'}]);
 const definition={steps:[{id:'selectedRows'}]};
 assert.throws(()=>validatePreparationExplanation({summary:'x'.repeat(421),steps:[{id:'selectedRows',title:'List selected records',text:'Valid'}]},definition),/summary.*420/);
 assert.throws(()=>validatePreparationExplanation({summary:'Valid',steps:[{id:'selectedRows',title:'List selected records',text:'x'.repeat(651)}]},definition),/selectedRows.*650/);
});
test('preparation explanations are source-bound, reviewed, cached and permission checked without observations',async()=>{
 const cache=new Map(),revision={id:'r1',project:{format:'spark-web-project-v1',modules:{'data/prepare.ts':module}}};let allowed=true,calls=0;
 const store={recordTransaction:async(i,u,fn)=>fn(),authorize:async()=>{if(!allowed)throw Error('Denied')},head:async()=>revision.id,revision:async()=>revision,recordRead:async(_,user,key)=>cache.get(user+key),recordWrite:async(_,user,key,value)=>cache.set(user+key,value)};
 const model=async request=>{calls++;assert.ok(!JSON.stringify(request.input).includes('PRIVATE_OBSERVATION'));return {output:{summary:'Match amounts to keys and keep matched rows.',steps:[{id:'match',title:'Match each amount',text:'Match each left key to the first right key; unmatched amounts become missing.'},{id:'included',title:'Keep matched amounts',text:'Keep rows with a matched amount, including zero.'}]}}};
 const review=new PreparationReview({store,model});assert.equal((await review.inspect('a','spark')).definitions.length,1);
 await review.explain('a','spark','joined');await review.explain('b','spark','joined');assert.equal(calls,2);
 allowed=false;await assert.rejects(review.explain('a','spark','joined'),/Denied/);allowed=true;
 const race=new PreparationReview({store:{...store,recordRead:async()=>null},model:async request=>{const result=await model(request);revision.id='r2';return result}});revision.id='r1';await assert.rejects(race.explain('a','spark','joined'),/source changed/);
});

test('the common inspector discovers saved Python analyses even when no JavaScript preparation exists',async()=>{
 let permitted=true;
 const store={authorize:async()=>{if(!permitted)throw Error('Denied')},head:async()=>null,revision:async()=>null};
 const analyses={inspect:async()=>({recipes:[{name:'saved_analysis',path:'analysis/saved_analysis.py',version:2,privateInternalField:'not projected'}]})};
 const review=new PreparationReview({store,analyses});const result=await review.inspect('owner','spark');
 assert.deepEqual(result.definitions,[]);assert.deepEqual(result.analyses,[{name:'saved_analysis',path:'analysis/saved_analysis.py',version:2}]);
 permitted=false;await assert.rejects(review.inspect('viewer','spark'),/Denied/);
});

test('explanation repairs schema failures during drafting and review before saving',async()=>{
 const revision={id:'r1',project:{format:'spark-web-project-v1',modules:{'data/prepare.ts':module}}};
 const saved=[],requests=[],store={recordTransaction:async(i,u,fn)=>fn(),authorize:async()=>{},head:async()=>revision.id,revision:async()=>revision,recordRead:async()=>null,recordWrite:async(...args)=>saved.push(args[3])};
 const output={summary:'Keep records with matching keys.',steps:[{id:'match',title:'Match records',text:'Find the matching amount.'},{id:'included',title:'Keep matches',text:'Keep rows with a matching amount.'}]};
 const model=async req=>{
  requests.push(req);
  if(requests.length===1||requests.length===3)throw Object.assign(Error('Schema mismatch'),{code:'MODEL_OUTPUT_FORMAT',validationIssue:{path:'/steps/0/text',rule:'maxLength'}});
  assert.equal(req.input.validationFeedback.rule,'maxLength');
  return {output};
 };
 const reviewer=new PreparationReview({store,model});
 assert.deepEqual(await reviewer.explain('a','spark','joined'),output);
 assert.equal(requests.length,4);assert.deepEqual(saved,[output]);
 assert.equal(requests[0].signal,requests[1].signal);assert.notEqual(requests[1].signal,requests[2].signal);
 const broken=new PreparationReview({store,model:async()=>{throw Object.assign(Error('Invalid JSON'),{code:'MODEL_OUTPUT_FORMAT'})}});
 await assert.rejects(broken.explain('a','spark','joined'),/formatting issue/);assert.equal(saved.length,1);
});

test('flow cards follow each output branch and keep final assembly separate',async()=>{
 const {build}=await import('esbuild');
 const compiled=await build({entryPoints:['src/client/preparation-flows.ts'],bundle:true,write:false,format:'esm'});
 const {preparationFlows}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].contents).toString('base64'));
 const steps=[['clean',['rows']],['table',['clean']],['trend',['clean']],['display',['clean','table','trend']]].map(([id,inputs])=>({id,inputs,title:id}));
 const definition={inputs:['rows'],steps,output:'display'};
 assert.deepEqual(preparationFlows(definition).map(f=>f.steps.map(s=>s.id)),[['clean','table'],['clean','trend'],['display']]);
 assert.deepEqual(preparationFlows(definition,'clean').at(-1).inputs,['rows']);
 const app="import React from 'react';import {ExplainCalculation} from '@platform/charts';export default function App(){return <ExplainCalculation preparation='prices' step='trend' label='Explain this trend'/>}";
 assert.equal((await compile(app)).ok,true);
});

test('result cards use dashboard labels from chart inputs and main table rows, excluding table column loops',async()=>{
 const {preparationLabels}=await import('../src/server/preparation-labels.mjs');
 const code="export const prepare=definePreparation({id:'view',output:'assemble',steps:[{id:'assemble',run:({prices,trend,totals})=>({series:trend,rows:prices,groups:totals})}]})";
 const app="import {prepare} from './data/view';const result=prepare({});const {series,rows,groups}=result; export const App=()=> <><SparkChart label='Daily trend' data={series}/><section aria-label='Totals'>{groups.map(g=><p>{g}</p>)}</section><section aria-label='Monthly results'><table><thead>{groups.map(g=><th>{g}</th>)}</thead><tbody>{rows.map(r=><tr>{groups.map(g=><td>{r[g]}</td>)}</tr>)}</tbody></table></section></>";
 const def={id:'view',file:'data/view.ts',output:'assemble',steps:['trend','prices','totals','assemble'].map(id=>({id}))};
 assert.deepEqual(preparationLabels(app,{'data/view.ts':code},[def]),{view:{trend:'Daily trend',totals:'Totals',prices:'Monthly results'}});
});

test('inspector reports real model stages and shares a draft only with its source owner and revision',async()=>{
 const revision={id:'r1',project:{format:'spark-web-project-v1',modules:{'data/prepare.ts':module}}};
 const store={recordTransaction:async(i,u,fn)=>fn(),authorize:async(user)=>{if(user==='denied')throw Error('Denied')},head:async()=>revision.id,revision:async()=>revision,recordRead:async()=>null,recordWrite:async()=>{}};
 const output={summary:'Match records.',steps:['match','included'].map(id=>({id,title:id,text:'Check matching records.'}))};
 const gates=[Promise.withResolvers(),Promise.withResolvers()],started=gates.map(()=>Promise.withResolvers());
 let calls=0;
 const reviewer=new PreparationReview({store,model:async()=>{const i=calls++;started[i].resolve();await gates[i].promise;return {output}}});
 const result=reviewer.explain('owner','spark','joined');
 await started[0].promise;
 const progress=(user='owner')=>reviewer.progress(user,'spark','joined','r1');
 assert.deepEqual(await progress(),{stage:'drafting',attempt:1});
 gates[0].resolve();await started[1].promise;
 assert.deepEqual(await progress(),{stage:'review',attempt:1,draft:output});
 assert.deepEqual(await progress('other'),{stage:'review',attempt:1,draft:output});
 await assert.rejects(progress('denied'),/Denied/);
 gates[1].resolve();assert.deepEqual(await result,output);assert.deepEqual(await progress(),{stage:'waiting'});
});

test('step code follows local helper references, including callbacks, without duplicates or shadowed names',async()=>{
 const {preparationDefinitions}=await import('../src/worker/preparation-contract.mjs');
 const source=`import {definePreparation} from '@platform/sdk';
 function unused(x){return x}
 const twice = x => x*2;
 function total(rows){const unused = 1;return rows.map(twice).length + unused}
 export const prepare=definePreparation({id:'report',inputs:['rows'],output:'summary',steps:[
 {id:'summary',title:'Summary',inputs:['rows'],run:({rows})=>total(rows)+total(rows)}
 ]});`;
 const excerpt=preparationDefinitions({'data/prepare.ts':source},{includeStepSources:true}).stepSources.report.summary;
 assert.deepEqual(excerpt.helpers.map(h=>h.name),['total','twice']);
 assert.match(source.slice(excerpt.helpers[0].start,excerpt.helpers[0].end),/rows.map\(twice\)/);
});

test('human sign-off follows individual content, checks reviewer rights and preserves prior decisions',async()=>{
 const {ReviewTracker}=await import('../src/server/review-tracker.mjs');
 let code=`import {definePreparation} from '@platform/sdk';
 const scale=2;function adjust(x){return x*scale}
 export const prepare=definePreparation({id:'report',inputs:['rows'],output:'b',steps:[
 {id:'a',title:'Adjust',inputs:['rows'],run:({rows})=>rows.map(adjust)},
 {id:'b',title:'Count',inputs:['rows'],run:({rows})=>rows.length}
 ]});`;
 let head='r1',log,allowed=true;
 const datasets=[{name:'first',version:1,fileId:'file1'}];
 const store={authorize:async(u,id,op)=>{if(!allowed&&op==='edit')throw Error('Denied')},head:async()=>head,
  revision:async()=>({id:head,source:'export default function App(){return null}',project:{format:'spark-web-project-v1',modules:{'data/prepare.ts':code}}}),
  recordRead:async()=>log,recordWrite:async(k,u,id,value)=>{log=value},recordTransaction:async(id,u,fn)=>fn(),principal:async u=>({label:u})};
 const tracker=new ReviewTracker(store,{list:async()=>({datasets}),state:async()=>({datasets})},{project:async()=>({recipes:[]})});
 const items=async()=>(await tracker.inspect('editor','spark')).items;
 const submit=(item,status='approved',previous=null)=>tracker.save('editor','spark',{key:item.key,fingerprint:item.fingerprint,status,comment:'Checked against the source.',previous});
 const before=await items();
 const helper=before.find(i=>i.kind==='helper'&&i.title==='adjust');
 assert.ok(helper);assert.match(helper.description,/Adjust/);
 const step=before.find(i=>i.key==='step/report/a');
 const group={key:step.key,fingerprint:step.fingerprint,previous:null,status:'approved',comment:'Verified together'};
 const target={key:helper.key,fingerprint:helper.fingerprint,previous:null};
 await assert.rejects(tracker.save('editor','spark',{...group,helpers:[{...target,previous:'stale'}]}),/Another review/);
 assert.equal(log,undefined);
 await tracker.save('editor','spark',{...group,helpers:[target]});
 assert.equal(log[step.key][0].at,log[helper.key][0].at);
 assert.deepEqual(step.helperKeys,[helper.key]);
 for(const i of before.filter(i=>i!==step&&i!==helper))await submit(i);
 await assert.rejects(submit(before[0]),/Another review/);
 head='r2';code=code.replace('scale=2','scale=3');datasets.push({name:'second',version:2,fileId:'file2'});
 const next=await items(),get=key=>next.find(i=>i.key===key);
 assert.equal(get(helper.key).status,'pending');assert.equal(get(helper.key).history[0].status,'approved');
 assert.equal(get('step/report/a').status,'pending');
 assert.equal(get('step/report/a').history[0].reviewer,'editor');
 assert.equal(get('step/report/b').status,'approved');
 assert.equal(get('dataset/first').status,'approved');assert.equal(get('dataset/second').status,'pending');
 await assert.rejects(submit(before.find(i=>i.key==='step/report/a')),/changed/);
 datasets[0].version++;assert.equal((await items()).find(i=>i.key==='dataset/first').status,'pending');
 allowed=false;await assert.rejects(submit(get('dataset/second')),/Denied/);
});

test('Python review sections retain approval when another cell is inserted before them',async()=>{
 const {ReviewTracker}=await import('../src/server/review-tracker.mjs');
 let lines=['first = 1','second = 2'],log,version=1;
 const store={authorize:async()=>{},head:async()=>null,recordRead:async()=>log,principal:async()=>({label:'Reviewer'}),recordTransaction:async(i,u,fn)=>fn(),recordWrite:async(k,u,i,data)=>{log=data}};
 const files={list:async()=>({datasets:[]}),objects:{get:async()=>Buffer.from(lines.join('\n'))}};
 const analyses={project:async()=>({recipes:[{name:'computed',path:'analysis/computed.py',file:{},version}]}),
  flow:async()=>({cells:lines.map((_,i)=>({id:'b'+(i+1),line:i+1,endLine:i+1}))})};
 const tracker=new ReviewTracker(store,files,analyses);
 const find=async()=> (await tracker.inspect('reviewer','spark')).items.find(i=>i.title==='second');
 const cell=await find();
 await tracker.save('reviewer','spark',{key:cell.key,previous:null,fingerprint:cell.fingerprint,status:'approved',comment:'Confirmed'});
 lines.unshift('new_value = 123');version++;
 assert.equal((await find()).status,'approved');
 lines[2]='second = 3';assert.equal((await find()).status,'pending');
});

test('saved review survives reopening the local store and keeps the reviewer and comment',async t=>{
 const {Store}=await import('../src/server/store.mjs'),{ReviewTracker}=await import('../src/server/review-tracker.mjs');
 const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
 const dir=await mkdtemp(join(tmpdir(),'sparks-review-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const data={datasets:[{name:'receipts',fileId:'original',version:2}]};
 const files={list:async()=>data,state:async()=>data},analyses={project:async()=>({recipes:[]})};
 const store=new Store(dir),tracker=new ReviewTracker(store,files,analyses);
 const [item]=(await tracker.inspect('full','dashboard')).items;
 await tracker.save('full','dashboard',{key:item.key,status:'changes',comment:'Check the last row',fingerprint:item.fingerprint,previous:null});
 await store.close();
 const reopened=new ReviewTracker(new Store(dir),files,analyses);
 const [saved]=(await reopened.inspect('full','dashboard')).items;
 assert.equal(saved.status,'changes');assert.equal(saved.history[0].user,'full');
 assert.equal(saved.history[0].comment,'Check the last row');assert.equal(saved.history[0].version,2);
});

test('dashboard review follows visible outputs and the local definitions each uses',async()=>{
 const {codeReviewItems}=await import('../src/server/review-tracker.mjs');
 const source=`import React from 'react';
 const dataset='sales'; const factor=100;function display(x){return x*factor}
 export default function App(){return <main><section><h2>Revenue</h2><table data-source-datasets={JSON.stringify([dataset])}><tr><th>Sales</th><td>{display(2)}</td></tr></table></section>
 <section><SparkChart label="Margin trend" data={[]} unit="%"/></section></main>}`;
 const items=code=>codeReviewItems({source:code,id:'revision'}).filter(i=>i.kind==='source');
 const [table,chart]=items(source);
 assert.deepEqual(items(source).map(i=>i.title),['Table · Revenue','Chart · Margin trend']);
 assert.match(table.description,/Sales.*Linked datasets: sales/);
 assert.ok(table.references.some(r=>source.slice(r.start,r.end)==='factor=100'));
 const changed=items(source.replace('factor=100','factor=10'));
 assert.equal(table.key,changed[0].key);assert.notEqual(table.fingerprint,changed[0].fingerprint);
 assert.equal(chart.fingerprint,changed[1].fingerprint);
});

test('source dataset badges follow SDK imports and known saved names',async()=>{
 const {ReviewTracker}=await import('../src/server/review-tracker.mjs');
 const source=`import {useQuery as read} from '@platform/sdk';
 import * as sdk from '@platform/sdk';
 const name='saved', request={dataset:'uploaded-file',name} as const;
 read(request);sdk.query(request);
 function other(read){read(request)}
 sdk.query({...request,name:runtimeName});`;
 const tracker=new ReviewTracker({authorize:async()=>{},head:async()=>'one',revision:async()=>({source,id:'one'}),recordRead:async()=>null},
 {list:async()=>({datasets:[{name:'saved',version:1}]})},{project:async()=>({recipes:[]})});
 const {items}=await tracker.inspect('editor','spark');
 const data=items.find(i=>i.kind==='dataset');
 assert.deepEqual(data.reads.map(r=>source.slice(r.start,r.end)),['read(request)','sdk.query(request)']);
});
