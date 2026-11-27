import {confirmAction,DialogHeader} from './studio-controls';
import React,{useEffect,useId,useRef,useState} from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import {createPortal} from 'react-dom';
import {MessageCircle,SquarePen,Check,X,Trash2,ChevronDown,Plus} from 'lucide-react';
import {DatabaseDialog} from './inspection';
import {MarkdownMessage} from './chat';

type Chat={id:string;title:string;type:'edit'|'discuss'};
type Api=(path:string,body?:any)=>Promise<any>;
export function ChatPicker({threads,current,artefact,published=false,canEdit=false,editOnly=false,toolbar=false,onSelect,api}:{threads:Chat[];current:string;artefact:string;published?:boolean;canEdit?:boolean;editOnly?:boolean;toolbar?:boolean;onSelect:(id:string,deletedCurrent?:boolean)=>void;api:Api}){
 const [creating,setCreating]=useState(false),[type,setType]=useState<Chat['type']>('discuss'),[title,setTitle]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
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
   <Menu.Separator/><Menu.Item onSelect={()=>{setTitle('');setError('');setType('discuss');setCreating(true)}}><Plus size={15}/>{editOnly?'New editing chat':'New chat'}</Menu.Item>
   {!editOnly&&<>{currentThread&&current!=='original'&&<Menu.Item disabled={busy} onSelect={()=>void changeChat(currentThread,'trash')}><Trash2 size={15}/>Move current chat to trash</Menu.Item>}
   <Menu.Item disabled={busy} onSelect={()=>void openTrash()}><Trash2 size={15}/>Chat trash</Menu.Item></>}
  </Menu.Content></Menu.Portal></Menu.Root>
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
type Calculation={
 recipe:{intent:string;source:string;inputs:{name:string;query:{name:string}}[];columns:{key:string}[]};
 rows:Record<string,string|number|boolean|null>[];inputCount:number;
};
const calculationTabs=['results','explanation','code','sources'] as const;
type ReplySourceProps={reply:any;artefact:string;chat:string;published:boolean;onReviewDataset?:(name:string,resume?:()=>void)=>void};
type ChatExplanation={summary:string;steps:{text:string;lines:number[]}[];checks:string[];cautions:string[]};
function CalculationExplanation({api,source}:{api:Api;source:ReplySourceProps}){
 const [result,setResult]=useState<ChatExplanation|null>(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 const {published,artefact,chat,reply}=source;
 useEffect(()=>{
  let live=true;
  setError('');setResult(null);
  api(published?'/api/published/chat':'/api/discussion',{artefact,chatId:chat,replyId:reply.id,action:'explain'})
   .then(value=>{if(live)setResult(value)}).catch(e=>{if(live)setError(String(e))});
  return ()=>{live=false};
 },[api,published,artefact,chat,reply.id,attempt]);
 if(error)return <p role="alert">{error} <button onClick={()=>setAttempt(n=>n+1)}>Retry</button></p>;
 if(!result)return <p role="status">Preparing explanation…</p>;
 return <section className="chat-explanation"><h3>How it works</h3><p>{result.summary}</p>
  <ol>{result.steps.map((step,i)=><li key={i}>{step.text} <small>{step.lines.length===1?'Line':'Lines'} {step.lines.join(', ')}</small></li>)}</ol>
  {result.checks.length>0&&<><h4>What to check</h4><ul>{result.checks.map((s,i)=><li key={i}>{s}</li>)}</ul></>}
  {result.cautions.length>0&&<><h4>Limitations</h4><ul>{result.cautions.map((s,i)=><li key={i}>{s}</li>)}</ul></>}
 </section>;
}
function CalculationResult({calculation,canSave,busy,saved,onSave,error,sourceProps,api}:{
 calculation:Calculation;canSave:boolean;busy:boolean;saved:boolean;onSave:()=>void;error:string;sourceProps:ReplySourceProps;api:Api;
}){
 const ref=useRef<HTMLDialogElement>(null),id=useId();
 const [open,setOpen]=useState(false),[tab,setTab]=useState<typeof calculationTabs[number]>('results'),[page,setPage]=useState(0);
 const {recipe,rows,inputCount}=calculation;
 const size=50,pages=Math.ceil(rows.length/size);
 useEffect(()=>{if(open)ref.current?.showModal()},[open]);
 return <>
  <button className="inspect-chat-calculation" type="button" aria-haspopup="dialog" onClick={()=>{setTab('results');setPage(0);setOpen(true)}}>Inspect calculation</button>
  {open&&createPortal(<dialog ref={ref} className="calculation-dialog" aria-labelledby={id+'-title'} onClose={e=>{if(e.target===e.currentTarget)setOpen(false)}}>
   <DialogHeader title="Inspect calculation" id={id+'-title'} label="Close calculation" close={()=>ref.current?.close()}/>
   <section className="calculation-context"><p>{recipe.intent}</p><small>{inputCount.toLocaleString()} input rows</small></section>
   <div role="tablist" aria-label="Calculation details" className="calculation-tabs">{calculationTabs.map((name,index)=>
    <button key={name} role="tab" id={id+name} aria-controls={id+'panel'+name} aria-selected={tab===name} tabIndex={tab===name?0:-1}
     onClick={()=>setTab(name)} onKeyDown={e=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
      e.preventDefault();
      const step=e.key==='ArrowLeft'?-1:1;
      const next=e.key==='Home'?'results':e.key==='End'?'sources':calculationTabs[(index+step+calculationTabs.length)%calculationTabs.length];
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
export function Discussion({artefact,chat,published=false,api,onReviewDataset,stepReference,clearReference,initialDraft='',onDraft,historyOnly=false}:{artefact:string;chat:string;published?:boolean;api:Api;historyOnly?:boolean;initialDraft?:string;onDraft?:(text:string)=>void;stepReference?:string;clearReference?:()=>void;onReviewDataset?:(name:string,resume?:()=>void)=>void}){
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
  try{const question=stepReference?text+'\n\nSelected calculation step: '+stepReference:text;
   if(question.length>4000)throw Error('Question and selected step exceed 4,000 characters. Shorten the question or remove the step.');
   const input=submission.current?.text===question?submission.current:{text:question,requestId:crypto.randomUUID()};submission.current=input;
   const next=await api(path,{artefact,chatId:chat,...input,...(modelRef?{modelRef}:{})});submission.current=null;clearReference?.();setJob(next);setText('');onDraft?.('');const d=await api(path+params);setCanSave(!!d.canSaveAnalysis);setMessages(d.chat);setBefore(d.before);setJob(d.request)}
  catch(e){setError(String(e))}finally{setBusy(false)}
 }
 async function save(messageId:string){
  setSaveError({id:messageId,message:''});
  setSaving(true);setError('');
  try{await api('/api/chats/save-analysis',{artefact,chatId:chat,messageId,published});setSaved(ids=>[...ids,messageId])}
  catch(e){setSaveError({id:messageId,message:String(e)})}finally{setSaving(false)}
 }
 const transcript=<div className="published-messages">{before&&<button type="button" disabled={busy||active} onClick={async()=>{setBusy(true);try{const d=await api(path+params+'&before='+encodeURIComponent(before));setMessages(m=>[...d.chat,...m]);setBefore(d.before)}catch(e){setError(String(e))}finally{setBusy(false)}}}>Earlier messages</button>}{messages.map(m=><React.Fragment key={m.id}><article className={'message '+m.role}><small>{m.role==='user'?'YOU':'SPARKS'}</small><MarkdownMessage text={m.text}/>{m.calculation&&<CalculationResult api={api} sourceProps={{reply:m,artefact,chat,published,onReviewDataset}} error={saveError.id===m.id?saveError.message:''} calculation={m.calculation} canSave={canSave} busy={saving} saved={saved.includes(m.id)} onSave={()=>void save(m.id)}/>}{!m.calculation&&m.coverage&&<ReplySources reply={m} artefact={artefact} chat={chat} published={published} onReviewDataset={onReviewDataset}/>}</article>
  {active&&m.id===job.id+':user'&&<article className="message assistant"><small>SPARKS</small><p role="status">Thinking…</p></article>}
 </React.Fragment>)}</div>;
 if(historyOnly){
  if(!messages.length&&!error)return null;
  return <details className="edit-chat-analysis"><summary>Earlier questions and calculations</summary>{error&&<p role="alert">{error}</p>}{transcript}</details>;
 }
 return <div className="spark-discussion"><p>Ask about the Spark or add context for this conversation. Only you can see these messages.</p>
 {transcript}
 {(error||job?.error)&&<p role="alert">{error||job.error}</p>}<div className="composer-area discussion-composer"><form className="composer-editor" onSubmit={send}>
  <textarea aria-label="Private question" placeholder="Ask about this Spark…" maxLength={4000} value={text} onChange={e=>{setText(e.target.value);onDraft?.(e.target.value)}}
   onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit()}}}/>
  <div className="composer-bottom">{modelChoices.length>1&&<select aria-label="Discussion model" disabled={busy||active} value={modelRef||modelChoices[0].id} onChange={e=>{submission.current=null;setModelRef(e.target.value)}}>{modelChoices.map(m=><option key={m.id} value={m.id}>{m.name} · {m.provider}</option>)}</select>}{active?<button type="button" className="send stop" onClick={()=>void api(path,{artefact,chatId:chat,action:'stop',id:job.id}).catch(e=>setError(String(e)))}>Stop</button>:
   <button type="submit" className="send" aria-label="Send message" disabled={busy||!text.trim()}>↑</button>}</div>
 </form><small>Enter to send · Shift + Enter for a new line</small></div></div>
}
