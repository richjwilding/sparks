import React,{useEffect,useRef} from 'react';
import {DialogHeader} from './studio-controls';
export function ReviewDialog({onClose,onStart}:{onClose:()=>void;onStart:(interactive:boolean)=>void}){
 const dialog=useRef<HTMLDialogElement>(null);useEffect(()=>{dialog.current?.showModal()},[]);
 return <dialog ref={dialog} aria-labelledby="review-title" className="review-dialog" onCancel={onClose}><DialogHeader id="review-title" title="Review Spark" close={onClose}/><p>Open the saved version with your live data. Your current preview and unsaved edits stay here.</p><div className="native-review-options"><button onClick={()=>onStart(false)}><strong>Review design</strong><small>Inspect the saved layout and content.</small></button><button onClick={()=>onStart(true)}><strong>Test controls</strong><small>Try interactions in a separate view. Saves and new analyses are blocked.</small></button></div></dialog>;
}
