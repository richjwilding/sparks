import React,{memo,useEffect,useMemo,useState} from 'react';
import ReactMarkdown,{type Components} from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {activitySequence} from './activity-sequence.mjs';
import {markdownSections,type MarkdownSection} from './markdown-sections.mjs';
const components:Components={
 a:({href,children})=>href?<a href={href} target="_blank" rel="noopener noreferrer">{children}</a>:<span>{children}</span>,
 img:({alt})=><span className="chat-image-label">{alt??'Image'}</span>,
 table:({children})=><div className="chat-table-scroll"><table>{children}</table></div>
};
const plugins=[remarkGfm];
const Body=memo(function Body({text}:{text:string}){return <ReactMarkdown skipHtml remarkPlugins={plugins} components={components}>{text}</ReactMarkdown>});
function Section({section,depth=0}:{section:MarkdownSection;depth?:number}){
 const [open,setOpen]=useState(true);
 return <details className="markdown-section" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary><ReactMarkdown skipHtml components={{p:({children})=><span>{children}</span>,a:({children})=><span>{children}</span>,img:()=>null}}>{section.title??'Details'}</ReactMarkdown></summary>{open&&<div className="markdown-section-body"><Body text={section.body}/>{section.children.map((s,i)=><Section key={i+':'+s.title} section={s} depth={depth+1}/>)}</div>}</details>;
}
export const MarkdownMessage=memo(function MarkdownMessage({text,foldContext=false}:{text:string;foldContext?:boolean}){
 const root=useMemo(()=>markdownSections(text),[text]);const [introOpen,setIntroOpen]=useState(false);
 return <div className="chat-markdown">{foldContext&&root.children.length&&root.body.length>900?<details open={introOpen} onToggle={e=>setIntroOpen(e.currentTarget.open)} className="markdown-section"><summary>Context</summary>{introOpen&&<Body text={root.body}/>}</details>:<Body text={root.body}/>} {root.children.map((section,i)=><Section key={i+':'+section.title} section={section}/>)}</div>;
});
type Progress={messages?:{id:string;order?:number;text:string;complete?:boolean}[];steps?:{id:string;order?:number;label:string;status:string;detail?:string;verdict?:boolean}[];sequence?:number;statusText?:string;updatedAt?:number;blocked?:{code:string;message:string};truncated?:boolean;answerId?:string|null;detailOnly?:boolean};
function ActivityTimeline({notes,steps}:{notes:NonNullable<Progress['messages']>;steps:NonNullable<Progress['steps']>}){
 const [limit,setLimit]=useState(12);
 const rows=activitySequence(notes,steps).flatMap(group=>{
  const items=group.steps.map(step=><li key={'step:'+step.id+':'+step.order} data-status={step.status}>
   <div><span>{step.verdict===true&&step.status==='done'?'Build check passed':step.label}</span>{step.detail&&<p className="activity-current-detail">{step.detail}</p>}</div>
   <small>{step.status==='error'?'Failed':step.status==='paused'?'Paused':step.status==='running'?'In progress':''}</small>
  </li>);
  if(group.note)items.push(<li key={group.key} className="activity-timeline-note"><MarkdownMessage text={group.note.text}/></li>);
  return items;
 });
 return <>{rows.length>limit&&<button type="button" className="activity-show-earlier" onClick={()=>setLimit(n=>n+12)}>Show earlier activity ({rows.length-limit})</button>}
  {!!rows.length&&<ol className="chat-step-trail" aria-label="Activity timeline">{rows.slice(-limit)}</ol>}</>;
}
type TurnUsage={input:number;output:number;cacheRead:number;cacheWrite:number;estimatedCostUsd?:number};
export function ActivityPanel({progress,running=false,status,durationMs,phase,started,usage,earlierAttempt=false}:{progress?:Progress|null;running?:boolean;status?:string;durationMs?:number;phase?:string;started?:number;usage?:TurnUsage;earlierAttempt?:boolean}){
 const [open,setOpen]=useState(running),[now,setNow]=useState(Date.now);
 useEffect(()=>{setOpen(running)},[running]);
 useEffect(()=>{if(!running)return;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[running,started]);
 const working=running&&!progress?.blocked,notes=(progress?.messages??[]).filter(m=>m.id!==progress?.answerId),steps=progress?.steps??[];
 // A public text delta can still be followed by another tool call.
 const liveReply=working&&progress?.answerId?progress.messages?.find(m=>m.id===progress.answerId):undefined;
 const timelineNotes=progress?.detailOnly?[]:notes;
 const title=progress?.blocked?'Setup required':working?'Activity · running':status==='paused'?'Paused':status==='cancelled'?'Stopped':status==='interrupted'?'Interrupted activity':status==='failed'?earlierAttempt?'Earlier failed attempt':'Failed activity':'Activity';
 const seconds=running&&started!==undefined?Math.max(0,(now-started)/1000):durationMs===undefined?null:durationMs/1000;
 const rounded=seconds===null?0:Math.round(seconds);
 const duration=seconds===null?'':seconds>=60?`${Math.floor(rounded/60)}m ${rounded%60}s`:running?`${Math.floor(seconds)}s`:`${seconds.toFixed(1)}s`;
 const totalTokens=usage?usage.input+usage.output+usage.cacheRead+usage.cacheWrite:0;
 const cost=usage?.estimatedCostUsd;
 const usageLabel=usage?`${totalTokens.toLocaleString()} tokens${cost===undefined?' · cost unavailable':cost<0.01?' · est. < $0.01':` · est. $${cost.toFixed(2)}`}`:'';
 const age=progress?.updatedAt?Math.max(0,Math.floor((now-progress.updatedAt)/1000)):null;
 return <><div className="chat-activity-trace">
 <details className={'agent-activity'+(working?' is-running':'')} open={open} onToggle={e=>{if(e.target===e.currentTarget)setOpen(e.currentTarget.open)}}>
  <summary><span className={working?'pulse':'activity-check'} aria-hidden="true">{working?'':progress?.blocked?'!':['failed','interrupted'].includes(status??'')?'!':status==='paused'?'Ⅱ':status==='cancelled'?'■':'✓'}</span><strong>{title}</strong><span className="activity-duration">{[duration,usageLabel].filter(Boolean).join(' · ')}</span><span className="activity-chevron" aria-hidden="true">⌄</span></summary>
  {open&&<div className="activity-content activity-focused">
   {(usage||working)&&<div className="activity-summary-meta">
    {usage&&<small className="activity-token-detail">{(usage.input+usage.cacheRead+usage.cacheWrite).toLocaleString()} input · {usage.output.toLocaleString()} output{usage.cacheRead>0?` · ${usage.cacheRead.toLocaleString()} cached`:''}</small>}
    {working&&<span className="activity-freshness">{age===null?'Starting…':age<2?'Updating live':`${age}s since last update`}</span>}
   </div>}
   <ActivityTimeline notes={timelineNotes} steps={steps}/>
   {working&&<div className="activity-live-status" role="status"><span className="pulse" aria-hidden="true"/><span>{progress?.statusText??(phase?.startsWith('Validating')?'Checking the updated Spark':'Waiting for Pi’s first update…')}</span></div>}
   {!working&&!timelineNotes.length&&!steps.length&&<p>No additional activity recorded.</p>}
   {progress?.detailOnly&&notes.length>0&&<details className="earlier-agent-notes"><summary>Earlier wording</summary>{notes.map(m=><MarkdownMessage key={m.id+':'+m.order} text={m.text}/>)}</details>}
   {progress?.truncated&&<p className="activity-trimmed">Earlier activity was trimmed to keep this view bounded.</p>}
  </div>}
 </details></div>{liveReply&&<div className="final-answer"><MarkdownMessage text={liveReply.text}/></div>}</>;
}

type BuildPlan={requirements:string[];steps:{id:number;title:string;check:string;requirements:number[];status:string;evidence?:string}[];review:{status:string;evidence?:string}};
export function WebBuildPlan({plan,running=false}:{plan?:BuildPlan;running?:boolean}){
 if(!plan)return null;
 const next=plan.steps.find(step=>step.status!=='checked');
 const checked=plan.steps.filter(step=>step.status==='checked').length+(plan.review.status==='checked'?1:0);
 const stepStatus=(step:BuildPlan['steps'][number])=>step.status==='checked'?'Checked':step===next&&running?'In progress':step===next&&plan.review.status==='blocked'?'Blocked':'Queued';
 const reviewStatus=plan.review.status==='checked'?'Checked':plan.review.status==='blocked'?'Blocked':!next&&running?'In progress':'Queued';
 return <details className="web-build-plan" open={running||plan.review.status==='blocked'}>
  <summary><span>Build plan</span><small>· {checked} of {plan.steps.length+1} checked</small></summary>
  <ol>{plan.steps.map(step=><li key={step.id}>
   <details><summary><span>{step.title}</span><small className="plan-status" data-status={stepStatus(step)}>{stepStatus(step)}</small></summary>
   <div className="plan-step-detail"><ul>{step.requirements.map(id=><li key={id}>{plan.requirements[id-1]}</li>)}</ul>
   <p>{step.check}</p>{step.evidence&&<p>{step.evidence}</p>}</div></details>
  </li>)}
  <li><details><summary><span>Verify against your request</span><small className="plan-status" data-status={reviewStatus}>{reviewStatus}</small></summary>
   {plan.review.evidence&&<p className="plan-step-detail">{plan.review.evidence}</p>}</details></li></ol>
 </details>;
}

export function TurnOutcome({turn,onResume,resumeDisabled=false}:{turn:any;onResume?:(id:string,reply?:string)=>void;resumeDisabled?:boolean}){
 const [reply,setReply]=useState('');const decision=turn.layoutDecision,canRecover=turn.checkedNativeReady||turn.buildPlan&&turn.status==='interrupted'||turn.status==='paused'||(turn.preparedPresentation||turn.capturedPresentationResearch)&&['interrupted','cancelled'].includes(turn.status);
 const [now,setNow]=useState(()=>Date.now());
 const retryAt=turn.resumedBy?undefined:turn.modelRetryAt;
 const retrySeconds=retryAt?Math.max(0,Math.ceil((retryAt-now)/1000)):0;
 useEffect(()=>{
  if(!retryAt)return;
  const current=Date.now();
  setNow(current);
  if(current>=retryAt)return;
  const timer=window.setInterval(()=>{const current=Date.now();setNow(current);if(current>=retryAt)window.clearInterval(timer)},1000);
  return ()=>window.clearInterval(timer);
 },[retryAt]);
 const progress=turn.progress??{},answer=turn.status==='succeeded'?progress.messages?.find((m:any)=>m.id===progress.answerId):null;
 const activity=answer?{...progress,messages:progress.messages.filter((m:any)=>m.id!==answer.id)}:progress;
 return <div className="turn-outcome"><WebBuildPlan plan={turn.buildPlan}/>{turn.automaticContinuation&&turn.status==='running'&&<p role="status">Continuing from saved work</p>}<ActivityPanel progress={activity} status={turn.status} durationMs={turn.durationMs} usage={turn.usage}/>{canRecover&&<div className="build-paused"><p>{turn.resumedBy?'This build was continued below.':turn.checkedNativeReady?'Your checked files are saved. Resume to apply them.':decision?decision.summary:(turn.buildPlan||turn.automaticContinuation||turn.modelRequestPaused)&&turn.error?turn.error:turn.preparedPresentation?'Your prepared slides are saved. Continue to finish the layout; the active preview is unchanged.':turn.capturedPresentationResearch?'Your presentation research is saved. Continue building from the captured evidence.':turn.modelRequestPaused?'Build paused after reaching its model request limit. Resume to continue from the saved work.':turn.sourceRepairPaused?'Build paused. Your edits and any diagnostics are saved. Continue to finish the update.':'This build reached its time limit and paused. Your work is saved; the preview is unchanged.'}</p>{!turn.resumedBy&&onResume&&(decision?<div className="layout-decision" aria-label="Layout choices">{decision.options.map((option:string)=><button key={option} disabled={resumeDisabled} onClick={()=>onResume(turn.id,option)}>{option}</button>)}<label>Another direction<input maxLength={1000} value={reply} onChange={e=>setReply(e.target.value)} placeholder="Tell Pi how to continue"/></label><button disabled={resumeDisabled||!reply.trim()} onClick={()=>onResume(turn.id,reply.trim())}>Continue with my direction</button></div>:turn.buildPlan?.review.status==='blocked'?<form onSubmit={e=>{e.preventDefault();if(reply.trim())onResume(turn.id,reply.trim())}}><label>Your clarification<input maxLength={1000} value={reply} onChange={e=>setReply(e.target.value)}/></label><button disabled={resumeDisabled||!reply.trim()}>Continue build</button></form>:<button disabled={resumeDisabled||retrySeconds>0} onClick={()=>onResume(turn.id)}>{retrySeconds>0?`Resume in ${retrySeconds}s`:'Resume build'}</button>)}</div>}{answer&&<div className="final-answer"><MarkdownMessage text={answer.text}/></div>}</div>;
}

export function SharedExperimentChat({example,renderVisual}:{example:any;renderVisual?:(visual:any)=>React.ReactNode}){
 const [open,setOpen]=useState(true);
 return <details className="shared-experiment-chat" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>Original Spark chat · shared example</summary><p className="shared-experiment-note">Read-only test conversation, shared with users who can access this Spark. New messages below are private to you.</p>{open&&example.messages.map((m:any)=><article className={'message '+m.role} key={m.id}><div className="message-role">{m.role==='user'?'EXAMPLE USER':'SPARKS'}<span>SHARED EXAMPLE</span></div>{m.role==='user'?<p>{m.text}</p>:<>{m.activity&&(m.activity.messages?.length>0||m.activity.steps?.length>0)&&<ActivityPanel progress={m.activity} status={m.outcome==='failed'?'failed':undefined} durationMs={m.durationMs}/>}<MarkdownMessage text={m.text} foldContext={!m.outcome||m.legacy}/></>}{m.visual&&renderVisual?.(m.visual)}</article>)}</details>;
}
