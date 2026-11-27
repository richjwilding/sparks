import React,{useEffect,useRef,useState} from 'react';
import {MarkdownMessage} from './chat';

type Chat={id:string;title:string;type:'edit'|'discuss'};
type Api=(path:string,body?:any)=>Promise<any>;
export function ChatPicker({threads,current,artefact,published=false,canEdit=false,editOnly=false,onSelect,api}:{threads:Chat[];current:string;artefact:string;published?:boolean;canEdit?:boolean;editOnly?:boolean;onSelect:(id:string)=>void;api:Api}){
 const [creating,setCreating]=useState(false),[type,setType]=useState<Chat['type']>('discuss'),[title,setTitle]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function create(e:React.FormEvent){
  e.preventDefault();if(!title.trim()||busy)return;setBusy(true);setError('');
  try{const thread=await api(editOnly?'/api/published/edit-chat':'/api/chats',{artefact,type,title,published});setCreating(false);setTitle('');onSelect(thread.id)}
  catch(e){setError(String(e))}finally{setBusy(false)}
 }
 return <div className="spark-chat-picker"><select aria-label={editOnly?"Editing conversation":"Conversation"} value={current} onChange={e=>onSelect(e.target.value)}>{editOnly&&<option value="">Open an editing chat…</option>}{threads.map(t=><option key={t.id} value={t.id}>{t.title} · {t.type==='edit'?'Edit':'Discuss'}</option>)}</select>
 <button type="button" onClick={()=>setCreating(!creating)}>{editOnly?'New editing chat':'New chat'}</button>{creating&&<form onSubmit={create}><input autoFocus aria-label="Chat name" placeholder="Chat name" required maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/>
 {canEdit&&<select aria-label="Chat type" value={type} onChange={e=>setType(e.target.value as Chat['type'])}><option value="discuss">Discuss this Spark</option><option value="edit">Edit the draft</option></select>}
 <button disabled={busy||!title.trim()}>Create chat</button><button type="button" onClick={()=>setCreating(false)}>Cancel</button></form>}{error&&<p role="alert">{error}</p>}</div>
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
