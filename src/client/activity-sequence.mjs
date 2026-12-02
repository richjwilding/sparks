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

// Bound each disclosure even when a long sequence has no narrative updates.
export function activityBatches(notes,steps){
 const batches=[];
 for(const group of activitySequence(notes,steps)){
  const count=group.steps.length;
  for(let start=0;start<Math.max(1,count);start+=8){
   const batch=group.steps.slice(start,start+8);
   const note=start+8>=count?group.note:undefined;
   const first=batch[0]??note;
   batches.push({key:(batch.length?'step:':'note:')+first.id+':'+(first.order??''),steps:batch,note});
  }
 }
 return batches;
}

// Anchor standalone activity to its request. Walk back from the newest messages
// when pairing legacy prompts because the server only returns recent turns.
export function chatTimeline(messages,turns,sharedMessages=[]){
 // A continuation has an execution timer of its own, but the chat shows one activity.
 // Older saved continuations need their start recovered from the parent turn.
 const byId=new Map(turns.map(turn=>[turn.id,turn]));
 const displayed=new Map();
 for(const turn of turns){
  if(!turn.automaticContinuation)continue;
  let parent=turn;
  const seen=new Set();
  while(!parent.activityStarted&&parent.automaticContinuation&&byId.has(parent.resumeOf)&&!seen.has(parent.id)){
   seen.add(parent.id);parent=byId.get(parent.resumeOf);
  }
  const start=parent.activityStarted??parent.started;
  if(Number.isFinite(start)&&Number.isFinite(turn.started)&&start<turn.started){
   displayed.set(turn.id,{...turn,started:start,durationMs:Number.isFinite(turn.durationMs)?turn.started-start+turn.durationMs:undefined});
  }
 }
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
 const continuations=new Map(turns.filter(t=>t.automaticContinuation).map(t=>[t.resumeOf,t.id]));
 const pending=new Map(turns.filter(turn=>turn.kind!=='manual'&&!continuations.has(turn.id)&&
  (turn.status==='running'||turn.status==='paused'||turn.buildPlan&&turn.status==='interrupted'||turn.progress)&&!answers.has(turn.id)&&!answers.has(turn.id+':assistant')).map(turn=>[turn.id,displayed.get(turn.id)??turn]));
 const timeline=[];
 for(const message of messages){
  const duration=message.role==='assistant'?displayed.get(message.turnId??message.id.replace(/:assistant$/,''))?.durationMs:undefined;
  timeline.push({kind:'message',message:duration===undefined?message:{...message,durationMs:duration}});
  if(message.role!=='user')continue;
  let id=message.turnId??matches.get(message.id);
  const seen=new Set();
  while(continuations.has(id)&&!seen.has(id)){seen.add(id);id=continuations.get(id)}
  if(pending.has(id)){
   timeline.push({kind:'turn',turn:pending.get(id)});
   pending.delete(id);
  }
 }
 for(const turn of pending.values())timeline.push({kind:'turn',turn});
 return timeline;
}
