import{test}from'node:test';import assert from'node:assert/strict';
import{compile}from'../src/worker/compile.mjs';import{validateAnalysisOutputSchema}from'../src/worker/record-schemas.mjs';
const shape={type:'object',properties:{summary:{type:'string',maxLength:2000},points:{type:'array',maxItems:5,items:{type:'string',maxLength:200}}},required:['summary','points'],additionalProperties:false};
const app=schema=>"import React from 'react';import {analyse as run} from '@platform/sdk';const SHAPE="+JSON.stringify(schema)+";export default function App(){return <button onClick={()=>void run({operation:'analyse',method:'llm',instructions:'Produce findings',inputVersion:'1',inputs:{inline:'Evidence'},outputSchema:SHAPE})}>Analyse</button>}";
test('compiler preflights aliased SDK calls and constant output schemas including nested strings',async()=>{
 assert.equal((await compile(app(shape))).ok,true);
 for(const change of [s=>delete s.properties.summary.maxLength,s=>delete s.properties.points.items.maxLength,s=>s.properties.summary.maxLength=10001,s=>delete s.properties.points.maxItems]){const bad=structuredClone(shape);change(bad);const result=await compile(app(bad));assert.equal(result.ok,false);assert.match(result.diagnostics.join(' '),/Analysis output schema:/)}
});
test('preflight follows const bindings in the request and respects lexical shadowing without executing dynamic schemas',async()=>{
 const bad=structuredClone(shape);delete bad.properties.summary.maxLength;
 const source=app(bad).replace('export default function App(){return',"export default function App(){const SHAPE="+JSON.stringify(shape)+";return");assert.equal((await compile(source)).ok,true);
 const request=app(bad).replace("export default function App(){return", "export default function App(){const request={operation:'analyse' as const,method:'llm' as const,instructions:'Findings',inputVersion:'1',inputs:{inline:'Evidence'},outputSchema:SHAPE};return").replace(/run\(\{operation:.*?outputSchema:SHAPE\}\)/,'run(request)');const result=await compile(request);assert.equal(result.ok,false);assert.match(result.diagnostics.join(' '),/Analysis output schema:/);
 const dynamic=app(shape).replace('const SHAPE='+JSON.stringify(shape),"function schemaFactory():Record<string,unknown>{throw Error('Must not execute during compilation')}const SHAPE=schemaFactory()");assert.equal((await compile(dynamic)).ok,true);
});
test('analysis schema validation names the output contract rather than saved records',()=>{const invalid=structuredClone(shape);delete invalid.properties.summary.maxLength;assert.throws(()=>validateAnalysisOutputSchema(invalid),/^Error: Analysis output schema: strings require maxLength/);assert.deepEqual(validateAnalysisOutputSchema(shape),shape)});
