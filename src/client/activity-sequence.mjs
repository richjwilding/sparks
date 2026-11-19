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
