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

const originalSharingKey=spark=>'original-chat-sharing:'+spark;
const originalReplyBucket=spark=>'original-chat-replies/'+spark;
const emptyOriginalSharing={version:0,grants:[]};
const invitationModes=new Set(['read','write']);
const validSharedSpark=spark=>typeof spark==='string'&&/^exp-[a-f0-9-]{36}$/.test(spark);

async function originalChatContext(store,user,spark,{allowMember=()=>true}={},c){
 if(!validSharedSpark(spark))throw new Fault(404,'Shared chat unavailable');
 const artefact=await store.artefact(spark,c);
 if(!artefact?.owner||artefact.deletedAt||!allowMember(await store.principal(user,c)))throw new Fault(404,'Shared chat unavailable');
 const policy=await store.recordRead('operation','',originalSharingKey(spark),c)??emptyOriginalSharing;
 const owner=artefact.owner===user,mode=owner?'write':policy.grants.find(grant=>grant.user===user)?.mode;
 if(mode)await store.authorize(user,artefact.sourceArtefact,'view',c);
 return {artefact,policy,owner,mode};
}

export async function originalChatSharing(store,user,spark,options,input){
 const requireOwner=async c=>{
  const context=await originalChatContext(store,user,spark,options,c);
  if(!context.owner)throw new Fault(403,'Only the Spark owner can share Original chat');
  return context;
 };
 if(input!==undefined){
  if(!Number.isSafeInteger(input?.expectedVersion)||!Array.isArray(input.grants)||input.grants.length>50)
   throw new Fault(400,'Invalid Original chat sharing settings');
  await store.recordTransaction(spark,user,async c=>{
   const {artefact,policy}=await requireOwner(c);
   if(input.expectedVersion!==policy.version)throw new Fault(409,'Chat sharing changed. Refresh and try again.');
   const seen=new Set();
   for(const g of input.grants){
    if(!g||Object.keys(g).length!==2||typeof g.user!=='string'||g.user===user||!invitationModes.has(g.mode)||seen.has(g.user))
     throw new Fault(400,'Choose one access level per person');
    seen.add(g.user);
    const principal=await store.principal(g.user,c);
    if(principal.id!==g.user||!options?.allowMember?.(principal))throw new Fault(403,'Person is outside this workspace');
    await store.authorize(g.user,artefact.sourceArtefact,'view',c);
   }
   await store.recordWrite('operation','',originalSharingKey(spark),{version:policy.version+1,grants:input.grants},c);
  });
 }
 const {artefact,policy}=await requireOwner();
 const people=[];
 for(const p of await store.principalList()){
  if(p.id===user||!options?.allowMember?.(p))continue;
  try{await store.authorize(p.id,artefact.sourceArtefact,'view')}
  catch(error){if(error.status===403)continue;throw error}
  people.push({id:p.id,label:p.label??p.verifiedEmail??p.id});
 }
 await requireOwner();
 return {...policy,people:people.sort((a,b)=>a.label.localeCompare(b.label))};
}

export async function sharedOriginalChat(store,user,spark,options,{before,reply,requestId}={}){
 const requireAccess=async c=>{
  const ctx=await originalChatContext(store,user,spark,options,c);
  if(!ctx.mode)throw new Fault(404,'Shared chat unavailable');
  return ctx;
 };
 if(reply!==undefined){
  if(typeof reply!=='string'||!reply.trim()||reply.length>12000||typeof requestId!=='string'||!/^[a-f0-9-]{36}$/.test(requestId))
   throw new Fault(400,'Enter a reply of up to 12,000 characters');
  await store.recordTransaction(spark,user,async c=>{
   const {artefact,mode}=await requireAccess(c);
   if(mode!=='write')throw new Fault(403,'Write access to this chat is required');
   const receipt='original-chat-reply:'+spark+':'+requestId,text=reply.trim();
   const existing=await store.recordRead('operation',user,receipt,c);
   if(existing){if(existing.text!==text)throw new Fault(409,'Reply request was already used');return}
   const principal=await store.principal(user,c);
   await store.message(artefact.owner,originalReplyBucket(spark),{id:'original-reply:'+spark+':'+user+':'+requestId,role:'user',text,
    author:principal.label??principal.verifiedEmail??'Collaborator',created:new Date().toISOString()},c);
   await store.recordWrite('operation',user,receipt,{text},c);
  });
 }
 const {artefact}=await requireAccess(),owner=artefact.owner;
 const bucket=artefact.kind==='dashboard'?'discussion/'+spark:editBucket(spark,'original');
 const [history,replies]=await Promise.all([store.messages(owner,bucket),store.messages(owner,originalReplyBucket(spark))]);
 const textMessages=history.filter(m=>['user','assistant'].includes(m.role)&&typeof m.text==='string'&&m.text.trim());
 const end=before===undefined?textMessages.length:Number(before);
 if(!Number.isSafeInteger(end)||end<0||end>textMessages.length)throw new Fault(400,'Invalid chat page');
 const start=Math.max(0,end-10);
 const {mode,owner:isOwner}=await requireAccess();
 return {title:artefact.title,mode,owner:isOwner,before:start||null,
  messages:textMessages.slice(start,end).map(({id,role,text})=>({id,role,text})),
  replies:replies.slice(-100).map(({id,author,text,created})=>({id,author,text,created}))};
}
