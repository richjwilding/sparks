import {randomUUID} from 'node:crypto';
import {Fault} from './data.mjs';

export const defaultChatModes={discuss:true,edit:false};
export const editBucket=(spark,thread)=>thread&&thread!=='original'?'thread/'+spark+'/'+thread:spark;
export async function chatList(store,user,spark,published=false,c){
 await store.authorize(user,spark,'view',c);
 const key=(published?'viewer-chats:':'draft-chats:')+spark;
 return [{id:'original',type:published?'discuss':'edit',title:'Original chat'},...(await store.recordRead('operation',user,key,c)??[])];
}
export async function getChat(store,user,spark,id='original',published=false){
 const chat=(await chatList(store,user,spark,published)).find(t=>t.id===id);
 if(!chat)throw new Fault(404,'Chat unavailable');
 return chat;
}
export async function newChat(store,user,spark,type,title,published=false){
 if(!['edit','discuss'].includes(type)||published&&type!=='discuss'||typeof title!=='string'||!title.trim()||title.length>100)throw new Fault(400,'Choose a chat type and a title of up to 100 characters');
 return store.recordTransaction(spark,user,async c=>{
  await store.authorize(user,spark,type==='edit'?'edit':'view',c);
  const chats=await chatList(store,user,spark,published,c);
  const chat={id:randomUUID(),title:title.trim(),type,createdAt:new Date().toISOString()};
  await store.recordWrite('operation',user,(published?'viewer-chats:':'draft-chats:')+spark,[...chats.slice(1),chat],c);
  return chat;
 });
}
