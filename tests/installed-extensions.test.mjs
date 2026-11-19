import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,chmodSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';
import {extensionConfiguration} from '../src/server/extension-config.mjs';
import {loadExtensions,extensionHost} from '../src/server/extensions.mjs';
import {register} from '../examples/connectors/notes.mjs';
import {ConnectorRegistry} from '../src/server/connectors/registry.mjs';
import {remoteCatalog} from '../src/server/connectors/remote-catalog.mjs';

test('no installed extension is a supported core configuration',async()=>{const x=await loadExtensions(extensionConfiguration('none'));assert.equal(x.installed.size,0);assert.equal(x.knowledge,null);assert.deepEqual(x.connectors,[])});
test('extension configuration is operator-only and resolves installed paths, rejecting duplicates',t=>{const dir=mkdtempSync(join(tmpdir(),'sparks-extension-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const file=join(dir,'extensions.json'),data={format:1,extensions:[{id:'example-notes',entrypoint:'notes.mjs'}],contentPacks:[]};writeFileSync(file,JSON.stringify(data),{mode:0o600});assert.equal(extensionConfiguration(file).extensions[0].entrypoint,resolve(dir,'notes.mjs'));chmodSync(file,0o644);assert.throws(()=>extensionConfiguration(file),/owner-only/);chmodSync(file,0o600);data.extensions.push(data.extensions[0]);writeFileSync(file,JSON.stringify(data));assert.throws(()=>extensionConfiguration(file),/duplicate/)});
test('source-free extension installs through public entry point and rejects an unsupported host',async()=>{const c={extensions:[{id:'example-notes',entrypoint:resolve('examples/connectors/notes.mjs')}]},x=await loadExtensions(c);assert.equal(x.installed.size,1);assert.equal(x.connectors[0].configure({}),null);await assert.rejects(register({contractVersion:2}),/Unsupported/);const p=x.connectors[0].configure({settings:{origin:'https://notes.example'}});assert.equal(p.endpoint,'https://notes.example/mcp');assert.equal(p.snapshotSupport,false);assert.deepEqual(p.readTools,['list_notes','read_note']);assert.throws(()=>x.connectors[0].configure({settings:{origin:'http://bad.example'}}),/HTTPS/);assert.ok(extensionHost.contractVersion)});
test('example adapter uses shared reader/tool policy and never grants snapshot rights from consent',async()=>{
 const p=(await register(extensionHost)).connectors[0].configure({settings:{origin:'https://notes.example'}}),tool={name:'list_notes',inputSchema:{type:'object',properties:{}}},definition=remoteCatalog(p,[tool]),a={id:'example-spark',mcpSources:[p.id]},calls=[];
 let version=1,allowed=true;
 const policy=()=>({version,connectors:{[p.id]:{enabled:allowed,users:['reader'],tools:['list_notes'],reviewHash:'reviewed',tenantIds:[]}}});
 const admin={isMember:()=>true,definitions:new Map([[p.id,definition]]),state:async()=>policy(),definitionHash:()=> 'reviewed'};
 const store={principal:async()=>({active:true}),authorize:async u=>{if(u!=='reader')throw Object.assign(Error('denied'),{status:403})},artefact:async()=>a};
 const broker={status:async()=>({connected:true}),withToken:async(u,id,fn)=>fn({accessToken:'invented-reader-token',generation:1,appVersion:1},p),application:async()=>({version:1}),read:async()=>({generation:1})};
 const runner={call:async(provider,credentials,name,args)=>{calls.push({key:credentials.connectionKey,name});return {content:[{type:'text',text:'{"notes":[{"id":"one","text":"Invented source note"}]}'}]}}};
 const registry=new ConnectorRegistry({admin,store,broker,runner,providers:new Map([[p.id,p]])}),q={dataset:'mcp',connector:p.id,tool:'list_notes',arguments:{}};
 const result=await registry.fetchQuery('reader',a,q);assert.equal(result.rows.length,1);assert.equal(result.complete,false);assert.equal(result.provenance.connector,p.id);assert.equal(calls[0].key,'reader:1');assert.ok(!JSON.stringify(result).includes('invented-reader-token'));
 await assert.rejects(registry.fetchQuery('other',a,q),/denied/);await assert.rejects(registry.fetchQuery('reader',a,{...q,tool:'delete_note'}),e=>e.status===403);
 await assert.rejects(registry.verify('reader',a.id,{connector:p.id,query:q,provenance:result.provenance},{snapshot:true}),/access verifier/);
 allowed=false;await assert.rejects(registry.fetchQuery('reader',a,q),e=>e.status===403);allowed=true;
 runner.call=async()=>{version++;return {content:[{type:'text',text:'must not return'}]}};await assert.rejects(registry.fetchQuery('reader',a,q),/changed during/);
});

test('analytics consumes an installed retrieval capability and fences routing changes without native tool calls',async()=>{
 const {retrieveRelevanceCandidates}=await import('../src/server/relevance.mjs');const store={authorize:async()=>{}},gateway={base:{}};
 await assert.rejects(retrieveRelevanceCandidates({gateway,store,user:'reader',artefact:'spark'}),/does not support/);
 gateway.base={retrieveRelevanceCandidates:async()=>({candidates:[],provenance:{exhaustive:false}})};assert.deepEqual((await retrieveRelevanceCandidates({gateway,store,user:'reader',artefact:'spark'})).candidates,[]);
 gateway.base={retrieveRelevanceCandidates:async()=>{gateway.base={};return {candidates:[]}}};await assert.rejects(retrieveRelevanceCandidates({gateway,store,user:'reader',artefact:'spark'}),/routing changed/);
});
