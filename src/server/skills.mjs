import {installedContentPacks} from './extension-config.mjs';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve,relative,isAbsolute} from 'node:path';
import {Fault} from './data.mjs';
import {DESIGN_GUIDANCE} from './design-guidance.mjs';
const root=fileURLToPath(new URL('../../skills/',import.meta.url));
const digest=x=>createHash('sha256').update(x).digest('hex');
// Curated metadata only. Bodies are read and integrity-checked on demand.
export class SkillRegistry{
 constructor(manifest,directory){this.root=directory;this.entries=new Map();for(const entry of manifest.skills){if(!/^[a-z][a-z0-9-]{0,63}$/.test(entry.name)||this.entries.has(entry.name)||typeof entry.description!=='string'||entry.description.length>400||!entry.resources?.['SKILL.md'])throw Error('Invalid skill catalog');for(const value of Object.values(entry.resources)){const rel=relative(directory,resolve(directory,value.path));if(isAbsolute(value.path)||rel.startsWith('..')||!/^([a-f0-9]{64})$/.test(value.sha256))throw Error('Invalid skill resource')}this.entries.set(entry.name,entry)}}
 catalog(){return [...this.entries.values()].map(({name,description,version,resources})=>({name,description,version,resources:Object.keys(resources).filter(k=>resources[k].archived!==true)}))}
 read(input){if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['name','resource'].includes(k))||typeof input.name!=='string'||(input.resource!==undefined&&typeof input.resource!=='string'))throw new Fault(400,'Invalid skill request');const e=this.entries.get(input.name),resource=input.resource??'SKILL.md';if(!e||!Object.hasOwn(e.resources,resource))throw new Fault(404,'Unknown skill or resource');const ref=e.resources[resource],bytes=readFileSync(resolve(this.root,ref.path));if(bytes.length>24000||digest(bytes)!==ref.sha256)throw new Fault(409,'Skill content changed; review and pin the skill before loading');return {name:e.name,version:e.version,resource,instructions:bytes.toString('utf8'),resources:Object.keys(e.resources).filter(k=>e.resources[k].archived!==true),...(e.name==='frontend-design'&&resource==='SKILL.md'?{platformGuidance:DESIGN_GUIDANCE,precedence:'The user request and Sparks platform constraints take priority. For a new interface with no explicit style, use the Co-Created palette and sans-serif typography in platformGuidance; these are the design brief for the upstream skill. Infer a sensible design from the request and source; only clarify material missing choices. Use the existing pinned libraries and fonts; no remote assets, scripts, package installation or browser tools are supplied by this skill. For an embedded tool, prioritize its task over a decorative hero. Make a short internal plan and critique without exposing a long design exercise to the user. Never claim visual verification without actually performing it.'}:{})}}
}
export const skills=new SkillRegistry(JSON.parse(readFileSync(resolve(root,'registry.json'),'utf8')),root);
export const SKILL_CATALOG=skills.catalog();
export const SKILL_CATALOG_VERSION=digest(JSON.stringify([...skills.entries.values()])+DESIGN_GUIDANCE).slice(0,12);

// Installed content uses the same hash-checked progressive disclosure as core skills.
export class SkillCollection {
 constructor(registries){this.entries=new Map();this.owners=new Map();for(const registry of registries)for(const [name,entry]of registry.entries){if(this.entries.has(name))throw Error('Duplicate installed skill: '+name);this.entries.set(name,entry);this.owners.set(name,registry)}}
 catalog(){return [...this.owners].map(([name,registry])=>registry.catalog().find(e=>e.name===name))}
 read(input){const registry=this.owners.get(input?.name);if(!registry)throw new Fault(404,'Unknown skill or resource');return registry.read(input)}
}
export function documentSkillCollection(){return new SkillCollection([new SkillRegistry(JSON.parse(readFileSync('src/worker/office/resources/design-registry.json','utf8')),resolve('skills')),...installedContentPacks.map(pack=>new SkillRegistry(JSON.parse(readFileSync(pack.skills,'utf8')),pack.root))])}
