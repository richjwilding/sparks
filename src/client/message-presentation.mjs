import {failureMessage} from './failure-message.mjs';
// Read-only outcome context: keep stored transcripts and failed turn statuses
// intact while distinguishing earlier attempts from the current preview.
export function presentMessage(message,turn,currentHead){
 if(turn?.buildPlan)message={...message,buildPlan:turn.buildPlan};
 if(turn?.usage)message={...message,turnUsage:turn.usage};
 const notes=message.activity?.messages??[];
 const explanation=/^\s*(what\b|why\b|how\b|explain\b|tell me about\b)/i.test(turn?.prompt??'');
 const attemptedEdit=turn?.events?.some(e=>e.type==='activity'&&(e.text==='update_artefact'||e.text?.startsWith('Validating candidate')));
 if(explanation&&!attemptedEdit&&notes.length&&message.text?.includes('No valid source candidate produced.')){
  if(/\bpromot(?:e|ion)\b/i.test(turn.prompt))return {...message,outcome:'answer',corrected:true,text:'There’s no extra step for you. The changes were already applied to the preview automatically. “Promote” was confusing internal wording; you don’t need to approve or activate those changes.',activity:{...message.activity,detailOnly:true}};
  return {...message,outcome:'answer',corrected:true,text:notes.at(-1).text,activity:{...message.activity,messages:notes.slice(0,-1)}};
 }
 if(message.outcome==='failed'&&message.activity?.blocked){return message}
 if(message.outcome==='failed'&&turn){const base=Object.hasOwn(turn,'base')?turn.base:message.revision,updatedSinceFailure=typeof currentHead==='string'&&base!==undefined&&currentHead!==base;const answerId=turn.progress?.answerId,steps=message.activity?.steps??[];return {...message,updatedSinceFailure,text:failureMessage(turn.error,{previewUpdated:updatedSinceFailure}),activity:{...message.activity,messages:notes.filter(m=>m.id!==answerId),steps:steps.some(s=>s.status==='error')?steps:[...steps,{id:'apply-failed',label:'Applying the update',status:'error'}]}}}
 if(turn?.status==='succeeded'&&turn.revision&&turn.revision===message.revision&&!message.outcome){
  const text=String(message.text??'').replace(/^.*(?:Should I|Would you like me to) promote[^\n]*\?\s*$/gmi,'').replace(/The candidate compiled and is ready for promotion\./g,'The update passed the checks and was applied automatically.');
  return {...message,outcome:'edit',legacy:true,text};
 }
 return message;
}
