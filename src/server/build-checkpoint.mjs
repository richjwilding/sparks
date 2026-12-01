import {Fault} from './data.mjs';
import {EMPTY_SOURCE} from './seeds.mjs';

export function hasStagedWebModules(checkpoint,base){
 if(checkpoint?.stagedModules!==undefined)return checkpoint.stagedModules;
 // Older checkpoints saved the initial module batch with the starter as its entry point.
 return !base&&checkpoint?.source===EMPTY_SOURCE&&Object.keys(checkpoint.modules??{}).length>0;
}
export function resumeCheckpoint(parent,{user,artefact,base,dataVersion}){
 if(!parent||parent.user!==user||parent.artefact!==artefact)throw new Fault(404,'Paused build unavailable');
 if(!(parent.status==='paused'||(parent.status==='interrupted'&&parent.checkpoint?.nativeRequestComplete)||(['interrupted','cancelled'].includes(parent.status)&&(parent.checkpoint?.presentationDraft||parent.checkpoint?.presentationSources)))||!parent.checkpoint||parent.checkpoint.version!==1)throw new Fault(409,'This build has no resumable checkpoint');
 if(parent.resumedBy)throw new Fault(409,'This build has already been resumed');
 if(parent.base!==base)throw new Fault(409,'The Spark changed since this build paused. Start a new request to work from the latest version.');
 if(parent.checkpoint.dataVersion!==dataVersion)throw new Fault(409,'Data connectors or refresh settings changed since this build paused. Start a new request with the current settings.');
 const checkpoint=structuredClone(parent.checkpoint);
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
 return {...turn,...(usage?{usage}:{}),...(checkpoint?.nativeRequestComplete&&turn.status==='interrupted'?{checkedNativeReady:true}:{}),...(checkpoint?.sourceRepairPaused?{sourceRepairPaused:true}:{}),...(checkpoint?.modelRequestPaused?{modelRequestPaused:true,...(Number.isSafeInteger(modelRetryAt)?{modelRetryAt}:{})}:{}),...(checkpoint?.presentationDraft?{preparedPresentation:true}:{}),...(checkpoint?.presentationSources?{capturedPresentationResearch:true}:{}),...(checkpoint?.presentationDecision?{layoutDecision:checkpoint.presentationDecision}:{})}}

export function canAutoContinue(turn,code,{progress,decisionPending}){
 return code==='BUILD_TIMEOUT'&&turn.kind==='authoring'&&!turn.resumeOf&&turn.resumable&&
  !!turn.checkpoint&&progress&&!decisionPending;
}
