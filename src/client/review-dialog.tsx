import React,{useEffect,useRef} from 'react';
export function ReviewDialog({onClose,onStart}:{onClose:()=>void;onStart:(interactive:boolean)=>void}){
 const dialog=useRef<HTMLDialogElement>(null);useEffect(()=>{dialog.current?.showModal()},[]);
 return <dialog ref={dialog} aria-labelledby="review-title" className="review-dialog" onCancel={onClose}><h2 id="review-title">Review Spark</h2><p>Inspect the saved Spark with your live data in a separate view. Your open preview stays where it is.</p><p>Saves and new analysis are blocked. Unsaved state in your open preview is not copied.</p><div><button onClick={()=>onStart(false)}>Review design</button><button onClick={()=>onStart(true)}>Test controls</button><button onClick={onClose}>Cancel</button></div></dialog>;
}
