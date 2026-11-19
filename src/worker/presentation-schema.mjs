// Shared by Pi's tool schema and trusted preflight. Keep native Python validation too.
const string=maxLength=>({type:'string',maxLength});
const number=(minimum,maximum)=>({type:'number',minimum,maximum});
const object=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const array=(items,minItems,maxItems)=>({type:'array',items,minItems,maxItems});
const cell=object({text:string(2000),fill:{type:'string'},color:{type:'string'},bold:{type:'boolean'}},['text']);
export const nativeElementSchema=object({
 type:{enum:['text','box','table']},name:string(80),x:number(.35,13),y:number(1.35,6.7),w:number(.08,12.65),h:number(.08,5.35),text:string(2000),role:{enum:['body','caption','heading','metric','kicker']},fontSize:number(6,36),bold:{type:'boolean'},color:{type:'string'},fill:{type:'string'},align:{enum:['left','center','right']},rating:{type:'integer',minimum:1,maximum:5},rows:array(array(cell,1,12),1,20),columnWidths:array(number(.001,12.65),1,12)
},['type','x','y','w','h']);
nativeElementSchema.allOf=[{if:{properties:{type:{const:'table'}}},then:{required:['rows']}},{if:{required:['rating']},then:{properties:{type:{const:'box'}}}}];
export const canvasSlideSchema=object({title:string(130),kicker:string(80),notes:string(16000),elements:array(nativeElementSchema,1,160)},['title','elements']);
export const canvasPlanSchema=object({mode:{const:'canvas'},footer:string(110),slides:array(canvasSlideSchema,1,30)},['mode','slides']);

export const templatePlanSchema=object({footer:{type:'string',minLength:1,maxLength:110},slides:array(object({layout:{enum:['cover','chart_callout','comparison','actions','callout','options','module_detail','divider']},values:{type:'object',additionalProperties:{type:'string'}},chart:object({categories:array({type:'string'},1,100),series:{type:'object',minProperties:1,maxProperties:1,additionalProperties:array({type:'number'},1,100)}},['categories','series'])},['layout','values']),1,8)},['footer','slides']);
export const presentationPlanSchema={anyOf:[canvasPlanSchema,templatePlanSchema]};

// Generator-facing contracts deliberately separate formats and element fields.
// These are ordinary tool schemas, never constrained/strict sampling requests.
const pick=keys=>Object.fromEntries(keys.map(k=>[k,nativeElementSchema.properties[k]]));
const bounds=['name','x','y','w','h'];
export const authoringElementSchema={anyOf:[
 object({...pick([...bounds,'text','role','fontSize','bold','color','align']),type:{const:'text'}},['type','x','y','w','h','text']),
 object({...pick([...bounds,'text','fontSize','bold','color','fill','align','rating']),type:{const:'box'}},['type','x','y','w','h']),
 object({...pick([...bounds,'rows','columnWidths','fontSize','color','fill']),type:{const:'table'}},['type','x','y','w','h','rows'])
]};
export const authoringSlideSchema=object({...canvasSlideSchema.properties,elements:array(authoringElementSchema,1,160)},['title','elements']);
export const authoringCanvasSchema=object({...canvasPlanSchema.properties,slides:array(authoringSlideSchema,1,30)},['mode','slides']);
export const beginPresentationSchema=object({expectedVersion:{type:'integer',minimum:1},name:{type:'string',minLength:1,maxLength:100},footer:string(110),slides:array(object({title:string(130),kicker:string(80),batchCount:{type:'integer',minimum:1,maximum:160},notesRequired:{type:'boolean'}},['title','batchCount','notesRequired']),1,30)},['name','slides']);
const draftId={type:'string',minLength:1,maxLength:80},slideIndex={type:'integer',minimum:0,maximum:29};
export const appendPresentationSchema=object({draftId,slide:slideIndex,batch:{type:'integer',minimum:0,maximum:159},elements:array(authoringElementSchema,1,24)},['draftId','slide','batch','elements']);
export const presentationNotesSchema=object({draftId,slide:slideIndex,notes:{type:'string',minLength:1,maxLength:16000}},['draftId','slide','notes']);
export const finishPresentationSchema=object({draftId,expectedVersion:{type:'integer',minimum:1}},['draftId','expectedVersion']);
