import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {knowledgeProvider,hasOpenSSL} from './fixtures/knowledge-provider.mjs';
import {PublishedChat} from '../src/server/published-chat.mjs';

const options={skip:!hasOpenSSL,timeout:30000};
test('public external knowledge registration works over HTTPS/OAuth with reader isolation, paging and revocation',options,async t=>{
 const x=await knowledgeProvider(t),id=x.artefact.id;
 await x.store.recordWrite('collaboration','',id,{version:1,members:[{user:'restricted',write:false}],policies:{}});
 assert.deepEqual(x.registry.admin.definitions.get(x.provider.id).tools.map(tool=>tool.name),['search_items','get_item']);
 assert.equal((await x.gateway.schema('full',id)).noData,false);
 for(const user of ['full','restricted']){
  const result=await x.gateway.query(user,id,x.query);
  assert.equal(JSON.parse(result.rows[0].text).items[0].id,user+'-doc');
  assert.equal(result.complete,false);assert.equal(result.provenance.dataMode,'live');
  assert.ok(!JSON.stringify(result).includes('invented-'+user));
 }
 x.state.pageToken='next';
 const next=await x.gateway.query('full',id,{...x.query,arguments:{text:'example',pageToken:'next'}});
 assert.equal(JSON.parse(next.rows[0].text).nextPageToken,null);
 await assert.rejects(x.gateway.query('restricted',id,{...x.query,tool:'get_item',arguments:{id:'full-doc'}}),{status:403});
 await assert.rejects(x.gateway.query('full',id,{...x.query,tool:'delete_item'}),{status:403});
 const page=await x.gateway.query('full',id,x.query);
 await assert.rejects(x.registry.verify('restricted',id,{connector:x.provider.id,query:x.query,provenance:page.provenance},{snapshot:true}),/verifier/);
 x.state.changedSchema=true;
 await assert.rejects(x.gateway.query('full',id,{...x.query,arguments:{text:'schema-change'}}),{status:409});
 x.state.changedSchema=false;x.state.revoked=true;
 await assert.rejects(x.gateway.query('restricted',id,{...x.query,arguments:{text:'revocation'}}),{status:403});
});

async function ask(x,chat,user='restricted'){
 return x.publications.run(user,x.artefact.id,null,async()=>{
  const job=await chat.start(user,x.artefact.id,{text:'What do these notes report?',requestId:randomUUID()});
  for(let n=0;n<500;n++){
   const result=await chat.get(user,x.artefact.id,job.id);
   if(['completed','failed','interrupted'].includes(result.status))return result;
   await new Promise(resolve=>setTimeout(resolve,5));
  }
  throw Error('Synthetic chat did not finish');
 });
}
test('published chat reads native knowledge as the viewer and hides changed or revoked historical evidence',options,async t=>{
 const x=await knowledgeProvider(t);await x.publish();let calls=0;
 const chat=new PublishedChat({publications:x.publications,gateway:x.gateway,model:async({input})=>{
  calls++;assert.equal(input.rows.length,1);assert.match(input.rows[0].text,/restricted-doc/);
  assert.doesNotMatch(input.rows[0].text,/full-doc/);return {output:'Viewer value: '+JSON.parse(input.rows[0].text).items[0].value};
 }});t.after(()=>chat.close());
 assert.equal((await ask(x,chat)).status,'completed');assert.equal(calls,1);
 const messages=()=>x.publications.run('restricted',x.artefact.id,null,()=>chat.messages('restricted',x.artefact.id));
 assert.match((await messages()).at(-1).text,/Viewer value: 12/);
 assert.deepEqual(await x.publications.run('full',x.artefact.id,null,()=>chat.messages('full',x.artefact.id)),[]);
 x.state.value=99;
 assert.match((await messages()).at(-1).text,/unavailable/);
 assert.equal((await ask(x,chat)).status,'completed');
 assert.match((await messages()).at(-1).text,/Viewer value: 99/);
 x.state.revoked=true;
 assert.match((await messages()).at(-1).text,/unavailable/);
 assert.equal((await ask(x,chat)).status,'failed');assert.equal(calls,2);
});

test('native source revocation during answering prevents the derived answer from being saved',options,async t=>{
 const x=await knowledgeProvider(t);await x.publish();
 const chat=new PublishedChat({publications:x.publications,gateway:x.gateway,model:async()=>{x.state.revoked=true;return {output:'Must not be saved'}}});t.after(()=>chat.close());
 assert.equal((await ask(x,chat)).status,'failed');
 const saved=await x.base.messages('restricted','published-'+x.artefact.id);
 assert.equal(saved.filter(message=>message.role==='assistant').length,0);
});

