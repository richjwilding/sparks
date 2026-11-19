import {randomUUID} from 'node:crypto';
import {Fault} from './data.mjs';
// Cursor payloads stay small. Per-walk deduplication and short-lived page
// snapshots remain server-side; a replay reads the same position/seen prefix.
export function openWalk(gateway,input,binding,queries){
 gateway.liveWalks??=new Map();const now=Date.now();let walk,page=0;
 if(input.cursor){const c=gateway.signer.decode(input.cursor);if(c.binding!==binding)throw new Fault(403,'Continuation belongs to another live query');walk=gateway.liveWalks.get(c.walk);page=c.page;if(!walk||walk.binding!==binding||!Number.isInteger(page)||!walk.pages.has(page))throw new Fault(400,'Invalid or expired live query continuation')}
 else{walk={id:randomUUID(),binding,seen:new Map(),upstream:new Map(),pages:new Map([[0,{position:{next:0,plans:queries.map(()=>({offset:0,hit:null,chunk:0,done:false}))},expires:now+60000}]])};gateway.liveWalks.set(walk.id,walk)}
 const position=structuredClone(walk.pages.get(page).position);return {walk,page,position};
}
export function nextWalk(gateway,walk,page,position,more){const now=Date.now();clearTimeout(walk.timer);walk.timer=setTimeout(()=>gateway.liveWalks.delete(walk.id),60000);walk.timer.unref?.();for(const [n,v]of walk.pages)if(v.expires<now)walk.pages.delete(n);if(!more)return null;walk.pages.set(page+1,{position:structuredClone(position),expires:now+60000});return gateway.signer.encode({binding:walk.binding,walk:walk.id,page:page+1,expires:now+60000})}
