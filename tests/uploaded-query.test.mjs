import test from 'node:test';
import assert from 'node:assert/strict';
import {uploadedQueryError} from '../src/server/uploaded-query.mjs';
import {literalUploadedQueries,uploadedQueryDiagnostics,compileCandidate} from '../src/server/compiler.mjs';
const source=argumentsText=>`import {useQuery as useData} from '@platform/sdk'; export default function App(){ const result=useData({dataset:'uploaded-file',name:'analysis_output',${argumentsText}}); return null }`;
test('numeric query arguments survive extraction and invalid dashboard limits fail before compilation',async()=>{
 assert.equal(literalUploadedQueries(source('limit:200'))[0].limit,200);
 const result=await compileCandidate(source('limit:200'),{executor:'process'});assert.equal(result.ok,false);assert.match(result.diagnostics.join(' '),/1 to 100/);
 for(const text of ['limit:0','limit:100.5','offset:-1','limit:"100"','cursor:"next"','shape:"rows"'])assert.ok(uploadedQueryDiagnostics(source(text)).length,text);
 for(const text of ['limit:100,offset:0','limit:25','limit:pageSize','offset:nextOffset'])assert.deepEqual(uploadedQueryDiagnostics(source(text)),[],text);
});
test('runtime and source diagnostics share limits without silently capping values',()=>{
 for(const limit of [0,-1,101,200,1000,1.5,'100'])assert.match(uploadedQueryError({dataset:'uploaded-file',name:'output',limit}),/1 to 100/);
 for(const limit of [1,25,100,undefined])assert.equal(uploadedQueryError({dataset:'uploaded-file',name:'output',limit}),null);
 assert.equal(uploadedQueryError({dataset:'uploaded-file',name:'output',shape:'comparison',series:'Revenue',period:'2025'}),null);
 assert.match(uploadedQueryError({dataset:'uploaded-file',name:'output',shape:'comparison',series:'Revenue',period:'2025',limit:100}),/do not support/);
 assert.match(uploadedQueryError({dataset:'uploaded-file',name:'output',limit:NaN}),/1 to 100/);
});

test('source checking follows const query objects and page-size aliases but respects dynamic shadowing',()=>{
 const prefix="import {useQuery} from '@platform/sdk'; const pageSize=200; const base={dataset:'uploaded-file',name:'output'} as const; ";
 assert.match(uploadedQueryDiagnostics(prefix+"const request={...base,limit:pageSize}; export default function App(){useQuery(request);return null}").join(' '),/1 to 100/);
 assert.deepEqual(uploadedQueryDiagnostics(prefix+"export default function App({pageSize}:{pageSize:number}){useQuery({...base,limit:pageSize});return null}"),[]);
 assert.deepEqual(uploadedQueryDiagnostics(prefix+"export default function App(pageSize:number){useQuery({...base,limit:pageSize});return null}"),[]);
 assert.deepEqual(uploadedQueryDiagnostics(prefix+"export default function App(){const pageSize=100;useQuery({...base,limit:pageSize});return null}"),[]);
});

test('coverage accepts six separate reads through named paging helpers and preserves per-call query options',async()=>{
 const {inspectUploadedReads}=await import('../src/server/compiler.mjs');
 const {coverageBindingDiagnostics}=await import('../src/server/acquisition-workflow.mjs');
 const names=['one','two','three','four','five','six'];
 for(const objects of [false,true]){
  const helper=objects?"const page=(input,limit)=>query({...input,limit})":"function page(name,limit){return query({dataset:'uploaded-file',name,limit})}";
  const code="import {query} from '@platform/sdk';"+helper+';'+names.map((name,i)=>'page('+JSON.stringify(objects?{dataset:'uploaded-file',name}:name)+','+(25+i)+')').join(';');
  const {queries,unresolvedHelpers}=inspectUploadedReads(code);
  assert.deepEqual(queries.map(q=>[q.name,q.limit]),names.map((n,i)=>[n,25+i]));
  assert.deepEqual(coverageBindingDiagnostics(queries.map(q=>q.name),new Set(names),[],[],unresolvedHelpers),[]);
  assert.deepEqual(unresolvedHelpers,[]);
 }
});
test('unresolved helper diagnostics identify the helper and offer a verified paging form',async()=>{
 const {inspectUploadedReads}=await import('../src/server/compiler.mjs');
 const {coverageBindingDiagnostics}=await import('../src/server/acquisition-workflow.mjs');
 const {queries,unresolvedHelpers}=inspectUploadedReads("import {query} from '@platform/sdk';function page(name){return query({dataset:'uploaded-file',name})}page(selected);function other(page){page('shadowed')}function ignored(query){query({dataset:'uploaded-file',name:'shadowed'})}");
 assert.deepEqual(queries,[]);assert.deepEqual(unresolvedHelpers,['page']);
 const diagnostics=coverageBindingDiagnostics([],new Set(['saved']),[],[],unresolvedHelpers);
 assert.match(diagnostics.join(' '),/inside page/);assert.match(diagnostics.join(' '),/readAllPages.*name:"saved"/);
});
