import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classificationBatchBytes} from '../src/server/model-gateway.mjs';
const large={contextWindow:1000000,maxTokens:8192},small={contextWindow:32768,maxTokens:8192};
test('classification input target follows model capacity and reserves space for prompt, output and headroom',()=>{
 const big=classificationBatchBytes(large),little=classificationBatchBytes(small);assert.ok(big>2000000);assert.ok(little<90000);assert.ok(little>10000);
 assert.ok(classificationBatchBytes(large,{instructions:'x'.repeat(4000),input:{records:[],context:'x'.repeat(50000)}})<big);
 assert.equal(classificationBatchBytes(large,{input:{records:[{text:'x'.repeat(10000000)}]}}),classificationBatchBytes(large,{input:{records:[]}}),'The full corpus is not treated as one model input');
 assert.throws(()=>classificationBatchBytes(small,{input:{records:[],context:'x'.repeat(120000)}}),/context exceed/);
});
test('internal coding context has a bounded model-aware envelope separate from browser mutation bodies',async()=>{const {modelRequestByteLimit}=await import('../src/server/model-gateway.mjs');assert.ok(modelRequestByteLimit({contextWindow:1000000})>2*1024*1024,'Repeated source/tool context must fit a large configured model');assert.ok(modelRequestByteLimit({contextWindow:32768})<1024*1024,'Small model routes retain a small envelope');assert.ok(modelRequestByteLimit({contextWindow:10000000})<=8*1024*1024,'Configured model capacity cannot remove the transport ceiling');});
