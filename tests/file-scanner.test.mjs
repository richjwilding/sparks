import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ClamdScanner,configuredFileScanner} from '../src/server/file-scanner.mjs';
import {ArtefactFiles,localFileObjects} from '../src/server/artefact-files.mjs';
import {Store} from '../src/server/store.mjs';
import {FileImports} from '../src/server/file-imports.mjs';
import {toolErrorPayload} from '../src/server/terminal-tools.mjs';

async function daemon(t,{date=new Date(),result='stream: OK',hang=false}={}){
 const requests=[],state={database:12345};
 const server=net.createServer(socket=>{
  let buffer=Buffer.alloc(0),command=null,chunks=[];
  socket.on('error',()=>{});
  socket.on('data',chunk=>{
   buffer=Buffer.concat([buffer,chunk]);
   if(!command){const end=buffer.indexOf(0);if(end<0)return;command=buffer.subarray(0,end).toString();buffer=buffer.subarray(end+1);requests.push(command)}
   if(command==='zVERSION')return socket.end('ClamAV 1.4.3/'+state.database+'/'+date.toUTCString().replace(/^[^,]+, /,'').replace(/ GMT$/,'')+'\0');
   if(command!=='zINSTREAM')return socket.end('UNKNOWN COMMAND\0');
   while(buffer.length>=4){const size=buffer.readUInt32BE(0);if(buffer.length<4+size)return;
    chunks.push(buffer.subarray(4,4+size));buffer=buffer.subarray(4+size);
    if(size===0){requests.push(Buffer.concat(chunks));if(!hang)socket.end(result+'\0');return}
   }
  });
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 t.after(()=>new Promise(ok=>{server.closeAllConnections?.();server.close(ok)}));
 return {scanner:new ClamdScanner({endpoint:'tcp://127.0.0.1:'+server.address().port,timeoutMs:200}),requests,state};
}
test('clamd protocol streams exact bytes and reuses only same loaded database verdicts',async t=>{
 const {scanner,requests,state}=await daemon(t),bytes=Buffer.alloc(150000,42);
 const receipt=await scanner.scan(bytes);assert.equal(receipt.status,'passed');
 assert.deepEqual(requests.find(Buffer.isBuffer),bytes);
 assert.deepEqual(await scanner.scan(bytes),receipt);
 assert.equal(requests.filter(x=>x==='zINSTREAM').length,1);
 assert.equal(requests.filter(x=>x==='zVERSION').length,2);
 state.database++;
 assert.equal((await scanner.scan(bytes)).database,'12346');
 assert.equal(requests.filter(x=>x==='zINSTREAM').length,2);
 scanner.active=2;await assert.rejects(scanner.scan(bytes),{status:429});scanner.active=0;
});
test('malware, scan limits, errors, malformed responses, timeouts and stale databases fail closed',async t=>{
 for(const result of ['stream: Eicar-Signature FOUND','stream: Heuristics.Limits.Exceeded FOUND','stream: ERROR','unexpected OK']){
  const {scanner}=await daemon(t,{result});await assert.rejects(scanner.scan(Buffer.from('test')),error=>[422,503].includes(error.status));
 }
 const stale=await daemon(t,{date:new Date(Date.now()-96*3600000)});
 await assert.rejects(stale.scanner.scan(Buffer.from('test')),{status:503});assert.ok(!stale.requests.includes('zINSTREAM'));
 const blocked=await daemon(t,{hang:true});await assert.rejects(blocked.scanner.scan(Buffer.from('test')),{status:503});
 const invalid=new ClamdScanner({endpoint:'tcp://127.0.0.1:1',timeoutMs:100});await assert.rejects(invalid.scan(Buffer.from('test')),{status:503});
});
test('scanner configuration is explicit, invalid configuration cannot silently disable it',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'scanner-config-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 assert.equal(await configuredFileScanner({FILE_SCANNER_CONFIG:'none'}),null);
 await assert.rejects(configuredFileScanner({FILE_SCANNER_CONFIG:join(dir,'missing')}));
 const file=join(dir,'config');await writeFile(file,JSON.stringify({provider:'unknown'}));
 await assert.rejects(configuredFileScanner({FILE_SCANNER_CONFIG:file}));
 assert.throws(()=>new ClamdScanner({endpoint:'https://public.example'}));
});
test('all upload origins reject before parsing/storage; previously saved source reads are rescanned',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'scanner-upload-')),store=new Store(dir),objects=localFileObjects(join(dir,'objects'));
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const files=new ArtefactFiles(store,objects),input={name:'example.csv',bytes:Buffer.from('Year,Amount\n2025,12\n').toString('base64')};
 const file=await files.upload('full','dashboard',input);
 let calls=0;files.scanner={scan:async()=>{calls++;throw Object.assign(Error('rejected'),{status:422})}};
 await assert.rejects(files.raw('full','dashboard',{fileId:file.id,section:1}),{status:422});
 await assert.rejects(files.upload('full','table',{name:'not-parsable.pdf',bytes:Buffer.from('%PDF-invalid').toString('base64')}),{status:422});
 await assert.rejects(files.upload('full','table',input,{source:{kind:'web',url:'https://example.com/data'}}),{status:422});
 files.sourceAccess=async()=>{};
 await assert.rejects(files.upload('full','table',input,{source:{kind:'mcp',connector:'test',uri:'test://data'}}),{status:422});
 assert.equal(calls,4);
 assert.equal((await files.state('full','table','view',undefined,{metadataOnly:true})).files.length,0);
 files.scanner={scan:async()=>({status:'passed',provider:'test'})};
 const accepted=await files.upload('full','table',input);assert.equal(accepted.malwareScan.status,'passed');
});

