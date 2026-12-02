import {SparkChart,chartSeriesColors} from '../charts/spark-chart';
import {confirmAction,DialogHeader} from './studio-controls';
import React,{useEffect,useId,useRef,useState} from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import {createPortal} from 'react-dom';
import {MessageCircle,SquarePen,Check,X,Trash2,ChevronDown,Plus} from 'lucide-react';
import {DatabaseDialog} from './inspection';
import {MarkdownMessage} from './chat';

type Chat={id:string;title:string;type:'edit'|'discuss'};
type Api=(path:string,body?:any)=>Promise<any>;
export function ChatPicker({threads,current,artefact,published=false,canEdit=false,editOnly=false,toolbar=false,canShareOriginal=false,onSelect,api}:{threads:Chat[];current:string;artefact:string;published?:boolean;canEdit?:boolean;editOnly?:boolean;toolbar?:boolean;canShareOriginal?:boolean;onSelect:(id:string,deletedCurrent?:boolean)=>void;api:Api}){
 const [creating,setCreating]=useState(false),[type,setType]=useState<Chat['type']>('discuss'),[title,setTitle]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [sharingOriginal,setSharingOriginal]=useState(false);
 const [trash,setTrash]=useState<(Chat&{deletedAt:string})[]|null>(null);
 const trashDialog=useRef<HTMLDialogElement>(null);
 const currentThread=threads.find(t=>t.id===current);
 useEffect(()=>{if(trash!==null&&!trashDialog.current?.open)trashDialog.current?.showModal()},[trash]);
 async function openTrash(){
  setError('');setTrash([]);setBusy(true);
  try{const data=await api('/api/chats/trash?'+new URLSearchParams({artefact,published:String(published)}));setTrash(data.chats)}
  catch(e){setError(String(e))}finally{setBusy(false)}
 }
 async function changeChat(chat:Chat,action:'trash'|'restore'|'purge'){
  if(action==='trash'&&!await confirmAction({title:'Move “'+chat.title+'” to trash?',message:'You can restore this conversation from Chat trash. Its unsent message will be discarded.',action:'Move to trash'}))return;
  if(action==='purge'&&!await confirmAction({title:'Delete “'+chat.title+'” permanently?',message:'The private conversation and calculation history will be erased.',action:'Delete permanently'}))return;
  setBusy(true);setError('');
  try{
   await api('/api/chats/trash',{artefact,id:chat.id,action,published,confirmed:action!=='restore'});
   if(action==='trash')onSelect('original',true);
   if(action==='restore'){setTrash(null);onSelect(chat.id)}
   if(action==='purge')setTrash(items=>items?.filter(t=>t.id!==chat.id)??[]);
  }catch(e){setError(String(e))}finally{setBusy(false)}
 }
 const dialog=useRef<HTMLDialogElement>(null);
 const mode=editOnly?'edit':type;
 const modeTitle=mode==='edit'?'Editing chat':'Discussion';
 let number=1;
 while(threads.some(t=>t.title===modeTitle+' '+number))number++;
 const defaultTitle=modeTitle+' '+number;
 useEffect(()=>{if(creating)dialog.current?.showModal()},[creating]);
 async function create(e:React.FormEvent){
  e.preventDefault();if(busy)return;setBusy(true);setError('');
  try{const thread=await api(editOnly?'/api/published/edit-chat':'/api/chats',{artefact,type:mode,title:title.trim()||defaultTitle,published});setCreating(false);onSelect(thread.id)}
  catch(e){setError(String(e))}finally{setBusy(false)}
 }
 return <div className={toolbar?'spark-new-chat-action':'spark-chat-picker'}><Menu.Root>
  <Menu.Trigger asChild><button className="new-chat-trigger conversation-trigger" aria-label={editOnly?'Editing conversations':'Conversations'}><MessageCircle size={15}/><span>{toolbar?'Chats':currentThread?.title||'Chats'}</span><ChevronDown size={13}/></button></Menu.Trigger>
  <Menu.Portal><Menu.Content aria-label="Conversations" className="studio-command-menu conversation-menu" sideOffset={5} align="start">
   <Menu.Label>Conversations</Menu.Label>
   <div className="conversation-options">{threads.map(t=><Menu.Item key={t.id} textValue={t.title} onSelect={()=>onSelect(t.id)}>
    {t.type==='edit'?<SquarePen size={15}/>:<MessageCircle size={15}/>}<span>{t.title}</span>{t.id===current&&<Check size={14} aria-label="Current conversation"/>}
   </Menu.Item>)}</div>
   {canShareOriginal&&!published&&<Menu.Item onSelect={()=>setSharingOriginal(true)}>Share Original chat</Menu.Item>}
   <Menu.Separator/><Menu.Item onSelect={()=>{setTitle('');setError('');setType('discuss');setCreating(true)}}><Plus size={15}/>{editOnly?'New editing chat':'New chat'}</Menu.Item>
   {!editOnly&&<>{currentThread&&current!=='original'&&<Menu.Item disabled={busy} onSelect={()=>void changeChat(currentThread,'trash')}><Trash2 size={15}/>Move current chat to trash</Menu.Item>}
   <Menu.Item disabled={busy} onSelect={()=>void openTrash()}><Trash2 size={15}/>Chat trash</Menu.Item></>}
  </Menu.Content></Menu.Portal></Menu.Root>
 {sharingOriginal&&<OriginalChatSharingDialog artefact={artefact} api={api} close={()=>setSharingOriginal(false)}/>}
 {error&&!creating&&trash===null&&<small role="alert">{error}</small>}
 {trash!==null&&createPortal(<dialog ref={trashDialog} aria-label="Chat trash" className="new-chat-dialog" onCancel={()=>setTrash(null)}>
  <DialogHeader title="Chat trash" label="Close chat trash" close={()=>setTrash(null)}/>
  {error&&<p role="alert">{error}</p>}
  {busy&&!trash.length?<p>Loading…</p>:!trash.length&&!error?<p>No deleted chats for this Spark.</p>:null}
  {trash.map(t=><div className="chat-trash-item" key={t.id}><div><strong>{t.title}</strong><small>{t.type==='edit'?'Editing chat':'Discussion'} · Deleted {new Date(t.deletedAt).toLocaleDateString()}</small></div>
   <button disabled={busy} onClick={()=>void changeChat(t,'restore')}>Restore</button><button disabled={busy} onClick={()=>void changeChat(t,'purge')}>Delete permanently</button></div>)}
 </dialog>,document.body)}
 {creating&&createPortal(<dialog ref={dialog} className="new-chat-dialog" aria-label="New chat" onCancel={e=>{if(busy)e.preventDefault();else setCreating(false)}}>
 <form onSubmit={create}><DialogHeader title={editOnly?'New editing chat':'New chat'} label="Close new chat" disabled={busy} close={()=>setCreating(false)}/>
 {canEdit&&<fieldset><legend>Chat type</legend>{(['discuss','edit'] as const).map(value=><label key={value} className="chat-mode-option">
  <input type="radio" name="chat-mode" value={value} checked={type===value} onChange={()=>setType(value)}/>
  {value==='discuss'?<MessageCircle size={18}/>:<SquarePen size={18}/>}<span><strong>{value==='discuss'?'Ask':'Edit'}</strong><small>{value==='discuss'?'Ask questions about the data and how the Spark works.':'Make changes to this Spark with PI.'}</small></span>
  {type===value&&<Check size={15}/>}</label>)}</fieldset>}
 <label className="chat-name-label">Chat name <small>(optional)</small><input aria-label="Chat name" placeholder={defaultTitle} maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label>
 {error&&<p role="alert">{error}</p>}<footer><button type="button" disabled={busy} onClick={()=>setCreating(false)}>Cancel</button><button type="submit" disabled={busy}>{busy?'Creating…':'Create chat'}</button></footer></form></dialog>,document.body)}</div>
}
export type CalculationDisplay='bar'|'pie'|'table'|'meter';
export type Calculation={
 presentation?:CalculationDisplay;
 recipe:{intent:string;source:string;inputs:{name:string;query:{name:string}}[];columns:{key:string;title?:string;type?:string}[]};
 rows:Record<string,string|number|boolean|null>[];inputCount:number;
};
function columnName(column:Calculation['recipe']['columns'][number]){
 return (column.title??column.key.replaceAll('_',' ')).slice(0,32);
}
export function calculationTitle(calculation:Calculation){
 const [category,metric]=calculation.recipe.columns;
 const title=calculation.recipe.columns.length===2&&metric.type==='number'&&category.type!=='number'
  ? columnName(metric)+' by '+columnName(category).toLowerCase()
  : 'Calculation results';
 return title[0].toUpperCase()+title.slice(1);
}
const inlineChartTheme={foreground:'var(--studio-muted)',background:'transparent',grid:'var(--studio-line)'};
export function calculationDisplays(calculation:Calculation):CalculationDisplay[]{
 const [label,value]=calculation.recipe.columns;
 const rows=calculation.rows;
 if(calculation.recipe.columns.length!==2||value.type!=='number'||label.type==='number'||!rows.length||rows.length>10
  ||new Set(rows.map(row=>row[label.key])).size!==rows.length
  ||!rows.every(row=>typeof row[label.key]==='string'&&typeof row[value.key]==='number'&&Number.isFinite(row[value.key])))return ['table'];
 const formats:CalculationDisplay[]=['table','bar'];
 if(rows.every(row=>Number(row[value.key])>=0)){
  formats.push('meter');
  if(rows.length>=2&&rows.some(row=>Number(row[value.key])>0))formats.push('pie');
 }
 return formats;
}
export function preferredCalculationDisplay(calculation:Calculation):CalculationDisplay{
 const preferred=calculation.presentation??(calculation.rows.length>=2?'bar':'table');
 return calculationDisplays(calculation).includes(preferred)?preferred:'table';
}
export function InlineCalculation({calculation,rows=calculation.rows,showTitle=true,display,chartHeight=210,seriesColor='#2c9b70'}:{calculation:Calculation;rows?:Calculation['rows'];showTitle?:boolean;display?:CalculationDisplay;chartHeight?:number;seriesColor?:string}){
 const columns=calculation.recipe.columns;
 const [label,value]=columns;
 const formats=calculationDisplays(calculation);
 const preferred=display??preferredCalculationDisplay(calculation);
 const format=formats.includes(preferred)&&!(preferred==='pie'&&rows.length!==calculation.rows.length)?preferred:'table';
 const formatNumber=(value:unknown)=>Number(value).toLocaleString('en-GB');
 if(!rows.length)return <p>No matching rows.</p>;
 const pie=format==='pie';
 const meter=format==='meter';
 const chart=format==='bar'||pie;
 return <div className="inline-calculation">
  {chart?<><SparkChart label={calculationTitle(calculation)} type={pie?'pie':'bar'} data={rows} category={label.key}
   series={[{key:value.key,name:columnName(value),color:seriesColor}]} theme={inlineChartTheme}
   height={chartHeight} showLegend={false} showTitle={showTitle} showSource={false}/>
   {pie&&<ul className="calculation-pie-legend" aria-label="Pie chart values">{rows.map((row,index)=><li key={String(row[label.key])}>
    <i aria-hidden="true" style={{backgroundColor:chartSeriesColors[index%chartSeriesColors.length]}}/>{String(row[label.key])} · {formatNumber(row[value.key])}
   </li>)}</ul>}</>:
   meter?<ul className="calculation-meters" aria-label={calculationTitle(calculation)}>{rows.map(row=><li key={String(row[label.key])}><span>{String(row[label.key])}</span>
    <meter aria-label={String(row[label.key])} max={Math.max(1,...calculation.rows.map(item=>Number(item[value.key])))} value={Number(row[value.key])}/><span>{formatNumber(row[value.key])}</span>
   </li>)}</ul>:
   <table><thead><tr>{columns.map(column=><th key={column.key} scope="col">{column.title??column.key}</th>)}</tr></thead>
    <tbody>{rows.slice(0,8).map((row,index)=><tr key={index}>{columns.map(column=><td key={column.key}>{String(row[column.key]??'—')}</td>)}</tr>)}</tbody></table>}
  {rows.length>8&&format==='table'&&<small>Showing 8 of {rows.length} rows</small>}
 </div>;
}
export type DashboardResult={id:string;title?:string;calculation:Calculation;wide?:boolean;display?:CalculationDisplay};
const calculationTabs=['results','explanation','code','sources'] as const;
type ReplySourceProps={dashboardCardId?:string;reply:any;artefact:string;chat:string;published:boolean;onReviewDataset?:(name:string,resume?:()=>void)=>void};
type ChatExplanation={summary:string;steps:{text:string;lines:number[]}[];checks:string[];cautions:string[]};
function CalculationExplanation({api,source}:{api:Api;source:ReplySourceProps}){
 const [result,setResult]=useState<ChatExplanation|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 const {published,artefact,chat,reply,dashboardCardId}=source;
 useEffect(()=>{
  let live=true;
  setError('');setResult(null);
  (dashboardCardId?api('/api/dashboard-layout',{artefact,id:dashboardCardId,action:'explain'}):api(published?'/api/published/chat':'/api/discussion',{artefact,chatId:chat,replyId:reply.id,action:'explain'}))
   .then(value=>{if(live)setResult(value)}).catch(e=>{if(live)setError(String(e))});
  return ()=>{live=false};
 },[api,published,artefact,chat,reply.id,dashboardCardId,attempt]);
 if(error)return <p role="alert">{error} <button onClick={()=>setAttempt(n=>n+1)}>Retry</button></p>;
 if(!result)return <p role="status">Preparing explanation…</p>;
 return <section className="chat-explanation"><h3>How it works</h3><p>{result.summary}</p>
  <ol>{result.steps.map((step,i)=><li key={i}>{step.text} <small>{step.lines.length===1?'Line':'Lines'} {step.lines.join(', ')}</small></li>)}</ol>
  {result.checks.length>0&&<><h4>What to check</h4><ul>{result.checks.map((s,i)=><li key={i}>{s}</li>)}</ul></>}
  {result.cautions.length>0&&<><h4>Limitations</h4><ul>{result.cautions.map((s,i)=><li key={i}>{s}</li>)}</ul></>}
 </section>;
}
export function CalculationResult({calculation,canSave,busy,saved,onSave,error,sourceProps,api}:{
 calculation:Calculation;canSave:boolean;busy:boolean;saved:boolean;onSave:()=>void;error:string;sourceProps:ReplySourceProps;api:Api;
}){
 const ref=useRef<HTMLDialogElement>(null),id=useId();
 const [open,setOpen]=useState(false),[tab,setTab]=useState<typeof calculationTabs[number]>('results'),[page,setPage]=useState(0);
 const {recipe,rows,inputCount}=calculation;
 const visibleTabs=recipe.source?calculationTabs:calculationTabs.filter(tab=>tab==='results'||tab==='sources');
 const size=50,pages=Math.ceil(rows.length/size);
 useEffect(()=>{if(open)ref.current?.showModal()},[open]);
 return <>
  <button className="inspect-chat-calculation" type="button" aria-haspopup="dialog" onClick={()=>{setTab('results');setPage(0);setOpen(true)}}>Inspect calculation</button>
  {open&&createPortal(<dialog ref={ref} className="calculation-dialog" aria-labelledby={id+'-title'} onClose={e=>{if(e.target===e.currentTarget)setOpen(false)}}>
   <DialogHeader title="Inspect calculation" id={id+'-title'} label="Close calculation" close={()=>ref.current?.close()}/>
   <section className="calculation-context"><p>{recipe.intent}</p><small>{inputCount.toLocaleString()} input rows</small></section>
   <div role="tablist" aria-label="Calculation details" className="calculation-tabs">{visibleTabs.map((name,index)=>
    <button key={name} role="tab" id={id+name} aria-controls={id+'panel'+name} aria-selected={tab===name} tabIndex={tab===name?0:-1}
     onClick={()=>setTab(name)} onKeyDown={e=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
      e.preventDefault();
      const step=e.key==='ArrowLeft'?-1:1;
      const next=e.key==='Home'?'results':e.key==='End'?'sources':visibleTabs[(index+step+visibleTabs.length)%visibleTabs.length];
      setTab(next);document.getElementById(id+next)?.focus();
     }}>{name==='results'?'Results':name==='code'?'Code':name==='explanation'?'Explanation':'Sources'}</button>)}</div>
   <div className="calculation-output" role="tabpanel" id={id+'panelresults'} aria-labelledby={id+'results'} hidden={tab!=='results'} tabIndex={0}>
    {rows.length?<table><thead><tr>{recipe.columns.map(c=><th key={c.key} scope="col">{c.key}</th>)}</tr></thead>
     <tbody>{rows.slice(page*size,(page+1)*size).map((row,index)=><tr key={index}>{recipe.columns.map(c=><td key={c.key}>{String(row[c.key]??'—')}</td>)}</tr>)}</tbody></table>:<p>No rows returned.</p>}
   </div>
   <div className="calculation-output" role="tabpanel" id={id+'panelexplanation'} aria-labelledby={id+'explanation'} hidden={tab!=='explanation'} tabIndex={0}>
    {tab==='explanation'&&<CalculationExplanation api={api} source={sourceProps}/>}
   </div>
   <div className="calculation-output calculation-code" role="tabpanel" id={id+'panelcode'} aria-labelledby={id+'code'} hidden={tab!=='code'} tabIndex={0}><pre><code>{recipe.source}</code></pre></div>
   <div className="calculation-output" role="tabpanel" id={id+'panelsources'} aria-labelledby={id+'sources'} hidden={tab!=='sources'} tabIndex={0}>
    <ReplySources {...sourceProps} onReviewDataset={sourceProps.onReviewDataset?name=>{ref.current?.close();sourceProps.onReviewDataset?.(name,()=>setOpen(true))}:undefined}/>
   </div>
   {error&&<p role="alert">{error}</p>}
   <footer>{tab==='results'&&<span>{rows.length.toLocaleString()} result {rows.length===1?'row':'rows'}</span>}
    {tab==='results'&&pages>1&&<nav aria-label="Calculation result pages"><button disabled={!page} onClick={()=>setPage(page-1)}>Previous</button> {page+1} of {pages} <button disabled={page+1>=pages} onClick={()=>setPage(page+1)}>Next</button></nav>}
    {canSave&&<button className="calculation-save" disabled={busy||saved} onClick={onSave}>{saved?'Saved to draft':'Save as Spark analysis'}</button>}
   </footer>
  </dialog>,document.body)}
 </>
}
function ReplySources({reply,artefact,chat,published,onReviewDataset}:ReplySourceProps){
 const [inspecting,setInspecting]=useState<string|null>(null);
 return <div className="reply-evidence">
  {!reply.calculation&&<small>Direct answer · No Python run</small>}
  <div className="reply-source-list">
   {(reply.sources?.length?reply.sources:reply.calculation?.recipe.inputs.map((i:Calculation['recipe']['inputs'][number])=>({name:i.query.name,executed:true})))?.map((s:any)=><button type="button" key={s.name} onClick={()=>onReviewDataset&&!published?onReviewDataset(s.name):setInspecting('@file:'+s.name)}>{s.name}{s.executed?' · calculation input':''}</button>)}
   {reply.connectedCount>0&&<button type="button" onClick={()=>setInspecting('connected')}>Connected records</button>}
  </div>
  {inspecting&&<DatabaseDialog artefact={artefact} published={published} initialType={inspecting}
   evidence={inspecting==='connected'?{chatId:chat,replyId:reply.id}:undefined} onClose={()=>setInspecting(null)}/>}
 </div>
}
export function Discussion({artefact,chat,published=false,api,onReviewDataset,stepReference,clearReference,initialDraft='',onDraft,historyOnly=false,onAddToDashboard,promotedIds=[]}:{artefact:string;chat:string;published?:boolean;api:Api;historyOnly?:boolean;onAddToDashboard?:(messageId:string)=>Promise<void>;promotedIds?:string[];initialDraft?:string;onDraft?:(text:string)=>void;stepReference?:string;clearReference?:()=>void;onReviewDataset?:(name:string,resume?:()=>void)=>void}){
 const [messages,setMessages]=useState<any[]>([]),[job,setJob]=useState<any>(null),[text,setText]=useState(initialDraft),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const path=published?'/api/published/chat':'/api/discussion',params='?artefact='+encodeURIComponent(artefact)+'&chatId='+encodeURIComponent(chat)+(historyOnly?'&historyOnly=1':'');
 const [canSave,setCanSave]=useState(false),[saving,setSaving]=useState(false),[saved,setSaved]=useState<string[]>([]);
 const [saveError,setSaveError]=useState({id:'',message:''});
 const [settingsVersion,setSettingsVersion]=useState(0);
 useEffect(()=>{const refresh=()=>setSettingsVersion(v=>v+1);window.addEventListener('sparks:model-settings',refresh);return()=>window.removeEventListener('sparks:model-settings',refresh)},[]);
 const [modelChoices,setModelChoices]=useState<{id:string;provider:string;name:string}[]>([]),[modelRef,setModelRef]=useState('');
 const [before,setBefore]=useState<string|null>(null);
 const submission=useRef<{text:string;requestId:string}|null>(null);
 const active=job&&['queued','running'].includes(job.status);
 useEffect(()=>{let live=true;api(path+params).then(d=>{if(live){setModelChoices(d.modelChoices??[]);setModelRef('');setCanSave(!!d.canSaveAnalysis);setMessages(d.chat);setBefore(d.before);setJob(d.request)}}).catch(e=>{if(live)setError(String(e))});return()=>{live=false}},[path,params,settingsVersion]);
 useEffect(()=>{if(!active)return;let live=true;
  const timer=setInterval(async()=>{try{const next=await api(path+params+'&id='+job.id);if(!live)return;
   if(!['running','queued'].includes(next.status)){const d=await api(path+params);if(!live)return;setCanSave(!!d.canSaveAnalysis);setMessages(d.chat);setBefore(d.before);setJob(d.request)}
  }catch(e){if(live)setError(String(e))}},900);return()=>{live=false;clearInterval(timer)}},[active,job?.id,path,params]);
 async function send(e:React.FormEvent){e.preventDefault();if(busy||active||!text.trim())return;setBusy(true);setError('');
  try{const question=stepReference?text+'\n\nSelected context: '+stepReference:text;
   if(question.length>4000)throw Error('Question and selected step exceed 4,000 characters. Shorten the question or remove the step.');
   const input=submission.current?.text===question?submission.current:{text:question,requestId:crypto.randomUUID()};submission.current=input;
   const next=await api(path,{artefact,chatId:chat,...input,...(modelRef?{modelRef}:{})});submission.current=null;clearReference?.();setJob(next);setText('');onDraft?.('');const d=await api(path+params);setCanSave(!!d.canSaveAnalysis);setMessages(d.chat);setBefore(d.before);setJob(d.request)}
  catch(e){setError(String(e))}finally{setBusy(false)}
 }
 async function save(messageId:string,promote=false){
  setSaveError({id:messageId,message:''});
  setSaving(true);setError('');
  try{if(promote&&onAddToDashboard)await onAddToDashboard(messageId);else await api('/api/chats/save-analysis',{artefact,chatId:chat,messageId,published});setSaved(ids=>[...ids,messageId])}
  catch(e){setSaveError({id:messageId,message:String(e)})}finally{setSaving(false)}
 }
 const transcript=<div className="published-messages">{before&&<button type="button" disabled={busy||active} onClick={async()=>{setBusy(true);try{const d=await api(path+params+'&before='+encodeURIComponent(before));setMessages(m=>[...d.chat,...m]);setBefore(d.before)}catch(e){setError(String(e))}finally{setBusy(false)}}}>Earlier messages</button>}{messages.map(m=><React.Fragment key={m.id}><article className={'message '+m.role}><small>{m.role==='user'?'YOU':'SPARKS'}</small>{promotedIds.includes(m.id)?<details className="promoted-chat-result"><summary>Added to dashboard · Show chat result</summary><MarkdownMessage text={m.text}/>{m.calculation?.rows.length>0&&<InlineCalculation calculation={m.calculation}/>}</details>:<><MarkdownMessage text={m.text}/>{m.calculation?.rows.length>0&&<InlineCalculation calculation={m.calculation}/>}
 {m.calculation?.rows.length>0&&canSave&&onAddToDashboard&&<><button type="button" disabled={saving} title="Share this calculation result with permitted Spark viewers" onClick={()=>void save(m.id,true)}>Add to dashboard</button>{saveError.id===m.id&&saveError.message&&<p role="alert">{saveError.message}</p>}</>}
 {m.calculation&&<CalculationResult api={api} sourceProps={{reply:m,artefact,chat,published,onReviewDataset}} error={saveError.id===m.id?saveError.message:''} calculation={m.calculation} canSave={canSave} busy={saving} saved={saved.includes(m.id)} onSave={()=>void save(m.id)}/>}{!m.calculation&&(m.sources?.length>0||m.connectedCount>0)&&<ReplySources reply={m} artefact={artefact} chat={chat} published={published} onReviewDataset={onReviewDataset}/>}</>}</article>
  {active&&m.id===job.id+':user'&&<article className="message assistant"><small>SPARKS</small><p role="status">Thinking…</p></article>}
 </React.Fragment>)}{(error||job?.error)&&<p role="alert">{error||job.error}</p>}</div>;
 if(historyOnly){
  if(!messages.length&&!error)return null;
  return <details className="edit-chat-analysis"><summary>Earlier questions and calculations</summary>{transcript}</details>;
 }
 return <div className="spark-discussion"><p>Ask about the Spark or add context for this conversation. Only you can see these messages.</p>
 {transcript}
 <div className="composer-area discussion-composer"><form className="composer-editor" onSubmit={send}>
  <textarea aria-label="Private question" placeholder="Ask about this Spark…" maxLength={4000} value={text} onChange={e=>{setText(e.target.value);onDraft?.(e.target.value)}}
   onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit()}}}/>
  <div className="composer-bottom">{modelChoices.length>1&&<select aria-label="Discussion model" disabled={busy||active} value={modelRef||modelChoices[0].id} onChange={e=>{submission.current=null;setModelRef(e.target.value)}}>{modelChoices.map(m=><option key={m.id} value={m.id}>{m.name} · {m.provider}</option>)}</select>}{active?<button type="button" className="send stop" onClick={()=>void api(path,{artefact,chatId:chat,action:'stop',id:job.id}).catch(e=>setError(String(e)))}>Stop</button>:
   <button type="submit" className="send" aria-label="Send message" disabled={busy||!text.trim()}>↑</button>}</div>
 </form><small>Enter to send · Shift + Enter for a new line</small></div></div>
}

