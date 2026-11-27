import {test} from 'node:test';import assert from 'node:assert/strict';
import {markdownSections} from '../src/client/markdown-sections.mjs';import {VisibleProgress} from '../src/server/visible-progress.mjs';
test('collapsible Markdown sections preserve lists and ignore headings inside code fences',()=>{
 const tree=markdownSections('Intro\n\n## Results\n- **Works** well\n### Notes\n```md\n# code heading\n```\n**Validation** (checks):\nDone');assert.equal(tree.body,'Intro\n\n');assert.equal(tree.children[0].title,'Results');assert.match(tree.children[0].body,/\*\*Works\*\*/);assert.equal(tree.children[0].children[0].title,'Notes');assert.match(tree.children[0].children[0].body,/# code heading/);assert.equal(tree.children[1].title,'Validation');
});
test('visible progress streams public text but excludes thinking blocks, tool payloads and source',async()=>{
 const snapshots=[],p=new VisibleProgress(async data=>snapshots.push(data),{interval:5});p.accept({type:'message_start',message:{role:'assistant'}});p.accept({type:'message_update',assistantMessageEvent:{type:'thinking_delta',delta:'private-reasoning-sentinel'}});p.accept({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'Reading '}});await p.flush();assert.equal(snapshots[0].messages[0].text,'Reading ');
 p.accept({type:'message_end',message:{role:'assistant',content:[{type:'thinking',thinking:'hidden'},{type:'text',text:'Reading the source.'}]}});p.accept({type:'tool_execution_start',toolName:'read_source',toolCallId:'1',args:{secret:'tool-argument-sentinel'}});p.accept({type:'tool_execution_end',toolCallId:'1',result:{source:'source-payload-sentinel'}});p.accept({type:'message_start',message:{role:'assistant'}});p.accept({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'## Done\nUpdated.'}});p.accept({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'## Done\nUpdated.'}]}});await p.flush();const result=p.result();assert.equal(result.text,'## Done\nUpdated.');assert.equal(result.activity.messages[0].text,'Reading the source.');assert.equal(result.activity.steps[0].status,'done');for(const secret of ['private-reasoning-sentinel','tool-argument-sentinel','source-payload-sentinel','hidden'])assert.ok(!JSON.stringify(snapshots).includes(secret));p.dispose();
});
test('progress has bounded size and does not treat a pre-tool note as the final answer',async()=>{
 const p=new VisibleProgress(async()=>{});p.accept({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'x'.repeat(100000)}});p.accept({type:'tool_execution_start',toolName:'update_artefact'});await p.flush();assert.equal(p.data.messages[0].text.length,65536);assert.equal(p.data.truncated,true);assert.equal(p.result().text,'');assert.equal(p.result().activity.messages.length,1);p.dispose();
});

test('older clarification failures recover a visible answer without relabelling failed edit attempts',async()=>{
 const {presentMessage}=await import('../src/client/message-presentation.mjs');const message={text:'Build did not replace your preview: No valid source candidate produced.',activity:{messages:[{id:'m1',text:'Checking…'},{id:'m2',text:'Technical old promotion explanation.'}],steps:[]}};
 const question={prompt:'what do you mean by promote?',events:[{type:'activity',text:'read_source'}]};const answer=presentMessage(message,question);assert.equal(answer.outcome,'answer');assert.match(answer.text,/already applied/);assert.ok(!answer.text.includes('candidate'));assert.equal(message.text.startsWith('Build did not'),true);
 assert.equal(presentMessage(message,{...question,events:[{type:'activity',text:'update_artefact'}]}),message);assert.equal(presentMessage(message,{prompt:'Change the chart',events:[]}),message);
});

