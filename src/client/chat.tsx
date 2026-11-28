import React,{memo,useEffect,useMemo,useState} from 'react';
import ReactMarkdown,{type Components} from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {activityBatches} from './activity-sequence.mjs';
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
type ActivityGroup=ReturnType<typeof activityBatches<NonNullable<Progress['steps']>[number],NonNullable<Progress['messages']>[number]>>[number];
function ActivityUpdate({group,latest=false}:{group:ActivityGroup;latest?:boolean}){
 const {note,steps}=group;
 const problems=steps.filter(s=>s.status==='error').length;
 const status=problems?problems+' failed':steps.some(s=>s.status==='running')?'In progress':steps.some(s=>s.status==='paused')?'Paused':'';
 const labels=[...new Set(steps.map(step=>step.label))];
 const heading=note?.text.trim().split('\n').find(Boolean)?.replace(/^[#>*\s-]+/,'').replace(/\*\*/g,'')||labels.join(' · ')||'Update';
 const stepList=steps.length>0&&<ol className="activity-steps">{steps.map(step=><li key={step.id+':'+step.order}><div>{step.label}{step.detail&&<p className="activity-current-detail">{step.detail}</p>}</div><small>{step.status==='running'?'In progress':step.status==='error'?'Failed':step.status==='paused'?'Paused':'Done'}</small></li>)}</ol>;
 return <details className="activity-update-fold" key={latest?'latest':'history'} open={latest||undefined}>
  <summary><span className="activity-update-label" title={heading}>{latest&&note?'Latest update':heading}</span>{steps.length>0&&<small>{steps.length} {steps.length===1?'step':'steps'}</small>}{status&&<small className={problems?'activity-problem':''}>{status}</small>}</summary>
  {note?.text&&<div className="activity-current-narrative">{note.text.length>420?<><MarkdownMessage text={note.text.slice(0,420)+'…'}/><details><summary>Full update</summary><MarkdownMessage text={note.text}/></details></>:<MarkdownMessage text={note.text}/>}</div>}
  {stepList&&(note||latest?<details className="activity-step-group"><summary>Step details</summary>{stepList}</details>:stepList)}
 </details>;
}
function ActivityHistory({groups}:{groups:ActivityGroup[]}){
 const [index,setIndex]=useState<number|null>(null);
 const failures=groups.reduce((sum,group)=>sum+group.steps.filter(step=>step.status==='error').length,0);
 const last=Math.ceil(groups.length/5)-1,page=Math.min(index??last,last);
 return <details className="activity-history"><summary>Earlier activity · {groups.length} {groups.length===1?'update':'updates'}{failures>0&&' · '+failures+' failed '+(failures===1?'step':'steps')}</summary>
 {groups.slice(page*5,page*5+5).map(group=><ActivityUpdate key={group.key} group={group}/>)}
 {last>0&&<nav aria-label="Activity history pages"><button type="button" disabled={page===0} onClick={()=>setIndex(page-1)}>Older</button><span>Page {page+1} of {last+1}</span><button type="button" disabled={page===last} onClick={()=>setIndex(page+1===last?null:page+1)}>Newer</button></nav>}
 </details>;
}
export function ActivityPanel({progress,running=false,status,durationMs,phase,started,earlierAttempt=false}:{progress?:Progress|null;running?:boolean;status?:string;durationMs?:number;phase?:string;started?:number;earlierAttempt?:boolean}){
 const [open,setOpen]=useState(running),[now,setNow]=useState(Date.now);
 useEffect(()=>{setOpen(running)},[running]);
 useEffect(()=>{if(!running)return;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[running,started]);
 const working=running&&!progress?.blocked,notes=(progress?.messages??[]).filter(m=>m.id!==progress?.answerId),steps=progress?.steps??[];
 const groups=activityBatches(progress?.detailOnly?[]:notes,steps),latest=groups.at(-1);
 const title=progress?.blocked?'Setup required':working?'Thinking…':status==='paused'?'Paused':status==='cancelled'?'Stopped':status==='interrupted'?'Interrupted activity':status==='failed'?earlierAttempt?'Earlier failed attempt':'Failed activity':'Activity';
 const seconds=running&&started!==undefined?Math.max(0,(now-started)/1000):durationMs===undefined?null:durationMs/1000;
 const rounded=seconds===null?0:Math.round(seconds);
 const duration=seconds===null?'':seconds>=60?`${Math.floor(rounded/60)}m ${rounded%60}s`:running?`${Math.floor(seconds)}s`:`${seconds.toFixed(1)}s`;
 const age=progress?.updatedAt?Math.max(0,Math.floor((now-progress.updatedAt)/1000)):null;
 const recentSteps=steps.slice(-3);
 return <div className="chat-activity-trace">
  {!!recentSteps.length&&<ol className="chat-step-trail" aria-label="Recent steps">{recentSteps.map(step=><li key={step.id+':'+step.order} data-status={step.status}>
   <span>{step.verdict===true&&step.status==='done'?'Build check passed':step.label}</span>
   <small>{step.status==='error'?'Failed':step.status==='paused'?'Paused':step.status==='running'?'In progress':''}</small>
  </li>)}</ol>}
 <details className={'agent-activity'+(working?' is-running':'')} open={open} onToggle={e=>{if(e.target===e.currentTarget)setOpen(e.currentTarget.open)}}>
  <summary><span className={working?'pulse':'activity-check'} aria-hidden="true">{working?'':progress?.blocked?'!':['failed','interrupted'].includes(status??'')?'!':status==='paused'?'Ⅱ':status==='cancelled'?'■':'✓'}</span><strong>{title}</strong><span className="activity-duration">{duration}</span><span className="activity-chevron" aria-hidden="true">⌄</span></summary>
  {open&&<div className="activity-content activity-focused">
   {working&&<div className="activity-current-heading"><small>NOW</small><span className="activity-freshness">{age===null?'Starting…':age<2?'Updating live':`${age}s since last update`}</span></div>}
   <div className="activity-sequence" aria-label={working?'Current activity':'Recorded activity'}>
    {groups.length>1&&<ActivityHistory groups={groups.slice(0,-1)}/>}
    {latest&&<ActivityUpdate key={latest.key} group={latest} latest/>}
   </div>
   {working&&<div className="activity-live-status" role="status"><span className="pulse" aria-hidden="true"/><span>{progress?.statusText??(phase?.startsWith('Validating')?'Checking the updated Spark':'Waiting for Pi’s first update…')}</span></div>}
   {!working&&!groups.length&&<p>No additional activity recorded.</p>}
   {progress?.detailOnly&&notes.length>0&&<details className="earlier-agent-notes"><summary>Earlier wording</summary>{notes.map(m=><ActivityUpdate key={m.id+':'+m.order} group={{key:m.id,steps:[],note:m}}/>)}</details>}
   {progress?.truncated&&<p className="activity-trimmed">Earlier activity was trimmed to keep this view bounded.</p>}
  </div>}
 </details></div>;
}

export function TurnOutcome({turn,onResume,resumeDisabled=false}:{turn:any;onResume?:(id:string,reply?:string)=>void;resumeDisabled?:boolean}){
 const [reply,setReply]=useState('');const decision=turn.layoutDecision,canRecover=turn.status==='paused'||(turn.preparedPresentation||turn.capturedPresentationResearch)&&['interrupted','cancelled'].includes(turn.status);
 const progress=turn.progress??{},answer=turn.status==='succeeded'?progress.messages?.find((m:any)=>m.id===progress.answerId):null;
 const activity=answer?{...progress,messages:progress.messages.filter((m:any)=>m.id!==answer.id)}:progress;
 return <div className="turn-outcome">{turn.automaticContinuation&&turn.status==='running'&&<p role="status">Continuing from saved work</p>}<ActivityPanel progress={activity} status={turn.status} durationMs={turn.durationMs}/>{canRecover&&<div className="build-paused"><p>{turn.resumedBy?'This build was continued below.':decision?decision.summary:turn.automaticContinuation&&turn.error?turn.error:turn.preparedPresentation?'Your prepared slides are saved. Continue to finish the layout; the active preview is unchanged.':turn.capturedPresentationResearch?'Your presentation research is saved. Continue building from the captured evidence.':turn.modelRequestPaused?'Build paused after reaching its model request limit. Resume to continue from the saved work.':turn.sourceRepairPaused?'Build paused. Your edits and any diagnostics are saved. Continue to finish the update.':'This build reached its time limit and paused. Your work is saved; the preview is unchanged.'}</p>{!turn.resumedBy&&onResume&&(decision?<div className="layout-decision" aria-label="Layout choices">{decision.options.map((option:string)=><button key={option} disabled={resumeDisabled} onClick={()=>onResume(turn.id,option)}>{option}</button>)}<label>Another direction<input maxLength={1000} value={reply} onChange={e=>setReply(e.target.value)} placeholder="Tell Pi how to continue"/></label><button disabled={resumeDisabled||!reply.trim()} onClick={()=>onResume(turn.id,reply.trim())}>Continue with my direction</button></div>:<button disabled={resumeDisabled} onClick={()=>onResume(turn.id)}>Resume build</button>)}</div>}{answer&&<div className="final-answer"><MarkdownMessage text={answer.text}/></div>}</div>;
}

export function SharedExperimentChat({example,renderVisual}:{example:any;renderVisual?:(visual:any)=>React.ReactNode}){
 const [open,setOpen]=useState(true);
 return <details className="shared-experiment-chat" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>Original Spark chat · shared example</summary><p className="shared-experiment-note">Read-only test conversation, shared with users who can access this Spark. New messages below are private to you.</p>{open&&example.messages.map((m:any)=><article className={'message '+m.role} key={m.id}><div className="message-role">{m.role==='user'?'EXAMPLE USER':'SPARKS'}<span>SHARED EXAMPLE</span></div>{m.role==='user'?<p>{m.text}</p>:<>{m.activity&&(m.activity.messages?.length>0||m.activity.steps?.length>0)&&<ActivityPanel progress={m.activity} status={m.outcome==='failed'?'failed':undefined} durationMs={m.durationMs}/>}<MarkdownMessage text={m.text} foldContext={!m.outcome||m.legacy}/></>}{m.visual&&renderVisual?.(m.visual)}</article>)}</details>;
}
