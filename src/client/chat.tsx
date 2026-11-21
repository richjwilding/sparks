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
type Progress={messages?:{id:string;order?:number;text:string;complete?:boolean}[];steps?:{id:string;order?:number;label:string;status:string;detail?:string}[];sequence?:number;statusText?:string;updatedAt?:number;blocked?:{code:string;message:string};truncated?:boolean;answerId?:string|null;detailOnly?:boolean};
export function ActivityPanel({progress,running=false,status,durationMs,phase,started,earlierAttempt=false}:{progress?:Progress|null;running?:boolean;status?:string;durationMs?:number;phase?:string;started?:number;earlierAttempt?:boolean}){
 const [open,setOpen]=useState(running),[elapsed,setElapsed]=useState(0);
 useEffect(()=>{setOpen(running)},[running]);
 useEffect(()=>{if(!running)return;const start=started??Date.now();const timer=setInterval(()=>setElapsed(Math.floor((Date.now()-start)/1000)),1000);return()=>clearInterval(timer)},[running,started]);
 const working=running&&!progress?.blocked,notes=(progress?.messages??[]).filter(m=>m.id!==progress?.answerId),steps=progress?.steps??[];
 const focus=[...steps].reverse().find(s=>s.status==='running')??steps.at(-1),groups=activitySequence(progress?.detailOnly?[]:notes,steps);
 const title=progress?.blocked?'Setup required':working?'Thinking…':status==='paused'?'Paused':status==='cancelled'?'Stopped':status==='interrupted'?'Interrupted activity':status==='failed'?earlierAttempt?'Earlier failed attempt':'Failed activity':'Activity';
 const age=progress?.updatedAt?Math.max(0,Math.floor(((started??Date.now())+elapsed*1000-progress.updatedAt)/1000)):null;
 const stepItem=(s:NonNullable<Progress['steps']>[number])=><li key={s.id}><span aria-hidden="true">{s.status==='running'?'◌':s.status==='error'?'!':s.status==='paused'?'Ⅱ':'✓'}</span><div><span>{s.label}</span>{s===focus&&s.detail&&<p className="activity-current-detail">{s.detail}</p>}</div><small>{s.status==='running'?'In progress':s.status==='error'?'Needs attention':s.status==='paused'?'Paused':'Done'}</small></li>;
 return <details className={'agent-activity'+(working?' is-running':'')} open={open} onToggle={e=>{if(e.target===e.currentTarget)setOpen(e.currentTarget.open)}}>
  <summary><span className={working?'pulse':'activity-check'} aria-hidden="true">{working?'':progress?.blocked?'!':['failed','interrupted'].includes(status??'')?'!':status==='paused'?'Ⅱ':status==='cancelled'?'■':'✓'}</span><strong>{title}</strong><span className="activity-duration">{durationMs?`${(durationMs/1000).toFixed(1)}s`:running&&elapsed?`${elapsed}s`:''}</span><span className="activity-chevron" aria-hidden="true">⌄</span></summary>
  {open&&<div className="activity-content activity-focused">
   {working&&<div className="activity-current-heading"><small>NOW</small><span className="activity-freshness">{age===null?'Starting…':age<2?'Updating live':`${age}s since last update`}</span></div>}
   <div className="activity-sequence" aria-label={working?'Current activity':'Recorded activity'}>
    {groups.map(group=><section className="activity-update" key={group.key}>
     {group.steps.length>0&&(group.note&&!group.steps.some(s=>s.status==='running')||!running?<details className="activity-step-group"><summary>{group.steps.length} {group.steps.length===1?'step':'steps'} · {group.steps.some(s=>s.status==='error')?'needs attention':group.steps.some(s=>s.status==='paused')?'paused':group.steps.some(s=>s.status==='running')?'stopped':'completed'}</summary><ol className="activity-steps activity-compact-steps">{group.steps.map(stepItem)}</ol></details>:<ol className="activity-steps activity-pending-steps">{group.steps.map(stepItem)}</ol>)}
     {group.note&&<div className="activity-current-narrative"><MarkdownMessage text={group.note.text.length>700?group.note.text.slice(0,700)+'…':group.note.text} foldContext/>{group.note.text.length>700&&<details className="activity-full-update"><summary>Read full update</summary><MarkdownMessage text={group.note.text} foldContext/></details>}</div>}
    </section>)}
   </div>
   {working&&<div className="activity-live-status" role="status"><span className="pulse" aria-hidden="true"/><span>{progress?.statusText??(phase?.startsWith('Validating')?'Checking the updated Spark':'Waiting for Pi’s first update…')}</span></div>}
   {!working&&!groups.length&&<p>No additional activity recorded.</p>}
   {progress?.detailOnly&&notes.length>0&&<details className="earlier-agent-notes"><summary>Earlier wording</summary>{notes.map(m=><div className="activity-note" key={m.id}><MarkdownMessage text={m.text} foldContext/></div>)}</details>}
   {progress?.truncated&&<p className="activity-trimmed">Earlier activity was trimmed to keep this view bounded.</p>}
  </div>}
 </details>;
}