test('a completed clarification is a separate final answer even when the last tool only read source',async()=>{
 const p=new VisibleProgress(async()=>{});p.accept({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'Let me check.'}});p.accept({type:'tool_execution_start',toolName:'read_source',toolCallId:'read'});p.accept({type:'tool_execution_end',toolCallId:'read'});p.accept({type:'message_start',message:{role:'assistant'}});p.accept({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'No extra approval is needed.'}});await p.complete();assert.equal(p.result().text,'No extra approval is needed.');assert.equal(p.data.answerId,p.data.messages.at(-1).id);assert.equal(p.result().activity.messages.length,1);p.dispose();
});

test('known applied historical edits do not keep asking for a nonexistent promotion',async()=>{
 const {presentMessage}=await import('../src/client/message-presentation.mjs');const message={revision:'rev',text:'The candidate compiled and is ready for promotion.\n\n**What changed**\nTicks now persist.\n\nShould I promote this candidate, or would you like me to adjust anything first?'};
 const result=presentMessage(message,{status:'succeeded',revision:'rev'});assert.equal(result.outcome,'edit');assert.ok(!result.text.includes('Should I promote'));assert.match(result.text,/applied automatically/);assert.ok(message.text.includes('Should I promote'));
});

test('a rejected saved-data check stays failed and cannot present a success summary as activity',async()=>{
 const p=new VisibleProgress(async()=>{});
 p.accept({type:'tool_execution_start',toolName:'update_artefact',toolCallId:'check'});p.checkResult(false);
 p.accept({type:'tool_execution_end',toolCallId:'check',isError:false});
 assert.equal(p.data.steps[0].status,'error');
 p.accept({type:'message_start',message:{role:'assistant'}});p.accept({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'The checklist is now editable.'}});
 await p.complete();p.applicationFailed();await p.flush();
 const {presentMessage}=await import('../src/client/message-presentation.mjs');
 const result=presentMessage({outcome:'failed',text:'failed',activity:{messages:p.data.messages,steps:p.data.steps}},{error:'Saved record schema is incompatible for type "playbook".',progress:p.data});
 assert.match(result.text,/saved data/);assert.equal(result.activity.messages.length,0);assert.equal(result.activity.steps.at(-1).status,'error');
 assert.ok(!JSON.stringify(result).includes('now editable'));p.dispose();
});

test('failed attempts acknowledge a different current preview without changing stored history or reporting Pi success',async()=>{
 const {presentMessage}=await import('../src/client/message-presentation.mjs');
 const message={outcome:'failed',revision:'base',text:'I couldn’t complete that request. Your preview is unchanged.',activity:{messages:[],steps:[]}},turn={status:'failed',base:'base',error:'Compiler rejected incomplete JSX'};const original=structuredClone({message,turn});
 const unchanged=presentMessage(message,turn,'base');assert.match(unchanged.text,/preview is unchanged/);assert.equal(unchanged.updatedSinceFailure,false);
 const updated=presentMessage(message,turn,'repaired-source');assert.equal(updated.outcome,'failed');assert.equal(updated.updatedSinceFailure,true);assert.match(updated.text,/separate update is now applied/);assert.ok(!updated.text.includes('preview is unchanged'));assert.deepEqual({message,turn},original);
 assert.match(presentMessage(message,turn).text,/preview is unchanged/);assert.equal(presentMessage({...message,revision:undefined},{error:'Failed'},'current').updatedSinceFailure,false);
 const fromBlank=presentMessage({...message,revision:null},{...turn,base:null},'first-source');assert.equal(fromBlank.updatedSinceFailure,true);
 const savedData=presentMessage(message,{...turn,error:'Saved record schema is incompatible'},'repaired-source');assert.match(savedData.text,/format of your saved data/);assert.match(savedData.text,/separate update/);
});

