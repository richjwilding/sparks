import {createHash} from 'node:crypto';
export const EXAMPLE_IDS=['dashboard','calculator','table','timeline','technology','bench-dashboard','bench-calculator','bench-table'];
export const RETIREMENT_KEY='platform-examples-retired-v1';
const MOCK_USERS=['full','restricted'];
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function objectReferences(value){const refs=new Map();function visit(v){if(!v||typeof v!=='object')return;if(typeof v.key==='string'&&/^blobs\/[a-f0-9]{64}$/.test(v.key)&&v.key==='blobs/'+v.sha256)refs.set(v.key,{key:v.key,sha256:v.sha256,bytes:v.bytes,type:v.type});for(const x of Object.values(v))visit(x)}visit(value);return refs}
export function examplePurgePlan(records){
 const targets=new Set(EXAMPLE_IDS),sparks=records.filter(r=>r.kind==='artefact');let changed;do{changed=false;for(const r of sparks)if(targets.has(r.data.sourceArtefact)&&!targets.has(r.key)){if(r.data.mcpSources?.length||r.data.exa?.enabled)throw Error('A mock-derived Spark has live connectors; explicit migration is required before purge: '+r.key);targets.add(r.key);changed=true}}while(changed);
 const policy=records.find(r=>r.kind==='operation'&&r.owner===''&&r.key==='platform-policy-v1');if(policy?.data.administrators?.some(id=>MOCK_USERS.includes(id)))throw Error('A mock account is still a platform administrator; migrate that role before purge');
 const ids=new Set(targets),linked=new Set();
 const mentions=v=>v&&typeof v==='object'&&['artefact','artefactId','spark','sparkId','a','id'].some(k=>typeof v[k]==='string'&&ids.has(v[k]));
 function selected(r){if(r.kind==='operation'&&r.owner==='')return false;if(r.kind==='session'&&MOCK_USERS.includes(r.data?.user))return true;if(r.kind==='oauth-token'&&MOCK_USERS.includes(r.key))return true;if(r.kind==='artefact')return ids.has(r.key);if(r.kind==='principal')return MOCK_USERS.includes(r.key);if(MOCK_USERS.includes(r.owner))return true;if(ids.has(r.owner)||mentions(r.data))return true;
  if(['head','grant','publication','publication-access','collaboration','record-clock','authoring-model','shared-example'].includes(r.kind)&&ids.has(r.key))return true;
  if(['record','record-schema','record-shared'].includes(r.kind)){try{if(ids.has(JSON.parse(r.key)[0]))return true}catch{}}
  if(r.kind==='data-snapshot'&&[...ids].some(id=>r.key.startsWith(id+':')))return true;
  if(r.kind==='operation'){if([...ids].some(id=>r.key.split(':').includes(id)))return true;if(mentions(r.data?.result)||mentions(r.data?.value))return true;try{if(mentions(JSON.parse(r.data?.fingerprint)))return true}catch{}if(linked.has(r.data?.id)||linked.has(r.data?.result?.id))return true;}
  return false;
 }
 let removed=records.filter(selected);for(const r of removed)if(['revision','turn','analysis-job','analysis-result','release'].includes(r.kind))linked.add(r.key);removed=records.filter(selected);
 const key=r=>JSON.stringify([r.kind,r.owner,r.key]),removedKeys=new Set(removed.map(key)),kept=records.filter(r=>!removedKeys.has(key(r))),remainingRefs=objectReferences(kept),removedRefs=objectReferences(removed),orphanObjects=[...removedRefs.values()].filter(ref=>!remainingRefs.has(ref.key)),counts={};for(const r of removed)counts[r.kind]=(counts[r.kind]??0)+1;
 return{ids:[...targets],removed,kept,orphanObjects,counts,preservedFingerprint:digest(kept.filter(r=>!['worker','session','frame-association'].includes(r.kind)))};
}
