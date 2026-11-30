import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {Fault} from './data.mjs';
export const PPTX_MIME='application/vnd.openxmlformats-officedocument.presentationml.presentation';
export const digest=b=>createHash('sha256').update(b).digest('hex');
// Local-development counterpart of the existing immutable S3 ObjectStore.
export class LocalNativeObjects{
 constructor(dir){this.dir=resolve(dir,'native-objects')}
 async put(value,type){const b=Buffer.from(value);if(b.length>32*1024*1024)throw new Fault(413,'Native object too large');const sha256=digest(b);await mkdir(this.dir,{recursive:true});await writeFile(resolve(this.dir,sha256),b,{mode:0o600});return {key:'blobs/'+sha256,sha256,bytes:b.length,type}}
 async get(ref){if(!ref||!/^blobs\/[a-f0-9]{64}$/.test(ref.key)||ref.key!=='blobs/'+ref.sha256||!Number.isSafeInteger(ref.bytes)||ref.bytes<0||ref.bytes>32*1024*1024)throw new Fault(400,'Invalid file reference');const b=await readFile(resolve(this.dir,ref.sha256));if(b.length!==ref.bytes||digest(b)!==ref.sha256)throw new Fault(409,'Stored file integrity check failed');return b}
}
export function nativeBuild(project){return {kind:'presentation',project,code:'',map:'',recordSchemas:{},timings:{},versions:{office:project.toolchain}}}
export async function committedFile(store,user,artefact,revisionId,fileId){
 await store.authorize(user,artefact,'view');const head=await store.head(artefact),index=await store.revisionIndex(artefact),byId=new Map(index.map(x=>[x.id,x]));let id=head;const seen=new Set();
 while(id&&id!==revisionId){if(seen.has(id)||!byId.has(id))throw new Fault(409,'File history is incomplete');seen.add(id);id=byId.get(id).base}
 if(!id||!byId.has(id))throw new Fault(404,'File version unavailable');const r=await store.revision(id);if(r?.artefact!==artefact||!['presentation','workbook'].includes(r.kind))throw new Fault(404,'Presentation unavailable');const file=r.project.files.find(f=>f.id===fileId);if(!file)throw new Fault(404,'File unavailable');await store.authorize(user,artefact,'view');return {revision:r,file};
}
export function publicProject(project){if(!project)return null;return {version:1,primaryFile:project.primaryFile,primaryPlan:project.primaryPlan??null,contentPlans:(project.contentPlans??[]).map(({id,version,title,mode,recipe,coherenceEnabled})=>({id,version,title,mode,recipe,coherenceEnabled})),files:project.files.map(f=>({id:f.id,name:f.name,kind:f.kind,...(f.contentPlanId?{contentPlanId:f.contentPlanId}:{}),version:f.version,...(f.kind==='workbook'?{sheets:f.inventory.length,calculation:f.calculation}:{slides:f.inventory.length}),previewStatus:f.previewStatus,inventory:f.inventory.map(s=>({id:s.id,index:s.index,title:s.title}))}))}}


// The worker supplies Pi's call ID separately from model-generated arguments.
// A completion declaration applies only to a single-tool assistant message.
export function nativeRequestBoundary(){
 let finalCall=null,closed=false,finish;
 const completed=new Promise(resolve=>{finish=resolve});
 return {
  completed,
  get closed(){return closed},
  observe(event){
   if(event.type!=='message_end'||event.message?.role!=='assistant')return;
   const calls=Array.isArray(event.message.content)?event.message.content.filter(part=>part.type==='toolCall'):[];
   finalCall=calls.length===1&&calls[0].arguments?.requestComplete===true?calls[0].id:null;
  },
  async accept(callId,persist){
   if(!callId||callId!==finalCall||closed)return;
   closed=true;
   try{await persist();finish()}catch(error){closed=false;throw error}
  }
 };
}
