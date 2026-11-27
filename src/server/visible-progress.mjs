const labels={import_artefact_file:'Downloading and attaching the file',prepare_report_comparison:'Checking comparable measures',find_pdf_candidates:'Finding report tables',select_pdf_table:'Reading a selected table',read_artefact_files:'Reading uploaded files',configure_file_dataset:'Preparing extracted data',read_workbook_research:'Reviewing saved research',create_workbook:'Building your spreadsheet',edit_workbook:'Updating your spreadsheet',inspect_workbook:'Reviewing the workbook',workbook_guidance:'Choosing a workbook approach',create_template_presentation:'Building your presentation',begin_presentation:'Planning your slides',append_presentation_elements:'Preparing slide content',set_presentation_notes:'Preparing speaker notes',finish_presentation:'Building your presentation',read_presentation_research:'Reviewing saved research',presentation_recovery:'Adjusting the slide layout',inspect_presentation:'Reviewing the slides',create_presentation:'Building your presentation',edit_presentation:'Updating the slides',read_sdk_guidance:'Checking platform guidance',inspect_preview:'Inspecting the preview',inspect_datasets:'Checking available datasets',read_skill:'Considering the design approach',set_live_query:'Setting up live information',set_data_mode:'Setting the refresh policy',search_sources:'Finding relevant information',select_sources:'Choosing the information to use',read_source:'Reviewing what’s there',discover_data:'Checking the available information',query_data:'Looking up the information',update_artefact:'Checking the update'};
const explanations={
 import_artefact_file:'I’m attaching the original file so its data can be inspected and extracted in this Spark.',
 prepare_report_comparison:'I’m checking that the selected measures share a period and use comparable units.',
 begin_presentation:'I’m planning the slides and saving the work as I go.',
 append_presentation_elements:'I’m preparing the next part of your slides.',
 set_presentation_notes:'I’m adding the supporting notes to your slides.',
 finish_presentation:'I’m checking the complete deck and preparing it to preview.',
 create_template_presentation:'I’m creating the editable slides and preparing their previews.',
 read_presentation_research:'I’m reusing the evidence already captured for your slides.',
 inspect_presentation:'I’m checking the current slides so I can preserve the rest of your deck.',
 create_presentation:'I’m creating the editable slides and preparing their previews.',
 edit_presentation:'I’m applying the requested changes and checking the updated presentation.',
 read_source:'I’m checking the current Spark so I can preserve what already works.',
 discover_data:'I’m checking which information this Spark can access.',
 inspect_datasets:'I’m checking the available tables and fields before choosing a query.',
 search_sources:'I’m looking for a source that matches your request.',
 query_data:'I’m checking a sample to understand the information the page will receive.',
 select_sources:'I’m preparing a fixed set of documents for this Spark to read.',
 set_live_query:'I’m preparing the search your page will run to retrieve current matches.',
 set_data_mode:'I’m setting when this Spark should refresh its information.',
 read_sdk_guidance:'I’m checking how to connect this part of your Spark correctly.',
 read_skill:'I’m choosing a layout and interactions that suit your request.',
 update_artefact:'I’m checking that the updated Spark builds before applying it.',
 inspect_preview:'I’m reviewing the saved Spark’s layout and controls.'
};
const operations={'workbook-create':'create_workbook','workbook-edit':'edit_workbook','workbook-inspect':'inspect_workbook','workbook-guidance':'workbook_guidance','presentation-begin':'begin_presentation','presentation-append':'append_presentation_elements','presentation-notes':'set_presentation_notes','presentation-finish':'finish_presentation','presentation-research':'read_presentation_research','presentation-recovery':'presentation_recovery',source:'read_source',schema:'discover_data',datasets:'inspect_datasets',search:'search_sources',query:'query_data',select:'select_sources','live-query':'set_live_query','data-mode':'set_data_mode'};
// Public assistant text, fixed explanations and allowlisted result counts only.
// Thinking blocks, raw tool arguments/results and generated source never enter this projection.
export class VisibleProgress{
 constructor(publish,{interval=150}={}){this.publish=publish;this.interval=interval;this.data={messages:[],steps:[],sequence:0,truncated:false};this.queue=Promise.resolve();this.current=null;this.order=0;}
 restore(progress){if(!progress)return;this.data=structuredClone(progress);delete this.data.answerId;delete this.data.blocked;this.data.sequence=0;this.current=null;this.order=Math.max(0,...[...this.data.messages,...this.data.steps].map(x=>x.order??0));this.status('Resuming the saved work');}
 pause(){for(const step of this.data.steps)if(step.status==='running')step.status='paused';this.data.statusText='Paused at the time limit';this.changed();}
 block(error){this.data.blocked={code:error.code,message:error.message};this.data.statusText='Setup required';this.data.updatedAt=Date.now();for(const step of this.data.steps)if(step.status==='running'){step.status='error';step.detail=error.message}this.changed()}
 status(text){if(this.data.blocked)return;this.data.statusText=text;this.data.updatedAt=Date.now();this.changed()}
 accept(event){
  if(this.data.blocked)return;
  if(event.type==='message_update'){const kind=event.assistantMessageEvent?.type;if(kind==='thinking_delta')this.status('Thinking through your request');else if(kind==='toolcall_delta')this.status('Preparing the next step');else if(kind==='text_delta')this.status('Writing an update');}
  if(event.type==='message_start'&&event.message?.role==='assistant'){this.current=null;return}
  if(event.type==='message_update'&&event.assistantMessageEvent?.type==='text_delta'){
   const delta=event.assistantMessageEvent.delta;if(typeof delta!=='string')return;
   this.ensure();this.current.text+=delta;this.afterTool=true;this.changed();
  }
  if(event.type==='message_end'&&event.message?.role==='assistant'){
   const text=(Array.isArray(event.message.content)?event.message.content:[]).filter(c=>c.type==='text'&&typeof c.text==='string').map(c=>c.text).join('\n\n');
   if(text){this.ensure();this.current.text=text;this.afterTool=true}if(this.current){this.current.complete=true;this.changed()}
  }
  if(event.type==='tool_execution_start'){this.afterTool=false;
   this.data.steps.push({order:++this.order,id:(typeof event.toolCallId==='string'?event.toolCallId.slice(0,200):null)??'s'+(this.stepId=(this.stepId??0)+1),label:labels[event.toolName]??'Working on your request',detail:explanations[event.toolName],status:'running'});this.status(labels[event.toolName]??'Working on your request');
  }
  if(event.type==='tool_execution_end'){
   const step=[...this.data.steps].reverse().find(s=>s.id===(typeof event.toolCallId==='string'?event.toolCallId.slice(0,200):null))||this.data.steps.at(-1);if(step){step.status=event.isError||step.verdict===false?'error':'done';if(step.status==='error')step.detail='This step needs a correction before I can continue.';this.status(step.status==='error'?'Adjusting the approach':'Working on the next step')}
  }
 }
 toolResult(operation,result){
  if(this.data.blocked)return;
  if(result?.status==='needs_repair'){this.status('Adjusting the layout so the text fits');return}
  const label=labels[operations[operation]],steps=this.data.steps.filter(s=>s.status==='running'&&s.label===label);
  // Concurrent calls with the same label cannot be associated by their payload.
  if(steps.length!==1)return;const step=steps[0];
  if(result?.status==='assembling'&&result.assembly?.slides){const slides=result.assembly.slides;step.detail=`Prepared ${slides.filter(s=>!s.missingBatches.length&&(!s.notesRequired||s.notesAccepted)).length} of ${slides.length} slides; progress is saved.`;}
  else if(['search','query'].includes(operation)&&Array.isArray(result?.rows)){
   const count=result.rows.length;step.detail=operation==='search'?`Found ${count} candidate source${count===1?'':'s'} in this search sample.`:`Checked ${count} sample record${count===1?'':'s'} to understand the page’s data.`;
  }else if(operation==='live-query')step.detail='The live search is prepared; it will take effect when this update finishes.';
  else if(operation==='select'&&Number.isSafeInteger(result?.selectedCount)&&result.selectedCount>=0)step.detail=`Prepared ${result.selectedCount} selected document${result.selectedCount===1?'':'s'}; this fixes which documents the page reads.`;
  else return;this.changed();
 }
 checkResult(ok){const step=[...this.data.steps].reverse().find(s=>s.label===labels.update_artefact);if(step){step.verdict=ok;step.status=ok?'done':'error';step.detail=ok?'The update passed the build checks.':'The update needs a correction before it can appear.';this.changed()}}
 applicationFailed(){this.data.steps.push({order:++this.order,id:'apply-failed',label:'Applying the update',status:'error'});this.changed()}
 rejectAnswer(message){const last=this.data.messages.filter(item=>item.text.trim()).at(-1);if(last){last.text=message;last.complete=true;this.data.answerId=last.id}this.data.statusText='Data acquisition incomplete';this.changed()}
 ensure(){if(!this.current){this.current={order:++this.order,id:'m'+(this.messageId=(this.messageId??0)+1),text:'',complete:false};this.data.messages.push(this.current)}}
 changed(){
  if(this.current?.text.length>65536){this.current.text=this.current.text.slice(0,65536);this.data.truncated=true}
  while(this.data.messages.length>24||this.data.messages.reduce((n,m)=>n+m.text.length,0)>131072){this.data.messages.shift();this.data.truncated=true}
  if(this.data.steps.length>80){this.data.steps=this.data.steps.slice(-80);this.data.truncated=true}
  this.dirty=true;if(!this.timer){this.timer=setTimeout(()=>{this.timer=null;this.enqueue()},this.interval);this.timer.unref?.()}
 }
 enqueue(){if(!this.dirty)return;this.dirty=false;this.data.sequence++;const snapshot=structuredClone(this.data);this.queue=this.queue.then(()=>this.publish(snapshot)).catch(e=>{this.failure=e})}
 async complete(){const last=this.data.messages.filter(m=>m.text.trim()).at(-1);this.data.answerId=this.afterTool?last?.id??null:null;this.changed();await this.flush()}
 async flush(){clearTimeout(this.timer);this.timer=null;this.enqueue();await this.queue;if(this.failure)throw this.failure}
 dispose(){clearTimeout(this.timer)}
 result(){const messages=this.data.messages.filter(m=>m.text.trim()),last=messages.at(-1);return {text:this.afterTool?last?.text??'':'',activity:{messages:this.afterTool?messages.slice(0,-1):messages,steps:this.data.steps,truncated:this.data.truncated,...(this.data.blocked?{blocked:this.data.blocked}:{})}}}
}