test('real separately installed ClamAV detects harmless EICAR fixture', {skip:!process.env.FILE_SCANNER_LIVE_TEST},async()=>{
 const scanner=await configuredFileScanner();assert.ok(scanner);
 assert.equal((await scanner.scan(Buffer.from('Year,Amount\n2025,12\n'))).status,'passed');
 // Standard non-executable antivirus test string, never a real malware sample.
 const eicar=Buffer.from('WDVPIVAlQEFQWzRcUFpYNTQoUF4pN0NDKTd9JEVJQ0FSLVNUQU5EQVJELUFOVElWSVJVUy1URVNULUZJTEUhJEgrSCo=','base64');
 await assert.rejects(scanner.scan(eicar),{status:422});
});

test('PI import tool receives web and MCP malware failures without storing or attaching bytes',async t=>{
 const {build}=await import('esbuild'),{default:http}=await import('node:http');
 const dir=await mkdtemp(join(tmpdir(),'scanner-pi-')),store=new Store(dir);
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const scanner=process.env.FILE_SCANNER_LIVE_TEST?await configuredFileScanner():(await daemon(t,{result:'stream: Eicar-Test-Signature FOUND'})).scanner;
 const objects={put:async()=>assert.fail('Rejected data must not reach object storage'),get:async()=>assert.fail('No attached file should exist')};
 const files=new ArtefactFiles(store,objects,{scanner});
 const bytes=Buffer.from('WDVPIVAlQEFQWzRcUFpYNTQoUF4pN0NDKTd9JEVJQ0FSLVNUQU5EQVJELUFOVElWSVJVUy1URVNULUZJTEUhJEgrSCo=','base64');
 // Deterministic upstream bytes; production URL/ACL checks are tested separately.
 const imports=new FileImports({store,files,connectors:{readFileResource:async()=>({bytes,mimeType:'text/csv',name:'report.csv'})},webDownload:async()=>({bytes,mimeType:'text/csv',url:'https://public.test/report.csv'})});
 const server=http.createServer(async(req,res)=>{
  try{
   assert.equal(req.headers.authorization,'Bearer invented-test-token');
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const {operation,payload}=JSON.parse(Buffer.concat(chunks));assert.equal(operation,'import-artefact-file');
   const result=await imports.import('full','dashboard',payload,{allowedWebUrls:new Set(['https://public.test/report.csv'])});
   res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(result));
  }catch(error){res.writeHead(error.status??500,{'Content-Type':'application/json'});res.end(JSON.stringify(toolErrorPayload(error)))}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>new Promise(ok=>server.close(ok)));
 // Compile the actual extension. Only unused schema construction is substituted;
 // registration, request serialization and tool error handling are production code.
 const built=await build({entryPoints:['src/worker/pi-extension.ts'],bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'schema-test-double',setup(builder){
  builder.onResolve({filter:/^@earendil-works\/pi-ai$/},()=>({path:'schema',namespace:'schema-test'}));
  builder.onLoad({filter:/.*/,namespace:'schema-test'},()=>({contents:'export const Type=new Proxy({}, {get:()=>()=>({})});'}));
 }}]});
 const register=(await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'))).default,tools=new Map();
 register({registerTool:tool=>tools.set(tool.name,tool)});
 const before={url:process.env.BUILDER_TOOL_URL,token:process.env.BUILDER_TOOL_TOKEN};
 process.env.BUILDER_TOOL_URL='http://127.0.0.1:'+server.address().port;process.env.BUILDER_TOOL_TOKEN='invented-test-token';
 t.after(()=>{for(const [key,value]of [['BUILDER_TOOL_URL',before.url],['BUILDER_TOOL_TOKEN',before.token]]){if(value===undefined)delete process.env[key];else process.env[key]=value}});
 for(const payload of [{kind:'web',url:'https://public.test/report.csv'},{kind:'mcp',connector:'fixture',uri:'fixture://report.csv'}]){
  await assert.rejects(tools.get('import_artefact_file').execute('test-call',payload),/File rejected by the malware scanner\. No content was extracted\./);
 }
 files.scanner={scan:async()=>{throw Object.assign(Error('File malware scanner unavailable. Processing is blocked; try again shortly.'),{status:503})}};
 await assert.rejects(tools.get('import_artefact_file').execute('test-call',{kind:'web',url:'https://public.test/report.csv'}),/File malware scanner unavailable\. Processing is blocked/);
 assert.equal((await files.state('full','dashboard','view',undefined,{metadataOnly:true})).files.length,0);
});
