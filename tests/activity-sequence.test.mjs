import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activitySequence,chatTimeline} from '../src/client/activity-sequence.mjs';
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
test('chat anchors legacy paused attempts to their prompts and keeps live activity with the latest request',()=>{
 const messages=[
  {id:'request',role:'user',text:'Build a dashboard'},
  {id:'resume1',role:'user',text:'Resume the paused build'},
  {id:'resume2',role:'user',text:'Resume the paused build',turnId:'third'}
 ];
 const turns=[
  {id:'first',prompt:'Build a dashboard',status:'paused',progress:{}},
  {id:'second',prompt:'Resume the paused build',status:'paused',progress:{}},
  {id:'third',prompt:'Resume the paused build',status:'running'}
 ];
 const ids=(timeline)=>timeline.map(item=>item.message?.id??item.turn.id);
 assert.deepEqual(ids(chatTimeline(messages,turns)),['request','first','resume1','second','resume2','third']);
 const completed={id:'third:assistant',role:'assistant',turnId:'third'};
 assert.deepEqual(ids(chatTimeline([...messages,completed],turns)),['request','first','resume1','second','resume2','third:assistant']);
 assert.deepEqual(ids(chatTimeline(messages,[turns[1]])),['request','resume1','second','resume2']);
});
