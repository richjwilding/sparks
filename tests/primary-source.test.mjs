import {test} from 'node:test';
import assert from 'node:assert/strict';
import {configurePrimarySource,sourceFeature,sourceGuidance,sourceDeclarations} from '../src/server/primary-source.mjs';
import {compile} from '../src/worker/compile.mjs';

test('optional source removal clears guidance and declarations and fails closed for retained reads',()=>{
 const names=['captureSnapshot','validateSnapshot','snapshotPage','tableSnapshotPage','verifyStoredSnapshot','dataModeInfo','modeInfo','authorityContext','validateQueries','tableQuery','sourceQuery','sourceQueryKey'];
 const source={apiVersion:2,connectorId:'example',retention:{...Object.fromEntries(names.map(n=>[n,()=>n])),identity:{capability:'example',format:'example-v1'}},guidance:()=> 'Installed source guidance',compilerDeclarations:'export type ExampleSourceValue=string;'};
 configurePrimarySource(source);
 try {
  assert.equal(sourceFeature('snapshotPage')(),'snapshotPage');
  assert.equal(sourceGuidance('data'),'Installed source guidance');
  assert.match(sourceDeclarations(),/ExampleSourceValue/);
  assert.throws(()=>configurePrimarySource({...source,apiVersion:1}),/matching v2/);
  assert.equal(sourceFeature('snapshotPage')(),'snapshotPage');
 } finally {configurePrimarySource(null)}
 assert.equal(sourceGuidance('data'),'');assert.equal(sourceDeclarations(),'');
 assert.throws(()=>sourceFeature('snapshotPage'),e=>e.status===503);
});

test('compiler receives installed types as bounded declaration data, absent from core by default',async()=>{
 const source="import React from 'react';import {query} from '@platform/sdk';export default function App(){query({dataset:'example-source'});return <p>Example</p>}";
 assert.equal((await compile(source,{mode:'typed'})).ok,false);
 const result=await compile(source,{mode:'typed',sdkDeclarations:"export function query(q:{dataset:'example-source'}):Promise<unknown>;"});
 assert.equal(result.ok,true,JSON.stringify(result.diagnostics));
 assert.match(result.versions.sourceDeclarations,/^[a-f0-9]{64}$/);
 await assert.rejects(compile(source,{sdkDeclarations:'x'.repeat(131073)}),/Invalid installed SDK/);
});
