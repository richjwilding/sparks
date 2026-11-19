import {test} from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {SkillRegistry,SKILL_CATALOG} from '../src/server/skills.mjs';

test('contextual document design loads compact metadata and selected resources without appearing in the web catalog',()=>{
 const registry=new SkillRegistry(JSON.parse(readFileSync(new URL('../src/worker/office/resources/design-registry.json',import.meta.url))),fileURLToPath(new URL('../skills/',import.meta.url)));
 const catalog=registry.catalog();assert.equal(catalog.length,1);assert.equal(catalog[0].name,'document-design');assert.ok(JSON.stringify(catalog).length<800);
 assert.equal(SKILL_CATALOG.some(x=>x.name==='document-design'),false,'Native document guidance is scoped to Presentation Sparks, not web authoring');
 const main=registry.read({name:'document-design'});assert.ok(main.instructions.length<3000);
 for(const resource of catalog[0].resources){const x=registry.read({name:'document-design',resource});assert.ok(x.instructions.length<24000)}
 assert.throws(()=>registry.read({name:'document-design',resource:'references/nonexistent.md'}),e=>e.status===404);
});

test('native template fonts are pinned with notices and template choices disclose actual slot bounds',()=>{
 const root=new URL('../src/worker/office/resources/',import.meta.url);
 const sources=JSON.parse(readFileSync(new URL('fonts/sources.json',root)));
 assert.equal(sources.filter(x=>x.file.endsWith('.ttf')).length,10);
 assert.equal(sources.filter(x=>x.file.endsWith('OFL.txt')).length,2);
 for(const x of sources){assert.equal(x.license,'OFL-1.1');assert.match(x.url,/\/[a-f0-9]{40}\//);assert.equal(createHash('sha256').update(readFileSync(new URL('fonts/'+x.file,root))).digest('hex'),x.sha256)}
 const c=JSON.parse(readFileSync(new URL('presentation-templates.json',root)));assert.deepEqual(Object.keys(c.layouts),['cover','chart_callout','comparison','actions','callout','options','module_detail','divider']);
 for(const x of Object.values(c.layouts)){assert.ok(x.purpose);for(const n of Object.values(x.slots))assert.ok(Number.isInteger(n)&&n>0&&n<=250)}
});
