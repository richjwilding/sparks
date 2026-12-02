import {Fault} from './data.mjs';
import {EMPTY_SOURCE} from './seeds.mjs';

export function hasStagedWebModules(checkpoint,base){
 if(checkpoint?.stagedModules!==undefined)return checkpoint.stagedModules;
 // Older checkpoints saved the initial module batch with the starter as its entry point.
 return !base&&checkpoint?.source===EMPTY_SOURCE&&Object.keys(checkpoint.modules??{}).length>0;
}
export function resumeCheckpoint(parent,{user,artefact,base,dataVersion}){
 if(!parent||parent.user!==user||parent.artefact!==artefact)throw new Fault(404,'Paused build unavailable');
 if(!(parent.status==='paused'||(parent.status==='interrupted'&&(parent.checkpoint?.nativeRequestComplete||parent.checkpoint?.buildPlan))||(['interrupted','cancelled'].includes(parent.status)&&(parent.checkpoint?.presentationDraft||parent.checkpoint?.presentationSources)))||!parent.checkpoint||parent.checkpoint.version!==1)throw new Fault(409,'This build has no resumable checkpoint');
 if(parent.resumedBy)throw new Fault(409,'This build has already been resumed');
 if(parent.base!==base)throw new Fault(409,'The Spark changed since this build paused. Start a new request to work from the latest version.');
 if(parent.checkpoint.dataVersion!==dataVersion)throw new Fault(409,'Data connectors or refresh settings changed since this build paused. Start a new request with the current settings.');
 const checkpoint=structuredClone(parent.checkpoint);
 if(checkpoint.buildPlan&&checkpoint.checkedPlanDraft)Object.assign(checkpoint,checkpoint.checkedPlanDraft,{stagedModules:false,repairDiagnostics:[]});
 if(parent.status==='cancelled')delete checkpoint.nativeRequestComplete;
 return checkpoint;
}
export function sourceBuildBudget({maxEdits=40,maxFailures=4}={}){
 let edits=0,failures=0;
 return {
  begin(){
   if(edits>=maxEdits)return false;
   edits++;return true;
  },
  checked(ok){failures=ok?0:failures+1;return failures>=maxFailures},
  get remainingRepairs(){return Math.max(0,maxFailures-failures)}
 };
}
export function publicTurn({checkpoint,...turn}){
 const legacyRetrySeconds=turn.status==='paused'&&checkpoint?.modelRequestPaused&&!checkpoint.modelRetryAt
  ? /^OpenRouter temporarily declined the next model call because of its in-flight credit limit\. Your work is saved\. Resume after (\d+) seconds\.$/.exec(turn.error??'')?.[1]
  : undefined;
 const modelRetryAt=checkpoint?.modelRetryAt??(legacyRetrySeconds?turn.started+turn.durationMs+Number(legacyRetrySeconds)*1000:undefined);
 const usage=turn.events?.findLast(event=>event.type==='turn-usage')?.usage;
 const buildPlan=checkpoint?.buildPlan??turn.events?.findLast(event=>event.type==='build-plan')?.plan;
 return {...turn,...(buildPlan?{buildPlan}:{}),...(usage?{usage}:{}),...(checkpoint?.nativeRequestComplete&&turn.status==='interrupted'?{checkedNativeReady:true}:{}),...(checkpoint?.sourceRepairPaused?{sourceRepairPaused:true}:{}),...(checkpoint?.modelRequestPaused?{modelRequestPaused:true,...(Number.isSafeInteger(modelRetryAt)?{modelRetryAt}:{})}:{}),...(checkpoint?.presentationDraft?{preparedPresentation:true}:{}),...(checkpoint?.presentationSources?{capturedPresentationResearch:true}:{}),...(checkpoint?.presentationDecision?{layoutDecision:checkpoint.presentationDecision}:{})}}

export function canAutoContinue(turn,code,{progress,decisionPending}){
 return code==='BUILD_TIMEOUT'&&turn.kind==='authoring'&&!turn.resumeOf&&turn.resumable&&
  !!turn.checkpoint&&progress&&!decisionPending;
}

