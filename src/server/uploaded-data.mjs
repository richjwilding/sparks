import {createHash} from 'node:crypto';
import {Fault} from './data.mjs';
import {artefactFilesKey} from './artefact-files.mjs';

const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export class UploadedData {
 constructor(files){this.files=files;this.store=files.store}
 async state(user,id,c,{metadataOnly=false}={}){
  const inventory=await this.files.state(user,id,'view',c,{metadataOnly});
  return {inventory,version:fingerprint(inventory)};
 }
 async info(user,id){
  // Policy metadata is not a file/content read; do not repeatedly download originals during workspace polling.
  const state=await this.state(user,id,undefined,{metadataOnly:true});
  const {version}=state;
  const connectedFiles=state.inventory.files.some(file=>file.source?.kind==='mcp');
  const inventory=connectedFiles?state.inventory:await this.files.upgradeRecipes(user,id,state.inventory);
  if(!inventory.datasets.length)return null;
  const policy=inventory.dataPolicy;
  const unsupported=inventory.datasets.filter(dataset=>!this.files.replayable(dataset,inventory.datasets));
  return {id:'uploads',label:'Uploaded file datasets',version,mode:policy?.mode??(inventory.datasets.every(d=>d.mode==='snapshot')?'snapshot':'live'),
   sharing:policy?.sharing??'shared',eligible:true,canLive:!unsupported.length,
   liveReason:unsupported.length?connectedFiles?'Some extraction recipes need review before Live can be enabled.':'Review extraction recipes for '+unsupported.map(d=>d.name).join(', ')+'.':null,
   snapshot:policy?.mode==='snapshot'?{capturedAt:policy.capturedAt}:null,
   captureWarning:policy?.mode==='snapshot'&&inventory.datasets.some(dataset=>
    !policy.datasets.some(captured=>captured.name===dataset.name&&captured.version===dataset.version))?
    'Saved recipes or review results have changed. Recapture the snapshot to use those updates.':null,
   queryCount:inventory.datasets.length};
 }
 async prepare(user,id,input,signal){
  const state=await this.state(user,id);
  const {version}=state;
  const inventory=await this.files.upgradeRecipes(user,id,state.inventory);
  const datasets=inventory.datasets;
  if(input.mode==='live'&&datasets.some(dataset=>!this.files.replayable(dataset,inventory.datasets)))
   throw new Fault(409,'Some saved extracts need recipe review before Live can be enabled.');
  const working={...inventory,datasets:[...datasets]},visited=new Set();
  const refresh=async dataset=>{
   if(visited.has(dataset.name))return;visited.add(dataset.name);
   const inputs=dataset.kind==='analysis'?dataset.recipe.inputs.filter(input=>input.query?.dataset==='uploaded-file').map(input=>input.query.name):dataset.kind==='combined'?dataset.spec.inputs.map(input=>input.dataset):[];
   for(const name of inputs){const source=working.datasets.find(item=>item.name===name);if(source)await refresh(source)}
   if(signal?.aborted)throw new Fault(409,'File extraction cancelled.');
   if(input.refresh||input.mode==='live')working.datasets[working.datasets.findIndex(item=>item.name===dataset.name)]=await this.files.replay(user,id,dataset,working,{acceptedOnly:true});
  };
  for(const dataset of datasets)await refresh(dataset);
  const refreshed=working.datasets;
  const current=await this.state(user,id);
  if(current.version!==version)throw new Fault(409,'File datasets changed during capture.');
  return {version,inventory:{...inventory,datasets:refreshed,dataPolicy:{version:(inventory.dataPolicy?.version??0)+1,mode:input.mode,
   sharing:input.sharing,capturedAt:new Date().toISOString(),datasets:refreshed,files:inventory.files}}};
 }
 async validate(user,id,prepared,c){
  if((await this.state(user,id,c)).version!==prepared.version)throw new Fault(409,'File datasets changed during capture.');
 }
 async write(user,id,prepared,c){
  await this.store.recordWrite('operation','',artefactFilesKey(id),prepared.inventory,c);
 }
}
