let dirty=false;
export const nativeDraftDirty=()=>dirty;
export function setNativeDraftDirty(value:boolean){dirty=value;}
export function confirmNativeNavigation(){if(!dirty)return true;if(!window.confirm('Discard your unsaved document edits?'))return false;dirty=false;return true;}
