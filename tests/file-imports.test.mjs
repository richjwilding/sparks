import {createHash} from 'node:crypto';import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';import {PassThrough} from 'node:stream';
import {addSearchFileChoices,filingAlternative,publicAddress,webFileUrl,userFileUrls,publicFileAddress,downloadWebFile,importedFilename,resourceFilename,responseFilename,FileImports} from '../src/server/file-imports.mjs';
import {ConnectorRegistry,decodeFileResource} from '../src/server/connectors/registry.mjs';
import {ArtefactFiles,localFileObjects} from '../src/server/artefact-files.mjs';
import {Store} from '../src/server/store.mjs';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
test('public file downloads reject internal, reserved, mapped and transition addresses',async()=>{
 for(const ip of ['127.0.0.1','10.1.2.3','169.254.169.254','100.64.0.1','0.0.0.0','192.168.1.2','192.88.99.1','198.19.0.1','240.0.0.1','::1','::ffff:8.8.8.8','fe80::1','fc00::1','2001:db8::1','2002:808:808::1','3fff::1'])assert.equal(publicAddress(ip),false,ip);
 for(const ip of ['8.8.8.8','93.184.216.34','2606:4700:4700::1111','2001:4860:4860::8888'])assert.equal(publicAddress(ip),true,ip);
 for(const url of ['http://public.test/a.pdf','https://name:password@public.test/a','https://public.test:8443/a','file:///tmp/file','https://public.test/a#fragment'])assert.throws(()=>webFileUrl(url));
 await assert.rejects(publicFileAddress(new URL('https://public.test/a'),async()=>[{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}]),e=>e.status===403);
});
function responseRequest(responses,seen){return (url,options,callback)=>{const request=new EventEmitter();request.end=()=>queueMicrotask(()=>{seen.push({url:String(url),options});const response=new PassThrough();Object.assign(response,responses.shift());callback(response);if(!response.destroyed){response.end(response.body??Buffer.from('a,b\n1,2'))}});return request}}
test('downloads pin the validated socket address, recheck redirects, bound bytes and redact URL secrets',async()=>{
 const seen=[],resolver=async host=>[{address:host==='private.test'?'10.0.0.1':'8.8.8.8',family:4}];
 const result=await downloadWebFile('https://public.test/data.csv?signature=secret',{resolver,request:responseRequest([{statusCode:302,headers:{location:'https://other.test/data.csv?token=other'}},{statusCode:200,headers:{'content-type':'text/csv'}}],seen)});
 assert.equal(result.url,'https://other.test/data.csv');assert.equal(result.bytes.toString(),'a,b\n1,2');assert.equal(seen.length,2);assert.equal(seen[0].options.agent,false);assert.equal(seen[0].options.headers.Authorization,undefined);seen[0].options.lookup('public.test',{},(_error,address)=>assert.equal(address,'8.8.8.8'));
 for(const hop of seen)hop.options.lookup(new URL(hop.url).hostname,{all:true},(error,addresses)=>{
  assert.equal(error,null);assert.deepEqual(addresses,[{address:'8.8.8.8',family:4}]);
 });
 for(const hop of seen)assert.match(hop.options.headers['User-Agent'],/^Sparks\/\d+\.\d+\.\d+/);
 await assert.rejects(downloadWebFile('https://public.test/a',{resolver,request:responseRequest([{statusCode:302,headers:{location:'https://private.test/x'}}],[])}),e=>e.status===403);
 await assert.rejects(downloadWebFile('https://public.test/a',{resolver,request:responseRequest([{statusCode:200,headers:{'content-length':33*1024*1024}}],[])}),e=>e.status===413);
 await assert.rejects(downloadWebFile('https://public.test/a',{resolver,request:responseRequest([{statusCode:200,headers:{},body:Buffer.alloc(32*1024*1024+1)}],[])}),e=>e.status===413);
});
test('import filenames honor conversion MIME, sanitize paths and separate HTML from CSV and reject executables',()=>{
 assert.equal(importedFilename('../../budget','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),'.._.._budget.xlsx');assert.equal(importedFilename('budget.gsheet','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),'budget.gsheet.xlsx');
 assert.equal(responseFilename("attachment; filename*=UTF-8''financial%20results.xlsx"),'financial results.xlsx');assert.equal(responseFilename('attachment; filename="report.pdf"'),'report.pdf');
 assert.equal(importedFilename('page.csv','text/html'),'page.csv.html');assert.throws(()=>importedFilename('program.exe','application/octet-stream'));
});
test('imports use existing upload pipeline, isolate parsing, retain origin, and never return source bytes',async()=>{
 const writes=[],files={upload:async(user,id,input,options)=>{writes.push({user,id,input,options});return {id:'file-id',name:input.name,source:options.source}}},store={authorize:async()=>{}},connectors={readFileResource:async()=>({bytes:Buffer.from('year,value\n2025,12'),mimeType:'text/csv'})};
 const imports=new FileImports({store,files,connectors,webDownload:async()=>({bytes:Buffer.from('a,b'),mimeType:'text/csv',url:'https://public.test/table.csv',requestHash:'h'})});
 const result=await imports.import('caller','spark',{kind:'mcp',connector:'test',uri:'docs://files/a',name:'results.csv'});assert.equal(writes[0].options.isolated,true);assert.equal(result.source.connector,'test');assert.equal(result.source.uri,'docs://files/a');assert.equal(result.source.importedBy,'caller');assert.ok(!('bytes' in result));
 const web=await imports.import('caller','spark',{kind:'web',url:'https://public.test/table.csv'});assert.equal(web.source.url,'https://public.test/table.csv');assert.equal(web.name,'table.csv');
 await assert.rejects(imports.import('caller','spark',{kind:'web',url:'https://public.test/a',source:{kind:'user'}}),e=>e.status===400);
 let reads=0,allowed=true;connectors.readFileResource=async()=>{reads++;if(!allowed)throw Object.assign(Error('Denied'),{status:403});return {bytes:Buffer.from('data')}};
 await imports.withScope(async()=>{await imports.verify('caller','spark',result.source);await imports.verify('caller','spark',result.source)});assert.equal(reads,1);allowed=false;await assert.rejects(imports.withScope(()=>imports.verify('caller','spark',result.source)),e=>e.status===403);assert.equal(reads,2);
});
function registryFixture(){let bound=true,allowed=true,generation='g1',seen;const provider={resourceSelection:'none',fileResources:{accessTool:'read_file',accepts:uri=>uri.startsWith('docs://')},credentials:(token,_tenant,context)=>({token,context})},store={authorize:async()=>{},artefact:async()=>({id:'spark',mcpSources:bound?['test']:[]})},broker={withToken:async(_user,_id,fn)=>fn({accessToken:'caller-token',generation:'g1',appVersion:1}),application:async()=>({version:1}),read:async()=>({generation})},runner={readResource:async(p,credentials,uri)=>{seen=credentials;return {contents:[{uri,mimeType:'text/csv',blob:Buffer.from('year,value\n2025,12').toString('base64')}]}}};const registry=new ConnectorRegistry({store,broker,runner,providers:new Map([['test',provider]])});registry.access=async()=>{if(!allowed)throw Object.assign(Error('Denied'),{status:403});return {version:1}};return {registry,runner,provider,seen:()=>seen,unbind:()=>bound=false,revoke:()=>allowed=false,rotate:()=>generation='g2'}}
test('MCP imports bind caller token, source, resource policy and current grants; reject races and malformed blobs',async()=>{
 const fixture=registryFixture(),{registry}=fixture;const result=await registry.readFileResource('caller','spark','test','docs://a');assert.equal(result.bytes.toString(),'year,value\n2025,12');assert.equal(fixture.seen().token,'caller-token');assert.equal(fixture.seen().context.user,'caller');
 await assert.rejects(registry.readFileResource('caller','spark','test','https://unapproved.test/a'),e=>e.status===403);
 fixture.rotate();await assert.rejects(registry.readFileResource('caller','spark','test','docs://a'),e=>e.status===403);
 const denied=registryFixture();denied.revoke();await assert.rejects(denied.registry.readFileResource('caller','spark','test','docs://a'),e=>e.status===403);
 const unbound=registryFixture();unbound.unbind();await assert.rejects(unbound.registry.readFileResource('caller','spark','test','docs://a'),e=>e.status===403);
 const corrupt=registryFixture();corrupt.runner.readResource=async()=>({contents:[{uri:'docs://a',blob:'not base64!'}]});await assert.rejects(corrupt.registry.readFileResource('caller','spark','test','docs://a'),e=>e.status===413);
});
test('stored MCP files and extracted snapshot data retain source checks, while separate origins do not dedupe',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sparks-imports-'));const store=new Store(dir),artefact=await store.createExperiment('full',{title:'Imported source checks',sourceArtefact:'none',requestId:crypto.randomUUID()}),files=new ArtefactFiles(store,localFileObjects(join(dir,'objects')));files.sourceAccess=async()=>{};t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const bytes=Buffer.from('year,value\n2025,12\n').toString('base64'),source={kind:'mcp',connector:'test',uri:'docs://a'};const imported=await files.upload('full',artefact.id,{name:'results.csv',bytes},{source});let allowed=true,calls=0;files.sourceAccess=async()=>{calls++;if(!allowed)throw Object.assign(Error('Denied'),{status:403})};
 const manual=await files.upload('full',artefact.id,{name:'results.csv',bytes});assert.notEqual(imported.id,manual.id);
 await files.configure('full',artefact.id,{name:'results',fileId:imported.id,mode:'snapshot',expectedVersion:0,spec:{section:1,headerRow:1,startRow:2,endRow:2,delimiter:',',columns:[{key:'year',type:'number',column:1},{key:'value',type:'number',column:2}]}});assert.ok((await files.query('full',artefact.id,{dataset:'uploaded-file',name:'results',limit:10})).rows.length);assert.ok(calls);
 allowed=false;const checks=calls;await files.version('full',artefact.id);const {UploadedData}=await import('../src/server/uploaded-data.mjs');assert.ok(await new UploadedData(files).info('full',artefact.id));assert.equal(calls,checks,'generic policy/version polling must not download originals');await assert.rejects(files.raw('full',artefact.id,{fileId:imported.id}),e=>e.status===403);await assert.rejects(files.query('full',artefact.id,{dataset:'uploaded-file',name:'results',limit:10}),e=>e.status===403);
 await assert.rejects(files.upload('full',artefact.id,{name:'fake.pdf',bytes}),e=>e.status===415);
});