test('providers without chatQuery use release-pinned loaded reads and never new draft queries',options,async t=>{
 const x=await knowledgeProvider(t);delete x.provider.chatQuery;
 await x.gateway.query('full',x.artefact.id,x.query);await x.publish();
 await x.gateway.query('full',x.artefact.id,{...x.query,arguments:{text:'NEW PRIVATE DRAFT'}});
 x.registry.data.clear(x.artefact.id);x.state.calls=[];
 const chat=new PublishedChat({publications:x.publications,gateway:x.gateway,model:async()=>({output:'Pinned read'})});t.after(()=>chat.close());
 assert.equal((await ask(x,chat)).status,'completed');
 assert.ok(x.state.calls.length>0);assert.ok(x.state.calls.every(call=>call.arguments.text==='example'));
});

test('a provider with no published chat scope reports configuration instead of an empty successful answer',options,async t=>{
 const x=await knowledgeProvider(t);delete x.provider.chatQuery;await x.publish();
 const chat=new PublishedChat({publications:x.publications,gateway:x.gateway,model:async()=>{throw Error('The model must not run without permitted evidence')}});t.after(()=>chat.close());
 const result=await ask(x,chat);assert.equal(result.status,'failed');assert.match(result.error,/republish|chatQuery/);
});

test('chat evidence verification cannot bypass the effective snapshot sharing policy',async()=>{
 const {verifyConnectorChat}=await import('../src/server/connector-chat.mjs');
 let checked=false;
 const registry={validateQuery(){},access:async()=>({tool:{schemaHash:'reviewed'}}),
  query:async()=>{checked=true;throw Object.assign(Error('Snapshot is private to its owner'),{status:403})},
  fetchQuery:async()=>{throw Error('Direct source dispatch would bypass the data policy')}};
 await assert.rejects(verifyConnectorChat(registry,'viewer',{id:'spark'},[
  {query:{dataset:'mcp',connector:'example',tool:'read',arguments:{}},schemaHash:'reviewed',rowsHash:'unused'}]),{status:403});
 assert.equal(checked,true);
});

test('direct HTTPS typed provider discovers, pages and captures as the connected user',options,async t=>{
 const {RetainedDataService}=await import('../src/server/retained-data.mjs');
 const x=await knowledgeProvider(t,{typed:true}),id=x.artefact.id;
 await x.store.recordWrite('collaboration','',id,{version:1,members:[{user:'restricted',write:false}],policies:{}});
 const resources=async user=>(await x.gateway.schema(user,id)).mcpConnectors[0].capabilities[0].resources.map(r=>r.id);
 assert.deepEqual(await resources('full'),['shared-pressure','full-sensor']);
 assert.deepEqual(await resources('restricted'),['shared-pressure','restricted-sensor']);
 await assert.rejects(x.gateway.query('restricted',id,{...x.query,arguments:{resource:'full-sensor'}}),{status:403});
 await assert.rejects(x.gateway.query('full',id,{...x.query,arguments:{resource:9}}),{status:400});
 const first=await x.gateway.query('full',id,x.query);
 assert.deepEqual(first.rows,[{id:'measurement-1',value:12,unit:'kPa'}]);
 assert.equal(first.schema.properties.value.type,'number');
 assert.equal(first.dependencies,undefined);
 const next={...x.query,arguments:{...x.query.arguments,cursor:first.nextCursor}};
 assert.equal((await x.gateway.query('full',id,next)).rows[0].id,'measurement-2');
 const privateQuery={...x.query,arguments:{resource:'full-sensor'}};
 await x.gateway.query('full',id,privateQuery);
 const retained=new RetainedDataService({store:x.store,gateway:x.gateway,connectors:x.registry});
 const {version}=await retained.info('full',id);
 await retained.update('full',id,{mode:'snapshot',sharing:'shared',expectedVersion:version});
 x.state.value=99;
 assert.equal((await x.gateway.query('restricted',id,next)).rows[0].value,12);
 await assert.rejects(x.gateway.query('restricted',id,privateQuery),{status:403});
 await x.publish();
 const readPublished=()=>x.publications.run('restricted',id,null,()=>x.gateway.query('restricted',id,next));
 assert.equal((await readPublished()).rows[0].value,12);
 x.state.revoked=true;
 await assert.rejects(readPublished(),{status:403});
 await assert.rejects(x.gateway.query('restricted',id,x.query),{status:403});
 assert.equal((await x.gateway.query('full',id,x.query)).rows[0].value,12);
 assert.ok(x.state.requests.every(url=>!url.endsWith('/mcp')));
});
