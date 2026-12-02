import{test}from'node:test';import assert from'node:assert/strict';import{workspaceTarget,workspaceLogin,validSparkReturn}from'../src/shared/spark-links.mjs';
const id='exp-617d1f29-1a23-4cbb-8233-ab41866ad744';
test('draft links survive sign-in alongside existing published viewer links',()=>{assert.equal(workspaceTarget('?artefact='+id),id);assert.equal(new URL(workspaceLogin('/auth/login','?artefact='+id),'https://sparks.test').searchParams.get('returnTo'),'/?artefact='+id);assert.ok(validSparkReturn('/?artefact='+id));assert.ok(validSparkReturn('/?spark='+id));assert.equal(workspaceLogin('/auth/login',''),'/auth/login')});
test('sign-in return paths reject external URLs and unexpected parameters/paths',()=>{for(const path of ['https://evil.test','//evil.test','/admin','/?artefact='+id+'&next=https://evil.test','/?spark=knowledge','/?artefact=unknown','/?artefact='+id+'#fragment'])assert.equal(validSparkReturn(path),false,path);assert.equal(workspaceTarget('?artefact=https://evil.test'),null)});
test('Original chat invitations preserve the approved sign-in return path',()=>{
 const path='/?originalChat='+id;
 assert.ok(validSparkReturn(path));
 assert.equal(new URL(workspaceLogin('/auth/login',path.slice(1)),'https://sparks.test').searchParams.get('returnTo'),path);
 assert.equal(validSparkReturn(path+'&next=https://evil.test'),false);
});