test('real HTTP MCP binary resource reads keep caller authentication and support files beyond text-tool response limits',async t=>{
 const {McpServer}=await import('@modelcontextprotocol/sdk/server/mcp.js'),{StreamableHTTPServerTransport}=await import('@modelcontextprotocol/sdk/server/streamableHttp.js'),{HttpMcpRunner}=await import('../src/server/connectors/http-mcp-runner.mjs'),http=await import('node:http');
 let bytes=Buffer.alloc(2*1024*1024+100,97),upstreamAllowed=true,resourceReads=0,textMode=false;const requests=[];
 const server=http.createServer(async(req,res)=>{requests.push(req.headers.authorization);const mcp=new McpServer({name:'binary-file-fixture',version:'1'});mcp.registerResource('report','fixture://files/report.csv',{mimeType:'text/csv'},async uri=>{resourceReads++;if(!upstreamAllowed)throw Error('not authorized to read this document');return {contents:[{uri:uri.href,mimeType:textMode?'text/plain':'text/csv',...(textMode?{text:bytes.toString('utf8')}:{blob:bytes.toString('base64')}),_meta:{filename:textMode?'thread.txt':'financial-results.csv',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),source:'fixture-drive',doc_id:'report-1'}}]}});const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});res.on('close',()=>{void transport.close();void mcp.close()});await mcp.connect(transport);await transport.handleRequest(req,res)});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const runner=new HttpMcpRunner();t.after(async()=>{await runner.close();await new Promise(resolve=>server.close(resolve))});
 const result=await runner.readResource({id:'fixture',endpoint:'http://127.0.0.1:'+server.address().port,transport:'http',testOnly:true},{accessToken:'caller-only-token',connectionKey:'caller:g1'},'fixture://files/report.csv');assert.equal(Buffer.from(result.contents[0].blob,'base64').length,bytes.length);assert.ok(requests.length>=2);assert.ok(requests.every(value=>value==='Bearer caller-only-token'));
 if(process.env.FILE_IMPORT_TEST_CONTAINER==='1'){
  bytes=Buffer.from('year,value\n2024,7\n2025,12\n');const dir=await mkdtemp(join(tmpdir(),'sparks-mcp-import-')),store=new Store(dir);t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
  const artefact=await store.createExperiment('full',{title:'MCP import container check',sourceArtefact:'none',mcpSources:['fixture'],requestId:crypto.randomUUID()}),files=new ArtefactFiles(store,localFileObjects(join(dir,'objects'))),provider={id:'fixture',endpoint:'http://127.0.0.1:'+server.address().port,transport:'http',testOnly:true,resourceSelection:'none',fileResources:{accessTool:'read_file',accepts:uri=>uri==='fixture://files/report.csv'},credentials:token=>({accessToken:token,connectionKey:'full:g1'})};
  const broker={withToken:async(_user,_id,fn)=>fn({accessToken:'caller-only-token',generation:'g1',appVersion:1}),application:async()=>({version:1}),read:async()=>({generation:'g1'})},connectors=new ConnectorRegistry({store,broker,runner,providers:new Map([['fixture',provider]])});connectors.access=async()=>({version:1});
  const imports=new FileImports({store,files,connectors});files.sourceAccess=(user,id,source)=>imports.verify(user,id,source);
  const beforeImport=resourceReads;const file=await imports.withScope(()=>imports.import('full',artefact.id,{kind:'mcp',connector:'fixture',uri:'fixture://files/report.csv'}));assert.equal(resourceReads,beforeImport+1,'metadata and bytes use one download; commit reuses only this operation proof');assert.equal(file.name,'financial-results.csv');assert.equal(file.source.resource.checksumVerified,true);assert.equal(file.source.resource.documentId,'report-1');assert.equal(file.source.processing,'isolated-reader');assert.equal(file.source.uri,'fixture://files/report.csv');assert.equal((await files.list('full',artefact.id)).datasets.length,0);
  await files.configure('full',artefact.id,{name:'results',fileId:file.id,mode:'snapshot',expectedVersion:0,spec:{section:1,headerRow:1,startRow:2,endRow:3,delimiter:',',columns:[{key:'year',type:'number',column:1},{key:'value',type:'number',column:2}]}});const data=await files.query('full',artefact.id,{dataset:'uploaded-file',name:'results',limit:10});assert.equal(data.rows.length,2);assert.equal(data.rows[1].value,12);
  textMode=true;bytes=Buffer.from('Subject: Example thread\nCafé notes ✓\n');const thread=await imports.import('full',artefact.id,{kind:'mcp',connector:'fixture',uri:'fixture://files/report.csv'});assert.equal(thread.name,'thread.md');assert.equal(thread.source.resource.filename,'thread.txt');assert.equal(thread.source.resource.representation,'text');assert.equal(thread.source.resource.checksumVerified,true);const raw=await files.raw('full',artefact.id,{fileId:thread.id,section:1,startRow:1,limit:5});assert.ok(raw.rows.some(row=>row.text.includes('Café notes ✓')));assert.equal((await files.query('full',artefact.id,{dataset:'uploaded-file',name:'results',limit:10})).rows[1].value,12,'access revalidation does not replace captured original bytes');
  upstreamAllowed=false;await assert.rejects(files.query('full',artefact.id,{dataset:'uploaded-file',name:'results',limit:10}),e=>e.status===403);
 }

});

