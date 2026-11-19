import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {Store} from '../src/server/store.mjs';import {resumeCheckpoint,publicTurn} from '../src/server/build-checkpoint.mjs';
test('paused work survives file-store reload and resumes once without changing the preview',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'build-pause-'));try{
 let s=new Store(dir);const {turn}=s.turn('full','calculator','Build a calculator','pause-request');turn.checkpoint={version:1,source:'pending source',originalPrompt:turn.prompt,dataVersion:0,dataSelection:null};await s.finishTurn(turn,'paused','time limit');
 s=new Store(dir);const saved=await s.getTurn(turn.id);assert.equal(saved.status,'paused');assert.equal(await s.head('calculator'),null);assert.equal(saved.checkpoint.source,'pending source');assert.equal(publicTurn(saved).checkpoint,undefined);
 assert.throws(()=>s.turn('restricted','calculator','Resume the paused build','cross-user-request',{resumeOf:turn.id}),/unavailable/);
 const input={resumeOf:turn.id,expectedBase:null},resumed=s.turn('full','calculator','Resume the paused build','resume-request',input);assert.equal(resumed.turn.checkpoint.source,'pending source');assert.equal(resumed.turn.base,null);assert.equal((await s.getTurn(turn.id)).resumedBy,resumed.turn.id);
 assert.equal(s.turn('full','calculator','Resume the paused build','resume-request',input).duplicate,true);await s.cancel('full',resumed.turn.id);assert.throws(()=>s.turn('full','calculator','Resume the paused build','second-resume',{resumeOf:turn.id}),/already been resumed/);
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('resume fences changed source, changed connectors, missing checkpoints and cross-user access',()=>{
 const parent={user:'owner',artefact:'spark',status:'paused',base:'base',checkpoint:{version:1,dataVersion:3,source:'pending'}};const input={user:'owner',artefact:'spark',base:'base',dataVersion:3};
 assert.equal(resumeCheckpoint(parent,input).source,'pending');assert.throws(()=>resumeCheckpoint(parent,{...input,base:'new'}),/Spark changed/);assert.throws(()=>resumeCheckpoint(parent,{...input,dataVersion:4}),/connectors/);assert.throws(()=>resumeCheckpoint(parent,{...input,user:'other'}),/unavailable/);assert.throws(()=>resumeCheckpoint({...parent,checkpoint:null},input),/no resumable/);
});
