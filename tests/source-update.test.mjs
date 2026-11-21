import {test} from 'node:test';import assert from 'node:assert/strict';import {sourceUpdate} from '../src/server/source-update.mjs';
test('bounded model patches preserve unrelated source and require unambiguous exact editing context',()=>{
 const base='const title = "Old";\n// café\nconst preserved = 1;';const result=sourceUpdate(base,{patches:[{old:'"Old"',new:'"New"'},{old:'// café',new:'// café — preserved'}]});assert.equal(result,'const title = "New";\n// café — preserved\nconst preserved = 1;');assert.equal(sourceUpdate(result,{patches:[{old:'const preserved = 1;',new:''}]}).endsWith('\n'),true);assert.equal(base.includes('"Old"'),true);assert.equal(sourceUpdate(base,{source:'complete replacement'}),'complete replacement');
 for(const input of [{},{source:'s',patches:[]},{patches:[]},{patches:[{old:'',new:'x'}]},{patches:[{old:'missing',new:'x'}]},{patches:[{old:'x',new:'y'}],path:'/tmp/escape'}])assert.throws(()=>sourceUpdate(base,input));assert.throws(()=>sourceUpdate('same same',{patches:[{old:'same',new:'x'}]}),/exactly once/);assert.throws(()=>sourceUpdate(base,{source:'x'.repeat(150001)}),/150 KB/);assert.throws(()=>sourceUpdate(base,{patches:[{old:'"Old"',new:'x'.repeat(150001)}]}));
});
test('patch errors identify the failing patch and matching lines without applying the batch',()=>{
 const source='const label = "old";\nrepeat();\n\nrepeat();';
 assert.throws(()=>sourceUpdate(source,{patches:[{old:'"old"',new:'"new"'},{old:'repeat()',new:'fixed()'}]}),
  /Patch 2 must match exactly once\. It matched at lines 2, 4/);
 assert.throws(()=>sourceUpdate(source,{patches:[{old:'missing()',new:'fixed()'}]}),/Patch 1 found no exact match/);
 assert.equal(sourceUpdate(source,{patches:[{old:'"old"',new:'"new"'}]}).includes('repeat();\n\nrepeat();'),true);
});
test('patched source still passes through the normal compiler and import policy',async()=>{
 const {compile}=await import('../src/worker/compile.mjs');const original="import React from 'react';export default function App(){return <p>Old</p>}";
 assert.equal((await compile(sourceUpdate(original,{patches:[{old:'<p>Old</p>',new:'<p>New</p>'}]}))).ok,true);
 assert.equal((await compile(sourceUpdate(original,{patches:[{old:"import React from 'react';",new:"import React from 'react';import fs from 'node:fs';"}]}))).ok,false);
});

test('the compiler catches invalid uploaded chart requests hidden behind an any cast',async()=>{
 const {compile}=await import('../src/worker/compile.mjs');
 const app=argument=>`import React from 'react'; import {useQuery as read} from '@platform/sdk';
 export default function App(){const result=read(${argument});return <main>{result.error}</main>}`;
 const missing=await compile(app(`{name:'metrics',shape:'comparison',series:'Sales',period:'2025'} as any`));
 assert.equal(missing.ok,false);
 assert.match(missing.diagnostics.join(' '),/must include dataset/);
 const invalid=await compile(app(`{dataset:'uploaded-file',name:'metrics',shape:'series',series:'Sales'} as any`));
 assert.equal(invalid.ok,false);
 assert.match(invalid.diagnostics.join(' '),/choose the series by label/);
 assert.equal((await compile(app(`{dataset:'uploaded-file',name:'metrics',shape:'series'}`))).ok,true);
});

test('uploaded queries reject hooks inside async effects',async()=>{
 const {compile}=await import('../src/worker/compile.mjs');
 const source="import React from 'react';import {useQuery} from '@platform/sdk';export default function App(){React.useEffect(()=>{async function load(){await useQuery({dataset:'uploaded-file',name:'comparison'})}void load()},[]);return <p>Report</p>}";
 const result=await compile(source);
 assert.equal(result.ok,false);
 assert.match(result.diagnostics.join(' '),/top level of the React component/);
});
