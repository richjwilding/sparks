import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {MessageCircle,SquarePen,ChevronDown,Check,X} from 'lucide-react';
import {MarkdownMessage} from './chat';

type Chat={id:string;title:string;type:'edit'|'discuss'};
type Api=(path:string,body?:any)=>Promise<any>;
export function ChatPicker({threads,current,artefact,published=false,canEdit=false,editOnly=false,toolbar=false,onSelect,api}:{threads:Chat[];current:string;artefact:string;published?:boolean;canEdit?:boolean;editOnly?:boolean;toolbar?:boolean;onSelect:(id:string)=>void;api:Api}){
 const [creating,setCreating]=useState(false),[type,setType]=useState<Chat['type']>('discuss'),[title,setTitle]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const dialog=useRef<HTMLDialogElement>(null),currentThread=threads.find(t=>t.id===current);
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
 return <div className={toolbar?'spark-new-chat-action':'spark-chat-picker'}>{!toolbar&&<label className="chat-switcher">
  {currentThread?.type==='edit'||editOnly?<SquarePen size={15}/>:<MessageCircle size={15}/>}
  <select aria-label={editOnly?'Editing conversation':'Conversation'} value={current} onChange={e=>onSelect(e.target.value)}>
   {editOnly&&<option value="">Open an editing chat…</option>}{threads.map(t=><option key={t.id} value={t.id}>{t.title} · {t.type==='edit'?'Edit':'Discuss'}</option>)}
  </select><ChevronDown size={13}/></label>}
 <button type="button" className="new-chat-trigger" onClick={()=>{setTitle('');setError('');setType('discuss');setCreating(true)}}><SquarePen size={14}/>{editOnly?'New editing chat':'New chat'}</button>
 {creating&&createPortal(<dialog ref={dialog} className="new-chat-dialog" aria-label="New chat" onCancel={e=>{if(busy)e.preventDefault();else setCreating(false)}}>
 <form onSubmit={create}><header><h2>{editOnly?'New editing chat':'New chat'}</h2><button type="button" disabled={busy} aria-label="Close new chat" onClick={()=>setCreating(false)}><X size={16}/></button></header>
 {canEdit&&<fieldset><legend>Chat type</legend>{(['discuss','edit'] as const).map(value=><label key={value} className="chat-mode-option">
  <input type="radio" name="chat-mode" value={value} checked={type===value} onChange={()=>setType(value)}/>
  {value==='discuss'?<MessageCircle size={18}/>:<SquarePen size={18}/>}<span><strong>{value==='discuss'?'Discuss this Spark':'Edit the draft'}</strong><small>{value==='discuss'?'Ask questions about the data and how the Spark works.':'Make changes to this Spark with PI.'}</small></span>
  {type===value&&<Check size={15}/>}</label>)}</fieldset>}
 <label className="chat-name-label">Chat name <small>(optional)</small><input aria-label="Chat name" placeholder={defaultTitle} maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label>
 {error&&<p role="alert">{error}</p>}<footer><button type="button" disabled={busy} onClick={()=>setCreating(false)}>Cancel</button><button type="submit" disabled={busy}>{busy?'Creating…':'Create chat'}</button></footer></form></dialog>,document.body)}</div>
}
export function Discussion({artefact,chat,published=false,api}:{artefact:string;chat:string;published?:boolean;api:Api}){
 const [messages,setMessages]=useState<any[]>([]),[job,setJob]=useState<any>(null),[text,setText]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const path=published?'/api/published/chat':'/api/discussion',params='?artefact='+encodeURIComponent(artefact)+'&chatId='+encodeURIComponent(chat);
 const [before,setBefore]=useState<string|null>(null);
 const submission=useRef<{text:string;requestId:string}|null>(null);
 const active=job&&['queued','running'].includes(job.status);
 useEffect(()=>{let live=true;api(path+params).then(d=>{if(live){setMessages(d.chat);setBefore(d.before);setJob(d.request)}}).catch(e=>{if(live)setError(String(e))});return()=>{live=false}},[path,params]);
 useEffect(()=>{if(!active)return;let live=true;
  const timer=setInterval(async()=>{try{const next=await api(path+params+'&id='+job.id);if(!live)return;
   if(!['running','queued'].includes(next.status)){const d=await api(path+params);if(!live)return;setMessages(d.chat);setBefore(d.before);setJob(d.request)}
  }catch(e){if(live)setError(String(e))}},900);return()=>{live=false;clearInterval(timer)}},[active,job?.id,path,params]);
 async function send(e:React.FormEvent){e.preventDefault();if(busy||active||!text.trim())return;setBusy(true);setError('');
  try{const input=submission.current?.text===text?submission.current:{text,requestId:crypto.randomUUID()};submission.current=input;
   const next=await api(path,{artefact,chatId:chat,...input});submission.current=null;setJob(next);setText('');const d=await api(path+params);setMessages(d.chat);setBefore(d.before);setJob(d.request)}
  catch(e){setError(String(e))}finally{setBusy(false)}
 }
 return <div className="spark-discussion"><p>Ask about the Spark or add context for this conversation. Only you can see these messages.</p>
 <div className="published-messages">{before&&<button type="button" disabled={busy||active} onClick={async()=>{setBusy(true);try{const d=await api(path+params+'&before='+encodeURIComponent(before));setMessages(m=>[...d.chat,...m]);setBefore(d.before)}catch(e){setError(String(e))}finally{setBusy(false)}}}>Earlier messages</button>}{messages.map(m=><article key={m.id} className={'message '+m.role}><small>{m.role==='user'?'YOU':'SPARKS'}</small><MarkdownMessage text={m.text}/>{m.coverage&&<small>{m.coverage.records} retrieved records{m.coverage.moreAvailable?' · more available':''}</small>}</article>)}</div>
 {(error||job?.error)&&<p role="alert">{error||job.error}</p>}<form onSubmit={send}><textarea aria-label="Private question" placeholder="Ask about this Spark…" maxLength={4000} value={text} onChange={e=>setText(e.target.value)}/><button disabled={busy||active||!text.trim()}>Ask</button>{active&&<><span role="status">Thinking…</span><button type="button" onClick={()=>void api(path,{artefact,chatId:chat,action:'stop',id:job.id}).catch(e=>setError(String(e)))}>Stop reply</button></>}</form></div>
}