type OriginalAccess='none'|'read'|'write';
type OriginalSharing={version:number;people:{id:string;label:string}[];grants:{user:string;mode:OriginalAccess}[]};
type SharedOriginal={title:string;owner:boolean;mode:OriginalAccess;before:number|null;messages:{id:string;role:'user'|'assistant';text:string}[];replies:{id:string;author:string;text:string;created:string}[]};
const originalChatPath=(artefact:string)=>'/?originalChat='+encodeURIComponent(artefact);

function OriginalChatSharingDialog({artefact,api,close}:{artefact:string;api:Api;close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [settings,setSettings]=useState<OriginalSharing|null>(null),[grants,setGrants]=useState<Record<string,OriginalAccess>>({});
 const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState(''),[error,setError]=useState('');
 const install=(value:OriginalSharing)=>{setSettings(value);setGrants(Object.fromEntries(value.grants.map(g=>[g.user,g.mode])))};
 useEffect(()=>{
  dialog.current?.showModal();
  let current=true;
  void api('/api/original-chat/access?artefact='+encodeURIComponent(artefact))
   .then(value=>{if(current)install(value)},e=>{if(current)setError(e.message)});
  return()=>{current=false};
 },[artefact,api]);
 async function save(event:React.FormEvent){
  event.preventDefault();
  if(!settings||busy)return;
  setBusy(true);setError('');setFeedback('');
  try{
   const entries=settings.people.flatMap(({id})=>grants[id]&&grants[id]!=='none'?[{user:id,mode:grants[id]}]:[]);
   install(await api('/api/original-chat/access',{artefact,expectedVersion:settings.version,grants:entries}));
   setFeedback('Original chat access saved.');
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 return createPortal(<dialog ref={dialog} className="new-chat-dialog" aria-label="Share Original chat" onCancel={close}>
  <DialogHeader title="Share Original chat" label="Close chat sharing" close={close}/>
  <p>Invite people to read the past and future messages in Original chat. Write lets them post replies here.</p>
  {error&&<p role="alert">{error}</p>}
  {feedback&&<p role="status">{feedback}</p>}
  {settings?<form onSubmit={save}>
   {settings.people.map(person=><label key={person.id}>{person.label}<select value={grants[person.id]??'none'} disabled={busy}
    onChange={e=>setGrants({...grants,[person.id]:e.target.value as OriginalAccess})}>
    <option value="none">None</option><option value="read">Read-only</option><option value="write">Write</option>
   </select></label>)}
   <div className="dialog-actions"><button type="submit" disabled={busy}>Save access</button></div>
  </form>:!error&&<p role="status">Loading people…</p>}
  <p><a href={originalChatPath(artefact)} target="_blank" rel="noreferrer">Open shared chat</a>{' · '}
   <button type="button" onClick={()=>void navigator.clipboard.writeText(new URL(originalChatPath(artefact),location.origin).href)
    .then(()=>setFeedback('Chat link copied.'),()=>setError('Could not copy the chat link.'))}>Copy link</button>
  </p>
 </dialog>,document.body);
}

export function SharedOriginalChatView({artefact,api,signIn}:{artefact:string;api:Api;signIn:(url:string)=>string}){
 const [data,setData]=useState<SharedOriginal|null>(null),[login,setLogin]=useState(''),[error,setError]=useState('');
 const [reply,setReply]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const endpoint='/api/original-chat?artefact='+encodeURIComponent(artefact);
 const request=useRef<{text:string;id:string}|null>(null);
 async function load(before?:number){
  setBusy(true);setError('');
  try{
   const next:SharedOriginal=await api(endpoint+(before===undefined?'':'&before='+before));
   setData(old=>before===undefined||!old?next:{...next,messages:[...next.messages,...old.messages]});
  }catch(e){
   const failure=e as Error&{status?:number};
   if([401,403,404].includes(failure.status??0))setData(null);
   if(failure.status===401){
    try{const auth=await api('/api/auth');if(auth.loginUrl)setLogin(signIn(auth.loginUrl));else setError(failure.message)}
    catch{setError(failure.message)}
   }else setError(failure.message);
  }finally{setLoading(false);setBusy(false)}
 }
 useEffect(()=>{void load()},[endpoint]);
 async function send(event:React.FormEvent){
  event.preventDefault();
  if(busy||!reply.trim())return;
  setBusy(true);setError('');
  try{
   if(request.current?.text!==reply)request.current={text:reply,id:crypto.randomUUID()};
   const next=await api('/api/original-chat',{artefact,reply,requestId:request.current.id});
   setData(old=>old?{...old,replies:next.replies,mode:next.mode}:next);
   request.current=null;setReply('');
  }catch(e){
   const failure=e as Error&{status?:number};
   if([401,403,404].includes(failure.status??0))await load();
   else setError(failure.message);
  }finally{setBusy(false)}
 }
 return <main className="shared-original-view">
  <header><a href="/">Open Studio</a><h1>{data?data.title+' · Original chat':'Original chat'}</h1></header>
  {loading&&<p role="status">Loading chat…</p>}
  {login&&<p><a href={login}>Sign in to open the shared chat</a></p>}
  {error&&<p role="alert">{error}</p>}
  {data&&<>
   <button type="button" disabled={busy} onClick={()=>void load()}>Refresh chat</button>
   {data.before!==null&&<button type="button" disabled={busy} onClick={()=>void load(data.before!)}>Earlier messages</button>}
   <section aria-label="Original messages">{data.messages.length?data.messages.map(message=><article className={'message '+message.role} key={message.id}>
    <strong>{message.role==='user'?'Spark owner':'Pi'}</strong><MarkdownMessage text={message.text}/>
   </article>):<p>No original messages yet.</p>}</section>
   <section aria-label="Shared replies"><h2>Shared replies</h2>
    {data.replies.map(item=><article className="message" key={item.id}><strong>{item.author}</strong><p>{item.text}</p></article>)}
    {data.mode==='write'&&<form onSubmit={send}><label>Reply<textarea value={reply} maxLength={12000} onChange={e=>setReply(e.target.value)}/></label>
     <button type="submit" disabled={busy||!reply.trim()}>Post reply</button></form>}
   </section>
  </>}
 </main>;
}
