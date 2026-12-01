import {useEffect} from 'react';

let notify:((visible:boolean)=>void)|undefined;
let mounted=0;

// The preview host owns the themed artwork and renders one indicator for the frame.
export function onDataLoadingChange(listener:(visible:boolean)=>void){notify=listener}

export function DataLoading(){
 useEffect(()=>{
  if(++mounted===1)notify?.(true);
  return ()=>{if(--mounted===0)notify?.(false)};
 },[]);
 return null;
}