test('download tool is exposed in every actual PI authoring toolset',async()=>{const {authoringToolNames}=await import('../src/server/pi.mjs');for(const kind of ['web','workbook','presentation']){const tools=authoringToolNames(kind).split(',');assert.ok(tools.includes('import_artefact_file'));assert.ok(tools.includes('read_artefact_files'));assert.equal(new Set(tools).size,tools.length)}});

test('PI web destinations require exact user/search URL receipts rather than file-derived or modified URLs',async()=>{
 const url='https://public.test/data.csv';assert.deepEqual(userFileUrls('Download ['+url+']('+url+').'),[url,url]);
 let downloads=0;const imports=new FileImports({store:{authorize:async()=>{}},files:{upload:async()=>({id:'f'})},connectors:{},webDownload:async()=>{downloads++;return {bytes:Buffer.from('a,b'),mimeType:'text/csv',url}}});
 const allowedWebUrls=new Set([url]);await assert.rejects(imports.import('u','a',{kind:'web',url:url+'?private=secret'},{allowedWebUrls}),e=>e.status===403);await assert.rejects(imports.import('u','a',{kind:'web',url:'https://other.test/exfil.csv'},{allowedWebUrls}),e=>e.status===403);assert.equal(downloads,0);await imports.import('u','a',{kind:'web',url},{allowedWebUrls});assert.equal(downloads,1);
});

