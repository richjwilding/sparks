import Ajv from 'ajv';
import {readFileSync} from 'node:fs';
import {canvasPlanSchema,canvasSlideSchema,nativeElementSchema,templatePlanSchema} from '../worker/presentation-schema.mjs';
import {Fault} from './data.mjs';
const ajv=new Ajv({allErrors:true,strict:false}),plan=ajv.compile(canvasPlanSchema),template=ajv.compile(templatePlanSchema),slide=ajv.compile(canvasSlideSchema),element=ajv.compile(nativeElementSchema);
const layouts=JSON.parse(readFileSync(new URL('../../src/worker/office/resources/presentation-templates.json',import.meta.url),'utf8')).layouts;
function templateSlots(p){const seen=new Set(),errors=[];for(const [i,s]of p.slides.entries()){
 const slots=layouts[s.layout].slots,path=`plan/slides/${i}`;
 if(seen.has(s.layout))throw new Fault(400,`Presentation preflight: ${path}/layout repeats ${s.layout}; use each template composition at most once`);seen.add(s.layout);
 if(Object.keys(s.values).length!==Object.keys(slots).length||Object.keys(s.values).some(k=>!Object.hasOwn(slots,k)))throw new Fault(400,`Presentation preflight: ${path}/values must contain exactly these slots: ${Object.keys(slots).join(', ')}`);
 for(const [key,max]of Object.entries(slots)){const value=s.values[key],length=Array.from(value).length;if(!value.trim()||length>max||value.includes('{{')||value.includes('}}'))errors.push(`${path}/values/${key} (${s.layout}.${key}) requires nonblank text up to ${max} characters; received ${length}`);}
}if(errors.length)throw new Fault(400,'Presentation preflight: '+errors.slice(0,8).join('; ')+'. Correct the named slots before retrying.');}
function check(validate,value,path){
 if(!validate(value)){
  const details=validate.errors.slice(0,6).map(e=>path+(e.instancePath||'')+': '+(e.keyword==='required'?`missing ${e.params.missingProperty}`:e.keyword==='additionalProperties'?`unsupported ${e.params.additionalProperty}`:e.message));
  throw new Fault(400,'Presentation preflight: '+details.join('; ')+'. Canvas requires title and elements; template slides use layout and values. Font size is 6–36pt. Correct the named fields before retrying.');
 }
}
function geometry(elements,path){for(const [i,e]of elements.entries()){
 if(e.x+e.w>13+.000001||e.y+e.h>6.7+.000001)throw new Fault(400,`Presentation preflight: ${path}/${i} bounds exceed the content region x=.35–13, y=1.35–6.7 inches`);
 if(e.type==='table'){
  if(e.rows.some(r=>r.length!==e.rows[0].length))throw new Fault(400,`Presentation preflight: ${path}/${i}/rows must be rectangular`);
  if(e.columnWidths&&(e.columnWidths.length!==e.rows[0].length||Math.abs(e.columnWidths.reduce((n,v)=>n+v,0)-e.w)>.02))throw new Fault(400,`Presentation preflight: ${path}/${i}/columnWidths must match columns and total w`);
 }
}}
export function preflightPresentation(request){
 if(request.operation==='create'){
  const p=request.plan;
  if(p?.mode==='canvas'){check(plan,p,'plan');p.slides.forEach((s,i)=>geometry(s.elements,`plan/slides/${i}/elements`));}
  else {check(template,p,'plan (template; use mode canvas for title/elements)');templateSlots(p);}
 }
 if(request.operation==='edit')for(const [i,a]of(request.actions??[]).entries()){
  if(a.op==='compose_slide'){check(slide,a.content,`actions/${i}/content`);geometry(a.content.elements,`actions/${i}/content/elements`);}
  if(a.op==='update_objects'&&a.add){a.add.forEach((e,j)=>check(element,e,`actions/${i}/add/${j}`));geometry(a.add,`actions/${i}/add`);}
 }
}
