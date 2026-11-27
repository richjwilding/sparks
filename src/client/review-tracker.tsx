import {DialogHeader} from './studio-controls';
import {createPortal} from 'react-dom';
import React,{createContext,useContext,useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
type Status='pending'|'changes'|'approved';
export type ReviewItem={key:string;kind:'dataset'|'step'|'source'|'helper'|'python';title:string;description?:string;fingerprint:string;status:Status;version?:number;revision?:string;helperKeys?:string[];reads?:{file:string;start:number;end:number}[];step?:string;preparation?:string;analysis?:string;cell?:string;start?:number;end?:number;references?:{start:number;end:number}[];file?:string;history:{id:string;at:string;reviewer:string;status:Status;comment:string;fingerprint:string;version?:number;revision?:string}[]};
const labels={pending:'Needs review',changes:'Changes requested',approved:'Signed off'};
const decisionTime=new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
function DecisionByline({item}:{item:ReviewItem}){
 const entry=item.history[0];
 if(!entry||entry.fingerprint!==item.fingerprint)return null;
 return <small className="review-byline">{entry.reviewer} · <time dateTime={entry.at}>{decisionTime.format(new Date(entry.at))}</time></small>;
}
type Api=(path:string,body?:unknown)=>Promise<any>;
export function useReviewTracker(artefact:string,revision:string,version:number,enabled:boolean,api:Api,user?:string){
 const [focusKey,setFocusKey]=useState('');
 const scope=JSON.stringify([user,artefact,revision,version,enabled]);
 const [data,setData]=useState<{scope:string;items:ReviewItem[]}|null>(null),[error,setError]=useState('');
 const generation=useRef(0);
 async function load(){
  const token=++generation.current;
  try{const result=await api('/api/review-tracker',{artefact,action:'inspect'});
   if(token===generation.current){setData({scope,items:result.items});setError('')}}
  catch(e){if(token===generation.current){setData(null);setError((e as Error).message)}}
 }
 useEffect(()=>{setData(null);setError('');setFocusKey('');if(!enabled)return;void load();const timer=setInterval(()=>{if(!document.hidden)void load()},30000);return()=>{clearInterval(timer);generation.current++}},[scope]);
 async function save(item:ReviewItem,status:Status,comment:string,helpers:ReviewItem[]=[]){
  const token=generation.current;
  try{await api('/api/review-tracker',{artefact,action:'save',key:item.key,fingerprint:item.fingerprint,previous:item.history[0]?.id??null,status,comment,helpers:helpers.map(h=>({key:h.key,fingerprint:h.fingerprint,previous:h.history[0]?.id??null}))})}
  finally{if(token===generation.current)await load()}
 }
 return {focusKey,setFocusKey,items:data?.scope===scope?data.items:[],loaded:data?.scope===scope,error,save};
}
export const ReviewContext=createContext<(ReturnType<typeof useReviewTracker>&{openItem?:(item:ReviewItem)=>void})|null>(null);
export function ReviewControl({itemKey,version,revision,onOpenDataset,inlineCode}:{inlineCode?:string;itemKey:string;version?:number;revision?:string;onOpenDataset?:(name:string)=>void}){
 const tracker=useContext(ReviewContext),item=tracker?.items.find(i=>i.key===itemKey);
 const helpers=tracker?.items.filter(i=>item?.helperKeys?.includes(i.key))??[];
 const [openedHelpers,setOpenedHelpers]=useState<ReviewItem[]>([]);
 const opened=useRef<ReviewItem|null>(null);
 const [justReviewed,setJustReviewed]=useState(false);
 const [open,setOpen]=useState(false),[comment,setComment]=useState(''),[status,setStatus]=useState<Status>('approved'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{setOpen(false);setJustReviewed(false);setComment('');setError('')},[itemKey,item?.fingerprint]);
 const trigger=useRef<HTMLElement|null>(null),popup=useRef<HTMLDivElement>(null),popupId=useId();
 useLayoutEffect(()=>{
  const panel=popup.current,anchor=trigger.current;if(!open||!panel||!anchor)return;
  const position=()=>{
   const box=anchor.getBoundingClientRect(),gap=6,margin=8;
   const below=window.innerHeight-box.bottom-gap-margin,above=box.top-gap-margin;
   const up=panel.scrollHeight>below&&above>below;
   panel.style.maxHeight=Math.max(80,up?above:below)+'px';
   panel.style.left=Math.max(margin,Math.min(box.left,window.innerWidth-panel.offsetWidth-margin))+'px';
   panel.style.top=Math.max(margin,up?box.top-gap-panel.offsetHeight:box.bottom+gap)+'px';
  };
  panel.showPopover();position();(panel.querySelector('select')??panel.querySelector('button'))?.focus({preventScroll:true});
  const observer=new ResizeObserver(position);observer.observe(panel);observer.observe(anchor);
  window.addEventListener('resize',position);document.addEventListener('scroll',position,true);
  return()=>{observer.disconnect();window.removeEventListener('resize',position);document.removeEventListener('scroll',position,true);if(panel.matches(':popover-open'))panel.hidePopover()};
 },[open]);
 useEffect(()=>{
  if(!item||tracker?.focusKey!==itemKey||!trigger.current)return;
  trigger.current.focus({preventScroll:true});trigger.current.scrollIntoView({block:'nearest'});tracker.setFocusKey('');
 },[itemKey,item?.fingerprint,tracker?.focusKey]);
 if(!tracker||!item||(version!==undefined&&version!==item.version)||(revision!==undefined&&revision!==item.revision))return inlineCode??null;
 async function submit(group=false){
  if(!item||!tracker)return;setBusy(true);setError('');
  try{await tracker.save(opened.current??item,status,comment,group?openedHelpers:[]);setJustReviewed(status==='approved');setOpen(false);setComment('');trigger.current?.focus({preventScroll:true})}catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 const title=item.title+' · '+labels[item.status];
 function toggle(){if(!item)return;opened.current=item;setOpenedHelpers(helpers);setOpen(!open);setStatus(item.status==='pending'?'approved':item.status)}
 const form=open&&<div id={popupId} ref={popup} popover="auto" role="dialog" aria-label={'Review '+item.title} className="item-review-form" onToggle={e=>{if(e.newState==='closed')setOpen(false)}}><button className="item-review-close" type="button" aria-label="Close review" onClick={()=>{setOpen(false);trigger.current?.focus()}}>×</button><strong>{item.title}</strong><small>{item.version?'Saved version '+item.version:'Saved calculation'}{item.history.length>0&&item.history[0].fingerprint!==item.fingerprint?' · Changed since last review':''}</small>{onOpenDataset?<><DecisionByline item={item}/>{item.history[0]?.fingerprint===item.fingerprint&&item.history[0].comment&&<p>{item.history[0].comment}</p>}<button type="button" onClick={()=>{setOpen(false);onOpenDataset(item.title)}}>Open dataset reviewer</button></>:<><DecisionByline item={item}/><label>Status<select value={status} onChange={e=>setStatus(e.target.value as Status)}>{Object.entries(labels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
 <label>Review comment<textarea maxLength={2000} value={comment} onChange={e=>setComment(e.target.value)} rows={2}/></label><button disabled={busy} type="button" onClick={()=>void submit()}>{openedHelpers.length&&status==='approved'?'Sign off step only':'Save review'}</button>
 {!!openedHelpers.length&&status==='approved'&&<><ul>{openedHelpers.map(h=><li key={h.key}>{h.title} · {labels[h.status]}{tracker.items.filter(i=>i.helperKeys?.includes(h.key)).length>1?' · used by '+tracker.items.filter(i=>i.helperKeys?.includes(h.key)).map(i=>i.title).join(', '):''}</li>)}</ul><button type="button" disabled={busy} onClick={()=>void submit(true)}>Sign off step and {openedHelpers.length} {openedHelpers.length===1?'function':'functions'}</button></>}</>}{error&&<p role="alert">{error}</p>}
 {!!item.history.length&&<details><summary>Review history</summary>{item.history.map(entry=><p key={entry.id}><strong>{labels[entry.status]}</strong> · {entry.reviewer} · {new Date(entry.at).toLocaleString()}{entry.version?' · v'+entry.version:entry.revision?' · revision '+entry.revision.slice(0,8):''}{entry.fingerprint!==item.fingerprint?' · Earlier version':''}{entry.comment&&<><br/>{entry.comment}</>}</p>)}</details>}</div>;
 if(inlineCode!==undefined)return <><span ref={el=>{trigger.current=el}} className={'dataset-read-link '+item.status} role="button" tabIndex={0}
  title={title} aria-label={'Review '+title} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?popupId:undefined}
  onClick={toggle} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle()}}}>{inlineCode}</span>{form&&createPortal(form,document.body)}</>;
 return <div className="item-review"><button ref={el=>{trigger.current=el}} title={title} type="button" aria-haspopup="dialog" aria-controls={open?popupId:undefined} className={'review-chip '+item.status} aria-label={'Review '+item.title+' · '+labels[item.status]} aria-expanded={open} onClick={toggle}>{labels[item.status]}</button>
 {!!helpers.length&&<small className="helper-review-count">{helpers.filter(h=>h.status==='approved').length} of {helpers.length} functions signed off</small>}
 {justReviewed&&item.status==='approved'&&tracker.openItem&&tracker.items.some(i=>i.status!=='approved')&&<button onClick={()=>tracker.openItem?.(tracker.items.find(i=>i.status!=='approved')!)}>Next outstanding</button>}{form}</div>
}
export function ReviewDialog({onClose,onOpen}:{onClose:()=>void;onOpen:(item:ReviewItem)=>void}){
 const dialog=useRef<HTMLDialogElement>(null),tracker=useContext(ReviewContext);
 useEffect(()=>{dialog.current?.showModal()},[]);
 const [filter,setFilter]=useState('outstanding');
 const items=tracker?.items??[],approved=items.filter(i=>i.status==='approved').length;
 return <dialog ref={dialog} className="review-tracker-dialog" aria-labelledby="tracker-title" onCancel={onClose}><DialogHeader id="tracker-title" title="Review tracker" label="Close review tracker" close={onClose}/>{tracker?.loaded&&<p>{approved} of {items.length} signed off · {items.length-approved} outstanding</p>}
 <nav className="review-filters" aria-label="Review queue">{['outstanding','all'].map(f=><button aria-pressed={filter===f} key={f} onClick={()=>setFilter(f)}>{f==='all'?'All items':'Outstanding'}</button>)}</nav>{tracker?.loaded&&filter==='outstanding'&&items.length>0&&items.length===approved&&<p>Everything is signed off.</p>}
 {tracker?.error?<p role="alert">{tracker.error}</p>:!tracker?.loaded?<p>Loading review status…</p>:!items.length?<p>No saved extracts or code sections to review yet.</p>:Object.entries({dataset:'Data extracts',step:'Calculation steps',helper:'Calculation functions',python:'Python analysis',source:'Dashboard sections'}).map(([kind,title])=>{
 const group=items.filter(i=>i.kind===kind&&(filter==='all'||i.status!=='approved'));return group.length>0&&<section key={kind}><h3>{title}</h3>{group.map(i=><button className="review-tracker-row" key={i.key} onClick={()=>{tracker?.setFocusKey(i.key);onOpen(i)}}><span>{i.title.replaceAll('_',' ').replace(/([a-z])([A-Z])/g,'$1 $2')}{/[a-z][A-Z]|_/.test(i.title)&&<small>{i.title}</small>}{i.description&&<small>{i.description}</small>}<DecisionByline item={i}/></span><small className={'review-chip '+i.status}>{labels[i.status]}</small></button>)}</section>})}</dialog>
}
export function WholeFileReview({source,file,revision,sections,reads=[],onOpenDataset}:{source:string;file:string;revision:string;sections:ReviewItem[];reads?:{item:ReviewItem;start:number;end:number}[];onOpenDataset?:(name:string)=>void}){
 const ranges=sections.flatMap(item=>{
  if(item.revision!==revision||item.start===undefined||item.end===undefined||item.start<0||item.end<=item.start||item.end>source.length)return [];
  return [{item,start:item.start,end:item.end}];
 }).sort((a,b)=>a.start-b.start||b.end-a.end);
 // Line offsets anchor the annotations without splitting or wrapping source text.
 const lineStarts=[0];
 for(let i=0;i<source.length;i++)if(source[i]==='\n')lineStarts.push(i+1);
 function lineAt(offset:number){
  let low=0,high=lineStarts.length;
  while(low+1<high){const mid=Math.floor((low+high)/2);if(lineStarts[mid]<=offset)low=mid;else high=mid}
  return low;
 }
 let nextLabelLine=0;
 const annotations=ranges.map(({item,start,end})=>{
  const line=lineAt(start),height=lineAt(end-1)-line+1;
  const labelLine=Math.max(line,nextLabelLine);
  nextLabelLine=labelLine+2;
  return {item,line,height,labelLine};
 });
 const code:React.ReactNode[]=[];
 let cursor=0;
 for(const {item,start,end} of [...reads].sort((a,b)=>a.start-b.start||a.end-b.end)){
  if(start<cursor||end<=start||end>source.length)continue;
  code.push(source.slice(cursor,start),<ReviewControl key={start} itemKey={item.key} inlineCode={source.slice(start,end)} onOpenDataset={onOpenDataset}/>);
  cursor=end;
 }
 code.push(source.slice(cursor));
 return <div className="whole-file-review" role="region" aria-label={file+' source code'} tabIndex={0}>
  <div className="whole-file-layout" style={{minHeight:nextLabelLine+'lh'}}>
   <pre tabIndex={0} aria-label={file}>{code}</pre>
   {annotations.map(({item,line,height,labelLine})=><React.Fragment key={item.key+'/'+line+'/'+labelLine}>
    <span aria-hidden="true" className="source-review-rule" data-status={item.status} style={{top:line+'lh',height:height+'lh'}}/>
    <header className="source-review-marker" style={{top:labelLine+'lh'}}>
     <ReviewControl itemKey={item.key} revision={revision}/>
    </header>
   </React.Fragment>)}
  </div>
 </div>;
}
export function PythonReviews({name,version,cells}:{name:string;version:number;cells?:string[]}){
 const tracker=useContext(ReviewContext);
 return <>{tracker?.items.filter(i=>i.analysis===name&&(!cells||cells.includes(i.cell!))).map(i=><div key={i.key}><small>{i.title}</small><ReviewControl itemKey={i.key} version={version}/></div>)}</>
}
