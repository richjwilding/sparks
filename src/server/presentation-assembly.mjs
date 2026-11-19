// Bounded, pure assembly operations. Persistence/authorization belong to PresentationRecovery.
import Ajv from 'ajv';
import {createHash} from 'node:crypto';
import {beginPresentationSchema,appendPresentationSchema,presentationNotesSchema,finishPresentationSchema} from '../worker/presentation-schema.mjs';
import {preflightPresentation} from './presentation-preflight.mjs';
import {Fault} from './data.mjs';
const ajv=new Ajv({strict:false,allErrors:true}),schemas={begin:beginPresentationSchema,append:appendPresentationSchema,notes:presentationNotesSchema,finish:finishPresentationSchema};
const validators=Object.fromEntries(Object.entries(schemas).map(([name,schema])=>[name,ajv.compile(schema)]));
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
export const assemblyHash=v=>createHash('sha256').update(canonical(v)).digest('hex');
export function validateAssembly(action,payload){const validate=validators[action];if(!validate||!validate(payload))throw new Fault(400,'Presentation '+action+': '+(validate?.errors??[]).slice(0,3).map(e=>(e.instancePath||'/')+' '+e.message).join('; '));}
export function beginAssembly(payload){validateAssembly('begin',payload);if(!payload.name.trim()||/[\x00-\x1f\x7f/\\]/.test(payload.name))throw new Fault(400,'Enter a presentation name without path separators or control characters');return {name:payload.name,...(payload.footer!==undefined?{footer:payload.footer}:{}),slides:payload.slides.map(s=>({...structuredClone(s),batches:{}}))};}
export function assemblySummary(assembly){const slides=assembly.slides.map((s,index)=>{const acceptedBatches=Object.keys(s.batches).map(Number).sort((a,b)=>a-b),missingBatches=Array.from({length:s.batchCount},(_,i)=>i).filter(i=>!Object.hasOwn(s.batches,i));return {index,title:s.title,expectedBatches:s.batchCount,acceptedBatches,missingBatches,notesRequired:s.notesRequired,notesAccepted:s.notes!==undefined,elementCount:Object.values(s.batches).reduce((n,b)=>n+b.length,0)}});return {slides,acceptedBatches:slides.reduce((n,s)=>n+s.acceptedBatches.length,0),totalBatches:slides.reduce((n,s)=>n+s.expectedBatches,0),complete:slides.every(s=>!s.missingBatches.length&&(!s.notesRequired||s.notesAccepted))};}
export function changeAssembly(assembly,action,payload){validateAssembly(action,payload);const slide=assembly.slides[payload.slide];if(!slide)throw new Fault(400,'Unknown prepared slide index');
 if(action==='notes'){if(slide.notes!==undefined){if(slide.notes===payload.notes)return false;throw new Fault(409,'These speaker notes are already accepted. Finish the draft, then use a targeted native notes edit.');}slide.notes=payload.notes;return true;}
 if(payload.batch>=slide.batchCount)throw new Fault(400,'Batch index exceeds the declared count for this slide');
 if(Object.hasOwn(slide.batches,payload.batch)){if(assemblyHash(slide.batches[payload.batch])===assemblyHash(payload.elements))return false;throw new Fault(409,'This batch is already accepted with different content. Retain it; finish the draft before native editing.');}
 const elements=[...Object.values(slide.batches).flat(),...payload.elements];
 preflightPresentation({operation:'create',plan:{mode:'canvas',slides:[{title:slide.title,elements}]}});
 slide.batches[payload.batch]=structuredClone(payload.elements);return true;
}
export function finishAssembly(assembly){const summary=assemblySummary(assembly);if(!summary.complete){const missing=summary.slides.filter(s=>s.missingBatches.length||(s.notesRequired&&!s.notesAccepted)).map(s=>`slide ${s.index}: missing batches [${s.missingBatches.join(',')}]; notes ${s.notesRequired&&!s.notesAccepted?'required':'ready'}`);throw new Fault(409,'Prepared slides are incomplete: '+missing.join('; ')+'. Send only the missing work.');}
 const plan={mode:'canvas',...(assembly.footer!==undefined?{footer:assembly.footer}:{}),slides:assembly.slides.map(s=>({title:s.title,...(s.kicker!==undefined?{kicker:s.kicker}:{}),...(s.notes!==undefined?{notes:s.notes}:{}),elements:Object.entries(s.batches).sort(([a],[b])=>Number(a)-Number(b)).flatMap(([,elements])=>elements)}))};
 const input={operation:'create',name:assembly.name,plan};preflightPresentation(input);return input;
}

export function amendAssembly(assembly,payload){
 const next=beginAssembly(payload);if(next.name!==assembly.name||next.footer!==assembly.footer||next.slides.length!==assembly.slides.length)throw new Fault(409,'Keep the existing file, footer and slide identities; amend only batch counts or require notes.');
 for(let i=0;i<next.slides.length;i++){const old=assembly.slides[i],s=next.slides[i];if(s.title!==old.title||s.kicker!==old.kicker||old.notesRequired&&!s.notesRequired||Object.keys(old.batches).some(k=>Number(k)>=s.batchCount))throw new Fault(409,'Keep slide identities, all accepted batches and required notes when correcting a batch count.');s.batches=old.batches;if(old.notes!==undefined)s.notes=old.notes;}
 return next;
}
