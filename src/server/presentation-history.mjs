import {randomUUID} from 'node:crypto';
import {Fault} from './data.mjs';
export const MANUAL_IDLE_MS=120000;
export function canContinueManual(previous,{user,fileId,at=Date.now(),pinned=false}={}){
 const b=previous?.manualBatch;return !!(b&&!b.closed&&!pinned&&b.user===user&&b.fileId===fileId&&at>=b.lastEditAt&&at-b.lastEditAt<MANUAL_IDLE_MS);
}
// Every accepted save is immutable and durable. History groups these working revisions.
export function manualBatch(previous,{user,fileId,at=Date.now(),checkpoint=false,mode='edit',pinned=false,summary='Manual slide edits'}={}){
 if(!user||!fileId||!Number.isFinite(at)||!['edit','undo','redo'].includes(mode))throw new Fault(400,'Invalid manual editing session');
 const continuing=canContinueManual(previous,{user,fileId,at,pinned})&&!checkpoint;
 if(mode!=='edit'&&!continuing)throw new Fault(409,'This editing session has ended; use History to restore a saved version.');
 const old=continuing?previous.manualBatch:null,undo=[...(old?.undo??[])],redo=[...(old?.redo??[])];
 if(mode==='undo'){if(!undo.length)throw new Fault(409,'Nothing to undo');undo.pop();redo.push(previous.id)}
 else if(mode==='redo'){if(!redo.length)throw new Fault(409,'Nothing to redo');redo.pop();undo.push(previous.id)}
 else{if(previous)undo.push(previous.id);redo.length=0}
 return {id:old?.id??randomUUID(),user,fileId,firstEditAt:old?.firstEditAt??at,lastEditAt:at,edits:(old?.edits??0)+1,summary,closed:checkpoint,undo:undo.slice(-100),redo:redo.slice(-100)};
}
