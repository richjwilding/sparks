import {test} from 'node:test';import assert from 'node:assert/strict';import Ajv from 'ajv';
import {beginAssembly,changeAssembly,finishAssembly} from '../src/server/presentation-assembly.mjs';
import {authoringCanvasSchema,templatePlanSchema,authoringElementSchema} from '../src/worker/presentation-schema.mjs';
const element={type:'text',x:1,y:2,w:4,h:1,text:'Source fact'};
test('generator formats and element fields are distinct without enabling constrained tool generation',()=>{
 const ajv=new Ajv({strict:false}),canvas=ajv.compile(authoringCanvasSchema),template=ajv.compile(templatePlanSchema),native=ajv.compile(authoringElementSchema),plan={mode:'canvas',slides:[{title:'Test',elements:[element]}]};
 assert.equal(canvas(plan),true);assert.equal(template(plan),false);assert.equal(canvas({footer:'Test',slides:[{layout:'cover',values:{}}]}),false);
 assert.equal(native({...element,rows:[[{text:'Table-only field'}]]}),false);assert.equal(native({...element,type:'table'}),false);
 assert.equal(native({type:'box',x:1,y:2,w:4,h:1,rating:4,text:'Quality'}),true);
});
test('assembly bounds every call, preserves layering and cannot accept an invalid display name',()=>{
 assert.throws(()=>beginAssembly({name:'../outside',slides:[{title:'Test',batchCount:1,notesRequired:false}]}),/name/);
 const assembly=beginAssembly({name:'Synthetic',slides:[{title:'Test',batchCount:2,notesRequired:false}]}),payload=(batch,elements)=>({draftId:'test',slide:0,batch,elements});
 changeAssembly(assembly,'append',payload(1,[{...element,text:'Top layer'}]));assert.throws(()=>finishAssembly(assembly),/missing batches/);
 changeAssembly(assembly,'append',payload(0,[{...element,type:'box',text:'Background'}]));assert.deepEqual(finishAssembly(assembly).plan.slides[0].elements.map(e=>e.text),['Background','Top layer']);
});
test('total slide element limits remain enforced across many individually valid batches',()=>{
 const assembly=beginAssembly({name:'Synthetic',slides:[{title:'Test',batchCount:8,notesRequired:false}]}),payload=(batch,count)=>({draftId:'test',slide:0,batch,elements:Array.from({length:count},()=>({...element}))});
 for(let i=0;i<6;i++)changeAssembly(assembly,'append',payload(i,24));changeAssembly(assembly,'append',payload(6,16));assert.throws(()=>changeAssembly(assembly,'append',payload(7,1)),/160/);assert.equal(Object.keys(assembly.slides[0].batches).length,7);
});
