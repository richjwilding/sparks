import {test} from 'node:test';import assert from 'node:assert/strict';import {isExampleSpark} from '../src/client/example-sparks.mjs';
test('only shipped synthetic demos belong in Examples; connected and private Sparks remain in the main list',()=>{
 for(const id of ['dashboard','calculator','table','technology','timeline'])assert.equal(isExampleSpark({id}),true,id);
 for(const spark of [{id:'knowledge'},{id:'exp-private',sourceArtefact:'none'},{id:'exp-private',sourceArtefact:'knowledge'},{id:'legacy',owner:'rich'},{id:'dashboard',owner:'rich'},{id:'dashboard',sourceArtefact:'none'},{id:'future-connector-workspace'}])assert.equal(isExampleSpark(spark),false,JSON.stringify(spark));
});