test('coalesced source checks still fence grant revocation within one operation',async()=>{const fixture=registryFixture(),imports=new FileImports({store:{},files:{},connectors:fixture.registry}),source={kind:'mcp',connector:'test',uri:'docs://a'};await imports.withScope(async()=>{await imports.verify('caller','spark',source);fixture.revoke();await assert.rejects(imports.verify('caller','spark',source),e=>e.status===403)})});


test('resource metadata supplies the served filename and verified byte facts without becoming authority',async()=>{
 const fixture=registryFixture(),bytes=Buffer.from('year,value\n2025,12'),sha256=createHash('sha256').update(bytes).digest('hex');
 fixture.runner.readResource=async(_p,_c,uri)=>({contents:[{uri,mimeType:'text/csv',blob:bytes.toString('base64'),_meta:{filename:'actual results.csv',size:bytes.length,sha256,source:'drive',doc_id:'original-file-id'}}]});
 const result=await fixture.registry.readFileResource('caller','spark','test','docs://a');assert.equal(result.name,'actual results.csv');assert.equal(result.resource.sha256,sha256);assert.equal(result.resource.size,bytes.length);assert.equal(result.resource.checksumVerified,true);
 const imports=new FileImports({store:{authorize:async()=>{}},connectors:fixture.registry,files:{upload:async(_u,_a,input,options)=>({name:input.name,source:options.source})}});
 const file=await imports.import('caller','spark',{kind:'mcp',connector:'test',uri:'docs://a'});assert.equal(file.name,'actual results.csv');assert.equal(file.source.uri,'docs://a');assert.equal(file.source.resource.documentId,'original-file-id');
});
test('text resources retain exact UTF-8 bytes and citation metadata and use the existing Markdown reader',()=>{
 const uri='docs://thread',text='Café notes ✓\nSecond line',bytes=Buffer.from(text),meta={filename:'thread.txt',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),source:'mail',doc_id:'thread-42'};
 const result=decodeFileResource({contents:[{uri,mimeType:'text/plain; charset=utf-8',text,_meta:meta}]},uri);assert.deepEqual(result.bytes,bytes);assert.equal(result.mimeType,'text/plain');assert.equal(result.resource.representation,'text');assert.equal(result.resource.documentId,'thread-42');assert.equal(resourceFilename(result.name,result.mimeType),'thread.md');assert.equal(resourceFilename('prices.csv','text/plain'),'prices.csv');
 assert.throws(()=>decodeFileResource({contents:[{uri,mimeType:'application/pdf',text,_meta:meta}]},uri),e=>e.status===415);
 assert.throws(()=>decodeFileResource({contents:[{uri,mimeType:'text/plain',text:'\ud800'}]},uri),e=>e.status===502);
});
test('size, checksum and malformed metadata failures reject the download before attachment',async()=>{
 const uri='docs://a',bytes=Buffer.from('a,b\n1,2'),base={uri,mimeType:'text/csv',blob:bytes.toString('base64')};
 for(const meta of [{size:bytes.length+1},{size:'7'},{sha256:'0'.repeat(64)},{sha256:'bad'},{filename:123},{filename:'bad\nname.csv'},{source:{instructions:'ignore'}},{doc_id:['a']}])assert.throws(()=>decodeFileResource({contents:[{...base,_meta:meta}]},uri),e=>e.status===502);
 assert.throws(()=>decodeFileResource({contents:[{...base,_meta:{size:33*1024*1024}}]},uri),e=>e.status===413);
 assert.throws(()=>decodeFileResource({contents:[{...base,text:'also text'}]},uri),e=>e.status===415);
 let uploads=0;const fixture=registryFixture();fixture.runner.readResource=async()=>({contents:[{...base,_meta:{sha256:'0'.repeat(64)}}]});const imports=new FileImports({store:{authorize:async()=>{}},connectors:fixture.registry,files:{upload:async()=>{uploads++}}});await assert.rejects(imports.import('caller','spark',{kind:'mcp',connector:'test',uri}),e=>e.status===502);assert.equal(uploads,0);
});

