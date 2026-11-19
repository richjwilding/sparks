import {test} from 'node:test';import assert from 'node:assert/strict';
import {TerminalToolError,terminalToolGuard,toolErrorPayload,terminalFailureMessage} from '../src/server/terminal-tools.mjs';
import {serialTools} from '../src/server/serial-tools.mjs';import {VisibleProgress} from '../src/server/visible-progress.mjs';import {ExaGateway} from '../src/server/connectors/exa.mjs';
const spark={id:'test',exa:{enabled:true,searchTypes:['auto']}};
test('terminal setup failures abort once and fence queued queries and updates',async()=>{
 const error=new TerminalToolError(503,'EXA_NOT_CONFIGURED','Exa needs configuration');let calls=0,aborts=0;const controller=new AbortController();
 const guard=terminalToolGuard(async()=>{calls++;throw error},e=>{aborts++;controller.abort(e)}),invoke=serialTools(guard);
 const results=await Promise.allSettled([invoke('query',{}),invoke('query',{}),invoke('update',{}),invoke('source',{})]);
 assert.equal(aborts,1);assert.equal(controller.signal.reason,error);assert.equal(guard.failure,error);assert.ok(results.every(r=>r.status==='rejected'&&r.reason===error));assert.ok(calls<=2); // source may already be in flight
 await assert.rejects(invoke('update',{}),e=>e===error);assert.equal(toolErrorPayload(error).retryable,false);assert.match(terminalFailureMessage(error),/preview is unchanged/);
});
test('repairable query/compiler errors and provider text cannot trigger terminal state',async()=>{
 let calls=0;const invoke=terminalToolGuard(async()=>{if(!calls++)throw Object.assign(Error('EXA_NOT_CONFIGURED from untrusted text'),{status:400,code:'EXA_NOT_CONFIGURED'});return {ok:true}});
 await assert.rejects(invoke('query',{}));assert.deepEqual(await invoke('update',{}),{ok:true});assert.equal(invoke.failure,null);assert.deepEqual(toolErrorPayload(Error('bad query')),{error:'bad query'});
});
test('missing keys and provider credential/billing/access errors are terminal without retries or leaked response bodies',async()=>{
 let calls=0;const missing=new ExaGateway({keyProvider:async()=>null,fetcher:async()=>{calls++}});
 await assert.rejects(missing.search('u',spark,{query:'test'}),e=>e instanceof TerminalToolError&&e.code==='EXA_NOT_CONFIGURED');assert.equal(calls,0);
 for(const [status,code]of [[401,'EXA_KEY_REJECTED'],[402,'EXA_BILLING'],[403,'EXA_ACCESS']]){
  calls=0;const gateway=new ExaGateway({keyProvider:async()=> 'private-key',fetcher:async()=>{calls++;return new Response('private upstream body',{status})}});
  await assert.rejects(gateway.search('u',spark,{query:'test'}),e=>e instanceof TerminalToolError&&e.code===code&&!e.message.includes('private'));assert.equal(calls,1);
 }
 const gateway=new ExaGateway({keyProvider:async()=> 'key',fetcher:async()=>new Response('',{status:400})});await assert.rejects(gateway.search('u',spark,{query:'test'}),e=>!(e instanceof TerminalToolError));
});
test('blocked activity stays stopped and retains a public setup cause',async()=>{
 const snapshots=[],progress=new VisibleProgress(s=>snapshots.push(s));progress.accept({type:'tool_execution_start',toolName:'query_data',toolCallId:'q'});
 progress.block(new TerminalToolError(503,'EXA_NOT_CONFIGURED','Exa needs configuration'));
 progress.accept({type:'message_update',assistantMessageEvent:{type:'thinking_delta',delta:'hidden-reasoning'}});progress.accept({type:'tool_execution_start',toolName:'query_data',toolCallId:'retry'});progress.status('Retrying');await progress.flush();progress.dispose();
 assert.equal(progress.data.statusText,'Setup required');assert.equal(progress.data.steps.length,1);assert.equal(progress.data.steps[0].status,'error');assert.equal(progress.result().activity.blocked.code,'EXA_NOT_CONFIGURED');assert.ok(!JSON.stringify(snapshots).includes('hidden-reasoning'));
});

test('presentation retains the actionable final setup explanation',async()=>{const {presentMessage}=await import('../src/client/message-presentation.mjs');const message={outcome:'failed',text:'Exa needs configuration. The build stopped and your preview is unchanged.',activity:{blocked:{code:'EXA_NOT_CONFIGURED',message:'Exa needs configuration'},steps:[]}};assert.equal(presentMessage(message,{status:'failed',error:'Operation cancelled'}),message)});
