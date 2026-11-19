import {test} from 'node:test';import assert from 'node:assert/strict';import {sourceUpdate} from '../src/server/source-update.mjs';
test('bounded model patches preserve unrelated source and require unambiguous exact editing context',()=>{
 const base='const title = "Old";\n// café\nconst preserved = 1;';const result=sourceUpdate(base,{patches:[{old:'"Old"',new:'"New"'},{old:'// café',new:'// café — preserved'}]});assert.equal(result,'const title = "New";\n// café — preserved\nconst preserved = 1;');assert.equal(sourceUpdate(result,{patches:[{old:'const preserved = 1;',new:''}]}).endsWith('\n'),true);assert.equal(base.includes('"Old"'),true);assert.equal(sourceUpdate(base,{source:'complete replacement'}),'complete replacement');
 for(const input of [{},{source:'s',patches:[]},{patches:[]},{patches:[{old:'',new:'x'}]},{patches:[{old:'missing',new:'x'}]},{patches:[{old:'x',new:'y'}],path:'/tmp/escape'}])assert.throws(()=>sourceUpdate(base,input));assert.throws(()=>sourceUpdate('same same',{patches:[{old:'same',new:'x'}]}),/exactly once/);assert.throws(()=>sourceUpdate(base,{source:'x'.repeat(150001)}),/150 KB/);assert.throws(()=>sourceUpdate(base,{patches:[{old:'"Old"',new:'x'.repeat(150001)}]}));
});
test('patched source still passes through the normal compiler and import policy',async()=>{
 const {compile}=await import('../src/worker/compile.mjs');const original="import React from 'react';export default function App(){return <p>Old</p>}";
 assert.equal((await compile(sourceUpdate(original,{patches:[{old:'<p>Old</p>',new:'<p>New</p>'}]}))).ok,true);
 assert.equal((await compile(sourceUpdate(original,{patches:[{old:"import React from 'react';",new:"import React from 'react';import fs from 'node:fs';"}]}))).ok,false);
});