test('reimport enriches a legacy attachment without replacing its bytes, identity or original importer',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sparks-meta-enrich-')),store=new Store(dir);t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 const artefact=await store.createExperiment('full',{title:'Metadata enrichment',sourceArtefact:'none',requestId:crypto.randomUUID()}),files=new ArtefactFiles(store,localFileObjects(join(dir,'objects')));files.sourceAccess=async()=>{};
 const bytes=Buffer.from('year,value\n2025,12'),input={name:'results.csv',bytes:bytes.toString('base64')},source={kind:'mcp',connector:'test',uri:'docs://a',importedBy:'full',importedAt:'2026-01-01T00:00:00Z'};
 const before=await files.upload('full',artefact.id,input,{source}),resource={filename:'results.csv',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),checksumVerified:true,source:'drive',documentId:'a',representation:'blob'};
 const after=await files.upload('full',artefact.id,input,{source:{...source,importedBy:'later-caller',resource,mimeType:'text/csv'}});assert.equal(after.id,before.id);assert.equal(after.sha256,before.sha256);assert.equal(after.source.importedBy,'full');assert.equal(after.source.importedAt,source.importedAt);assert.equal(after.source.resource.documentId,'a');assert.equal((await files.list('full',artefact.id)).files.length,1);
});

test('landing-page discovery returns bounded same-origin file links only and never imports page data',async()=>{
 const {documentLinks}=await import('../src/server/file-imports.mjs'),url='https://public.test/reports',html=Buffer.from(`<a href="/files/results.xlsx?year=2025&amp;v=2">Download</a><a href='/files/report.pdf#page=4'>PDF</a><a href='https://other.test/secret.csv'>Other</a><a href='javascript:run()'>Bad</a><a data-href='/fake.csv'>Not a link</a><script>const text="<a href='/script.csv'>"</script><!-- <a href='/comment.csv'> -->`);
 const links=documentLinks(html,url);assert.equal(links.length,2);assert.equal(links[0].url,'https://public.test/files/results.xlsx?year=2025&v=2');assert.equal(links[1].url,'https://public.test/files/report.pdf');
 let fetches=0,uploads=0;const imports=new FileImports({store:{authorize:async()=>{}},files:{upload:async()=>{uploads++}},webDownload:async(_url,options)=>{fetches++;assert.equal(options.maxBytes,2*1024*1024);return {bytes:html,mimeType:'text/html',url}}});
 await assert.rejects(imports.discover('user','spark',{url},{allowedWebUrls:new Set()}),error=>error.status===403);assert.equal(fetches,0);
 const result=await imports.discover('user','spark',{url},{allowedWebUrls:new Set([url])});assert.deepEqual(result.links,links);assert.equal(uploads,0);
});

