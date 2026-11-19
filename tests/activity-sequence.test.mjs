import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activitySequence} from '../src/client/activity-sequence.mjs';
import {VisibleProgress} from '../src/server/visible-progress.mjs';
test('public activity order folds only the steps preceding each narrative update',()=>{
 const p=new VisibleProgress(async()=>{});
 const say=text=>{p.accept({type:'message_start',message:{role:'assistant'}});p.accept({type:'message_end',message:{role:'assistant',content:[{type:'text',text}]}})};
 const step=id=>{p.accept({type:'tool_execution_start',toolName:'read_source',toolCallId:id});p.accept({type:'tool_execution_end',toolCallId:id})};
 say('Starting');step('one');step('two');say('Sources checked');step('three');
 const groups=activitySequence(p.data.messages,p.data.steps);
 assert.deepEqual(groups.map(g=>[g.steps.map(s=>s.id),g.note?.text]),[[[],'Starting'],[['one','two'],'Sources checked'],[['three'],undefined]]);
 assert.deepEqual(activitySequence(p.result().activity.messages,p.result().activity.steps),groups);p.dispose();
});
test('legacy saved activity keeps its steps together without inventing an interleaved order',()=>{
 const groups=activitySequence([{id:'m',text:'Update'}],[{id:'s',label:'Checked'}]);
 assert.deepEqual(groups.map(g=>[g.steps.map(s=>s.id),g.note?.id]),[[['s'],'m']]);
});
