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
 const store={authorize:async()=>{if(!allowed)throw Error('Denied')},head:async()=>revision.id,revision:async()=>revision,recordRead:async(_,user,key)=>cache.get(user+key),recordWrite:async(_,user,key,value)=>cache.set(user+key,value)};
 const model=async request=>{calls++;assert.ok(!JSON.stringify(request.input).includes('PRIVATE_OBSERVATION'));return {output:{summary:'Match amounts to keys and keep matched rows.',steps:[{id:'match',title:'Match each amount',text:'Match each left key to the first right key; unmatched amounts become missing.'},{id:'included',title:'Keep matched amounts',text:'Keep rows with a matched amount, including zero.'}]}}};
 const review=new PreparationReview({store,model});assert.equal((await review.inspect('a','spark')).definitions.length,1);
 await review.explain('a','spark','joined');await review.explain('a','spark','joined');assert.equal(calls,2);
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
