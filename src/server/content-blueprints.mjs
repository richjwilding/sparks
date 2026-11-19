import {installedContentPacks} from './extension-config.mjs';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {Fault} from './data.mjs';
import {SkillRegistry} from './skills.mjs';
const packs=[{root:resolve('skills'),skills:'src/worker/office/resources/design-registry.json',blueprints:'src/worker/office/resources/content-blueprints.json'},...installedContentPacks];
const resourcesById=new Map(),catalog=new Map();
for(const pack of packs){const resources=new SkillRegistry(JSON.parse(readFileSync(pack.skills,'utf8')),pack.root),entries=JSON.parse(readFileSync(pack.blueprints,'utf8')).blueprints;
 for(const e of entries){if(catalog.has(e.id))throw Error('Duplicate installed blueprint: '+e.id);const refs=resources.entries.get(e.skill)?.resources;
  if(!refs?.[e.resource]||(e.previousVersions??[]).some(v=>!refs[v.resource]))throw Error('Blueprint resources must be hash-pinned');
  catalog.set(e.id,{...e,digest:refs[e.resource].sha256,previousVersions:(e.previousVersions??[]).map(v=>({...v,digest:refs[v.resource].sha256}))});resourcesById.set(e.id,resources);
 }
}
export const CONTENT_BLUEPRINT_VERSION=createHash('sha256').update(JSON.stringify([...catalog.values()])).digest('hex').slice(0,12);
export function listBlueprints(){return [...catalog.values()].map(({id,name,description,version,digest})=>({id,name,description,version,digest}))}
function load(id,ref){const e=catalog.get(id);if(!e)throw new Fault(404,'Unknown content blueprint');const selected=ref?[e,...e.previousVersions].find(v=>v.version===ref.version&&v.digest===ref.digest):e;if(!selected)throw new Fault(409,'The pinned blueprint is unavailable; keep the plan or detach to Freeform');const b=JSON.parse(resourcesById.get(id).read({name:e.skill,resource:selected.resource}).instructions);if(b.id!==e.id||b.version!==selected.version||!Array.isArray(b.sections)||!Array.isArray(b.inputs))throw new Fault(409,'Blueprint metadata changed; review its registration');return {...b,digest:selected.digest}}
export function readBlueprint(id,{sectionId}={}){const b=load(id);if(sectionId){const section=b.sections.find(s=>s.id===sectionId);if(!section)throw new Fault(404,'Unknown blueprint section');return {id:b.id,version:b.version,digest:b.digest,section}}const {sections,...rest}=b;return {...rest,sections:sections.map(({guidance,...s})=>s),guidance:'Read selected section guidance only when drafting that section. Inputs and interaction guidance belong to this blueprint. Freeform needs no blueprint inputs or confirmation.'}}
export function blueprintRef(id){const {version,digest,name}=readBlueprint(id);return {id,version,digest,name}}
export function matchingBlueprint(ref){if(!ref)throw new Fault(409,'The pinned blueprint is unavailable; keep the plan or detach to Freeform');return load(ref.id,ref)}
// The catalog is discovery metadata, not the selected blueprint's instructions.
// This turn-local guard applies to agent adoption; direct user selections stay valid.
export class BlueprintUse{
 constructor(){this.loaded=new Map()}
 read(payload={}){if(!payload.id)return {blueprints:listBlueprints(),freeform:true};const b=readBlueprint(payload.id,{sectionId:payload.sectionId});if(!payload.sectionId)this.loaded.set(b.id,b.digest);return b}
 check(input){for(const id of [input.blueprintId,...(input.actions??[]).filter(a=>a.op==='set_recipe').map(a=>a.id)].filter(Boolean))if(this.loaded.get(id)!==blueprintRef(id).digest)throw new Fault(409,'Read read_content_blueprint with this id and no sectionId before adopting its structure. Catalog metadata and a single section do not include its input, interaction and narrative guidance. Freeform remains available.');}
}
