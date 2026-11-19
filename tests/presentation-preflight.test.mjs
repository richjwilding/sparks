import {test} from 'node:test';import assert from 'node:assert/strict';import Ajv from 'ajv';
import {preflightPresentation} from '../src/server/presentation-preflight.mjs';import {presentationPlanSchema} from '../src/worker/presentation-schema.mjs';import {PresentationWorker} from '../src/server/presentation-worker.mjs';
const valid=()=>({operation:'create',plan:{mode:'canvas',slides:[{title:'Decision',elements:[{type:'text',x:1,y:2,w:4,h:1,text:'Small caption',fontSize:8}]}]}});
test('Pi and native preflight distinguish canvas from template plans without a permissive union escape',()=>{
 const validate=new Ajv({strict:false}).compile(presentationPlanSchema),mixed={mode:'canvas',footer:'Test',slides:[{layout:'module_detail',values:{}}]};assert.equal(validate(mixed),false);assert.throws(()=>preflightPresentation({operation:'create',plan:mixed}),/missing elements/);assert.equal(validate(valid().plan),true);assert.equal(validate({footer:'Test',slides:[{layout:'cover',values:{}}]}),true);
 const content=valid().plan;delete content.mode;assert.equal(validate(content),false);assert.throws(()=>preflightPresentation({operation:'create',plan:content}),/unsupported title|missing layout/);
});
test('caption fonts are accepted; malformed plans fail before any Docker worker startup',async()=>{
 assert.doesNotThrow(()=>preflightPresentation(valid()));const bad=valid();bad.plan.slides[0].elements[0].fontSize=5;await assert.rejects(new PresentationWorker().run(bad),e=>e.status===400&&/fontSize/.test(e.message));
 const bounds=valid();bounds.plan.slides[0].elements[0].w=12.1;assert.throws(()=>preflightPresentation(bounds),/bounds/);
 const table=valid();table.plan.slides[0].elements=[{type:'table',x:1,y:2,w:4,h:1,rows:[[{text:'a'}],[{text:'b'},{text:'c'}]]}];assert.throws(()=>preflightPresentation(table),/rectangular/);
 const edit={operation:'edit',actions:[{op:'compose_slide',slide:'id',content:{title:'Missing elements'}}]};await assert.rejects(new PresentationWorker().run(edit),/missing elements/);
 assert.throws(()=>preflightPresentation({operation:'edit',actions:[{op:'update_objects',add:[{type:'table',x:1,y:2,w:4,h:1}]}]}),/missing rows/);
});
test('template slot limits fail before staging or worker startup and identify the precise correction',async()=>{
 const {readFileSync}=await import('node:fs');const layouts=JSON.parse(readFileSync(new URL('../src/worker/office/resources/presentation-templates.json',import.meta.url))).layouts;
 const request={operation:'create',plan:{footer:'Test',slides:[{layout:'options',values:Object.fromEntries(Object.keys(layouts.options.slots).map(k=>[k,'Test']))}]}};
 request.plan.slides[0].values.kicker='x'.repeat(37);assert.throws(()=>preflightPresentation(request),/slides\/0\/values\/kicker.*up to 36.*received 37/);
 request.plan.slides[0].values.kicker='x'.repeat(36);assert.doesNotThrow(()=>preflightPresentation(request));
 delete request.plan.slides[0].values.title;assert.throws(()=>preflightPresentation(request),/exactly these slots/);
});
