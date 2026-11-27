import {editBucket} from './spark-chats.mjs';
import {checkIdentityEpoch} from './identity-epoch.mjs';
import {manualBatch} from './presentation-history.mjs';
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import {validateDefinitions,checkCompatibility,schemaHash,canonical} from '../worker/record-schemas.mjs';
import {defaultCollaboration,readManagedRecord,saveManagedRecord} from './collaboration.mjs';
import {resumeCheckpoint} from './build-checkpoint.mjs';
import {creationInput,selectedExperiment,MAX_SPARKS_PER_OWNER} from './experiments.mjs';
import { Fault,users,artefacts } from './data.mjs';
// Single-process, file-backed spike only. PostgreSQL replaces this for the pilot.
export class Store {
  constructor(dir) {
    this.dir = dir; mkdirSync(dir, { recursive: true }); this.file = `${dir}/state.json`;
    try { this.state = JSON.parse(readFileSync(this.file)); } catch (e) { if (e.code !== 'ENOENT') throw e; this.state = { heads:{}, revisions:{}, turns:{}, chat:{}, saves:{}, operations:{} }; }
    for (const turn of Object.values(this.state.turns)) if (['queued','running'].includes(turn.status)) { turn.status = 'interrupted'; turn.error = 'Worker restarted; resume explicitly against the current revision.'; }
    this.state.revisionNames??={};this.state.records??={};this.state.recordSchemas??={};
    this.flush();
  }
  flush() { const temp = `${this.file}.tmp`; writeFileSync(temp, JSON.stringify(this.state), { mode: 0o600 }); renameSync(temp, this.file); }
  kind='file';
  async frameAssociation(id){return Object.entries(this.state.frameAssociations??{}).find(([key])=>key.endsWith(':'+id))?.[1]??null}
  async artefact(id){return structuredClone(this.state.experiments?.[id]??artefacts[id]??null)}
  async artefactList(){return [...Object.values(artefacts),...Object.values(this.state.experiments??{})].filter(a=>!a.sourceOnly)}
  async experimentWrite(a){this.state.experiments[a.id]=structuredClone(a)}
  async experimentBusy(id){return Object.values(this.state.turns).some(t=>t.artefact===id&&['running','queued'].includes(t.status))}
  async createExperiment(user,input){
    const value=creationInput(input),p=await this.principal(user);if(!p.editor)throw new Fault(403,'Spark creation permission required');await this.authorize(user,value.sourceArtefact);
    const key=JSON.stringify([user,'experiment',value.requestId]),old=this.state.operations[key];
    if(old){if((old.kind??'web')!==(value.kind??'web')||old.title!==value.title||old.sourceArtefact!==value.sourceArtefact||JSON.stringify(old.documents)!==JSON.stringify(value.documents)||JSON.stringify(old.exa)!==JSON.stringify(value.exa)||JSON.stringify(old.mcpSources??[])!==JSON.stringify(value.mcpSources??[])||JSON.stringify(old.mcpTenants??{})!==JSON.stringify(value.mcpTenants??{}))throw new Fault(409,'Request identity already used');return this.artefact(old.id)}
    this.state.experiments??={};if(Object.values(this.state.experiments).filter(a=>a.owner===user).length>=MAX_SPARKS_PER_OWNER)throw new Fault(429,'Spark limit reached ('+MAX_SPARKS_PER_OWNER+' per owner, including Trash)');
    const a={id:'exp-'+randomUUID(),title:value.title,sourceArtefact:value.sourceArtefact,owner:user,...(value.kind?{kind:value.kind}:{}),...(value.documents?{documents:value.documents}:{}),...(value.exa?{exa:value.exa}:{}),...(value.mcpSources?{mcpSources:value.mcpSources,mcpTenants:value.mcpTenants??{}}:{}),created:new Date().toISOString()};
    this.state.experiments[a.id]=a;this.state.heads[a.id]=null;this.state.operations[key]=a;this.flush();return structuredClone(a);
  }
  async authorize(user,artefact,action='view'){await this.principal(user);if(artefact==='none'){await this.principal(user);if(action!=='view')throw new Fault(403,'No data source permission');return {view:true,edit:false,source:false,dataWrite:false}}const a=this.state.experiments?.[artefact];if(a){if(a.deletedAt)throw new Fault(403,'Spark is in Trash');const p=await this.principal(user),owner=a.owner===user,m=(await this.collaboration(artefact)).members.find(m=>m.user===user);if((!owner&&!m)||(['source','edit'].includes(action)&&(!owner||!p.editor))||(action==='data-write'&&!owner&&!m?.write))throw new Fault(403,'Spark permission required');await this.authorize(user,a.sourceArtefact);return {view:true,source:owner&&p.editor,edit:owner&&p.editor,dataWrite:owner||m?.write===true}}if(this.state.principals?.[user]){const p=this.state.principals[user],g=this.state.grants?.[user]?.[artefact];if(!p.active||!g?.view||(action==='data-write'&&!g.dataWrite)||(['source','edit'].includes(action)&&!g[action]))throw new Fault(403,'Spark permission required');return g}if(!Object.hasOwn(users,user)||!Object.hasOwn(artefacts,artefact))throw new Fault(403,'Unknown test principal or Spark');if(action==='data-write'||(['source','edit'].includes(action)&&!users[user].editor))throw new Fault(403,'Spark permission required');return {view:true,source:users[user].editor,edit:users[user].editor}}
  async principal(user){const p=this.state.principals?.[user]??users[user];if(!p||p.active===false||this.state.operations?.[':platform-policy-v1']?.disabledUsers?.includes(user))throw new Fault(403,'Principal unavailable');return p}
  async identityWorkActive(){return [...Object.values(this.state.turns),...Object.values(this.state.analysisJobs??{}),...Object.values(this.state.viewerTurns??{})].some(j=>['queued','running'].includes(j.status))}
  async identityPrincipal(id){return structuredClone(this.state.principals?.[id]??null)}
  async identityProfile(principal){this.state.principals[principal.id]=structuredClone(principal)}
  async ensureIdentity(principal,ids){this.state.principals??={};this.state.grants??={};this.state.principals[principal.id]=principal;this.state.grants[principal.id]=Object.fromEntries(ids.map(id=>[id,{view:true,edit:principal.editor,source:principal.editor}]));this.flush()}
  async sharedExample(artefact){return structuredClone(this.state.sharedExamples?.[artefact]??null)}
  async publishSharedExample(artefact,snapshot){this.state.sharedExamples??={};this.state.sharedExamples[artefact]=structuredClone(snapshot);this.flush()}
  async heads(){return {...this.state.heads}}
  async turns(user,artefact,thread){return Object.values(this.state.turns).filter(t=>t.user===user&&t.artefact===artefact&&(!thread||(t.chatId??'original')===thread)).slice(-10)}
  async getTurn(id){return this.state.turns[id]??null}
  async scenarios(user,artefact){return (await this.saves(user,artefact)).slice(0,1001)}
  async scenario(user,artefact,name){return this.state.saves[JSON.stringify([user,artefact,name])]??null}
  async saves(user,artefact){return Object.values(this.state.saves).filter(s=>s.user===user&&s.artefact===artefact)}
  async updateProgress(turn,progress){const t=this.state.turns[turn.id];if(t?.user===turn.user){t.progress=progress;this.flush()}}
  async appendEvent(){this.flush()}
  async saveBuildCheckpoint(turn,checkpoint){const current=this.state.turns[turn.id];if(current&&['running','queued'].includes(current.status)){current.checkpoint=structuredClone(checkpoint);this.flush()}}
  async finishTurn(turn,status,error){if(status==='succeeded'&&turn.dataSelection){await this.authorize(turn.user,turn.artefact,'edit');const t=this.state.turns[turn.id];if(t&&['running','queued'].includes(t.status))this.applyDataSelection(turn.user,turn.artefact,turn.dataSelection)}const t=this.state.turns[turn.id];if(t&&['running','queued'].includes(t.status)){Object.assign(t,turn,{status,...(error?{error}:{}),durationMs:Date.now()-turn.started});this.flush()}return t}
  async cancel(user,id){const t=this.state.turns[id];if(!t||t.user!==user)throw new Fault(404,'Turn unavailable');if(t.status==='running'){t.status='cancelled';this.flush()}return t}
  async close(){this.flush()}
  head(id) { return this.state.heads[id] ?? null; }
  async revisionIndex(artefact){return Object.values(this.state.revisions).filter(r=>r.artefact===artefact).map(({id,base,created,activationOf,manualBatch})=>({id,base,created,activationOf,...(manualBatch?{manualBatch}:{}),...(this.state.revisionNames[JSON.stringify([artefact,id])]??{name:'',nameVersion:0})}))}
  revision(id) { return this.state.revisions[id]; }
  commit(artefact, base, source, build, turnId, {activationOf,dataSelection,user,manualEdit}={}) {
    if (turnId && this.state.turns[turnId]?.status !== 'running') throw new Fault(409, 'Turn is no longer eligible for promotion');
    const recordSchemas=validateDefinitions(build.recordSchemas??{});this.checkRecordSchemas(artefact,recordSchemas);
    const id = createHash('sha256').update(JSON.stringify({artefact, base, source, bundle:build.code,...(build.project?{kind:build.kind,project:build.project}:{}),css:build.css, runtime:build.runtime, toolchain:build.versions,...(activationOf?{activationOf}:{})})).digest('hex').slice(0,24);
    const revision = { id, artefact, base, recordSchemas, ...(activationOf?{activationOf}:{}), source,...(build.project?{kind:build.kind,project:build.project}:{}), code: build.code, css:build.css, map: build.map, timings: build.timings, runtime:build.runtime, toolchain:build.versions, created: new Date().toISOString() };
    if(manualEdit){const turn=this.state.turns[turnId];if(turn?.kind!=='manual'||turn.user!==manualEdit.user||!['presentation','workbook'].includes(build.kind))throw new Fault(403,'Manual editing turn required');revision.manualBatch=manualBatch(this.revision(base),{...manualEdit,at:turn.started,pinned:(this.state.revisionNames[JSON.stringify([artefact,base])]?.nameVersion??0)>0})}
    this.state.revisions[id] = revision;
    if (this.head(artefact) !== base) { this.flush(); throw new Fault(409, `Draft changed; candidate ${id} preserved. Refresh before retrying.`); }
    if(dataSelection){if(!turnId||this.state.turns[turnId]?.user!==user)throw new Fault(403,'Data selection requires an active owner turn');this.applyDataSelection(user,artefact,dataSelection)}
    for(const [type,def]of Object.entries(recordSchemas))this.state.recordSchemas[JSON.stringify([artefact,type,def.version])]=def;
    this.state.heads[artefact] = id;if(turnId)Object.assign(this.state.turns[turnId],{status:'succeeded',revision:id,durationMs:Date.now()-this.state.turns[turnId].started});this.flush(); return revision;
  }
  async dataSnapshot(user,id,ref){return structuredClone(this.state.dataSnapshots?.[JSON.stringify([user,id,ref])]??null)}
  async changeDataMode(user,id,selection){await this.authorize(user,id,'edit');if((await this.turns(user,id)).some(t=>t.status==='running'))throw new Fault(409,'Wait for the current request to finish');this.applyDataSelection(user,id,selection);this.flush();return this.artefact(id)}
  applyDataSelection(user,id,selection){
    const p=this.state.principals?.[user]??users[user],grant=this.state.principals?.[user]?this.state.grants?.[user]?.knowledge:{view:true};if(!p||p.active===false||!p.editor||!grant?.view)throw new Fault(403,'Spark permission required');
    if(selection.snapshot?.sourceRevision!==undefined&&this.head(id)!==selection.snapshot.sourceRevision)throw new Fault(409,'Spark source changed during capture');const next=selectedExperiment(this.state.experiments?.[id],user,selection);if(selection.snapshot){this.state.dataSnapshots??={};this.state.dataSnapshots[JSON.stringify([user,id,selection.snapshot.id])]=structuredClone(selection.snapshot)}this.state.experiments[id]=next;
  }
  checkRecordSchemas(artefact,definitions){const p=this.state.publications?.[':'+artefact],release=p?.releaseId?this.state.releases?.[artefact+':'+p.releaseId]:null;if(release)try{checkCompatibility(definitions,Object.entries(release.recordSchemas??{}).map(([type,d])=>({type,schemaVersion:d.version,schemaHash:schemaHash(d.schema)})))}catch{throw new Fault(409,'A published version uses this saved-data format. Unpublish before an incompatible schema change.')}

    for(const [type,def]of Object.entries(definitions)){const old=this.state.recordSchemas[JSON.stringify([artefact,type,def.version])];if(old&&schemaHash(old.schema)!==schemaHash(def.schema))throw new Fault(409,'A schema version cannot change shape; increment its version and provide a migration for saved records');}
    try{checkCompatibility(definitions,[...Object.values(this.state.records),...Object.values(this.state.sharedRecords??{})].filter(r=>r.artefact===artefact))}catch(e){throw new Fault(409,e.message)}
  }
  recordDefinitions(artefact,revision){const r=this.revision(revision);if(!r||r.artefact!==artefact)throw new Fault(404,'Revision unavailable');return r.recordSchemas??{}}
  async readRecord(user,artefact,revision,input){return readManagedRecord(this,user,artefact,revision,input)}
  async saveRecord(user,artefact,revision,input){return saveManagedRecord(this,user,artefact,revision,input)}
  async collaboration(id){return structuredClone(this.state.collaborations?.[id]??defaultCollaboration())}
  async principalList(){return Object.values({...users,...this.state.principals}).filter(p=>p.active!==false)}
  async recordTransaction(id,user,fn){this.recordLocks??=new Map();this.userRecordLocks??=new Map();const previous=Promise.all([this.recordLocks.get(id)??Promise.resolve(),this.userRecordLocks.get(user)??Promise.resolve()]),next=previous.catch(()=>{}).then(async()=>{checkIdentityEpoch(this.state.operations[':identity-provider-policy-v1']?.epoch??0);const result=await fn();this.flush();return result});this.recordLocks.set(id,next);this.userRecordLocks.set(user,next);try{return await next}finally{if(this.recordLocks.get(id)===next)this.recordLocks.delete(id);if(this.userRecordLocks.get(user)===next)this.userRecordLocks.delete(user)}}
  chatRunning(user,spark,id,published){
    const matches=t=>t.user===user&&t.artefact===spark&&t.chatId===id&&['running','queued'].includes(t.status);
    return (!published&&Object.values(this.state.turns).some(matches))||Object.values(this.state.viewerTurns??{}).some(t=>!!t.draft===!published&&matches(t));
  }
  purgeChatHistory(user,spark,id,published,buckets){
    for(const bucket of buckets)delete this.state.chat[user+':'+bucket];
    const matches=t=>t.user===user&&t.artefact===spark&&t.chatId===id;
    for(const [key,t] of Object.entries(this.state.viewerTurns??{}))if(matches(t)&&!!t.draft===!published)delete this.state.viewerTurns[key];
    if(!published)for(const [key,t] of Object.entries(this.state.turns))if(matches(t)){
      delete this.state.operations[user+':turn:'+t.requestId];
      delete this.state.turns[key];
    }
  }
  async viewerRequests(user){return Object.values(this.state.viewerTurns??{}).filter(j=>j.user===user)}
  async analysisJobs(user){return Object.values(this.state.analysisJobs??{}).filter(j=>j.user===user)}
  async analysisRecover(){for(const j of [...Object.values(this.state.analysisJobs??{}),...Object.values(this.state.viewerTurns??{})])if(['queued','running'].includes(j.status)){j.status='interrupted';j.error='Analysis worker restarted; rerun explicitly'}this.flush()}
  async recordRead(kind,owner,key){
   if(kind==='native-inventory')return this.state.nativeInventories?.[JSON.stringify([owner,key])]??null;
   if(kind==='analysis-provenance')return this.state.analysisProvenance?.[owner+':'+key]??null;
   if(kind==='analysis-taxonomy')return this.state.analysisTaxonomies?.[owner+':'+key]??null;
   if(kind==='frame-association')return this.state.frameAssociations?.[owner+':'+key]??null;
   if(kind==='analysis-checkpoint')return this.state.analysisCheckpoints?.[owner+':'+key]??null;
   if(kind==='publication')return this.state.publications?.[owner+':'+key]??null;
   if(kind==='release')return this.state.releases?.[owner+':'+key]??null;
   if(kind==='publication-access')return this.state.publicationAccess?.[owner+':'+key]??null;
   if(kind==='authoring-model')return this.state.authoringModels?.[owner+':'+key]??null;
   if(kind==='viewer-turn')return this.state.viewerTurns?.[owner+':'+key]??null;
   if(kind==='analysis-job')return this.state.analysisJobs?.[owner+':'+key]??null;
   if(kind==='analysis-result')return this.state.analysisResults?.[owner+':'+key]??null;
   if(kind==='record')return this.state.records[JSON.stringify([owner,...JSON.parse(key)])]??null;
   if(kind==='record-shared')return this.state.sharedRecords?.[key]??null;
   if(kind==='operation')return this.state.operations[owner+':'+key]??null;
   if(kind==='collaboration')return this.state.collaborations?.[key]??null;
   if(kind==='record-clock')return this.state.recordClocks?.[key]??null;throw Error('Unsupported record storage kind');
  }
  async recordWrite(kind,owner,key,data){
   if(kind==='native-inventory'){this.state.nativeInventories??={};this.state.nativeInventories[JSON.stringify([owner,key])]=structuredClone(data);this.flush();return}
   if(kind==='analysis-provenance'){this.state.analysisProvenance??={};this.state.analysisProvenance[owner+':'+key]=structuredClone(data);return}
   if(kind==='analysis-taxonomy'){this.state.analysisTaxonomies??={};this.state.analysisTaxonomies[owner+':'+key]=structuredClone(data);return}
   if(kind==='frame-association'){this.state.frameAssociations??={};this.state.frameAssociations[owner+':'+key]=structuredClone(data);return}
   if(kind==='analysis-checkpoint'){this.state.analysisCheckpoints??={};this.state.analysisCheckpoints[owner+':'+key]=structuredClone(data);return}
   if(kind==='publication'){this.state.publications??={};this.state.publications[owner+':'+key]=structuredClone(data);return}
   if(kind==='release'){this.state.releases??={};this.state.releases[owner+':'+key]=structuredClone(data);return}
   if(kind==='publication-access'){this.state.publicationAccess??={};this.state.publicationAccess[owner+':'+key]=structuredClone(data);return}
   if(kind==='authoring-model'){this.state.authoringModels??={};this.state.authoringModels[owner+':'+key]=structuredClone(data);return}
   if(kind==='viewer-turn'){this.state.viewerTurns??={};this.state.viewerTurns[owner+':'+key]=structuredClone(data);return}
   if(kind==='analysis-job'){this.state.analysisJobs??={};this.state.analysisJobs[owner+':'+key]=structuredClone(data);return}
   if(kind==='analysis-result'){this.state.analysisResults??={};this.state.analysisResults[owner+':'+key]=structuredClone(data);return}
   if(kind==='record'){this.state.records[JSON.stringify([owner,...JSON.parse(key)])]=structuredClone(data);return}
   if(kind==='record-shared'){this.state.sharedRecords??={};this.state.sharedRecords[key]=structuredClone(data);return}
   if(kind==='operation'){this.state.operations[owner+':'+key]=structuredClone(data);return}
   if(kind==='collaboration'){this.state.collaborations??={};this.state.collaborations[key]=structuredClone(data);return}
   if(kind==='record-clock'){this.state.recordClocks??={};this.state.recordClocks[key]=structuredClone(data);return}throw Error('Unsupported record storage kind');
  }
  async recordStats(kind,owner,artefact,type){const records=kind==='record'?Object.values(this.state.records).filter(r=>r.user===owner):kind==='record-shared'&&owner===artefact?Object.values(this.state.sharedRecords??{}):[];const rows=records.filter(r=>r.artefact===artefact&&r.type===type);return {recordCount:rows.length,dataBytes:rows.reduce((n,r)=>n+Buffer.byteLength(JSON.stringify(r.value)??'null','utf8'),0)}}
  async recordList(kind,owner,artefact,type){const records=kind==='analysis-result'?Object.entries(this.state.analysisResults??{}).filter(([k])=>k.startsWith(owner+':')).map(([,v])=>v):kind==='record'?Object.values(this.state.records).filter(r=>r.user===owner):Object.values(this.state.sharedRecords??{});return records.filter(r=>r.artefact===artefact&&(!type||r.type===type)).slice(0,1001)}
  async renameRevision(user,artefact,id,name,expectedVersion,requestId){
    await this.authorize(user,artefact,'edit');await this.authorize(user,artefact,'source');
    const op=`${user}:revision-name:${requestId}`,fingerprint=JSON.stringify({artefact,id,name,expectedVersion}),old=this.state.operations[op];
    if(old){if(old.fingerprint!==fingerprint)throw new Fault(409,'Request identity already used');return old.result}
    const key=JSON.stringify([artefact,id]),previous=this.state.revisionNames[key];
    if((previous?.nameVersion??0)!==expectedVersion)throw new Fault(409,'Revision name changed; refresh history before renaming.');
    const result={name,nameVersion:expectedVersion+1};this.state.revisionNames[key]=result;this.state.operations[op]={fingerprint,result};this.flush();return result;
  }
  messages(user, artefact) { return this.state.chat[`${user}:${artefact}`] ?? []; }
  message(user, artefact, value) { (this.state.chat[`${user}:${artefact}`] ??= []).push({id:randomUUID(), ...value}); this.flush(); }
  turn(user, artefact, prompt, requestId, {expectedBase,kind='authoring',modelSelection,resumeOf,inputHash,chatId,automaticContinuation=false}={}) {
    checkIdentityEpoch(this.state.operations[':identity-provider-policy-v1']?.epoch??0);
    if (typeof requestId !== 'string' || requestId.length < 8 || requestId.length > 100) throw new Fault(400,'Request identity required');
    const key = `${user}:turn:${requestId}`;
    const old = this.state.operations[key];
    if (old) { const t=this.state.turns[old]; if((!resumeOf&&(t.chatId??'original')!==(chatId??'original'))||t.artefact!==artefact || t.prompt!==prompt||(t.kind??'authoring')!==kind||(t.resumeOf??null)!==(resumeOf??null)||(t.inputHash??null)!==(inputHash??null)) throw new Fault(409,'Request identity already used for different input'); return {turn:t, duplicate:true}; }
    if(modelSelection&&(this.state.authoringModels?.[user+':'+artefact]?.version??0)!==modelSelection.version)throw new Fault(409,'Build model changed; send again');
    if(expectedBase!==undefined&&this.head(artefact)!==expectedBase)throw new Fault(409,'Draft changed; refresh history before activating.');
    if(Object.values(this.state.turns).some(t=>t.artefact===artefact&&['running','queued'].includes(t.status)&&(kind==='manual'||t.kind==='manual')))throw new Fault(409,'Wait for the current edit to finish');
    const active=Object.values(this.state.turns).filter(t=>t.user===user && ['running','queued'].includes(t.status));
    if(active.length>=2 || active.some(t=>t.artefact===artefact)) throw new Fault(429,'An agent turn is already active for this Spark or your turn limit is reached');
    const parent=resumeOf?this.state.turns[resumeOf]:null,checkpoint=resumeOf?resumeCheckpoint(parent,{user,artefact,base:this.head(artefact),dataVersion:(this.state.experiments?.[artefact]??artefacts[artefact])?.dataVersion??0}):null;
    const thread=parent?.chatId??chatId;
    if(thread&&thread!=='original'&&!this.state.operations[user+':draft-chats:'+artefact]?.some(t=>t.id===thread&&!t.deletedAt))throw new Fault(404,'Chat unavailable');
    const turn={...(thread?{chatId:thread}:{}),...(checkpoint?{checkpoint,resumeOf}:{}),...(automaticContinuation?{automaticContinuation:true,activityStarted:parent?.activityStarted??parent?.started}:{}),id:randomUUID(),user,artefact,prompt,requestId,kind,...(inputHash?{inputHash}:{}),...(modelSelection?{model:modelSelection.model,modelPreferenceVersion:modelSelection.version}:{}),base:this.head(artefact),status:'running',events:[],started:Date.now()};
    if(parent)parent.resumedBy=turn.id;this.state.turns[turn.id]=turn; this.state.operations[key]=turn.id; if(kind!=='manual'&&!automaticContinuation)this.message(user,editBucket(artefact,thread),{role:'user',text:prompt,turnId:turn.id,revision:turn.base});else this.flush(); return {turn,duplicate:false};
  }
  save(user, artefact, input) {
    const { requestId, name, value, expectedVersion = 0, scope = 'personal' }=input;
    if (scope !== 'personal') throw new Fault(403,'Shared writes are not enabled for these spike Sparks');
    if(typeof requestId!=='string'||requestId.length<8||requestId.length>100||typeof name!=='string'||!name.length||name.length>80||!Number.isSafeInteger(expectedVersion)||expectedVersion<0||!value||typeof value!=='object'||Array.isArray(value)||Object.values(value).some(v=>typeof v!=='number'||!Number.isFinite(v))) throw new Fault(400,'Invalid typed scenario save');
    const op=`${user}:save:${requestId}`, fingerprint=JSON.stringify({artefact,name,value,expectedVersion,scope});
    if(this.state.operations[op]) {const previous=this.state.operations[op];if(previous.fingerprint!==fingerprint)throw new Fault(409,'Request identity already used');return previous.result;}
    const key=JSON.stringify([user,artefact,name]),previous=this.state.saves[key];
    if((previous?.version??0)!==expectedVersion) throw new Fault(409,'Saved scenario changed');
    const result={name,value,version:expectedVersion+1,scope,user,artefact};this.state.saves[key]=result;this.state.operations[op]={fingerprint,result};this.flush();return result;
  }
}
