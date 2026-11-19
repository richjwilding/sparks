import {useCallback,useEffect,useRef,useState} from 'react';
// Cheap controls update immediately; expensive rendering trails rapid input,
// with a maximum wait so a long colour-picker gesture still gets feedback.
export function usePreviewDebounce<T>(source:T,delay=150,maxWait=400):[T,(value:T)=>void]{
 const [value,setValue]=useState(source),latest=useRef(source),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),deadline=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);latest.current=source;
 const cancel=useCallback(()=>{clearTimeout(timer.current);clearTimeout(deadline.current);timer.current=undefined;deadline.current=undefined},[]);
 const flush=useCallback((next:T)=>{cancel();setValue(next)},[cancel]);
 useEffect(()=>{if(source===value)return;clearTimeout(timer.current);const apply=()=>flush(latest.current);timer.current=setTimeout(apply,delay);if(!deadline.current)deadline.current=setTimeout(apply,maxWait)},[source,value,delay,maxWait,flush]);
 useEffect(()=>cancel,[cancel]);
 return [value,flush];
}
