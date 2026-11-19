import React,{useEffect,useRef,useState} from 'react';
import {confirmNativeNavigation,nativeDraftDirty,setNativeDraftDirty} from './presentation-edit-guard';
const families=['PlusJakartaSans','JetBrainsMono'];
export function NativePresentation({src,fileId,inventory,artefact,revision,canEdit=false,busy=false,onSaved}:{src:string;fileId:string;inventory:{id:string;title:string}[];artefact:string;revision:string;canEdit?:boolean;busy?:boolean;onSaved?:()=>void}){
 const frame=useRef<HTMLIFrameElement>(null),context=useRef<any>(null),saving=useRef(false),[error,setError]=useState(''),[retry,setRetry]=useState(0),[warning,setWarning]=useState(''),[savedHead,setSavedHead]=useState<{fileId:string;revision:string}|null>(null);
 const renderRevision=savedHead?.fileId===fileId?savedHead.revision:revision;
 const nativeUrl=new URL(src,location.origin);nativeUrl.searchParams.set('revision',renderRevision);const renderSrc=nativeUrl.pathname+nativeUrl.search;
 useEffect(()=>setSavedHead(null),[revision,fileId]);
 const current=useRef({onSaved,fileId});current.current={onSaved,fileId};
 const post=(data:any)=>frame.current?.contentWindow?.postMessage(data,'*');
 useEffect(()=>{
  const unload=(e:BeforeUnloadEvent)=>{if(nativeDraftDirty()){e.preventDefault();e.returnValue=''}};
  const navigate=(e:MouseEvent)=>{const el=e.target as HTMLElement;if(nativeDraftDirty()&&el.closest('.sidebar button,.preview-tabs button,.preview-tools button,.send')&&!confirmNativeNavigation()){e.preventDefault();e.stopImmediatePropagation()}};
  window.addEventListener('beforeunload',unload);document.addEventListener('click',navigate,true);
  return()=>{setNativeDraftDirty(false);window.removeEventListener('beforeunload',unload);document.removeEventListener('click',navigate,true)};
 },[]);
 useEffect(()=>{
  const controller=new AbortController();let ready=false,rendered=false,payload:any=null,editorRequest:Promise<any>|null=null;
  setError('');setWarning('');const timer=setTimeout(()=>setError('The presentation preview is taking too long. Try loading it again.'),20000);
  const send=()=>{if(ready&&payload)post(payload)};
  const readJson=async(url:string,body?:any)=>{const r=await fetch(url,{...(!body?{signal:controller.signal}:{}),cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const data=await r.json();if(!r.ok)throw Error(data.error??'The slide request failed');return data};
  const loadEditor=()=>{if(context.current?.revision===renderRevision&&context.current?.fileId===fileId)return Promise.resolve(context.current);if(!editorRequest)editorRequest=readJson('/api/presentation-editor?'+new URLSearchParams({artefact,revision:renderRevision,file:fileId})).then(c=>{context.current=c;return c}).finally(()=>{editorRequest=null});return editorRequest};
  const receive=async(e:MessageEvent)=>{
   if(e.source!==frame.current?.contentWindow||e.data?.type!=='sparks-presentation')return;const m=e.data;
   if(m.ready){ready=true;send()}if(m.reload)send();if(m.rendered){const firstRender=!rendered;rendered=true;clearTimeout(timer);if(firstRender&&context.current?.revision===renderRevision&&context.current?.fileId===fileId)post({type:'sparks-editor-context',preload:true,context:context.current})}if(m.warning)setWarning(String(m.warning).slice(0,200));if(m.error){clearTimeout(timer);setError(String(m.error).slice(0,250))}
   if(typeof m.dirty==='boolean')setNativeDraftDirty(m.dirty);
   if(m.editorOpen){if(!canEdit)return;try{context.current=await loadEditor();post({type:'sparks-editor-context',context:context.current})}catch(e){post({type:'sparks-editor-error',error:e instanceof Error?e.message:'Could not open the editor'})}}
   if(m.save){
    if(!canEdit||saving.current){post({type:'sparks-editor-error',fileId,error:!canEdit?'Editing is no longer available.':'Wait for the current save to finish.'});return}saving.current=true;
    try{const c=context.current;if(!c||c.revision!==renderRevision||c.fileId!==fileId||m.editorRevision!==c.revision||m.fileVersion!==c.version)throw Error('The saved version changed. Keep your draft and reload before saving.');
     const result=await readJson('/api/presentation-edit',{artefact,fileId,expectedHead:c.revision,fileVersion:c.version,requestId:m.requestId,mode:m.mode??'edit',...(m.mode==='undo'||m.mode==='redo'?{}:['palette','framework'].includes(m.mode)?{definitions:m.definitions,...(m.mode==='framework'?{frameworkId:m.frameworkId}:{}),checkpoint:!!m.checkpoint}:{slideId:m.slideId,changes:m.changes,checkpoint:!!m.checkpoint})});
     if(current.current.fileId===fileId){setNativeDraftDirty(false);post({type:'sparks-editor-saved',fileId,revision:result.revision});setSavedHead({fileId,revision:result.revision})}current.current.onSaved?.();
    }catch(e){post({type:'sparks-editor-error',fileId,error:e instanceof Error?e.message:'Could not save the slide'})}finally{saving.current=false}
   }
  };
  window.addEventListener('message',receive);
  if(canEdit)void loadEditor().then(c=>{if(!controller.signal.aborted&&rendered)post({type:'sparks-editor-context',preload:true,context:c})}).catch(()=>{});
  const read=async(url:string)=>{const r=await fetch(url,{signal:controller.signal,cache:'no-store'});if(!r.ok)throw Error('Could not load the presentation. Check your access and try again.');return r.arrayBuffer()};
  void (async()=>{try{const bytes=await read(renderSrc),fonts=await Promise.all(families.flatMap(family=>['Regular','Bold'].map(async weight=>({family:family==='PlusJakartaSans'?'Plus Jakarta Sans':'JetBrains Mono',source:await read('/presentation-fonts/'+family+'-'+weight+'.ttf'),descriptors:{weight:weight==='Bold'?'700':'400'}}))));if(controller.signal.aborted)return;payload={type:'sparks-presentation-load',bytes,fonts,key:fileId,revision:renderRevision,inventory,canEdit};send()}catch(e){if(!controller.signal.aborted){clearTimeout(timer);setError(e instanceof Error?e.message:'Could not load the presentation.')}}})();
  post({type:'sparks-presentation-probe'});
  return()=>{clearTimeout(timer);controller.abort();payload=null;window.removeEventListener('message',receive)};
 },[renderSrc,fileId,retry,canEdit]);
 useEffect(()=>post({type:'sparks-editor-busy',busy}),[busy]);
 useEffect(()=>post({type:'sparks-presentation-inventory',key:fileId,inventory}),[inventory,fileId]);
 return <div className="native-presentation">{error&&<div role="alert">{error} <button onClick={()=>setRetry(n=>n+1)}>Retry preview</button></div>}{warning&&!error&&<p role="status">{warning}</p>}<iframe ref={frame} referrerPolicy="no-referrer" style={{visibility:error?'hidden':'visible'}} key={retry} title="PowerPoint preview" sandbox="allow-scripts" src="/presentation-viewer.html"/></div>;
}
