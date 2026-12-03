import {typedHttpProvider,typedCatalog} from '../../src/server/connectors/typed-http.mjs';
// Entirely invented external service. No private package, credentials or model calls.
import {createServer,request} from 'node:https';
import {Readable} from 'node:stream';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomUUID,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {Server} from '@modelcontextprotocol/sdk/server/index.js';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {ListToolsRequestSchema,CallToolRequestSchema} from '@modelcontextprotocol/sdk/types.js';
import {Store} from '../../src/server/store.mjs';
import {Publications} from '../../src/server/publications.mjs';
import {PlatformAdmin} from '../../src/server/platform-admin.mjs';
import {OAuthBroker} from '../../src/server/connectors/oauth-broker.mjs';
import {HttpMcpRunner} from '../../src/server/connectors/http-mcp-runner.mjs';
import {ConnectorRegistry} from '../../src/server/connectors/registry.mjs';
import {remoteCatalog} from '../../src/server/connectors/remote-catalog.mjs';
import {loadExtensions} from '../../src/server/extensions.mjs';
import {extensionConfiguration} from '../../src/server/extension-config.mjs';
import {ExperimentGateway} from '../../src/server/experiments.mjs';
import {DataGateway} from '../../src/server/data.mjs';
export const hasOpenSSL=spawnSync('openssl',['version'],{stdio:'ignore'}).status===0;
export async function knowledgeProvider(t,{typed=false}={}){
 const dir=await mkdtemp(join(tmpdir(),'sparks-native-knowledge-'));
 const state={changedSchema:false,revoked:false,value:12,calls:[],requests:[],pageToken:null};
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',dir+'/key.pem','-out',dir+'/cert.pem','-days','1','-subj','/CN=localhost'],{stdio:'ignore'});
 const schema=()=>({type:'object',properties:{text:{type:'string'},pageSize:{type:'integer'},pageToken:{type:'string'},...(state.changedSchema?{changed:{type:'boolean'}}:{})},additionalProperties:false});
 const server=createServer({key:await readFile(dir+'/key.pem'),cert:await readFile(dir+'/cert.pem')},async(req,res)=>{
  try{
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const body=Buffer.concat(chunks).toString();
   if(req.url==='/oauth/token'){
    const data=new URLSearchParams(body),user=data.get('code')??data.get('refresh_token')?.replace('refresh-','');
    assert.ok(req.headers.authorization?.startsWith('Basic '));
    res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({access_token:'invented-'+user,refresh_token:'refresh-'+user,token_type:'Bearer',expires_in:3600,scope:'knowledge:read'}));return;
   }
   const user=req.headers.authorization?.replace('Bearer invented-','');
   if(req.url.startsWith('/typed/')){
    const reply=(status,data)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data))};
    if(!['full','restricted'].includes(user)||state.revoked&&user==='restricted')return reply(403,{});
    const common='shared-pressure';
    if(req.url==='/typed/resources')return reply(200,[{id:common,label:'Shared pressure'},{id:user+'-sensor',label:'Private sensor'}]);
    const args=JSON.parse(body);
    if(req.url==='/typed/readable')return reply(200,{allowed:args.dependencies.every(d=>d.resource===common||d.resource===user+'-sensor')});
    if(req.url!=='/typed/read'||![common,user+'-sensor'].includes(args.resource))return reply(403,{});
    const id=args.cursor?'measurement-2':'measurement-1';
    return reply(200,{rows:[{id,value:state.value,unit:'kPa'}],complete:!!args.cursor,nextCursor:args.cursor?null:'second',totalRows:2,coverage:'Two measurements',dependencies:[{id,resource:args.resource}]});
   }
   if(req.url!=='/mcp'||!['full','restricted'].includes(user)||state.revoked&&user==='restricted'){res.writeHead(403);res.end();return}
   const service=new Server({name:'independent-knowledge-fixture',version:'1'},{capabilities:{tools:{}}});
   service.setRequestHandler(ListToolsRequestSchema,()=>({tools:[{name:'search_items',inputSchema:schema()},
    {name:'get_item',inputSchema:{type:'object',properties:{id:{type:'string'}},required:['id']}},
    {name:'delete_item',inputSchema:{type:'object'}}]}));
   service.setRequestHandler(CallToolRequestSchema,async({params})=>{
    state.calls.push({user,tool:params.name,arguments:params.arguments});
    if(params.name==='get_item'&&params.arguments.id!==user+'-doc')return {isError:true,content:[{type:'text',text:'403 denied'}]};
    return {content:[{type:'text',text:JSON.stringify({items:[{id:user+'-doc',title:'Invented '+user+' note',value:state.value}],
     nextPageToken:params.arguments?.pageToken?null:state.pageToken,coverage:'one bounded page'})}]};
   });
   const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
   res.on('close',()=>{void transport.close();void service.close()});
   await service.connect(transport);await transport.handleRequest(req,res,body?JSON.parse(body):undefined);
  }catch{if(!res.headersSent)res.writeHead(500);res.end('Synthetic provider failure')}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='https://127.0.0.1:'+server.address().port;
 // Trust only this test's disposable certificate. Exact-origin/HTTPS checks stay enabled.
 const fetcher=(input,options={})=>new Promise((resolve,reject)=>{
  assert.equal(new URL(input).origin,origin);state.requests.push(String(input));
  const req=request(input,{method:options.method??'GET',headers:Object.fromEntries(new Headers(options.headers)),rejectUnauthorized:false,signal:options.signal},
   res=>resolve(new Response(res.statusCode===204?null:Readable.toWeb(res),{status:res.statusCode,headers:res.headers})));
  req.on('error',reject);if(options.body)req.write(String(options.body));req.end();
 });
 const base=new Store(dir+'/state'),publications=new Publications(base),store=publications.store;
 let runner;
 t.after(async()=>{await runner?.close();await base.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true})});
 await copyFile(resolve(typed?'examples/connectors/typed-knowledge.mjs':'examples/connectors/knowledge.mjs'),dir+'/knowledge.mjs');
 await writeFile(dir+'/extensions.json',JSON.stringify({format:1,extensions:[{id:typed?'example-typed-knowledge':'example-knowledge',entrypoint:'./knowledge.mjs'}],contentPacks:[]}),{mode:0o600});
 const extensions=await loadExtensions(extensionConfiguration(dir+'/extensions.json'));
 assert.equal(extensions.knowledge,null,'This test cannot use the compatibility binding');
 const configured=extensions.connectors[0].configure({settings:{origin}}),provider=typed?typedHttpProvider(configured):configured;
 await store.recordWrite('operation','','platform-policy-v1',{version:1,bootstrapApplied:true,administrators:['full'],disabledUsers:[],connectors:{},audit:[],requests:{}});
 const admin=new PlatformAdmin(store,{connectors:[typed?typedCatalog(provider):remoteCatalog(provider)]});let registry;
 const broker=new OAuthBroker({store,key:randomBytes(32).toString('hex'),origin:'https://sparks.example',providers:new Map([[provider.id,provider]]),access:(user,id)=>registry.access(user,id),fetcher});
 runner=new HttpMcpRunner({fetcher});registry=new ConnectorRegistry({admin,broker,runner,providers:new Map([[provider.id,provider]]),store});admin.connections={ready:async()=>true};
 publications.connectorQueries=(a,c)=>registry.data.plans(a,c);
 const grant=async tools=>admin.update('full',{action:'connector',connectorId:provider.id,enabled:true,tools,users:['full','restricted'],tenantIds:[],expectedVersion:(await admin.state()).version,requestId:randomUUID()});
 await grant([]);await broker.configure(provider.id,{clientId:'invented-client',clientSecret:'invented-secret',expectedVersion:0},async()=>{});
 for(const user of ['full','restricted']){
  const pending=await broker.start(user,'browser-'+user,provider.id),url=new URL(pending.url);
  assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  await broker.callback(user,'browser-'+user,provider.id,{state:url.searchParams.get('state'),code:user});
 }
 if(typed)await grant(['read_measurements']);else{await registry.reviewInventory('full',provider.id);await grant(['search_items','get_item'])}
 const artefact=await store.createExperiment('full',{title:'Independent connector',sourceArtefact:'none',mcpSources:[provider.id],requestId:randomUUID()});
 const gateway=new ExperimentGateway(new DataGateway('fixture'),store,'fixture');gateway.connectors=registry;
 const query=typed?{dataset:'typed',connector:provider.id,tool:'read_measurements',arguments:{resource:'shared-pressure'}}:{dataset:'mcp',connector:provider.id,tool:'search_items',arguments:{text:'example'}};
 const publish=async()=>{
  const revision=await store.commit(artefact.id,null,'export default 1',{code:'export default 1',runtime:{id:'a'.repeat(24)},recordSchemas:{},timings:{}});
  await publications.update('full',artefact.id,{action:'publish',expectedVersion:0,expectedRevision:revision.id,expectedDataVersion:0,requestId:randomUUID()});
  await publications.share('full',artefact.id,{expectedVersion:0,members:[{user:'restricted',write:false}],requestId:randomUUID()});
 };
 return {base,store,publications,registry,broker,runner,provider,artefact,gateway,query,state,grant,publish};
}
