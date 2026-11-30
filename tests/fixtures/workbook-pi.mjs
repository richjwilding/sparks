import {PiPool} from '../../src/server/pi.mjs';
export function workbookPiFixture(){
 if(!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Workbook fixture requires disposable state');
 const real=PiPool.prototype.create;PiPool.prototype.create=async function(user,artefact,token,model,kind){if(kind!=='workbook')return real.call(this,user,artefact,token,model,kind);const key=user+':'+artefact;
 const invoke=async(operation,payload)=>{const r=await fetch(this.toolUrl,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({operation,payload})});const data=await r.json();if(!r.ok)throw Error(data.error);return data};
 const session={key,token,modelId:model.id,model:'fixture/workbook',rpc:{command:async()=>({model:{provider:'fixture',id:'workbook'}}),close(){},prompt:async(message,{onEvent})=>{const current=await invoke('source',{});
 if(message.includes('incomplete native batch fixture')){
  const id='first-of-two';
  onEvent({type:'message_end',message:{role:'assistant',content:[
   {type:'toolCall',id,name:'create_workbook',arguments:{requestComplete:true}},
   {type:'toolCall',id:'second',name:'edit_workbook',arguments:{}}
  ]}});
  await invoke('workbook-create',{name:'Draft',starter:'blank',__completeNativeCall:id});
  await invoke('workbook-edit',{actions:[{op:'set_cells',sheet:'Missing sheet',range:'A1',values:[[1]]}]});
  return;
 }
 if(message.includes('native completion fixture')){
  await invoke('workbook-create',{name:'Inputs',starter:'blank'});
  const id='final-workbook';
  onEvent({type:'message_end',message:{role:'assistant',content:[{type:'toolCall',id,name:'create_workbook',arguments:{requestComplete:true}}]}});
  await invoke('workbook-create',{name:'Results',starter:'blank',__completeNativeCall:id});
  // The provider never sends a final answer or agent_settled.
  return new Promise(()=>{});
 }
 onEvent?.({type:'tool_execution_start',toolName:'create_workbook',toolCallId:'workbook'});if(!current.project.files.length)await invoke('workbook-create',{name:'Weekly budget',starter:'weekly',options:{weeks:8}});else await invoke('workbook-edit',{actions:[{op:'set_cells',sheet:'Inputs',range:'B4',values:[[90000]]}]});const inventory=await invoke('workbook-inspect',{});if(inventory.sheets.length!==4)throw Error('Missing workbook sheets');if(!current.project.files.length&&message.includes('pause fixture')){const e=Error('Workbook fixture paused');e.code='BUILD_TIMEOUT';throw e}onEvent?.({type:'tool_execution_end',toolName:'create_workbook',toolCallId:'workbook',isError:false});onEvent?.({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'Your editable workbook is ready. Figures are synthetic samples.'}]}})}}};this.sessions.set(key,session);return session;
 }
}
