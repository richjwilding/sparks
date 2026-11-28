import {confirmAction} from './studio-controls';

let dirty=false;
export const nativeDraftDirty=()=>dirty;
export function setNativeDraftDirty(value:boolean){dirty=value}
export async function confirmNativeNavigation(){
 return !dirty||await confirmAction({title:'Discard unsaved document edits?',message:'Leaving this document will discard your unsaved changes.',action:'Discard changes'});
}

export function guardDocumentNavigation(){
 let pending=false,allowed:HTMLElement|null=null,active=true;
 const beforeUnload=(event:BeforeUnloadEvent)=>{if(dirty){event.preventDefault();event.returnValue=''}};
 const navigate=async(event:MouseEvent)=>{
  if(!dirty||!(event.target instanceof Element))return;
  const target=event.target.closest<HTMLElement>('.send');
  if(!target||target===allowed)return;
  event.preventDefault();event.stopImmediatePropagation();
  if(pending)return;
  pending=true;
  try{if(await confirmNativeNavigation()&&active&&target.isConnected){allowed=target;target.click()}}
  finally{allowed=null;pending=false}
 };
 window.addEventListener('beforeunload',beforeUnload);document.addEventListener('click',navigate,true);
 return ()=>{active=false;dirty=false;window.removeEventListener('beforeunload',beforeUnload);document.removeEventListener('click',navigate,true)};
}
