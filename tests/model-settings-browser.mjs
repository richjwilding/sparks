// Disposable server and synthetic provider catalogue. Exercise the open editor's
// model picker after an admin saves assignments without refreshing the page.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {Store} from '../src/server/store.mjs';

function port(){return new Promise(resolve=>{const socket=createServer();socket.listen(0,'127.0.0.1',()=>{const value=socket.address().port;socket.close(()=>resolve(value))})})}
await mkdir('.phase0',{recursive:true});
const state=await mkdtemp('.phase0/browser-test-model-library-'),store=new Store(state);
await store.recordWrite('operation','','platform-policy-v1',{version:0,bootstrapApplied:true,administrators:['full'],disabledUsers:[],connectors:{},audit:[],requests:{}});
const spark=await store.createExperiment('full',{title:'Model library test',sourceArtefact:'none',requestId:crypto.randomUUID()});
await store.close();
const control=await port(),frame=await port(),origin='http://127.0.0.1:'+control;
const app=spawn(process.execPath,['src/server/index.mjs'],{env:{...process.env,STATE_DIR:state,ADMIN_CONFIG:'',SPARKS_EXTENSIONS_CONFIG:'none',IDENTITY_MODE:'fixture',STORAGE_BACKEND:'file',PORT:String(control),FRAME_PORT:String(frame),STUDIO_ORIGIN:origin,PREVIEW_ORIGIN:'http://localhost:'+frame,MODEL_CATALOG_FIXTURE:'1',CHAT_STREAM_FIXTURE:'1'},stdio:'ignore'});
let browser;
try{
 for(let i=0;i<100;i++){
  if(await fetch(origin+'/api/auth').then(r=>r.ok).catch(()=>false))break;
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 browser=await chromium.launch();
 const context=await browser.newContext(),page=await context.newPage();
 const post=(path,data)=>context.request.post(origin+path,{data,headers:{origin}});
 assert.ok((await post('/api/login',{user:'full'})).ok());
 const ids=['example/alpha','example/beta','different/other'];
 await page.route('**/api/admin/models/catalog',route=>route.fulfill({json:[...ids,'example/legacy','qwen/test','z-ai/test',...Array.from({length:12},(_,i)=>'extra'+i+'/test')].map(id=>({id,reasoning:id!=='example/legacy',tools:true,vision:true,contextWindow:64000}))}));
 await page.route('**/api/admin',async route=>{
  const response=await route.fetch(),settings=await response.json();
  await route.fulfill({response,json:{...settings,connectors:[{id:'example-input',label:'Example input',status:'Ready',version:'1',enabled:true,users:[],tools:[{name:'read_rows',label:'Read rows',enabled:true,effect:'read'}],reviewCurrent:true,tenantIds:[]}]}});
 });
 await page.goto(origin+'/?authentication&artefact='+spark.id);
 await page.getByText('ACTIVE SIGN-IN',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Connectors',exact:true}).click();
 await page.getByText('Example input',{exact:true}).click();
 const savePolicy=page.getByRole('button',{name:'Save connector policy'});
 assert.equal(await savePolicy.isDisabled(),true);
 await page.getByRole('checkbox',{name:/Read rows/}).uncheck();
 await page.getByText(/Proposed policy · Enabled · 0 tools/).waitFor();
 assert.equal(await savePolicy.isDisabled(),false);
 await page.getByRole('checkbox',{name:/Read rows/}).check();
 assert.equal(await savePolicy.isDisabled(),true);
 await page.setViewportSize({width:390,height:780});
 await page.getByRole('button',{name:'Audit',exact:true}).click();
 await page.getByRole('region',{name:'Audit events table'}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.setViewportSize({width:1280,height:840});
 await page.getByRole('button',{name:'Models',exact:true}).click();
 const pane=page.locator('.model-settings');
 await pane.getByLabel('OpenRouter API key').fill('synthetic-test-key');
 const available=pane.getByRole('region',{name:'Available models'}),selected=pane.getByRole('region',{name:'Selected models'});
 await available.locator('summary').first().waitFor();
 await pane.getByLabel('Filter models').fill('example/legacy');
 assert.equal(await available.getByRole('button').count(),0);
 await pane.getByLabel('Reasoning models only').uncheck();
 await available.getByRole('button',{name:'Add openrouter:example/legacy'}).click();
 await pane.getByLabel('Reasoning models only').check();
 await pane.getByLabel('Filter models').fill('');
 const vendors=pane.locator('[aria-label="Filter by vendor"]');
 await vendors.getByRole('button',{name:'Qwen',exact:true}).click();
 assert.equal(await available.getByRole('button').count(),1);
 await vendors.getByRole('button',{name:'Z.ai',exact:true}).click();
 await available.getByRole('button',{name:'Add openrouter:z-ai/test'}).waitFor();
 assert.equal(await vendors.locator('button').first().evaluate(b=>getComputedStyle(b).borderTopStyle),'solid');
 await vendors.getByRole('button',{name:'Z.ai',exact:true}).click();
 await vendors.getByRole('button',{name:/Show all/}).click();
 await vendors.getByRole('button',{name:'extra9',exact:true}).waitFor();
 for(const id of ids){
  await pane.getByLabel('Filter models').fill(id);
  assert.equal(await available.getByRole('button').count(),1);
  await available.getByRole('button',{name:'Add openrouter:'+id}).click();
  assert.equal(await available.getByRole('button').count(),0);
 }
 await selected.locator('summary').filter({hasText:'Beta'}).click();
 await selected.getByRole('button',{name:'Remove openrouter:example/beta'}).click();
 await pane.getByLabel('Filter models').fill('example/beta');
 await available.getByRole('button',{name:'Add openrouter:example/beta'}).click();
 await pane.getByText('Save settings').click();
 await pane.getByText('Settings saved.').waitFor();
 await pane.getByRole('tab',{name:'Task assignments'}).click();
 const section=name=>pane.locator('.model-task').filter({has:page.locator('summary').filter({hasText:name})});
 for(const name of ['Build and editing chat','Discussion chat']){
  const block=section(name);
  await block.locator('summary').click();
  await block.getByText('Pick all',{exact:true}).click();
  await block.getByText('Unpick all',{exact:true}).click();
  assert.equal(await block.locator('input:checked').count(),0);
  assert.equal(await block.getByText('example/legacy',{exact:true}).count(),0);
  await block.getByText('Pick all',{exact:true}).click();
 }
 const general=pane.locator('.model-task').filter({has:page.locator('summary').filter({hasText:/^General analysis/})}),explain=section('Explanations and calculation checks'),extract=section('Document extraction');
 await general.locator('summary').first().click();
 await general.locator('select').selectOption('openrouter:example/alpha');
 await explain.locator('summary').click();
 assert.equal(await explain.locator('select').inputValue(),'openrouter:example/alpha');
 await explain.getByLabel('Use general analysis model').uncheck();
 await explain.locator('select').selectOption('openrouter:different/other');
 await general.locator('select').selectOption('openrouter:example/beta');
 await extract.locator('summary').click();
 assert.equal(await extract.locator('select').inputValue(),'openrouter:example/beta');
 assert.equal(await explain.locator('select').inputValue(),'openrouter:different/other');
 await pane.getByText('Save settings').click();
 await pane.getByText('Settings saved.').waitFor();
 await pane.getByRole('tab',{name:'Providers and models'}).click();
 await pane.getByText('Model and vendor policy',{exact:true}).click();
 await pane.getByRole('button',{name:'Block different',exact:true}).click();
 await pane.getByLabel('Filter models').fill('different');
 assert.equal(await available.getByRole('button').count(),0);
 await pane.getByText('Save settings').click();
 await pane.getByText('Settings saved.').waitFor();
 const filtered=await (await context.request.get(origin+'/api/admin/models')).json();
 assert.equal(filtered.inheritAnalysis.extraction,true);
 assert.equal(filtered.inheritAnalysis.explanation,false);
 assert.deepEqual(filtered.assignments.extraction,filtered.assignments.analysis);
 assert.deepEqual(filtered.assignments.explanation,[]);
 assert.deepEqual(filtered.policy.denyVendors,['different']);
 assert.ok(!filtered.models.some(m=>m.id.startsWith('different/')));
 assert.ok(!Object.values(filtered.assignments).flat().includes('openrouter:different/other'));
 await page.getByLabel('Close administration').click();
 const second='openrouter:example/beta';
 await page.getByLabel('Message',{exact:true}).focus();
 await page.getByLabel('Build model',{exact:true}).selectOption(second);
 await page.waitForFunction(value=>document.querySelector('select[aria-label="Build model"]')?.value===value,second);
 const settings=await (await context.request.get(origin+'/api/authoring-model?artefact='+spark.id)).json();
 assert.equal(settings.preference.modelId,second);
 const chat=await (await post('/api/chats',{artefact:spark.id,type:'discuss',title:'Choose a model'})).json();
 await page.goto(origin+'/?artefact='+spark.id+'&chat='+chat.id);
 await page.getByLabel('Private question').focus();
 await page.getByLabel('Discussion model').selectOption(second);
 await page.getByLabel('Private question').fill('Describe this Spark');
 const posted=page.waitForRequest(r=>r.method()==='POST'&&new URL(r.url()).pathname==='/api/discussion');
 await page.getByLabel('Send message',{exact:true}).click();
 assert.equal((await posted).postDataJSON().modelRef,second);
 console.log('Verified provider setup, filtered model library, task assignments and both chat pickers.');
}finally{
 await browser?.close();app.kill('SIGTERM');
 if(app.exitCode===null)await new Promise(resolve=>app.once('exit',resolve));
 await rm(state,{recursive:true,force:true});
}
