import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Fault} from './data.mjs';
import {canContinueManual} from './presentation-history.mjs';
import {committedFile,nativeBuild} from './native-files.mjs';
const keys=(v,allowed)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>allowed.includes(k));
const INVENTORY_PROFILE=createHash('sha256').update(['objects.py','canvas.py','presentation.py','semantics.py'].map(f=>readFileSync('src/worker/office/'+f,'utf8')).join('\n')).digest('hex').slice(0,24);
const numeric={x:[0,100],y:[0,100],w:[.08,100],h:[.08,100],fontSize:[6,72],rating:[1,5]};
function changes(input){
 if(!Array.isArray(input)||input.length<1||input.length>160)throw new Fault(400,'Choose 1–160 native objects');
 const ids=new Set();for(const c of input){
  if(!keys(c,['id','set','cell'])||!Number.isSafeInteger(c.id)||c.id<1||ids.has(c.id)||!keys(c.set,[...Object.keys(numeric),'text','bold','italic','color','fill','align'])||!Object.keys(c.set).length)throw new Fault(400,'Invalid native object edit');ids.add(c.id);
  for(const [k,v]of Object.entries(c.set)){
   if(numeric[k]&&(typeof v!=='number'||!Number.isFinite(v)||v<numeric[k][0]||v>numeric[k][1]||(k==='rating'&&!Number.isInteger(v))))throw new Fault(400,'Native value is outside supported bounds');
   if(k==='text'&&(typeof v!=='string'||v.length>5000))throw new Fault(400,'Object text supports up to 5000 characters');
   if(['bold','italic'].includes(k)&&typeof v!=='boolean')throw new Fault(400,'Invalid font flag');
   if(['color','fill'].includes(k)&&(typeof v!=='string'||!/^[a-f\d]{6}$/i.test(v)))throw new Fault(400,'Choose a six-digit RGB colour');
   if(k==='align'&&!['left','center','right'].includes(v))throw new Fault(400,'Invalid text alignment');
  }
  if(c.cell&&!keys(c.cell,['row','column']))throw new Fault(400,'Invalid table cell');
 }
 return input;
}
export async function editorState(service,user,id,revision,fileId){
 await service.authorCheck(user,id);if(await service.store.head(id)!==revision)throw new Fault(409,'This file version has changed; refresh before editing.');
 const {file,revision:rev}=await committedFile(service.store,user,id,revision,fileId);await service.assertFile(user,id,file);let inventory=file.inventory,riskPalette=file.riskPalette??[],frameworks=file.frameworks??[];
 const cacheKey=file.version+':'+INVENTORY_PROFILE,memoryKey=id+':'+cacheKey;
 if(!file.frameworks||inventory.some(s=>!s.objects||!s.width)||(!file.riskPalette&&inventory.some(s=>s.ratings?.length))){
  let cached=service.editorCache.get(memoryKey)??await service.store.recordRead('native-inventory',id,cacheKey);
  if(!cached){let pending=service.editorInflight.get(memoryKey);if(!pending){pending=(async()=>{const result=await service.worker.run({operation:'validate'},{base:await service.objects.get(file.native)});const data={inventory:result.inventory,riskPalette:result.riskPalette??[],frameworks:result.frameworks??[]};await service.authorCheck(user,id);await service.store.recordWrite('native-inventory',id,cacheKey,data);return data})().finally(()=>service.editorInflight.delete(memoryKey));service.editorInflight.set(memoryKey,pending)}cached=await pending;}
  service.editorCache.set(memoryKey,cached);if(service.editorCache.size>16)service.editorCache.delete(service.editorCache.keys().next().value);inventory=cached.inventory;riskPalette=cached.riskPalette;frameworks=cached.frameworks??[];
 }
 const pin=(await service.store.revisionIndex(id)).find(r=>r.id===revision);const eligible=canContinueManual(rev,{user,fileId,pinned:(pin?.nameVersion??0)>0}),slides=inventory.map(s=>{
  const childIds=new Set(s.objects.filter(o=>o.linkedTextId).map(o=>o.linkedTextId));
  const raw=s.objects.map(o=>{const binding=frameworks.flatMap(f=>f.links??[]).find(l=>l.slide===s.id&&l.objectId===o.id);const linked=s.objects.find(x=>x.id===o.linkedTextId),editable=['box','text','table'].includes(o.kind)&&!o.rotation&&!childIds.has(o.id);return {...o,...(binding?{binding:{...binding,labelMode:binding.labelMode??'none'}}:{}),...(linked?{text:linked.text,style:linked.style,mixedText:linked.mixedText}:{}),editable,reason:editable?null:childIds.has(o.id)?'Edit through its linked box.':'This object type or rotation is not supported by the inspector.'}});
  const bases=raw.map(o=>{const content=(o.text??o.cells?.slice(0,2).map(c=>c.text).join(' ')??'').replace(/\s+/g,' ').trim().slice(0,65),kind=({text:'Text',box:'Shape',table:'Table',chart:'Chart',other:'Object'})[o.kind]??'Object';if(content)return (o.rating?'Risk':/title|headline/i.test(o.name)?'Title':kind)+': '+content;const horizontal=o.x+o.w/2<s.width/3?'left':o.x+o.w/2>s.width*2/3?'right':'centre',vertical=o.y+o.h/2<s.height/3?'upper':o.y+o.h/2>s.height*2/3?'lower':'middle';return kind+' · '+vertical+' '+horizontal});
  const seen=new Map();return {id:s.id,title:s.title,width:s.width,height:s.height,objects:raw.map((o,i)=>{const label=bases[i],duplicates=bases.filter((v,j)=>v===label&&raw[j].editable===o.editable).length,n=(seen.get(label+o.editable)??0)+1;seen.set(label+o.editable,n);return {...o,label:label+(duplicates>1?' · '+n+' of '+duplicates:'')}})};
 });
 await service.authorCheck(user,id);if(await service.store.head(id)!==revision)throw new Fault(409,'The saved version changed during preparation; reload before editing.');return {revision,fileId,version:file.version,slides,riskPalette,frameworks,canUndo:eligible&&!!rev.manualBatch.undo?.length,canRedo:eligible&&!!rev.manualBatch.redo?.length};
}
export async function manualEdit(service,user,input,{signal}={}){
 if(!keys(input,['artefact','fileId','expectedHead','fileVersion','slideId','changes','definitions','frameworkId','mode','checkpoint','requestId'])||typeof input.artefact!=='string'||typeof input.fileId!=='string'||!/^[a-f\d]{24}$/.test(input.expectedHead??'')||!/^[a-f\d]{64}$/.test(input.fileVersion??'')||!['edit','palette','framework','undo','redo'].includes(input.mode??'edit')||(input.checkpoint!==undefined&&typeof input.checkpoint!=='boolean'))throw new Fault(400,'Invalid manual slide request');
 const mode=input.mode??'edit';if(mode!=='framework'&&input.frameworkId!==undefined)throw new Fault(400,'Framework ID is only valid for a framework update');if(mode==='edit'){if(input.definitions!==undefined)throw new Fault(400,'Choose either object edits or a risk palette edit');changes(input.changes);if(typeof input.slideId!=='string')throw new Fault(400,'Choose a slide')}else if(mode==='framework'){
  if(input.changes!==undefined||input.slideId!==undefined||typeof input.frameworkId!=='string'||!/^[a-z0-9][a-z0-9-]{0,39}$/.test(input.frameworkId)||!Array.isArray(input.definitions)||input.definitions.length<1||input.definitions.length>32)throw new Fault(400,'Choose a framework and 1–32 values');
  const seen=new Set();for(const d of input.definitions){if(!keys(d,['id','label','fill','color'])||typeof d.id!=='string'||!/^[a-z0-9][a-z0-9-]{0,39}$/.test(d.id)||seen.has(d.id)||!['label','fill','color'].some(k=>d[k]!==undefined)||d.label!==undefined&&(typeof d.label!=='string'||!d.label.trim()||d.label.length>80||/[\x00-\x1f]/.test(d.label))||['fill','color'].some(k=>d[k]!==undefined&&(typeof d[k]!=='string'||!/^[a-f\d]{6}$/i.test(d[k]))))throw new Fault(400,'Invalid framework value');seen.add(d.id)}
 }else if(mode==='palette'){if(input.changes!==undefined||input.slideId!==undefined||!Array.isArray(input.definitions)||input.definitions.length<1||input.definitions.length>5)throw new Fault(400,'Choose 1–5 risk levels');const seen=new Set();for(const d of input.definitions){if(!keys(d,['score','fill','color'])||!Number.isInteger(d.score)||d.score<1||d.score>5||seen.has(d.score)||!['fill','color'].some(k=>d[k]!==undefined)||['fill','color'].some(k=>d[k]!==undefined&&(typeof d[k]!=='string'||!/^[a-f\d]{6}$/i.test(d[k]))))throw new Fault(400,'Invalid risk palette colour');seen.add(d.score)}}else if(input.changes!==undefined||input.definitions!==undefined||input.slideId!==undefined||input.checkpoint)throw new Fault(400,'Undo/Redo requires only the current file version');
 await service.authorCheck(user,input.artefact);
 const hash=createHash('sha256').update(JSON.stringify(input)).digest('hex');
 const {turn,duplicate}=await service.store.turn(user,input.artefact,'Manual slide '+mode,input.requestId,{kind:'manual',expectedBase:input.expectedHead,inputHash:hash});
 if(duplicate){if(turn.status==='succeeded')return {revision:turn.revision};throw new Fault(turn.status==='running'?409:422,turn.error??'This save is already in progress. Refresh before retrying.')}
 try{
  const {revision:base,file}=await committedFile(service.store,user,input.artefact,turn.base,input.fileId);if(file.version!==input.fileVersion)throw new Fault(409,'The selected file changed; keep your draft and reload before saving.');
  let candidate;
  if(mode==='framework'){
   const state=await editorState(service,user,input.artefact,turn.base,file.id),framework=state.frameworks.find(f=>f.id===input.frameworkId);if(!framework||input.definitions.some(d=>!framework.values.some(v=>v.id===d.id)))throw new Fault(400,'Unknown framework/value ID');({candidate}=await service.build(user,input.artefact,turn.base,{operation:'edit',fileId:file.id,actions:[{op:'update_framework',frameworkId:input.frameworkId,definitions:input.definitions}]},{signal}));
  }else if(mode==='palette'){
   const state=await editorState(service,user,input.artefact,turn.base,file.id);if(!state.riskPalette.some(r=>r.count))throw new Fault(400,'This file has no explicitly linked rating boxes');({candidate}=await service.build(user,input.artefact,turn.base,{operation:'edit',fileId:file.id,actions:[{op:'update_risk_palette',definitions:input.definitions}]},{signal}));
  }else if(mode==='edit'){
   const state=await editorState(service,user,input.artefact,turn.base,file.id),slide=state.slides.find(s=>s.id===input.slideId);if(!slide)throw new Fault(404,'Slide unavailable');
   for(const c of input.changes){const o=slide.objects.find(o=>o.id===c.id);if(!o?.editable)throw new Fault(400,'Choose a supported, unrotated native object');if(c.set.text!==undefined&&o.mixedText&&!c.cell)throw new Fault(400,'This text has mixed formatting; use a targeted chat edit to preserve it.');if(c.cell&&(!Number.isInteger(c.cell.row)||!Number.isInteger(c.cell.column)||o.cells?.find(v=>v.row===c.cell.row&&v.column===c.cell.column)?.merged!==false))throw new Fault(400,'Choose an unmerged table cell')}
   ({candidate}=await service.build(user,input.artefact,turn.base,{operation:'edit',fileId:file.id,actions:[{op:'update_objects',slide:input.slideId,changes:input.changes}]},{signal}));
  }else{
   const named=(await service.store.revisionIndex(input.artefact)).find(r=>r.id===turn.base);
   if(!canContinueManual(base,{user,fileId:file.id,at:turn.started,pinned:(named?.nameVersion??0)>0}))throw new Fault(409,'The editing session has ended; use History to restore a saved version.');
   const targetId=base.manualBatch[mode==='undo'?'undo':'redo']?.at(-1);if(!targetId)throw new Fault(409,'Nothing to '+mode);
   const {file:old,revision:oldRevision}=await committedFile(service.store,user,input.artefact,targetId,file.id);await service.assertFile(user,input.artefact,old);await service.objects.get(old.native);const project=structuredClone(base.project);project.files=project.files.map(f=>f.id===file.id?old:f);project.contentPlans=structuredClone(oldRevision.project.contentPlans??[]);project.primaryPlan=oldRevision.project.primaryPlan??null;
   candidate={source:JSON.stringify({format:'spark-native-project-v1',files:project.files.map(f=>({id:f.id,name:f.name,version:f.version}))},null,2),build:nativeBuild(project)};
  }
  await service.authorCheck(user,input.artefact);if(signal?.aborted)throw new Fault(409,'Manual save cancelled');
  await service.plans?.assertProject(user,input.artefact,candidate.build.project);for(const file of candidate.build.project.files)await service.assertFile(user,input.artefact,file);
  const revision=await service.store.commit(input.artefact,turn.base,candidate.source,candidate.build,turn.id,{manualEdit:{user,fileId:file.id,mode:['palette','framework'].includes(mode)?'edit':mode,checkpoint:!!input.checkpoint,summary:mode==='framework'?'Updated shared styles and categories':mode==='palette'?'Updated linked risk palette':mode==='edit'?`Edited ${input.changes.length} object${input.changes.length===1?'':'s'}`:mode==='undo'?'Undid a slide edit':'Redid a slide edit'}});
  await service.onCommitted?.(user,input.artefact);return {revision:revision.id};
 }catch(e){await service.store.finishTurn(turn,'failed',e.message);throw e}
}
