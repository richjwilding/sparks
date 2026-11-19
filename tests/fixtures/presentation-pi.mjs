// Scripted Pi transport only. The document worker, persistence and HTTP/browser paths are real.
import {readFileSync} from 'node:fs';
import {PiPool} from '../../src/server/pi.mjs';
export function presentationPiFixture(){
 if(!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Presentation fixture requires disposable state');
 const real=PiPool.prototype.create;
 PiPool.prototype.create=async function(user,artefact,token,model,kind){
  if(kind!=='presentation')return real.call(this,user,artefact,token,model,kind);
  const key=user+':'+artefact;if(this.sessions.has(key))return this.sessions.get(key);
  const invoke=async(operation,payload)=>{const r=await fetch(this.toolUrl,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({operation,payload})});const data=await r.json();if(!r.ok)throw Error(data.error);return data};
  const session={key,token,modelId:model.id,model:'fixture/presentation',rpc:{command:async name=>name==='get_state'?{model:{provider:'fixture',id:'presentation'}}:{},close(){},prompt:async(message,{onEvent})=>{
   const emit=e=>onEvent?.(e);emit({type:'message_start',message:{role:'assistant'}});
   const current=await invoke('source',{}),editing=current.project?.files?.length>0,tool=editing?'edit_presentation':'create_presentation';emit({type:'tool_execution_start',toolName:tool,toolCallId:'native'});
   if(message.includes('connected presentation fixture')){
    const schema=await invoke('schema',{});if(!schema.datasets.includes('annual'))throw Error('Missing selected dataset');const result=await invoke('query',{dataset:'annual',metric:'revenue',period:'FY2025',limit:2});if(!result.rows.length)throw Error('Connected data read was empty');const row=result.rows[0];await invoke('presentation-create',{name:'Sourced company comparison',plan:{mode:'canvas',slides:[{title:'Company source snapshot',notes:'Synthetic dataset annual, FY2025, first query page; not a complete inventory.',elements:[{type:'text',name:'Source fact',x:1,y:2,w:10,h:2,text:'Captured source value: '+String(row.value),fontSize:24}]}]}});const captured=await invoke('presentation-research',{read:0,rowLimit:1});if(captured.rows[0].value!==row.value||!captured.captured)throw Error('Captured evidence changed');emit({type:'tool_execution_end',toolName:tool,toolCallId:'native',isError:false});emit({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'Your presentation uses the captured company source data.'}]}});return;
   }
   if(message.includes('batched canvas fixture')||current.prepared?.status==='assembling'){
    let prepared=current.prepared;const initial=!prepared;
    if(initial){prepared=await invoke('presentation-begin',{name:'Batched source facts',footer:'Synthetic assembly test',slides:[{title:'Saved in parts',batchCount:3,notesRequired:true}]});}
    const region=i=>({draftId:prepared.draftId,slide:0,batch:i,elements:[{type:'text',name:'region-'+i,x:1,y:2+i,w:10,h:.6,text:['First source fact 123','Second source fact 456','Third source fact 789'][i],fontSize:18}]});
    if(initial){await Promise.all([invoke('presentation-append',region(1)),invoke('presentation-append',region(0))]);prepared=(await invoke('source',{})).prepared;const replay=await invoke('presentation-append',region(1));if(!replay.replayed)throw Error('Batch replay was not idempotent');let rejected=false;try{await invoke('presentation-append',{...region(0),elements:[{...region(0).elements[0],x:12,w:2}]})}catch{rejected=true}if(!rejected)throw Error('Invalid region accepted');if(message.includes('pause')){const e=Error('Prepared assembly pause fixture');e.code='BUILD_TIMEOUT';throw e}}
    for(const index of prepared.assembly.slides[0].missingBatches)prepared=await invoke('presentation-append',region(index));
    prepared=await invoke('presentation-notes',{draftId:prepared.draftId,slide:0,notes:'Preserve source facts 123, 456 and 789. Reviewer said "ready". Synthetic evidence only.'});
    const update=await invoke('presentation-finish',{draftId:prepared.draftId,expectedVersion:prepared.expectedVersion});if(!update.file)throw Error('Native finish did not return a file');
    emit({type:'tool_execution_end',toolName:tool,toolCallId:'native',isError:false});emit({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'Your batched presentation is ready.'}]}});return;
   }
   if(current.prepared?.status&&current.prepared.status!=='ready'){
    const prepared=await invoke('presentation-recovery',{action:'read',draftId:current.prepared.draftId});
    await invoke('presentation-recovery',{action:'repair',draftId:prepared.draftId,expectedVersion:prepared.expectedVersion,patches:[{op:'replace',path:'/plan/slides/0/elements/0/h',value:2}]});
    emit({type:'tool_execution_end',toolName:tool,toolCallId:'native',isError:false});emit({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'The saved slide layout is repaired and ready.'}]}});return;
   }
   if(message.includes('layout recovery fixture')||message.includes('layout choice fixture')||message.includes('layout pause fixture')||message.includes('layout exhaustion fixture')||message.includes('layout nudge fixture')){
    const result=await invoke('presentation-create',{name:'Prepared comparison',plan:{mode:'canvas',slides:[{title:'Synthetic layout recovery',elements:[{type:'text',name:'Crowded region',x:1,y:2,w:1.5,h:.08,fontSize:9,text:'These source facts and the supplied number 123 must stay in the slide while the layout is repaired.'}]}]}});
    if(result.status!=='needs_repair')throw Error('Expected structured fitting feedback');
    if(message.includes('layout nudge fixture')){emit({type:'tool_execution_end',toolName:tool,toolCallId:'native',isError:false});emit({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'Initial attempt ended without a checked layout.'}]}});return}
    if(message.includes('layout exhaustion fixture')||message.includes('layout nudge fixture')){const one=await invoke('presentation-recovery',{action:'repair',draftId:result.draftId,expectedVersion:result.expectedVersion,patches:[{op:'replace',path:'/plan/slides/0/elements/0/h',value:.09}]});await invoke('presentation-recovery',{action:'repair',draftId:one.draftId,expectedVersion:one.expectedVersion,patches:[{op:'replace',path:'/plan/slides/0/elements/0/h',value:.1}]});return}
    if(message.includes('layout choice fixture')){await invoke('presentation-recovery',{action:'decision',draftId:result.draftId,expectedVersion:result.expectedVersion,summary:'This single slide needs more room. How should I lay out the complete comparison?',options:['Split into two slides, preserving all content','Keep one slide and reflow the crowded region']});return}
    if(message.includes('layout pause fixture')||message.includes('layout exhaustion fixture')||message.includes('layout nudge fixture')){const e=Error('Prepared layout pause fixture');e.code='BUILD_TIMEOUT';throw e}
    await invoke('presentation-recovery',{action:'repair',draftId:result.draftId,expectedVersion:result.expectedVersion,patches:[{op:'replace',path:'/plan/slides/0/elements/0/h',value:2}]});
    emit({type:'tool_execution_end',toolName:tool,toolCallId:'native',isError:false});emit({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'The complete slide is ready after adjusting its layout.'}]}});return;
   }
   if(!editing){const plan=JSON.parse(readFileSync('src/worker/office/resources/template-gallery.json'));plan.slides=plan.slides.slice(0,3);await invoke('presentation-create',{name:'Project update',plan})}
   else{const file=await invoke('presentation-inspect',{}),slide=file.inventory[0],old=slide.text.find(x=>x.name.endsWith('.title')).text;await invoke('presentation-edit',{fileId:file.id,actions:[{op:'replace_text',slide:slide.id,old,new:'Revised presentation'}]})}
   emit({type:'tool_execution_end',toolName:tool,toolCallId:'native',isError:false});
   if(message.includes('pause fixture')&&!message.startsWith('Continue')){const e=Error('Build time limit reached');e.code='BUILD_TIMEOUT';throw e}
   emit({type:'message_end',message:{role:'assistant',content:[{type:'text',text:editing?'The presentation is updated.':'Your presentation is ready.'}]}});
  }}};this.sessions.set(key,session);return session;
 };
}
