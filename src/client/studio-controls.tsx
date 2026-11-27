import React,{useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {X} from 'lucide-react';

export function DialogHeader({title,id,close,label,disabled=false}:{title:string;id?:string;close:()=>void;label?:string;disabled?:boolean}){
 return <header className="studio-dialog-header"><h2 id={id}>{title}</h2><button type="button" aria-label={label??'Close '+title} disabled={disabled} onClick={close}><X size={16}/></button></header>;
}

type Decision={title:string;message:string;action:string};
function DecisionDialog({decision,finish}:{decision:Decision;finish:(value:boolean)=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{ref.current?.showModal()},[]);
 return <dialog ref={ref} className="studio-decision" aria-label={decision.title} onCancel={e=>{e.preventDefault();finish(false)}}>
  <DialogHeader title={decision.title} close={()=>finish(false)}/><p>{decision.message}</p>
  <footer><button autoFocus onClick={()=>finish(false)}>Cancel</button><button onClick={()=>finish(true)}>{decision.action}</button></footer>
 </dialog>;
}
export function confirmAction(decision:Decision):Promise<boolean>{
 const previous=document.activeElement;
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 return new Promise(resolve=>{root.render(<DecisionDialog decision={decision} finish={value=>{
  root.unmount();host.remove();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true});resolve(value);
 }}/>);});
}
