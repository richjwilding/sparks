import {randomUUID} from 'node:crypto';
import {Fault} from './data.mjs';

export const defaultChatModes={discuss:true,edit:false};
export const editBucket=(spark,thread)=>thread&&thread!=='original'?'thread/'+spark+'/'+thread:spark;
const chatKey=(spark,published)=>(published?'viewer-chats:':'draft-chats:')+spark;
export async function chatTrash(store,user,spark,published=false){
 await store.authorize(user,spark,'view');
 return (await store.recordRead('operation',user,chatKey(spark,published))??[]).filter(t=>t.deletedAt);
}
export async function chatList(store,user,spark,published=false,c){
 await store.authorize(user,spark,'view',c);
 const key=chatKey(spark,published);
 return [{id:'original',type:published||(await store.artefact(spark,c))?.kind==='dashboard'?'discuss':'edit',title:'Original chat'},...(await store.recordRead('operation',user,key,c)??[]).filter(t=>!t.deletedAt)];
}
export async function getChat(store,user,spark,id='original',published=false,c){
 const chat=(await chatList(store,user,spark,published,c)).find(t=>t.id===id);
 if(!chat)throw new Fault(404,'Chat unavailable');
 return chat;
}
export async function newChat(store,user,spark,type,title,published=false){
 if(!['edit','discuss'].includes(type)||published&&type!=='discuss'||typeof title!=='string'||!title.trim()||title.length>100)throw new Fault(400,'Choose a chat type and a title of up to 100 characters');
 return store.recordTransaction(spark,user,async c=>{
  await store.authorize(user,spark,type==='edit'?'edit':'view',c);
  const key=chatKey(spark,published),chats=await store.recordRead('operation',user,key,c)??[];
  const chat={id:randomUUID(),title:title.trim(),type,createdAt:new Date().toISOString()};
  await store.recordWrite('operation',user,key,[...chats,chat],c);
  return chat;
 });
}

export async function manageChat(store,user,spark,{id,action,confirmed,published=false},clearSession){
 if(id==='original')throw new Fault(400,'The original chat is permanent');
 if(!['trash','restore','purge'].includes(action)||action!=='restore'&&confirmed!==true)throw new Fault(400,'Confirm the chat deletion');
 return store.recordTransaction(spark,user,async c=>{
  await store.authorize(user,spark,'view',c);
  const key=chatKey(spark,published),chats=await store.recordRead('operation',user,key,c)??[];
  const chat=chats.find(t=>t.id===id);
  if(!chat)throw new Fault(404,'Chat unavailable');
  if(action==='purge'&&!chat.deletedAt)throw new Fault(409,'Move the chat to Trash first');
  if(action==='restore'&&!chat.deletedAt||action==='trash'&&chat.deletedAt)return {id};
  if(action!=='restore'&&await store.chatRunning(user,spark,id,published,c))throw new Fault(409,'Wait for the current chat request to finish');
  let next;
  if(action==='purge'){
   if(!published&&chat.type==='edit')await clearSession?.(user,spark,id);
   const buckets=[published?'published-'+spark+'/'+id:'discussion/'+spark+'/'+id];
   if(!published)buckets.push(editBucket(spark,id));
   await store.purgeChatHistory(user,spark,id,published,buckets,c);
   next=chats.filter(t=>t.id!==id);
  }else{
   const {deletedAt,...active}=chat;
   next=chats.map(t=>t.id!==id?t:action==='restore'?active:{...active,deletedAt:new Date().toISOString()});
  }
  await store.recordWrite('operation',user,key,next,c);
  return {id};
 });
}
