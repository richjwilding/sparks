import {test} from 'node:test';import assert from 'node:assert/strict';
import {Draft,toolsFor,validator,example} from '../scripts/lib/presentation-json-eval.mjs';
const element={type:'text',x:.5,y:1.5,w:3,h:.5,text:'Retain me'};
const begin=d=>d.apply('begin_canvas',{name:'Test',footer:'Synthetic',slides:[{title:'Test'}]});
test('experimental tools never request strict output and discriminate element fields',()=>{
 for(const variant of ['baseline','simple','batched'])for(const tool of toolsFor(variant))assert.equal('strict' in tool,false);
 const check=validator(toolsFor('simple')[0]),plan={mode:'canvas',slides:[{title:'Test',elements:[element]}]};
 assert.equal(check({name:'Test',plan}),true);plan.slides[0].elements[0]={...element,rows:[[{text:'Wrong type'}]]};assert.equal(check({name:'Test',plan}),false);
 const raw=example.slice(example.indexOf('{'),example.indexOf('}. Geometry')+1);assert.equal(JSON.parse(raw).text,'Client said "ready"; C:\\briefs\\plan');
});
test('accepted batches survive serialization; rejected or replayed batches never duplicate or erase work',()=>{
 let d=new Draft();begin(d);const batch={slide:0,batch:0,elements:[element]};d.apply('append_elements',batch);
 d=new Draft(JSON.parse(JSON.stringify(d.state)));assert.equal(d.apply('append_elements',batch).replayed,true);
 const before=JSON.stringify(d.state);assert.throws(()=>d.apply('append_elements',{slide:0,batch:1,elements:[{...element,x:12,w:3}]}),/bounds/);assert.equal(JSON.stringify(d.state),before);
 assert.throws(()=>d.apply('append_elements',{...batch,elements:[{...element,text:'Overwrite'}]}),/differs/);
 d.apply('append_elements',{slide:0,batch:1,elements:[{...element,y:2,text:'Second'}]});d.apply('set_notes',{slide:0,notes:'Exact "quote" C:\\path'});d.apply('finish_canvas',{});
 assert.equal(d.state.plan.slides[0].elements.length,2);assert.equal(d.state.plan.slides[0].elements[0].text,'Retain me');assert.equal(d.state.plan.slides[0].notes,'Exact "quote" C:\\path');
});
test('invalid JSON can be retried as one batch without replaying accepted content',()=>{
 const d=new Draft();begin(d);d.apply('append_elements',{slide:0,batch:0,elements:[element]});const before=JSON.stringify(d.state);
 assert.throws(()=>JSON.parse('{"slide":0,"batch":1,"elements":[}'));assert.equal(JSON.stringify(d.state),before);
 d.apply('append_elements',{slide:0,batch:1,elements:[{...element,text:'Recovered'}]});assert.equal(d.state.next[0],2);
});
test('independent batches retain later successes when an earlier batch fails, preserving drawing order',()=>{
 const d=new Draft();begin(d);d.apply('append_elements',{slide:0,batch:1,elements:[{...element,text:'Later'}]});
 assert.throws(()=>d.apply('finish_canvas',{}),/missing batch/);
 const saved=new Draft(JSON.parse(JSON.stringify(d.state)));
 assert.throws(()=>saved.apply('append_elements',{slide:0,batch:0,elements:[{...element,x:12,w:2}]}),/bounds/);
 saved.apply('append_elements',{slide:0,batch:0,elements:[{...element,text:'Earlier'}]});saved.apply('finish_canvas',{});
 assert.deepEqual(saved.state.plan.slides[0].elements.map(e=>e.text),['Earlier','Later']);
});
test('extra placeholder submissions cannot overwrite an already accepted complete deck',()=>{
 const d=new Draft(),plan={mode:'canvas',slides:[{title:'Real deck',elements:[element]}]};d.apply('submit_canvas',{name:'Real',plan});
 assert.throws(()=>d.apply('submit_canvas',{name:'Placeholder',plan:{...plan,slides:[{...plan.slides[0],title:'x'}]}}),/already complete/);
 assert.equal(d.state.plan.slides[0].title,'Real deck');
});
test('content checks reject valid JSON that drops values, notes or edit scope',async()=>{
 const {cases}=await import('./fixtures/presentation-json/cases.mjs');
 const edit=cases.find(c=>c.id==='targeted-edit'),good={edit:{slide:'slide-1',changes:[{id:41,set:{text:'Ready for review'}},{id:42,set:{fill:'00CC66'}}]}};
 assert.equal(Object.values(edit.check(good)).every(Boolean),true);
 const bad=structuredClone(good);bad.edit.changes.push({id:43,set:{text:'Changed'}});assert.equal(edit.check(bad).onlyRequested,false);
 const notes=cases.find(c=>c.id==='multi-slide-notes'),state={plan:{slides:['OPS-101','OPS-202','OPS-303'].map(kicker=>({title:'Test',kicker,elements:[element],notes:'Too short'}))}};
 assert.equal(notes.check(state).ids,true);assert.equal(notes.check(state).notes,false);
 const table=cases.find(c=>c.id==='table-notes');assert.equal(table.check({plan:{slides:[{elements:[{type:'table',rows:[[{text:'Missing required numbers'}]]}]}]}}).values,false);
});
