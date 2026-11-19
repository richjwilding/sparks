import {createHash} from 'node:crypto';
import {Fault} from './data.mjs';
import {presentMessage} from '../client/message-presentation.mjs';
export const ORIGINAL_EXPERIMENTS=['dashboard','calculator','table','technology','timeline'];
// Only the explicitly published copy is shared. Ordinary chat writes never enter it.
export function experimentSnapshot(artefact,messages,turns=[]){
 if(!ORIGINAL_EXPERIMENTS.includes(artefact))throw new Fault(400,'Only original fixture Sparks can have a shared test transcript');
 const safe=messages.map(raw=>{
  const turn=turns.find(t=>t.id===raw.turnId||raw.id===t.id+':assistant');
  const m=raw.role==='assistant'?presentMessage(raw,turn):raw;
  if(!['user','assistant'].includes(m.role)||typeof m.text!=='string')throw new Fault(400,'Invalid Spark message');
  const result={id:m.id,role:m.role,text:m.text};
  for(const key of ['revision','outcome','durationMs','legacy','corrected'])if(m[key]!==undefined)result[key]=m[key];
  if(m.visual&&['bar','table'].includes(m.visual.kind))result.visual={kind:m.visual.kind,rows:(m.visual.rows??[]).slice(0,1000).map(r=>({label:r.label,value:r.value})),totalRows:m.visual.totalRows};
  return result;
 });
 return {version:1,id:createHash('sha256').update(JSON.stringify({artefact,messages:safe})).digest('hex').slice(0,24),artefact,publishedAt:new Date().toISOString(),messages:safe};
}
export async function sharedExperiment(store,user,artefact){
 await store.authorize(user,artefact,'view');
 if(!ORIGINAL_EXPERIMENTS.includes(artefact))return null;
 const snapshot=await store.sharedExample(artefact);
 await store.authorize(user,artefact,'view');
 return snapshot;
}

export function validateReviewedMessage(row,entry,beforeSequence){
 if(!row||row.owner!=='full'||BigInt(row.sequence)>=BigInt(beforeSequence)||!ORIGINAL_EXPERIMENTS.includes(entry.artefact)||row.data.artefact!==entry.artefact||createHash('sha256').update(JSON.stringify(row.data)).digest('hex')!==entry.sha256)throw new Fault(400,'Reviewed message changed or falls outside the pre-sign-in fixture scope');
 return row.data;
}
