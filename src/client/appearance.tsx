import React,{useSyncExternalStore} from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import {Check} from 'lucide-react';

const choices={system:'System',light:'Light',dark:'Dark'} as const;
type Choice=keyof typeof choices;
const storageKey='sparks.appearance';
const system=window.matchMedia('(prefers-color-scheme: dark)');
const motion=window.matchMedia('(prefers-reduced-motion: no-preference)');
function read():Choice {
 try {const value=localStorage.getItem(storageKey);if(value==='light'||value==='dark')return value} catch {}
 return 'system';
}
let choice=read();
const listeners=new Set<()=>void>();
let generation=0;
function apply(animate:boolean){
 const revision=++generation;
 const root=document.documentElement;
 const mode=choice==='system'?(system.matches?'dark':'light'):choice;
 if(root.dataset.appearance===mode)return;
 const update=()=>{
  if(revision!==generation)return;
  root.dataset.appearance=mode;root.style.colorScheme=mode;
  document.querySelectorAll<HTMLIFrameElement>('iframe[title="Spark preview"],iframe[title="Published Spark"]').forEach(sendPreviewAppearance);
 };
 if(animate&&motion.matches&&document.startViewTransition)document.startViewTransition(update);
 else {
  update();
  if(animate&&motion.matches)root.animate?.([{opacity:.82},{opacity:1}],{duration:180,easing:'ease-out'});
 }
}
export function sendPreviewAppearance(frame:HTMLIFrameElement|null){
 if(!frame)return;
 const binding=new URL(frame.src).pathname.match(/^\/preview\/([a-f0-9]{64})\//)?.[1];
 if(binding)frame.contentWindow?.postMessage({channel:'spark-appearance',binding,mode:document.documentElement.dataset.appearance},'*');
}
apply(false);
system.addEventListener('change',()=>apply(true));
function changed(){apply(true);for(const listener of listeners)listener()}
window.addEventListener('storage',event=>{if(event.key===storageKey||event.key===null){choice=read();changed()}});
function select(value:string){
 if(value!=='system'&&value!=='light'&&value!=='dark')return;
 choice=value;try{localStorage.setItem(storageKey,value)}catch{}changed();
}
const subscribe=(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn)}};
export function AppearancePicker({menu=false}:{menu?:boolean}){
 const current=useSyncExternalStore(subscribe,()=>choice);
 if(menu)return <><Menu.Separator/><Menu.Label>Appearance</Menu.Label><Menu.RadioGroup aria-label="Appearance" value={current} onValueChange={select}>
 {Object.entries(choices).map(([key,label])=><Menu.RadioItem key={key} value={key}>{label}<Menu.ItemIndicator><Check size={14}/></Menu.ItemIndicator></Menu.RadioItem>)}</Menu.RadioGroup></>;
 return <label>Appearance <select value={current} onChange={e=>select(e.target.value)}>{Object.entries(choices).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>;
}
