import {createHash} from 'node:crypto';
import {Fault} from './data.mjs';
import {artefactFilesKey} from './artefact-files.mjs';

const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export class UploadedData {
 constructor(files){this.files=files;this.store=files.store}
 async state(user,id,c){
  const inventory=await this.files.state(user,id,'view',c);
  return {inventory,version:fingerprint(inventory)};
 }
 async info(user,id){
  const state=await this.state(user,id);
  const {version}=state;
  const inventory=await this.files.upgradeRecipes(user,id,state.inventory);
  if(!inventory.datasets.length)return null;
  const policy=inventory.dataPolicy;
  const unsupported=inventory.datasets.filter(dataset=>!this.files.replayable(dataset,inventory.datasets));
  return {id:'uploads',label:'Uploaded file datasets',version,mode:policy?.mode??(inventory.datasets.every(d=>d.mode==='snapshot')?'snapshot':'live'),
   sharing:policy?.sharing??'shared',eligible:true,canLive:!unsupported.length,
   liveReason:unsupported.length?'Review extraction recipes for '+unsupported.map(d=>d.name).join(', ')+'.':null,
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
  const refreshed=[];
  for(const dataset of datasets){
   if(signal?.aborted)throw new Fault(409,'File extraction cancelled.');
   refreshed.push(input.refresh||input.mode==='live'?await this.files.replay(user,id,dataset,inventory):dataset);
  }
  const current=await this.state(user,id);
  if(current.version!==version)throw new Fault(409,'File datasets changed during capture.');
  return {version,inventory:{...inventory,dataPolicy:{version:(inventory.dataPolicy?.version??0)+1,mode:input.mode,
   sharing:input.sharing,capturedAt:new Date().toISOString(),datasets:refreshed,files:inventory.files}}};
 }
 async validate(user,id,prepared,c){
  if((await this.state(user,id,c)).version!==prepared.version)throw new Fault(409,'File datasets changed during capture.');
 }
 async write(user,id,prepared,c){
  await this.store.recordWrite('operation','',artefactFilesKey(id),prepared.inventory,c);
 }
}
