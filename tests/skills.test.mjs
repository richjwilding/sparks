import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {SkillRegistry,skills,SKILL_CATALOG,SKILL_CATALOG_VERSION} from '../src/server/skills.mjs';
import {PI_SYSTEM_PROMPT,AGENT_GUIDANCE_VERSION} from '../src/server/agent-guidance.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
test('initial skill context is metadata only; the design body and platform guidance load on demand',()=>{
 const loaded=skills.read({name:'frontend-design'});assert.equal(SKILL_CATALOG.length,1);assert.ok(AGENT_GUIDANCE_VERSION.includes(SKILL_CATALOG_VERSION));assert.ok(PI_SYSTEM_PROMPT.includes('read_skill'));assert.ok(!PI_SYSTEM_PROMPT.includes('Approach this as the design lead'));assert.ok(!PI_SYSTEM_PROMPT.includes('Do not surround every row'));assert.ok(loaded.instructions.includes('## Restraint and self-critique'));assert.ok(loaded.platformGuidance.includes('220 CSS pixels'));assert.ok(loaded.precedence.includes('take priority'));for(const token of ['#00D967','#1E1E1E','#F5F7F6','#006C34',"'Circular Pro', 'Avenir Next'",'Inherit the platform semantic theme tokens','html:not(.dark)','html.dark','Preserve an existing Spark'])assert.ok(loaded.platformGuidance.includes(token),token);assert.ok(loaded.precedence.includes('Co-Created palette'));assert.ok(!PI_SYSTEM_PROMPT.includes('Circular Pro'));assert.ok(loaded.precedence.includes('no remote assets'));assert.ok(JSON.stringify(SKILL_CATALOG).length<1000);
 const upstream=JSON.parse(readFileSync(new URL('../skills/frontend-design/upstream.json',import.meta.url)));assert.equal(sha(loaded.instructions),upstream.files['SKILL.md']);assert.equal(sha(readFileSync(new URL('../skills/frontend-design/LICENSE.txt',import.meta.url))),upstream.files['LICENSE.txt']);
});
test('skill reads reject unknown names, unlisted paths, arbitrary fields and changed content',t=>{
 const root=mkdtempSync(join(tmpdir(),'spark-skills-'));t.after(()=>rmSync(root,{recursive:true,force:true}));const main='Read reference.md only when needed.',reference='Specialised supporting detail.';writeFileSync(join(root,'main.md'),main);writeFileSync(join(root,'ref.md'),reference);
 const registry=new SkillRegistry({skills:[{name:'example',version:'v1',description:'A bounded example',resources:{'SKILL.md':{path:'main.md',sha256:sha(main)},'reference.md':{path:'ref.md',sha256:sha(reference)}}}]},root);
 assert.equal(registry.read({name:'example'}).instructions,main);assert.equal(registry.read({name:'example',resource:'reference.md'}).instructions,reference);assert.ok(!JSON.stringify(registry.catalog()).includes(reference));
 for(const input of [{name:'missing'},{name:'example',resource:'../../.env'},{name:'example',resource:'LICENSE.txt'}])assert.throws(()=>registry.read(input),e=>e.status===404);
 for(const input of [null,[],{name:'example',path:'/etc/passwd'},{name:'example',resource:5}])assert.throws(()=>registry.read(input),e=>e.status===400);
 const oversized='x'.repeat(24001);writeFileSync(join(root,'large.md'),oversized);const large=new SkillRegistry({skills:[{name:'large',version:'v1',description:'Oversized',resources:{'SKILL.md':{path:'large.md',sha256:sha(oversized)}}}]},root);assert.throws(()=>large.read({name:'large'}),e=>e.status===409);
 writeFileSync(join(root,'ref.md'),'Unreviewed change');assert.throws(()=>registry.read({name:'example',resource:'reference.md'}),e=>e.status===409);
 assert.throws(()=>new SkillRegistry({skills:[{name:'bad',description:'bad',resources:{'SKILL.md':{path:'../secret',sha256:sha(main)}}}]},root),/Invalid skill resource/);
});
test('isolated Pi exposes only the mediated read_skill tool and retains native skill discovery disabled',()=>{
 const pool=readFileSync(new URL('../src/server/pi.mjs',import.meta.url),'utf8'),extension=readFileSync(new URL('../src/worker/pi-extension.ts',import.meta.url),'utf8'),server=readFileSync(new URL('../src/server/index.mjs',import.meta.url),'utf8');assert.ok(pool.includes('--no-skills'));assert.ok(pool.includes('--no-builtin-tools'));assert.ok(pool.includes("read_skill,read_source"));assert.ok(extension.includes("name:'read_skill'"));assert.ok(extension.includes("operation:'skill'"));assert.ok(server.includes("if(operation==='skill')"));assert.ok(server.includes("type:'skill-loaded'"));
});
