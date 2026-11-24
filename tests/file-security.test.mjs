import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Store} from '../src/server/store.mjs';
import {PlatformAdmin} from '../src/server/platform-admin.mjs';
import {FileSecurity,bootstrapDevelopmentAdmin} from '../src/server/file-security.mjs';
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'file-security-')),store=new Store(dir),admin=new PlatformAdmin(store);
 t.after(async()=>{await store.close();await rm(dir,{recursive:true,force:true})});
 return {store,admin};
}
const development={user:'full',identity:null,storage:'file',host:'127.0.0.1',deployed:false};
test('development administrator bootstrap is explicit, local-only, fixture-only and audited',async t=>{
 const {admin}=await fixture(t);assert.equal(await admin.isAdmin('full'),false);
 await bootstrapDevelopmentAdmin(admin,{...development,user:undefined});assert.equal(await admin.isAdmin('full'),false);
 for(const invalid of [{user:'restricted'},{identity:{}},{storage:'postgres'},{host:'0.0.0.0'},{deployed:true}])
  await assert.rejects(bootstrapDevelopmentAdmin(admin,{...development,...invalid}));
 await bootstrapDevelopmentAdmin(admin,development);assert.equal(await admin.isAdmin('full'),true);
 assert.equal(await admin.isAdmin('restricted'),false);
 await bootstrapDevelopmentAdmin(admin,development);
 assert.equal((await admin.state()).audit.length,1);
});
test('file security policy requires admin, validates limits, handles conflicts and survives restart',async t=>{
 const {store,admin}=await fixture(t);await bootstrapDevelopmentAdmin(admin,development);
 const scanner={maxAgeHours:72,timeoutMs:30000,active:0,clean:new Map([['cached',{}]]),status:async()=>({enabled:true,engine:'test',database:'123'})};
 const security=await new FileSecurity({store,admin,scanner}).init();
 await assert.rejects(security.view('restricted',{admin:true}),{status:403});
 assert.equal((await security.view('restricted')).state,'active');
 const input={expectedVersion:0,maxAgeHours:48,timeoutSeconds:20};
 await assert.rejects(security.update('restricted',input),{status:403});
 await assert.rejects(security.update('full',{...input,endpoint:'tcp://attacker:123'}),{status:400});
 await assert.rejects(security.update('full',{...input,maxAgeHours:0}),{status:400});
 scanner.active=1;await assert.rejects(security.update('full',input),{status:409});scanner.active=0;
 assert.equal((await security.update('full',input)).policy.version,1);
 assert.equal(scanner.maxAgeHours,48);assert.equal(scanner.timeoutMs,20000);assert.equal(scanner.clean.size,0);
 await assert.rejects(security.update('full',input),{status:409});
 scanner.maxAgeHours=72;await new FileSecurity({store,admin,scanner}).init();assert.equal(scanner.maxAgeHours,48);
 assert.equal((await admin.state()).audit.at(-1).action,'file-security-policy');
 scanner.status=async()=>{throw Object.assign(Error('Stale signatures'),{status:503})};
 assert.equal((await security.view('full',{admin:true})).state,'blocked');
 const missing=new FileSecurity({store,admin,scanner:null});assert.equal((await missing.view('full')).state,'not-configured');
 await assert.rejects(missing.update('full',{...input,expectedVersion:1}),{status:409});
});
