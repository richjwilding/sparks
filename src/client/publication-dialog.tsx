import {DialogHeader,confirmAction} from './studio-controls';
import React,{useEffect,useRef,useState} from 'react';
export function PublicationDialog({artefact,onClose,onShareData,initialSection='publish'}:{initialSection?:'publish'|'access';onShareData?:()=>void;artefact:string;onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null),[data,setData]=useState<any>(null),[modes,setModes]=useState({discuss:true,edit:false}),[saving,setSaving]=useState({discuss:false,edit:false}),[members,setMembers]=useState<any[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[email,setEmail]=useState(''),[search,setSearch]=useState('');
 const [section,setSection]=useState<'publish'|'access'>(initialSection);
 const api=async(path:string,body?:any)=>{const r=await fetch(path,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{}),v=await r.json();if(!r.ok)throw Error(v.error);return v};
 async function load(saved?:string){const d=await api('/api/publication?artefact='+artefact);setData(d);if(saved!=='access'){setModes(d.chatModes);setSaving(d.analysisSaving)}if(!saved||saved==='access')setMembers(d.members)}
 useEffect(()=>{ref.current?.showModal();void load().catch(e=>setError(e.message));return()=>ref.current?.close()},[]);
 async function action(name:string){setBusy(true);setError('');try{if(name==='access')await api('/api/publication/access',{artefact,members,expectedVersion:data.accessVersion,requestId:crypto.randomUUID()});else await api('/api/publication',{artefact,action:name,expectedVersion:data.version,chatModes:modes,analysisSaving:saving,expectedRevision:data.draft,expectedDataVersion:data.dataVersion,requestId:crypto.randomUUID()});await load(name);setNotice(name==='access'?'Viewer access saved':name==='publish'?'Published version updated':'Spark unpublished')}catch(e){setError(String(e))}finally{setBusy(false)}}
 function addEmail(e:React.FormEvent){e.preventDefault();const address=email.trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)||address.length>254){setError('Enter a valid email address');return}if(members.some(m=>m.email===address||data.users.find((u:any)=>u.id===m.user)?.email===address)){setError('This person is already selected');return}setMembers(v=>[...v,{email:address,write:false}]);setEmail('');setError('');setNotice('Address added. Save viewer access to confirm.')}
 const toggle=(id:string,on:boolean)=>setMembers(v=>on?[...v,{user:id,write:false}]:v.filter(m=>m.user!==id));
 const dirty=!!data&&(JSON.stringify(members)!==JSON.stringify(data.members)||JSON.stringify(modes)!==JSON.stringify(data.chatModes)||JSON.stringify(saving)!==JSON.stringify(data.analysisSaving));
 async function leave(action:()=>void){if(!busy&&(!dirty||await confirmAction({title:'Discard unsaved sharing changes?',message:'Your saved publication and access settings will stay in effect.',action:'Discard changes'})))action()}
 async function copyLink(){try{await navigator.clipboard.writeText(location.origin+data.url);setNotice('Viewer link copied')}catch{setNotice('Select and copy the viewer link below.')}}
 return <dialog ref={ref} className="publication-dialog" aria-labelledby="publication-title" onCancel={e=>{e.preventDefault();void leave(onClose)}}>
  <DialogHeader id="publication-title" title="Publish and share" label="Close publishing" disabled={busy} close={()=>void leave(onClose)}/>
  <nav className="publication-sections" aria-label="Publishing settings">
   {(['publish','access'] as const).map(id=><button key={id} aria-pressed={section===id} onClick={()=>{setSection(id);setError('');setNotice('')}}>{id==='publish'?'Publication':'Viewer access'}</button>)}
  </nav>
  <div className="publication-body">
   {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
   {!data?<p>Loading…</p>:section==='publish'?<>
    <div className="publication-status"><strong>{data.releaseId?'Published':'Not published'}</strong>{data.releaseId&&data.revision!==data.draft&&<span>Draft has unpublished changes</span>}</div>
    <p>Publish the current draft and its data selection. Viewers use their own source access.</p>
    <p className="audience-summary">{modes.discuss?'Viewers can ask questions about the published version.':'Discussion is off for viewers.'} {modes.edit?'Existing editors can open the shared draft.':'Draft editing through the published view is off.'}</p><h3>Chat permissions</h3>
    <div className="publication-modes">{(['discuss','edit'] as const).map(mode=><fieldset key={mode} aria-label={mode==='discuss'?'Discussion chats':'Editing chats'}>
     <h4>{mode==='discuss'?'Discussion chats':'Editing chats'}</h4>
     <label><input type="checkbox" checked={modes[mode]} onChange={e=>setModes({...modes,[mode]:e.target.checked})}/>{mode==='discuss'?'Let viewers discuss the published Spark':'Let existing editors open the shared draft'}</label>
     <label><input type="checkbox" checked={saving[mode]} onChange={e=>setSaving({...saving,[mode]:e.target.checked})}/>Allow editors to save calculations to the draft</label>
    </fieldset>)}</div>
    {data.releaseId&&<label>Viewer link<button type="button" onClick={()=>void copyLink()}>Copy viewer link</button><input aria-label="Published viewer link" readOnly value={location.origin+data.url}/></label>}
   </>:<>
    <h3>Who can open this Spark?</h3>{onShareData&&<button onClick={()=>void leave(onShareData)}>Shared record settings</button>}
    <p>Add people by email or select workspace members. Save access, then share the viewer link. People invited by email must sign in with that verified address.</p>
    <form onSubmit={addEmail}><label>Email address<input type="email" required maxLength={254} value={email} disabled={busy} onChange={e=>setEmail(e.target.value)} placeholder="colleague@example.com"/></label><button type="submit" disabled={busy||!email.trim()}>Add person</button></form>{members.filter(m=>m.email).map(m=><div className="publication-invite" key={m.email}><strong>{m.email}</strong><span>{data.users.some((u:any)=>u.email===m.email)?'Available · signed in':'Pending sign-in / workspace access'}</span><label><input type="checkbox" checked={m.write} disabled={busy} onChange={e=>setMembers(v=>v.map(x=>x.email===m.email?{...x,write:e.target.checked}:x))}/>Can edit shared data for {m.email}</label><button disabled={busy} aria-label={'Remove '+m.email} onClick={()=>setMembers(v=>v.filter(x=>x.email!==m.email))}>Remove</button></div>)}<label>Find workspace members<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Name or email"/></label>{data.users.length===0&&<p>No other eligible workspace members have signed in yet.</p>}<div className="publication-members">{data.users.filter((u:any)=>!members.some(m=>m.email&&m.email===u.email)&&(!search||(u.label+' '+(u.email??'')).toLowerCase().includes(search.toLowerCase()))).map((u:any)=>{const m=members.find(m=>m.user===u.id);return <div key={u.id}><label><input type="checkbox" checked={!!m} disabled={busy} onChange={e=>toggle(u.id,e.target.checked)}/>{u.label}</label>{m&&<label><input type="checkbox" checked={m.write} disabled={busy} onChange={e=>setMembers(v=>v.map(x=>x.user===u.id?{...x,write:e.target.checked}:x))}/>Can edit shared data</label>}</div>})}</div>
   </>}
  </div>
  {data&&<footer className="publication-footer">
   <button className="publication-reload" disabled={busy} onClick={()=>void leave(()=>void load().catch(e=>setError(e.message)))}>Reload</button>
   {section==='publish'&&data.releaseId&&<button disabled={busy} onClick={async()=>{if(await confirmAction({title:'Unpublish this Spark?',message:'Viewers will lose access to the release. The draft stays available.',action:'Unpublish'}))void action('unpublish')}}>Unpublish</button>}
   {section==='publish'?<button className="publication-primary" disabled={busy||!data.draft} onClick={()=>void action('publish')}>{data.releaseId?'Publish current draft':'Publish Spark'}</button>:
    <button className="publication-primary" disabled={busy} onClick={()=>void action('access')}>Save viewer access</button>}
  </footer>}
 </dialog>
}