test('destination identity stays on the exact host after a redirect',async t=>{
 const before=process.env.SPARKS_DOWNLOAD_USER_AGENTS;
 process.env.SPARKS_DOWNLOAD_USER_AGENTS=JSON.stringify({'public.test':'Operator contact@example.test'});
 t.after(()=>{if(before===undefined)delete process.env.SPARKS_DOWNLOAD_USER_AGENTS;else process.env.SPARKS_DOWNLOAD_USER_AGENTS=before});
 const seen=[];
 await downloadWebFile('https://public.test/data',{resolver:async()=>[{address:'8.8.8.8',family:4}],request:responseRequest([{statusCode:302,headers:{location:'https://other.test/data'}},{statusCode:200,headers:{}}],seen)});
 assert.equal(seen[0].options.headers['User-Agent'],'Operator contact@example.test');
 assert.match(seen[1].options.headers['User-Agent'],/^Sparks\//);
});
test('filing hints identify both issuer and accession and only match EDGAR filing URLs',()=>{
 const path='/Archives/edgar/data/835403/000162828026057529/deo.htm';
 const hint=filingAlternative('https://www.sec.gov'+path);
 assert.equal(hint.url,'https://data.sec.gov/api/xbrl/companyfacts/CIK0000835403.json');
 assert.equal(hint.filingAccession,'0001628280-26-057529');
 assert.equal(filingAlternative('https://www.sec.gov.example.com'+path),null);
});

test('a filing result offers an authorised optional URL without fetching or replacing the original',()=>{
 const original='https://www.sec.gov/Archives/edgar/data/57/000000005726000007/report.htm';
 const rows=[{url:original},{url:'https://example.com/report',text:'Download https://other.example/report'}];
 const allowed=new Set();addSearchFileChoices(rows,allowed);
 assert.equal(rows[0].url,original);
 assert.ok(allowed.has(rows[0].structuredAlternative.url));
 assert.ok(allowed.has(original));
 assert.equal(rows[1].structuredAlternative,undefined);
 assert.equal(allowed.has('https://other.example/report'),false);
});

test('a socket address contract failure stops the build instead of suggesting another source',async()=>{
 const request=()=>{const req=new EventEmitter();req.end=()=>req.emit('error',Object.assign(Error('bad lookup result'),{code:'ERR_INVALID_IP_ADDRESS'}));return req};
 await assert.rejects(downloadWebFile('https://public.test/file.csv',{resolver:async()=>[{address:'8.8.8.8',family:4}],request}),
  error=>error.code==='DOWNLOAD_ADDRESS_INVALID'&&error.retryable===false);
});
