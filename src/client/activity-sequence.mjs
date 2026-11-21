// Ordering is recorded by the public progress projection, never inferred from prose.
// Older saved turns have no ordering: retain their steps together before the notes.
export function activitySequence(notes,steps){
 const events=[...steps.map(step=>({step,order:step.order})),...notes.map(note=>({note,order:note.order}))];
 if(events.every(e=>Number.isSafeInteger(e.order)))events.sort((a,b)=>a.order-b.order);
 const groups=[];let pending=[];
 for(const event of events){if(event.step)pending.push(event.step);else{groups.push({key:'note:'+event.note.id,steps:pending,note:event.note});pending=[]}}
 if(pending.length)groups.push({key:'steps:'+pending[0].id,steps:pending});
 return groups;
}

// Anchor standalone activity to its request. Walk back from the newest messages
// when pairing legacy prompts because the server only returns recent turns.
export function chatTimeline(messages,turns,sharedMessages=[]){
 const requestIds=new Set(messages.filter(message=>message.role==='user'&&message.turnId).map(message=>message.turnId));
 const answers=new Set(messages.filter(message=>message.role==='assistant').flatMap(message=>[message.turnId,message.id]));
 for(const message of sharedMessages)answers.add(message.id);
 const legacy=turns.filter(turn=>turn.kind!=='manual'&&!requestIds.has(turn.id));
 const matches=new Map();
 for(const message of [...messages].reverse()){
  if(message.role!=='user'||message.turnId)continue;
  const index=legacy.findLastIndex(turn=>turn.prompt===message.text);
  if(index!==-1)matches.set(message.id,legacy.splice(index,1)[0].id);
 }
 const pending=new Map(turns.filter(turn=>turn.kind!=='manual'&&
  (turn.status==='running'||turn.progress)&&!answers.has(turn.id)&&!answers.has(turn.id+':assistant')).map(turn=>[turn.id,turn]));
 const timeline=[];
 for(const message of messages){
  timeline.push({kind:'message',message});
  if(message.role!=='user')continue;
  const id=message.turnId??matches.get(message.id);
  if(pending.has(id)){
   timeline.push({kind:'turn',turn:pending.get(id)});
   pending.delete(id);
  }
 }
 for(const turn of pending.values())timeline.push({kind:'turn',turn});
 return timeline;
}