const planText=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
export function makeWebBuildPlan({requirements,steps,scopeReason}={}){
 if(!planText(scopeReason,400))throw new Fault(400,'Explain why the request needs separate checked milestones or an explicit plan');
 if(!Array.isArray(requirements)||!requirements.length||requirements.length>24||requirements.some(r=>!planText(r,600))||
  !Array.isArray(steps)||steps.length<2||steps.length>8)throw new Fault(400,'Provide requirements and 2–8 ordered steps');
 const covered=new Set();
 const ordered=steps.map((step,index)=>{
  if(!planText(step?.title,140)||!planText(step.check,500)||!Array.isArray(step.requirements)||!step.requirements.length||
     step.requirements.some(id=>!Number.isSafeInteger(id)||id<1||id>requirements.length||covered.has(id))||
     new Set(step.requirements).size!==step.requirements.length)throw new Fault(400,'Each requirement must map to exactly one checked step');
  for(const id of step.requirements)covered.add(id);
  return {id:index+1,title:step.title,check:step.check,requirements:step.requirements,status:'queued'};
 });
 if(covered.size!==requirements.length)throw new Fault(400,'Account for every requirement before editing');
 return {scopeReason,requirements,steps:ordered,review:{status:'queued',repairs:0}};
}
export function advanceWebBuildPlan(plan,input,{checkedUpdate=false}={}){
 if(!plan)throw new Fault(409,'Save the build plan first');
 if(plan.review.status==='checked')throw new Fault(409,'The build plan already passed final review');
 if(!planText(input.evidence,1600))throw new Fault(400,'Describe the observed check result');
 const active=plan.steps.find(step=>step.status!=='checked');
 if(input.action==='check_step'){
  if(active?.id!==input.step||!checkedUpdate)throw new Fault(409,'Check the next step in order after a new source update passes');
  return {...plan,steps:plan.steps.map(step=>step.id===active.id?{...step,status:'checked',evidence:input.evidence}:step),
   review:{status:'queued',repairs:plan.review.repairs}};
 }
 if(input.action==='block')return {...plan,review:{...plan.review,status:'blocked',evidence:input.evidence}};
 if(active)throw new Fault(409,'Check every implementation step before final review');
 if(input.action==='verify'){
  if(!checkedUpdate)throw new Fault(409,'No checked candidate is ready for verification');
  if(!Array.isArray(input.requirements)||input.requirements.length!==plan.requirements.length||new Set(input.requirements).size!==plan.requirements.length||
     input.requirements.some(id=>!Number.isSafeInteger(id)||id<1||id>plan.requirements.length))
   throw new Fault(400,'Report verification against every requirement');
  return {...plan,review:{...plan.review,status:'checked',evidence:input.evidence}};
 }
 if(input.action==='repair'){
  if(!plan.steps.some(step=>step.id===input.step))throw new Fault(400,'Choose the first affected step');
  if(plan.review.repairs>=2)return {...plan,review:{...plan.review,status:'blocked',evidence:input.evidence}};
  return {...plan,steps:plan.steps.map(step=>step.id<input.step?step:{...step,status:'queued',evidence:undefined}),
   review:{status:'queued',repairs:plan.review.repairs+1,evidence:input.evidence}};
 }
 throw new Fault(400,'Unknown plan action');
}

export const WEB_PLAN_GUIDANCE=' Use shared light and dark theme tokens for text, surfaces and borders. Assess scope from the user’s intended outcome and the current Spark. Read the current source to see what is already possible. Default to one direct checked update when the requested outcome can be delivered together, even across files. Adding one chart from available data, changing how a metric is displayed, or making a consistent style correction are usually cohesive edits. Separate tool calls, implementation tasks, and final verification do not by themselves require a build plan. Create a plan only when the user requests one or the work benefits from separate checked milestones, such as acquiring new evidence before changing multiple views. Explain why in scopeReason. Then map the original requirements to ordered steps; finish with a separate verification that reuses earlier passing evidence and checks omissions and cross-step interactions. Use repair for a failed check and block for a specific unresolved question or gap. ';
