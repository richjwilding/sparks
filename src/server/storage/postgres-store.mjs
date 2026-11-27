import {editBucket} from '../spark-chats.mjs';
import {chartRuntime} from '../chart-runtime.mjs';
import {checkIdentityEpoch,identityRequests} from '../identity-epoch.mjs';
import {manualBatch} from '../presentation-history.mjs';
import {resumeCheckpoint} from '../build-checkpoint.mjs';
import {checkPublishedSchemas} from '../publications.mjs';
import {Pool} from 'pg';
import {readFile} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {validateDefinitions,checkCompatibility,schemaHash} from '../../worker/record-schemas.mjs';
import {defaultCollaboration,readManagedRecord,saveManagedRecord} from '../collaboration.mjs';
import {creationInput,selectedExperiment,MAX_SPARKS_PER_OWNER} from '../experiments.mjs';
import {Fault,users,artefacts} from '../data.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
const canonical=value=>JSON.stringify(value,(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
const active=t=>['running','queued'].includes(t?.status);
export class PostgresStore{
 constructor(config,objects){
  this.schema=config.schema??'builder';if(!/^[a-z][a-z0-9_]{0,62}$/.test(this.schema))throw Error('Invalid database namespace');
  this.pool=new Pool({connectionString:config.url,max:8,connectionTimeoutMillis:3000,statement_timeout:15000,options:'-c search_path='+this.schema});this.pool.on('error',()=>{});this.objects=objects;this.worker=randomUUID();this.kind='postgres';
 }
 async transaction(fn,{identityExclusive=false}={}){const c=await this.pool.connect();try{await c.query('BEGIN');await c.query('SELECT '+(identityExclusive?'pg_advisory_xact_lock':'pg_advisory_xact_lock_shared')+'(hashtext($1))',[this.schema+':identity-activation']);if(identityRequests.getStore())checkIdentityEpoch((await this.read('operation','','identity-provider-policy-v1',c))?.epoch??0);const value=await fn(c);await c.query('COMMIT');return value}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
 async read(kind,owner,key,c=this.pool){return (await c.query('SELECT data FROM documents WHERE kind=$1 AND owner=$2 AND key=$3',[kind,owner,key])).rows[0]?.data??null}
 async write(kind,owner,key,data,c=this.pool){await c.query('INSERT INTO documents(kind,owner,key,data) VALUES($1,$2,$3,$4) ON CONFLICT(kind,owner,key) DO UPDATE SET data=excluded.data,updated_at=now()',[kind,owner,key,JSON.stringify(data)])}
 async init({heartbeat=true}={}){
  await this.pool.query('CREATE SCHEMA IF NOT EXISTS '+this.schema);
  await this.transaction(async c=>{await c.query("SELECT pg_advisory_xact_lock(hashtext('builder-migrations:'||current_schema()))");await c.query(await readFile('infra/storage/001-foundation.sql','utf8'));
   const examplesRetired=!!await this.read('operation','','platform-examples-retired-v1',c);
   if(!examplesRetired)for(const user of Object.values(users))await c.query("INSERT INTO documents(kind,owner,key,data) VALUES('principal','',$1,$2) ON CONFLICT DO NOTHING",[user.id,JSON.stringify({...user,active:true})]);
   for(const a of Object.values(artefacts).filter(a=>!examplesRetired||a.id==='knowledge')){await c.query("INSERT INTO documents(kind,owner,key,data) VALUES('artefact','',$1,$2) ON CONFLICT DO NOTHING",[a.id,JSON.stringify(a)]);await c.query("INSERT INTO documents(kind,owner,key,data) VALUES('head','',$1,'null') ON CONFLICT DO NOTHING",[a.id]);if(!examplesRetired)for(const user of Object.values(users))await c.query("INSERT INTO documents(kind,owner,key,data) VALUES('grant',$1,$2,$3) ON CONFLICT DO NOTHING",[user.id,a.id,JSON.stringify({view:true,edit:user.editor,source:user.editor})]);}
  });
  await this.objects.ready();await this.heartbeat();await this.recover();
  if(heartbeat){this.timer=setInterval(()=>this.heartbeat().then(()=>this.recover()).catch(()=>{}),5000);this.timer.unref()}
  return this;
 }
 async frameAssociation(id){return (await this.pool.query("SELECT data FROM documents WHERE kind='frame-association' AND key=$1 LIMIT 1",[id])).rows[0]?.data??null}
 async artefact(id,c=this.pool){return this.read('artefact','',id,c)}
 async artefactList(){return (await this.pool.query("SELECT data FROM documents WHERE kind='artefact' ORDER BY sequence")).rows.map(r=>r.data).filter(a=>!a.sourceOnly)}
 async experimentWrite(a,c=this.pool){await this.write('artefact','',a.id,a,c)}
 async experimentBusy(id,c=this.pool){return (await c.query("SELECT 1 FROM documents WHERE kind='turn' AND data->>'artefact'=$1 AND data->>'status' IN ('running','queued') LIMIT 1",[id])).rowCount>0}
 async createExperiment(user,input){const value=creationInput(input);return this.transaction(async c=>{
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[this.schema+':user:'+user]);const p=await this.principal(user,c);if(!p.editor)throw new Fault(403,'Spark creation permission required');await this.authorize(user,value.sourceArtefact,'view',c);
  const key='experiment:'+value.requestId,old=await this.read('operation',user,key,c);if(old){if((old.kind??'web')!==(value.kind??'web')||old.title!==value.title||old.sourceArtefact!==value.sourceArtefact||JSON.stringify(old.documents)!==JSON.stringify(value.documents)||JSON.stringify(old.exa)!==JSON.stringify(value.exa)||JSON.stringify(old.mcpSources??[])!==JSON.stringify(value.mcpSources??[])||JSON.stringify(old.mcpTenants??{})!==JSON.stringify(value.mcpTenants??{}))throw new Fault(409,'Request identity already used');return this.artefact(old.id,c)}
  if((await c.query("SELECT count(*)::int n FROM documents WHERE kind='artefact' AND data->>'owner'=$1",[user])).rows[0].n>=MAX_SPARKS_PER_OWNER)throw new Fault(429,'Spark limit reached ('+MAX_SPARKS_PER_OWNER+' per owner, including Trash)');
  const a={id:'exp-'+randomUUID(),title:value.title,sourceArtefact:value.sourceArtefact,owner:user,...(value.kind?{kind:value.kind}:{}),...(value.documents?{documents:value.documents}:{}),...(value.exa?{exa:value.exa}:{}),...(value.mcpSources?{mcpSources:value.mcpSources,mcpTenants:value.mcpTenants??{}}:{}),created:new Date().toISOString()};
  await this.write('artefact','',a.id,a,c);await this.write('head','',a.id,null,c);await this.write('operation',user,key,a,c);return a;
 })}
 async identityWorkActive(c=this.pool){return (await c.query("SELECT 1 FROM documents WHERE kind IN ('turn','analysis-job','viewer-turn') AND data->>'status' IN ('queued','running') LIMIT 1")).rowCount>0}
 async identityPrincipal(id,c=this.pool){return this.read('principal','',id,c)}
 async identityProfile(principal,c=this.pool){await this.write('principal','',principal.id,principal,c)}
 async ensureIdentity(principal,ids,connection){const apply=async c=>{await this.write('principal','',principal.id,principal,c);await c.query("DELETE FROM documents WHERE kind='grant' AND owner=$1",[principal.id]);for(const id of ids){if(!Object.hasOwn(artefacts,id))throw new Fault(400,'Unknown configured Spark');await this.write('grant',principal.id,id,{view:true,edit:principal.editor,source:principal.editor},c)}};return connection?apply(connection):this.transaction(apply)}

 async principal(user,c=this.pool){const p=await this.read('principal','',user,c);if(!p?.active||(await c.query("SELECT 1 FROM documents WHERE kind='operation' AND owner='' AND key='platform-policy-v1' AND (data->'disabledUsers') ? $1 LIMIT 1",[user])).rowCount>0)throw new Fault(403,'Principal unavailable');return p}
 async authorize(user,artefact,action='view',c=this.pool){const p=await this.principal(user,c);if(artefact==='none'){if(action!=='view')throw new Fault(403,'No data source permission');return {view:true,edit:false,source:false,dataWrite:false}}const a=await this.artefact(artefact,c);if(a?.sourceArtefact){if(a.deletedAt)throw new Fault(403,'Spark is in Trash');const owner=a.owner===user,m=(await this.collaboration(artefact,c)).members.find(m=>m.user===user);if((!owner&&!m)||(['source','edit'].includes(action)&&(!owner||!p.editor))||(action==='data-write'&&!owner&&!m?.write))throw new Fault(403,'Spark permission required');await this.authorize(user,a.sourceArtefact,'view',c);return {view:true,edit:owner&&p.editor,source:owner&&p.editor,dataWrite:owner||m?.write===true}}const grant=await this.read('grant',user,artefact,c);if(!grant?.view||(action==='data-write'&&!grant.dataWrite)||(action==='edit'&&!grant.edit)||(action==='source'&&!grant.source))throw new Fault(403,'Spark permission required');return grant}
 async heartbeat(){await this.write('worker','',this.worker,{seen:Date.now()})}
 async recover(){
  await this.pool.query(`UPDATE documents t SET data=t.data||jsonb_build_object('status','interrupted','error','Worker lease expired; resume explicitly against the current revision.') WHERE t.kind='turn' AND t.data->>'status' IN ('running','queued') AND NOT EXISTS(SELECT 1 FROM documents w WHERE w.kind='worker' AND w.key=t.data->>'worker' AND (w.data->>'seen')::bigint > $1)`,[Date.now()-30000]);
  await this.analysisRecover();
 }
 async head(id,c=this.pool){return this.read('head','',id,c)}
 async health(){await this.pool.query('SELECT 1');await this.objects.ready()}
 async heads(){return Object.fromEntries((await this.pool.query("SELECT key,data FROM documents WHERE kind='head'")).rows.map(r=>[r.key,r.data]))}
 async persistRuntime(runtime){
  if(!runtime?.id)throw Error('A pinned runtime is required');const existing=await this.read('runtime','',runtime.id);if(existing)return;
  const [js,css]=await Promise.all([readFile('dist/runtime/'+runtime.id+'/platform.js'),readFile('dist/runtime/'+runtime.id+'/runtime.css')]);
  if(hash(Buffer.concat([js,css])).slice(0,24)!==runtime.id)throw Error('Runtime integrity check failed');
  const [platform,styles]=await Promise.all([this.objects.put(js,'text/javascript'),this.objects.put(css,'text/css')]);await this.write('runtime','',runtime.id,{manifest:runtime,platform,styles});
 }
 async runtimeAsset(id,file){const r=await this.read('runtime','',id);if(!r)throw new Fault(404,'Runtime unavailable');return this.objects.get(file==='platform.js'?r.platform:r.styles)}
 async stageRevision(revision){
  if(['presentation','workbook'].includes(revision.kind))return revision;
  const runtime=await chartRuntime(revision);await this.persistRuntime(runtime);
  const [sourceRef,codeRef,mapRef]=await Promise.all([this.objects.put(revision.source,'text/plain'),this.objects.put(revision.code,'text/javascript'),this.objects.put(revision.map??'','application/json')]);
  const cssRef=revision.css?await this.objects.put(revision.css,'text/css'):undefined;const {source,code,map,css,...metadata}=revision;return {...metadata,runtime,sourceRef,codeRef,mapRef,...(cssRef?{cssRef}:{})};
 }
 async revisionIndex(artefact){return (await this.pool.query(`SELECT jsonb_build_object('id',r.key,'base',r.data->'base','created',r.data->'created','activationOf',r.data->'activationOf','manualBatch',r.data->'manualBatch','name',COALESCE(n.data->'name','""'::jsonb),'nameVersion',COALESCE(n.data->'nameVersion','0'::jsonb)) AS data FROM documents r LEFT JOIN documents n ON n.kind='revision-name' AND n.owner=r.owner AND n.key=r.key WHERE r.kind='revision' AND r.owner=$1 LIMIT 10001`,[artefact])).rows.map(r=>r.data)}
 async revision(id){
  if(!id)return null;const r=(await this.pool.query("SELECT data FROM documents WHERE kind='revision' AND key=$1",[id])).rows[0]?.data;if(!r)return null;if(['presentation','workbook'].includes(r.kind))return r;
  const [source,code,map]=await Promise.all([this.objects.get(r.sourceRef),this.objects.get(r.codeRef),this.objects.get(r.mapRef)]);return {...r,source:source.toString(),code:code.toString(),map:map.toString(),...(r.cssRef?{css:(await this.objects.get(r.cssRef)).toString()}:r.css?{css:r.css}:{})};
 }
 async commit(artefact,base,source,build,turnId,{activationOf,dataSelection,user,manualEdit}={}){
  const id=hash(JSON.stringify({artefact,base,source,bundle:build.code,...(build.project?{kind:build.kind,project:build.project}:{}),css:build.css,runtime:build.runtime,toolchain:build.versions,...(activationOf?{activationOf}:{})})).slice(0,24);
  const recordSchemas=validateDefinitions(build.recordSchemas??{});
  const revision={id,artefact,base,recordSchemas,...(activationOf?{activationOf}:{}),source,...(build.project?{kind:build.kind,project:build.project}:{}),code:build.code,css:build.css,map:build.map,timings:build.timings,runtime:build.runtime,toolchain:build.versions,created:new Date().toISOString()};
  const metadata=await this.stageRevision(revision);
  const outcome=await this.transaction(async c=>{
   await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[this.schema+':records:'+artefact]);await this.checkRecordSchemas(artefact,recordSchemas,c);
   let turn;if(turnId){const row=(await c.query("SELECT data,owner FROM documents WHERE kind='turn' AND key=$1 FOR UPDATE",[turnId])).rows[0];turn=row?.data;if(!active(turn)||turn.artefact!==artefact)throw new Fault(409,'Turn is no longer eligible for promotion');await this.authorize(turn.user,artefact,'edit',c);if(activationOf)await this.authorize(turn.user,artefact,'source',c);}
   if(manualEdit){if(turn?.kind!=='manual'||turn.user!==manualEdit.user||!['presentation','workbook'].includes(build.kind))throw new Fault(403,'Manual editing turn required');const previous=await this.read('revision',artefact,base,c),named=await this.read('revision-name',artefact,base,c);revision.manualBatch=manualBatch(previous,{...manualEdit,at:turn.started,pinned:(named?.nameVersion??0)>0});metadata.manualBatch=revision.manualBatch}
   await c.query("INSERT INTO documents(kind,owner,key,data) VALUES('revision',$1,$2,$3) ON CONFLICT DO NOTHING",[artefact,id,JSON.stringify(metadata)]);
   const updated=await c.query("UPDATE documents SET data=$1,updated_at=now() WHERE kind='head' AND key=$2 AND data=$3::jsonb RETURNING key",[JSON.stringify(id),artefact,JSON.stringify(base)]);
   if(!updated.rowCount)return 'conflict';
   if(dataSelection){if(!turn||turn.user!==user)throw new Fault(403,'Data selection requires an active owner turn');await this.applyDataSelection(user,artefact,dataSelection,c)}
   for(const [type,def]of Object.entries(recordSchemas))await this.write('record-schema',artefact,type+':'+def.version,def,c);
   if(turn){turn.status='succeeded';turn.revision=id;turn.durationMs=Date.now()-turn.started;await this.write('turn',turn.user,turn.id,turn,c)}return 'ok';
  });
  if(outcome==='conflict')throw new Fault(409,`Draft changed; candidate ${id} preserved. Refresh before retrying.`);return revision;
 }
 async dataSnapshot(user,id,ref){return ref?this.read('data-snapshot',user,id+':'+ref):null}
 async changeDataMode(user,id,selection){return this.transaction(async c=>{await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[this.schema+':user:'+user]);const active=(await c.query("SELECT count(*)::int n FROM documents WHERE kind='turn' AND owner=$1 AND data->>'artefact'=$2 AND data->>'status'='running'",[user,id])).rows[0].n;if(active)throw new Fault(409,'Wait for the current request to finish');await this.applyDataSelection(user,id,selection,c);return this.artefact(id,c)})}
 async applyDataSelection(user,id,selection,c){
  await this.authorize(user,id,'edit',c);if(selection.snapshot?.sourceRevision!==undefined&&await this.head(id,c)!==selection.snapshot.sourceRevision)throw new Fault(409,'Spark source changed during capture');const row=(await c.query("SELECT data FROM documents WHERE kind='artefact' AND owner='' AND key=$1 FOR UPDATE",[id])).rows[0];const a=selectedExperiment(row?.data,user,selection);if(selection.snapshot)await this.write('data-snapshot',user,id+':'+selection.snapshot.id,selection.snapshot,c);await this.write('artefact','',id,a,c);
 }
 async checkRecordSchemas(artefact,definitions,c=this.pool){
  await checkPublishedSchemas(this,artefact,definitions,c);
  for(const [type,def]of Object.entries(definitions)){const old=await this.read('record-schema',artefact,type+':'+def.version,c);if(old&&schemaHash(old.schema)!==schemaHash(def.schema))throw new Fault(409,'A schema version cannot change shape; increment its version and provide a migration for saved records');}
  const records=(await c.query("SELECT DISTINCT data->>'type' AS type,(data->>'schemaVersion')::int AS \"schemaVersion\",data->>'schemaHash' AS \"schemaHash\" FROM documents WHERE kind IN ('record','record-shared') AND data->>'artefact'=$1",[artefact])).rows;
  try{checkCompatibility(definitions,records)}catch(e){throw new Fault(409,e.message)}
 }
 async recordDefinitions(artefact,revision,c=this.pool){const r=await this.read('revision',artefact,revision,c);if(!r)throw new Fault(404,'Revision unavailable');return r.recordSchemas??{}}
 async readRecord(user,artefact,revision,input){return readManagedRecord(this,user,artefact,revision,input)}
 async saveRecord(user,artefact,revision,input){return saveManagedRecord(this,user,artefact,revision,input)}
 async chatRunning(user,spark,id,published,c=this.pool){
  return (await c.query(`SELECT 1 FROM documents WHERE owner=$1 AND data->>'artefact'=$2 AND data->>'chatId'=$3 AND data->>'status' IN ('running','queued') AND ((kind='turn' AND NOT $4::boolean) OR (kind='viewer-turn' AND COALESCE((data->>'draft')::boolean,false)<>$4)) LIMIT 1`,[user,spark,id,published])).rowCount>0;
 }
 async purgeChatHistory(user,spark,id,published,buckets,c){
  await c.query(`DELETE FROM documents WHERE owner=$1 AND ((kind='message' AND data->>'artefact'=ANY($5::text[])) OR (data->>'artefact'=$2 AND data->>'chatId'=$3 AND ((kind='turn' AND NOT $4::boolean) OR (kind='viewer-turn' AND COALESCE((data->>'draft')::boolean,false)<>$4))))`,[user,spark,id,published,buckets]);
 }
 async viewerRequests(user,c=this.pool){return (await c.query("SELECT data FROM documents WHERE kind='viewer-turn' AND owner=$1 ORDER BY sequence DESC LIMIT 1001",[user])).rows.map(r=>r.data)}
 async analysisJobs(user,c=this.pool){return (await c.query("SELECT data FROM documents WHERE kind='analysis-job' AND owner=$1 ORDER BY sequence DESC LIMIT 1001",[user])).rows.map(r=>r.data)}
 async analysisRecover(){await this.pool.query("UPDATE documents j SET data=j.data||jsonb_build_object('status','interrupted','error','Analysis worker lease expired; rerun explicitly') WHERE j.kind IN ('analysis-job','viewer-turn') AND j.data->>'status' IN ('queued','running') AND NOT EXISTS(SELECT 1 FROM documents w WHERE w.kind='worker' AND w.key=j.data->>'worker' AND (w.data->>'seen')::bigint > $1)",[Date.now()-30000])}
 async collaboration(id,c=this.pool){return await this.read('collaboration','',id,c)??defaultCollaboration()}
 async principalList(){return (await this.pool.query("SELECT data FROM documents WHERE kind='principal' AND data->>'active'='true' ORDER BY sequence")).rows.map(r=>r.data)}
 async recordTransaction(id,user,fn,options){return this.transaction(async c=>{await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[this.schema+':records:'+id]);await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[this.schema+':user:'+user]);return fn(c)},options)}
 async recordRead(kind,owner,key,c=this.pool){return this.read(kind,owner,key,c)}
 async recordWrite(kind,owner,key,data,c=this.pool){return this.write(kind,owner,key,data,c)}
 async recordStats(kind,owner,artefact,type,c=this.pool){const {rows}=await c.query("SELECT count(*)::bigint AS count,coalesce(sum(octet_length(coalesce((data->'value')::text,'null'))),0)::bigint AS bytes FROM documents WHERE kind=$1 AND owner=$2 AND data->>'artefact'=$3 AND data->>'type'=$4",[kind,owner,artefact,type]);return {recordCount:Number(rows[0].count),dataBytes:Number(rows[0].bytes)}}
 async recordList(kind,owner,artefact,type,c=this.pool){return (await c.query("SELECT data FROM documents WHERE kind=$1 AND owner=$2 AND data->>'artefact'=$3 AND ($4::text IS NULL OR data->>'type'=$4) ORDER BY sequence LIMIT 1001",[kind,owner,artefact,type??null])).rows.map(r=>r.data)}
 async renameRevision(user,artefact,id,name,expectedVersion,requestId){
  return this.transaction(async c=>{
   await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[this.schema+':user:'+user]);
   await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[this.schema+':revision-name:'+artefact+':'+id]);
   await this.authorize(user,artefact,'source',c);await this.authorize(user,artefact,'edit',c);
   const op='revision-name:'+requestId,fingerprint=canonical({artefact,id,name,expectedVersion}),old=await this.read('operation',user,op,c);
   if(old){if(old.fingerprint!==fingerprint)throw new Fault(409,'Request identity already used');return old.result}
   const previous=await this.read('revision-name',artefact,id,c);
   if((previous?.nameVersion??0)!==expectedVersion)throw new Fault(409,'Revision name changed; refresh history before renaming.');
   const result={name,nameVersion:expectedVersion+1};await this.write('revision-name',artefact,id,result,c);await this.write('operation',user,op,{fingerprint,result},c);return result;
  });
 }
 async sharedExample(artefact){return this.read('shared-example','',artefact)}
 async publishSharedExample(artefact,snapshot){await this.write('shared-example','',artefact,snapshot)}
 async messages(user,artefact){return (await this.pool.query("SELECT data FROM documents WHERE kind='message' AND owner=$1 AND data->>'artefact'=$2 ORDER BY sequence",[user,artefact])).rows.map(r=>r.data)}
 async message(user,artefact,value,c=this.pool){const msg={id:value.id??randomUUID(),artefact,...value};await c.query("INSERT INTO documents(kind,owner,key,data) VALUES('message',$1,$2,$3) ON CONFLICT DO NOTHING",[user,msg.id,JSON.stringify(msg)]);return msg}
 async turns(user,artefact,thread){return (await this.pool.query("SELECT data FROM (SELECT data,sequence FROM documents WHERE kind='turn' AND owner=$1 AND data->>'artefact'=$2 AND ($3::text IS NULL OR COALESCE(data->>'chatId','original')=$3) ORDER BY sequence DESC LIMIT 10) t ORDER BY sequence",[user,artefact,thread??null])).rows.map(r=>r.data)}
 async getTurn(id){return (await this.pool.query("SELECT data FROM documents WHERE kind='turn' AND key=$1",[id])).rows[0]?.data??null}
 async turn(user,artefact,prompt,requestId,{expectedBase,kind='authoring',modelSelection,resumeOf,inputHash,chatId,automaticContinuation=false}={}){
  if(typeof requestId!=='string'||requestId.length<8||requestId.length>100)throw new Fault(400,'Request identity required');
  return this.transaction(async c=>{
   await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[this.schema+':user:'+user]);await this.authorize(user,artefact,'edit',c);
   const old=(await c.query("SELECT data FROM documents WHERE kind='turn' AND owner=$1 AND data->>'requestId'=$2",[user,requestId])).rows[0]?.data;
   if(old){if((!resumeOf&&(old.chatId??'original')!==(chatId??'original'))||old.artefact!==artefact||old.prompt!==prompt||(old.kind??'authoring')!==kind||(old.resumeOf??null)!==(resumeOf??null)||(old.inputHash??null)!==(inputHash??null))throw new Fault(409,'Request identity already used for different input');return {turn:old,duplicate:true}}
   if(modelSelection&&((await this.read('authoring-model',user,artefact,c))?.version??0)!==modelSelection.version)throw new Fault(409,'Build model changed; send again');
   await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[this.schema+':native-edit:'+artefact]);
   if((await c.query("SELECT 1 FROM documents WHERE kind='turn' AND data->>'artefact'=$1 AND data->>'status' IN ('running','queued') AND ($2::boolean OR data->>'kind'='manual') LIMIT 1",[artefact,kind==='manual'])).rowCount)throw new Fault(409,'Wait for the current edit to finish');
   const base=await this.read('head','',artefact,c);
   if(expectedBase!==undefined&&base!==expectedBase)throw new Fault(409,'Draft changed; refresh history before activating.');
   const activeTurns=(await c.query("SELECT data FROM documents WHERE kind='turn' AND owner=$1 AND data->>'status' IN ('running','queued')",[user])).rows.map(r=>r.data);
   if(activeTurns.length>=2||activeTurns.some(t=>t.artefact===artefact))throw new Fault(429,'An agent turn is already active for this Spark or your turn limit is reached');
   const parent=resumeOf?await this.read('turn',user,resumeOf,c):null,checkpoint=resumeOf?resumeCheckpoint(parent,{user,artefact,base,dataVersion:(await this.artefact(artefact,c))?.dataVersion??0}):null;
   const thread=parent?.chatId??chatId;
   if(thread&&thread!=='original'&&!(await this.read('operation',user,'draft-chats:'+artefact,c))?.some(t=>t.id===thread&&!t.deletedAt))throw new Fault(404,'Chat unavailable');
    const turn={...(thread?{chatId:thread}:{}),...(checkpoint?{checkpoint,resumeOf}:{}),...(automaticContinuation?{automaticContinuation:true,activityStarted:parent?.activityStarted??parent?.started}:{}),id:randomUUID(),user,artefact,prompt,requestId,kind,...(inputHash?{inputHash}:{}),...(modelSelection?{model:modelSelection.model,modelPreferenceVersion:modelSelection.version}:{}),base,worker:this.worker,status:'running',events:[],started:Date.now()};
   if(parent){parent.resumedBy=turn.id;await this.write('turn',user,parent.id,parent,c)}await this.write('turn',user,turn.id,turn,c);kind!=='manual'&&!automaticContinuation&&await this.message(user,editBucket(artefact,thread),{role:'user',text:prompt,turnId:turn.id,revision:turn.base},c);return {turn,duplicate:false};
  });
 }
 async updateProgress(turn,progress){await this.pool.query("UPDATE documents SET data=jsonb_set(data,'{progress}',$1::jsonb) WHERE kind='turn' AND owner=$2 AND key=$3",[JSON.stringify(progress),turn.user,turn.id])}
 async appendEvent(turn,event){await this.pool.query("UPDATE documents SET data=jsonb_set(data,'{events}',(COALESCE(data->'events','[]')||$1::jsonb)) WHERE kind='turn' AND owner=$2 AND key=$3",[JSON.stringify([event]),turn.user,turn.id])}
 async saveBuildCheckpoint(turn,checkpoint){await this.pool.query("UPDATE documents SET data=jsonb_set(data,'{checkpoint}',$1::jsonb) WHERE kind='turn' AND owner=$2 AND key=$3 AND data->>'status' IN ('running','queued')",[JSON.stringify(checkpoint),turn.user,turn.id])}
 async finishTurn(turn,status,error){return this.transaction(async c=>{const row=(await c.query("SELECT data FROM documents WHERE kind='turn' AND owner=$1 AND key=$2 FOR UPDATE",[turn.user,turn.id])).rows[0];if(!row)return null;const current=row.data;if(active(current)){if(status==='succeeded'&&turn.outcome==='answer')await this.authorize(turn.user,turn.artefact,'view',c);if(status==='succeeded'&&turn.dataSelection)await this.applyDataSelection(turn.user,turn.artefact,turn.dataSelection,c);current.status=status;if(status==='paused'){current.checkpoint=turn.checkpoint;current.resumable=true}if(turn.outcome)current.outcome=turn.outcome;if(turn.failure)current.failure=turn.failure;if(error)current.error=error;current.durationMs=Date.now()-current.started;await this.write('turn',turn.user,turn.id,current,c)}return current})}
 async cancel(user,id){return this.transaction(async c=>{const row=(await c.query("SELECT data FROM documents WHERE kind='turn' AND owner=$1 AND key=$2 FOR UPDATE",[user,id])).rows[0];if(!row)throw new Fault(404,'Turn unavailable');const t=row.data;if(active(t)){t.status='cancelled';await this.write('turn',user,id,t,c)}return t})}
 async scenarios(user,artefact){return (await this.pool.query("SELECT data FROM documents WHERE kind='save' AND owner=$1 AND data->>'artefact'=$2 ORDER BY sequence LIMIT 1001",[user,artefact])).rows.map(r=>r.data)}
 async scenario(user,artefact,name){return this.read('save',user,JSON.stringify([artefact,name]))}
 async saves(user,artefact){return (await this.pool.query("SELECT data FROM documents WHERE kind='save' AND owner=$1 AND data->>'artefact'=$2 ORDER BY sequence",[user,artefact])).rows.map(r=>r.data)}
 async save(user,artefact,input){
  const {requestId,name,value,expectedVersion=0,scope='personal'}=input;
  if(scope!=='personal')throw new Fault(403,'Shared writes are not enabled for these spike Sparks');
  if(typeof requestId!=='string'||requestId.length<8||requestId.length>100||typeof name!=='string'||!name.length||name.length>80||!Number.isSafeInteger(expectedVersion)||expectedVersion<0||!value||typeof value!=='object'||Array.isArray(value)||Object.values(value).some(v=>typeof v!=='number'||!Number.isFinite(v)))throw new Fault(400,'Invalid typed scenario save');
  return this.transaction(async c=>{
   await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[this.schema+':user:'+user]);await this.authorize(user,artefact,'view',c);
   const op='save:'+requestId,fingerprint=canonical({artefact,name,value,expectedVersion,scope}),old=await this.read('operation',user,op,c);
   if(old){if(canonical(JSON.parse(old.fingerprint))!==fingerprint)throw new Fault(409,'Request identity already used');return old.result}
   const key=JSON.stringify([artefact,name]),previous=await this.read('save',user,key,c);if((previous?.version??0)!==expectedVersion)throw new Fault(409,'Saved scenario changed');
   const result={name,value,version:expectedVersion+1,scope,user,artefact};await this.write('save',user,key,result,c);await this.write('operation',user,op,{fingerprint,result},c);return result;
  });
 }
 async importFile(state){
  const metadata=[];for(const r of Object.values(state.revisions??{}))metadata.push(await this.stageRevision(r));
  await this.transaction(async c=>{
   await c.query("SELECT pg_advisory_xact_lock(hashtext('builder-import:'||current_schema()))");const count=(await c.query("SELECT count(*)::int n FROM documents WHERE kind IN ('revision','message','turn','save','record','record-shared','record-schema','collaboration','data-snapshot','analysis-job','analysis-result','analysis-checkpoint','analysis-taxonomy','publication','release','publication-access','viewer-turn','analysis-provenance','authoring-model') OR (kind='artefact' AND data->>'owner' IS NOT NULL)")).rows[0].n;if(count)throw Error('Import requires an empty store');
   for(const [id,p]of Object.entries(state.principals??{}))await this.write('principal','',id,p,c);
   for(const [user,grants]of Object.entries(state.grants??{}))for(const [id,g]of Object.entries(grants))await this.write('grant',user,id,g,c);
   for(const a of Object.values(state.experiments??{}))await this.write('artefact','',a.id,a,c);
   for(const [id,config]of Object.entries(state.collaborations??{}))await this.write('collaboration','',id,config,c);
   for(const [id,clock]of Object.entries(state.recordClocks??{}))await this.write('record-clock','',id,clock,c);
   for(const r of Object.values(state.sharedRecords??{}))await this.write('record-shared',r.artefact,JSON.stringify([r.artefact,r.type,r.id]),r,c);
   for(const [key,snapshot]of Object.entries(state.dataSnapshots??{})){const [user,id,ref]=JSON.parse(key);await this.write('data-snapshot',user,id+':'+ref,snapshot,c)}
   for(const r of metadata)await this.write('revision',r.artefact,r.id,r,c);
   for(const [a,id]of Object.entries(state.heads??{})){if(id&&!metadata.some(r=>r.id===id&&r.artefact===a))throw Error('Import has an invalid head');await this.write('head','',a,id,c)}
   for(const [key,messages]of Object.entries(state.chat??{})){const split=key.indexOf(':'),user=key.slice(0,split),artefact=key.slice(split+1);for(const msg of messages)await this.message(user,artefact,msg,c)}
   for(const t of Object.values(state.turns??{})){const turn=active(t)?{...t,status:'interrupted',error:'Imported unfinished work; resume explicitly.'}:t;await this.write('turn',turn.user,turn.id,turn,c)}
   for(const [key,value]of Object.entries(state.revisionNames??{})){const [artefact,id]=JSON.parse(key);if(!metadata.some(r=>r.id===id&&r.artefact===artefact))throw Error('Import has an invalid revision name');await this.write('revision-name',artefact,id,value,c)}
   for(const p of Object.values(state.analysisProvenance??{}))await this.write('analysis-provenance',p.user,JSON.stringify([p.artefact,p.id]),p,c);
   for(const t of Object.values(state.analysisTaxonomies??{}))await this.write('analysis-taxonomy',t.user,JSON.stringify([t.artefact,t.id??t.taxonomy.id,t.version??t.taxonomy.version]),t,c);
   for(const j of Object.values(state.analysisJobs??{}))await this.write('analysis-job',j.user,JSON.stringify([j.artefact,j.id]),['running','queued'].includes(j.status)?{...j,status:'interrupted'}:j,c);
   for(const [key,r]of Object.entries(state.publications??{}))await this.write('publication','',key.slice(1),r,c);
   for(const r of Object.values(state.releases??{}))await this.write('release',r.artefact,r.id,r,c);
   for(const [key,r]of Object.entries(state.publicationAccess??{}))await this.write('publication-access','',key.slice(1),r,c);
   for(const [key,r]of Object.entries(state.authoringModels??{})){const i=key.indexOf(':');await this.write('authoring-model',key.slice(0,i),key.slice(i+1),r,c)}
   for(const r of Object.values(state.viewerTurns??{}))await this.write('viewer-turn',r.user,r.id,r,c);
   for(const r of Object.values(state.analysisCheckpoints??{}))await this.write('analysis-checkpoint',r.user,JSON.stringify([r.artefact,r.id]),r,c);
   for(const r of Object.values(state.analysisResults??{}))await this.write('analysis-result',r.scope==='shared'?r.artefact:r.user,JSON.stringify([r.artefact,r.id]),r,c);
   for(const [key,def]of Object.entries(state.recordSchemas??{})){const [artefact,type,version]=JSON.parse(key);await this.write('record-schema',artefact,type+':'+version,def,c)}
   for(const r of Object.values(state.records??{})){const {user,...data}=r;await this.write('record',user,JSON.stringify([r.artefact,r.type,r.id]),data,c)}
   for(const value of Object.values(state.saves??{}))await this.write('save',value.user,JSON.stringify([value.artefact,value.name]),value,c);
   for(const [key,value]of Object.entries(state.operations??{})){const split=key.indexOf(':'),user=key.slice(0,split),op=key.slice(split+1);if(op.startsWith('save:')||op.startsWith('revision-name:')||op.startsWith('record:')||op.startsWith('collaboration:')||op.startsWith('record-copy:')||op.startsWith('experiment-manage:')||op.startsWith('analysis:')||op.startsWith('analysis-save:'))await this.write('operation',user,op,value,c)}
   for(const [key,value]of Object.entries(state.operations??{}))if(key.startsWith('[')){const [user,kind,id]=JSON.parse(key);if(kind==='experiment')await this.write('operation',user,'experiment:'+id,value,c)}
   await this.write('import','',hash(JSON.stringify(state)),{completed:new Date().toISOString(),revisions:metadata.length},c);
  });return {revisions:metadata.length};
 }
 async close(){clearInterval(this.timer);try{await this.pool.query("UPDATE documents SET data=data||jsonb_build_object('status','interrupted','error','Server stopped; resume explicitly.') WHERE kind='turn' AND data->>'worker'=$1 AND data->>'status' IN ('running','queued')",[this.worker]);await this.pool.query("DELETE FROM documents WHERE kind='worker' AND key=$1",[this.worker])}finally{await this.pool.end()}}
}
