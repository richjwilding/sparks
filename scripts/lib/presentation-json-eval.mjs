// Experimental non-strict tool contracts. Not wired into the production authoring loop.
import Ajv from 'ajv';
import {canvasPlanSchema,nativeElementSchema,presentationPlanSchema} from '../../src/worker/presentation-schema.mjs';
import {preflightPresentation} from '../../src/server/presentation-preflight.mjs';
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const str={type:'string'},int={type:'integer',minimum:0};
const pick=keys=>Object.fromEntries(keys.map(k=>[k,nativeElementSchema.properties[k]]));
const geometry=['name','x','y','w','h'];
export const simpleElement={anyOf:[
 obj({...pick([...geometry,'text','role','fontSize','bold','color','align']),type:{const:'text'}},['type','x','y','w','h','text']),
 obj({...pick([...geometry,'text','fontSize','bold','color','fill','align','rating']),type:{const:'box'}},['type','x','y','w','h']),
 obj({...pick([...geometry,'rows','columnWidths','fontSize','color','fill']),type:{const:'table'}},['type','x','y','w','h','rows'])
]};
const simpleSlide=obj({title:canvasPlanSchema.properties.slides.items.properties.title,kicker:str,notes:str,elements:{type:'array',items:simpleElement,minItems:1,maxItems:160}},['title','elements']);
const simplePlan=obj({mode:{const:'canvas'},footer:str,slides:{type:'array',items:simpleSlide,minItems:1,maxItems:30}},['mode','slides']);
const submit=plan=>({name:'submit_canvas',description:'Submit the complete native canvas deck. Geometry is in inches. Text, boxes and tables are editable. Keep all source facts and notes.',input_schema:obj({name:str,plan})});
export const editSchema=obj({slide:{const:'slide-1'},changes:{type:'array',minItems:1,maxItems:20,items:obj({id:{type:'integer'},set:obj({text:str,fill:str,color:str,fontSize:{type:'number'}},[])},['id','set'])}});
export function toolsFor(variant,editing=false){
 if(editing)return [{name:'update_objects',description:'Change only the requested native objects using existing IDs. Unmentioned objects stay unchanged.',input_schema:editSchema}];
 if(variant!=='batched')return [submit(variant==='baseline'?presentationPlanSchema:simplePlan)];
 return [
 {name:'begin_canvas',description:'Start a draft. Declare slide titles once. Then append logical groups of up to 24 elements and set notes separately. Accepted batches are retained.',input_schema:obj({name:str,footer:str,slides:{type:'array',minItems:1,maxItems:30,items:obj({title:str})}})},
 {name:'append_elements',description:'Append a logical region, at most 24 elements. Use zero-based slide and stable batch index starting at 0; batches are independent and may arrive out of order. Retry only a rejected batch. Accepted batches survive interruptions.',input_schema:obj({slide:int,batch:int,elements:{type:'array',minItems:1,maxItems:24,items:simpleElement}})},
 {name:'set_notes',description:'Set the complete notes for one slide without resending geometry.',input_schema:obj({slide:int,notes:{type:'string',maxLength:16000}})},
 {name:'finish_canvas',description:'Validate and finish the accepted draft. Do not resend accepted elements.',input_schema:obj({})}
 ];
}
export class Draft {
 constructor(state){this.state=state??{plan:null,next:[],accepted:{},finished:false,edit:null};}
 apply(name,input){
  if(this.state.finished)throw Error('The requested deck/edit is already complete; do not submit an additional placeholder.');
  if(name==='update_objects'){this.state.edit=structuredClone(input);this.state.finished=true;return {accepted:true};}
  if(name==='submit_canvas'){preflightPresentation({operation:'create',plan:input.plan});this.state.plan=structuredClone(input.plan);this.state.finished=true;return {accepted:true};}
  if(name==='begin_canvas'){
   if(this.state.plan)throw Error('Draft already exists; reuse its accepted batches');
   this.state.plan={mode:'canvas',footer:input.footer,slides:input.slides.map(s=>({...s,elements:[]}))};this.state.next=input.slides.map(()=>0);return {accepted:true,next:this.state.next};
  }
  if(!this.state.plan)throw Error('Begin the draft first');
  if(name==='finish_canvas'){for(let i=0;i<this.state.plan.slides.length;i++){const indices=Object.keys(this.state.accepted).filter(k=>k.startsWith(i+':')).map(k=>Number(k.split(':')[1])).sort((a,b)=>a-b);if(indices.some((n,j)=>n!==j))throw Error(`Slide ${i} has a missing batch; repair only that batch`);}preflightPresentation({operation:'create',plan:this.state.plan});this.state.finished=true;return {accepted:true};}
  const slide=this.state.plan.slides[input.slide];if(!slide)throw Error('Unknown slide');
  if(name==='set_notes'){slide.notes=input.notes;return {accepted:true};}
  const key=`${input.slide}:${input.batch}`,encoded=JSON.stringify(input.elements);
  if(this.state.accepted[key]){if(this.state.accepted[key]!==encoded)throw Error('Accepted batch differs; do not overwrite it');return {accepted:true,replayed:true};}
  const entries=Object.entries(this.state.accepted).filter(([k])=>k.startsWith(input.slide+':')).map(([k,v])=>[Number(k.split(':')[1]),JSON.parse(v)]);entries.push([input.batch,input.elements]);
  const candidate={...slide,elements:entries.sort((a,b)=>a[0]-b[0]).flatMap(([,elements])=>elements)};
  preflightPresentation({operation:'create',plan:{mode:'canvas',slides:[candidate]}});
  slide.elements=candidate.elements;this.state.accepted[key]=encoded;this.state.next[input.slide]=0;while(this.state.accepted[`${input.slide}:${this.state.next[input.slide]}`])this.state.next[input.slide]++;
  return {accepted:true,slide:input.slide,elements:slide.elements.length,nextBatch:this.state.next[input.slide]};
 }
}
export const example='Canvas title and kicker already occupy the header. Put every element inside x=.35–13 and y=1.35–6.7 inches, including its width/height. Do not draw a second title outside this content region. Example canvas element: {"type":"text","x":0.5,"y":1.5,"w":4,"h":0.5,"text":"Client said \\\"ready\\\"; C:\\\\briefs\\\\plan","fontSize":16}. Geometry uses numeric inches; fontSize uses numeric points. Table rows contain cells {"text":"value"}. Keep speaker notes in notes, not on the slide. Use native rating:1..5 only for explicitly supplied ascending risk severity. Emit only the requested changes for edits. Correct the named failing field or batch rather than recreating accepted work.';
export function validator(tool){return new Ajv({strict:false,allErrors:true}).compile(tool.input_schema);}