export function TurnOutcome({turn,onResume,resumeDisabled=false}:{turn:any;onResume?:(id:string,reply?:string)=>void;resumeDisabled?:boolean}){
 const [reply,setReply]=useState('');const decision=turn.layoutDecision,canRecover=turn.status==='paused'||(turn.preparedPresentation||turn.capturedPresentationResearch)&&['interrupted','cancelled'].includes(turn.status);
 const progress=turn.progress??{},answer=turn.status==='succeeded'?progress.messages?.find((m:any)=>m.id===progress.answerId):null;
 const activity=answer?{...progress,messages:progress.messages.filter((m:any)=>m.id!==answer.id)}:progress;
 return <div className="turn-outcome"><ActivityPanel progress={activity} status={turn.status} durationMs={turn.durationMs}/>{canRecover&&<div className="build-paused"><p>{turn.resumedBy?'This build was continued below.':decision?decision.summary:turn.preparedPresentation?'Your prepared slides are saved. Continue to finish the layout; the active preview is unchanged.':turn.capturedPresentationResearch?'Your presentation research is saved. Continue building from the captured evidence.':turn.modelRequestPaused?'Build paused after reaching its model request limit. Resume to continue from the saved work.':turn.sourceRepairPaused?'Build paused. Your edits and any diagnostics are saved. Continue to finish the update.':'This build reached its time limit and paused. Your work is saved; the preview is unchanged.'}</p>{!turn.resumedBy&&onResume&&(decision?<div className="layout-decision" aria-label="Layout choices">{decision.options.map((option:string)=><button key={option} disabled={resumeDisabled} onClick={()=>onResume(turn.id,option)}>{option}</button>)}<label>Another direction<input maxLength={1000} value={reply} onChange={e=>setReply(e.target.value)} placeholder="Tell Pi how to continue"/></label><button disabled={resumeDisabled||!reply.trim()} onClick={()=>onResume(turn.id,reply.trim())}>Continue with my direction</button></div>:<button disabled={resumeDisabled} onClick={()=>onResume(turn.id)}>Resume build</button>)}</div>}{answer&&<div className="final-answer"><MarkdownMessage text={answer.text}/></div>}</div>;
}

export function SharedExperimentChat({example,renderVisual}:{example:any;renderVisual?:(visual:any)=>React.ReactNode}){
 const [open,setOpen]=useState(true);
 return <details className="shared-experiment-chat" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>Original Spark chat · shared example</summary><p className="shared-experiment-note">Read-only test conversation, shared with users who can access this Spark. New messages below are private to you.</p>{open&&example.messages.map((m:any)=><article className={'message '+m.role} key={m.id}><div className="message-role">{m.role==='user'?'EXAMPLE USER':'SPARKS'}<span>SHARED EXAMPLE</span></div>{m.role==='user'?<p>{m.text}</p>:<>{m.activity&&(m.activity.messages?.length>0||m.activity.steps?.length>0)&&<ActivityPanel progress={m.activity} status={m.outcome==='failed'?'failed':undefined} durationMs={m.durationMs}/>}<MarkdownMessage text={m.text} foldContext={!m.outcome||m.legacy}/></>}{m.visual&&renderVisual?.(m.visual)}</article>)}</details>;
}