test('thinking activity exposes status and recency without retaining reasoning text',async()=>{
 const snapshots=[],p=new VisibleProgress(async value=>snapshots.push(value));p.status('Waiting for the model response');p.accept({type:'message_update',assistantMessageEvent:{type:'thinking_delta',delta:'private-thinking-only'}});await p.flush();assert.equal(p.data.statusText,'Thinking through your request');assert.ok(p.data.updatedAt>0);assert.deepEqual(p.data.messages,[]);assert.ok(!JSON.stringify(snapshots).includes('private-thinking-only'));p.accept({type:'tool_execution_start',toolName:'query_data',toolCallId:'q'});assert.equal(p.data.statusText,'Looking up the information');p.accept({type:'tool_execution_end',toolCallId:'q'});assert.equal(p.data.statusText,'Working on the next step');p.dispose();
});

test('activity explains stages and projects only counts, retaining source privacy and honest sample coverage',async()=>{
 const p=new VisibleProgress(async()=>{});
 p.accept({type:'tool_execution_start',toolName:'search_sources',toolCallId:'search',args:{query:'private-search-sentinel'}});
 assert.match(p.data.steps[0].detail,/source that matches/);
 p.toolResult('search',{rows:[{title:'private-document-sentinel',selection:'private-token-sentinel'}],totalRows:999});
 p.accept({type:'tool_execution_end',toolCallId:'search'});assert.match(p.data.steps[0].detail,/1 candidate source.*sample/);assert.ok(!p.data.steps[0].detail.includes('999'));
 p.accept({type:'tool_execution_start',toolName:'set_live_query',toolCallId:'live'});p.toolResult('live-query',{appliesWhenTurnSucceeds:true});assert.match(p.data.steps[1].detail,/take effect when this update finishes/);
 p.accept({type:'tool_execution_end',toolCallId:'live'});p.accept({type:'message_start',message:{role:'assistant'}});p.accept({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'Your live search page is ready.'}]}});await p.complete();const result=p.result();assert.equal(result.text,'Your live search page is ready.');assert.equal(result.activity.steps.length,2);for(const sentinel of ['private-search-sentinel','private-document-sentinel','private-token-sentinel'])assert.ok(!JSON.stringify(result).includes(sentinel));p.dispose();
});
test('concurrent same-tool activity never attributes one result count to the other call',()=>{const p=new VisibleProgress(async()=>{});for(const id of ['one','two'])p.accept({type:'tool_execution_start',toolName:'search_sources',toolCallId:id});p.toolResult('search',{rows:Array(3).fill({})});assert.ok(p.data.steps.every(s=>!s.detail.includes('3')));p.dispose()});

test('one automatic continuation stays anchored to the original request',async()=>{
 const {chatTimeline}=await import('../src/client/activity-sequence.mjs');
 const request={id:'one',role:'user',turnId:'first',text:'Build a report'};
 const parent={id:'first',kind:'authoring',status:'paused',resumedBy:'child',progress:{}};
 const child={id:'child',kind:'authoring',status:'running',automaticContinuation:true,resumeOf:'first',progress:{}};
 assert.deepEqual(chatTimeline([request],[parent,child]),[{kind:'message',message:request},{kind:'turn',turn:child}]);
});

test('activity duration spans automatic continuation live and after completion, while manual resumes start fresh',async()=>{
 const {chatTimeline}=await import('../src/client/activity-sequence.mjs');
 const request={id:'q',role:'user',turnId:'first'};
 const parent={id:'first',started:1000,durationMs:70000,status:'paused',progress:{}};
 const child={id:'next',automaticContinuation:true,resumeOf:'first',started:71500,status:'running',progress:{}};
 assert.equal(chatTimeline([request],[parent,child])[1].turn.started,1000);
 const done={...child,status:'succeeded',durationMs:18000};
 const answer={id:'a',role:'assistant',turnId:'next',durationMs:18000};
 assert.equal(chatTimeline([request,answer],[parent,done])[1].message.durationMs,88500);
 assert.equal(chatTimeline([answer],[{...done,activityStarted:1000}])[0].message.durationMs,88500);
 assert.equal(chatTimeline([answer],[parent,{...done,automaticContinuation:false}])[0].message.durationMs,18000);
});
