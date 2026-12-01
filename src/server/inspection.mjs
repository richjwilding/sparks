import {createHmac,randomBytes} from 'node:crypto';
import {Fault} from './data.mjs';
import {recordContext} from './collaboration.mjs';
import {savedRecord} from './records.mjs';
const secret=randomBytes(32);
const fingerprint=x=>createHmac('sha256',secret).update(JSON.stringify(x)).digest('base64url');
function page(rows,input,context){
 const limit=25;let offset=0;
 if(input.cursor){const [n,mac]=input.cursor.split('.');offset=Number(n);if(!Number.isSafeInteger(offset)||offset<0||mac!==fingerprint([context,offset]))throw new Fault(400,'Invalid or stale inspection cursor');}
 const items=rows.slice(offset,offset+limit),next=offset+items.length;
 return {items,total:rows.length,nextCursor:next<rows.length?`${next}.${fingerprint([context,next])}`:null};
}
export function connectedEvidenceInspection(records,input,context){
 const search=String(input.search??'').toLowerCase();
 if(search.length>200||!['asc','desc',undefined].includes(input.order))throw new Fault(400,'Invalid inspection filter or order');
 const items=records.map((value,i)=>({id:String(value.id??i+1),value,version:1,scope:'personal'}));
 const matching=items.filter(item=>JSON.stringify(item).toLowerCase().includes(search)).sort((a,b)=>a.id.localeCompare(b.id)*(input.order==='desc'?-1:1));
 const stats={recordCount:items.length,dataBytes:Buffer.byteLength(JSON.stringify(records))};
 return {types:[{type:'connected',name:'Connected records in this reply',scope:'personal',schemaVersion:1,...stats}],stats:{tableCount:1,...stats},...page(matching,input,[...context,search,input.order,fingerprint(records)])};
}
export async function adminInspection(store,admin,user,input={}){
 await admin.require(user);
 if(!input.artefact){
  const search=(input.search??'').trim().toLowerCase(),status=input.status??'all',kind=input.kind??'all',sort=input.sort??'newest',owner=input.owner??'';
  if(search.length>200||!['all','draft','published','trash','example'].includes(status)||!['all','web','dashboard','presentation','workbook'].includes(kind)||!['newest','oldest','name'].includes(sort)||owner.length>200)throw new Fault(400,'Invalid Spark catalogue filter');
  const principals=(await store.principalList()).filter(p=>admin.isMember(p)),people=new Map(principals.map(p=>[p.id,p]));
  const scoped=(await store.artefactList()).filter(a=>!a.owner||people.has(a.owner)),items=[];
  for(const a of scoped){const publication=await store.recordRead('publication','',a.id),person=people.get(a.owner);items.push({id:a.id,title:a.title,owner:a.owner??null,ownerLabel:person?.label??null,ownerEmail:person?.verifiedEmail??null,kind:a.kind??'web',deleted:!!a.deletedAt,head:await store.head(a.id),published:!!publication?.releaseId,created:a.created??null,updated:a.updatedAt??a.updated??a.created??null,status:a.deletedAt?'trash':!a.owner?'example':publication?.releaseId?'published':'draft',legacy:a.id==='knowledge'&&!a.owner})}
  const stats={sparks:items.filter(a=>a.owner).length,published:items.filter(a=>a.status==='published').length,trash:items.filter(a=>a.status==='trash').length,examples:items.filter(a=>a.status==='example').length};
  const rows=items.filter(a=>(status==='all'||a.status===status)&&(kind==='all'||a.kind===kind)&&(!owner||a.owner===owner)&&`${a.title} ${a.id} ${a.ownerLabel??''} ${a.ownerEmail??''} ${a.owner??''}`.toLowerCase().includes(search)).sort((a,b)=>sort==='name'?a.title.localeCompare(b.title)||a.id.localeCompare(b.id):(sort==='oldest'?1:-1)*(a.created??'').localeCompare(b.created??'')||a.id.localeCompare(b.id));
  await admin.require(user);await admin.recordAudit(user,'catalogue','inspect-artefacts');return {...page(rows,input,[user,search,status,kind,sort,owner,fingerprint(rows)]),stats};
 }
 const a=await store.artefact(input.artefact);if(!a)throw new Fault(404,'Spark unavailable');
 if(a.owner){const owner=(await store.principalList()).find(p=>p.id===a.owner);if(!owner||!admin.isMember(owner))throw new Fault(403,'Spark outside administrative scope');}
 const index=(await store.revisionIndex(a.id)).sort((a,b)=>b.created.localeCompare(a.created)||a.id.localeCompare(b.id)),head=await store.head(a.id);
 const publication=await store.recordRead('publication','',a.id);
 let result;
 if(input.revision){const r=index.some(r=>r.id===input.revision)?await store.revision(input.revision):null;if(!r||r.artefact!==a.id)throw new Fault(404,'Revision unavailable');result={id:r.id,base:r.base,created:r.created,source:r.source,recordSchemas:r.recordSchemas??{},kind:r.kind??'web',files:r.project?.files.map(f=>({id:f.id,name:f.name,kind:f.kind,version:f.version})),current:r.id===head,published:!!publication?.releaseId&&publication.revision===r.id};}
 else result={head,...page(index.map(r=>({id:r.id,base:r.base,created:r.created,name:r.name??'',current:r.id===head,published:!!publication?.releaseId&&publication.revision===r.id})),input,[user,a.id,head,fingerprint(index)])};
 await admin.require(user);await admin.recordAudit(user,a.id,input.revision?'inspect-source':'inspect-history');return result;
}
export async function databaseInspection(store,user,input={},files){
 const id=input.artefact;await store.authorize(user,id,'view');
 const artefact=await store.artefact(id);
 const uploaded=files?await files.catalogue(user,id,artefact?.releaseId?artefact.uploadedDatasets:undefined):[];
 const revision=await store.head(id);if(!revision&&!uploaded.length)return {revision:null,types:[],stats:{tableCount:0,recordCount:0,dataBytes:0},notice:'No saved schema yet. Current managed records only; historical database snapshots are not available here.'};
 const defs=revision?await store.recordDefinitions(id,revision):{},types=[];
 for(const type of Object.keys(defs)){const x=await recordContext(store,user,id,revision,type);const stats=await store.recordStats(x.kind,x.owner,id,type);types.push({type,...stats,schema:x.def.schema,schemaVersion:x.def.version,scope:x.policy.scope,policyVersion:x.policy.version});}
 types.push(...uploaded.map(dataset=>({...dataset,scope:dataset.scope==='personal'?'personal':'shared',policyVersion:dataset.version})));
 const stats=types.reduce((total,t)=>({tableCount:total.tableCount+1,recordCount:total.recordCount+t.recordCount,dataBytes:total.dataBytes+t.dataBytes}),{tableCount:0,recordCount:0,dataBytes:0});
 const result={revision,types,stats,notice:'Stored Spark datasets and managed records under your current permissions.'};
 if(input.type?.startsWith('@file:')){
  const dataset=uploaded.find(dataset=>dataset.type===input.type);
  if(!dataset)throw new Fault(404,'Dataset unavailable.');
  const query=input.search??'';
  if(query.length>200||!['asc','desc',undefined].includes(input.order))throw new Fault(400,'Invalid inspection filter or order');
  let offset=0,rows=[];
  do{
   const result=await files.query(user,id,{dataset:'uploaded-file',name:dataset.name,offset,limit:100},
    artefact?.releaseId?artefact.uploadedDatasets:undefined);
   rows.push(...result.rows.map(row=>({id:row.id,value:row,version:dataset.version,schemaVersion:dataset.schemaVersion,scope:dataset.scope})));
   offset=result.nextOffset;
   if(rows.length>10000)throw new Fault(413,'Dataset inspection exceeds the supported row window.');
  }while(offset!==null);
  rows=rows.filter(row=>JSON.stringify(row).toLowerCase().includes(query.toLowerCase()))
   .sort((a,b)=>a.id.localeCompare(b.id)*(input.order==='desc'?-1:1));
  Object.assign(result,page(rows,input,[user,id,dataset.id,dataset.version,query,input.order??'asc',fingerprint(rows)]));
 }else if(input.type){
  const x=await recordContext(store,user,id,revision,input.type),query=input.search??'';
  if(query.length>200||!['asc','desc',undefined].includes(input.order))throw new Fault(400,'Invalid inspection filter or order');
  let rows=(await store.recordList(x.kind,x.owner,id,input.type)).map(r=>savedRecord(r,x.def));
  rows=rows.filter(r=>JSON.stringify(r).toLowerCase().includes(query.toLowerCase())).sort((a,b)=>a.id.localeCompare(b.id)*(input.order==='desc'?-1:1));
  if(rows.length>1000)throw new Fault(413,'Managed record limit exceeded');
  Object.assign(result,page(rows,input,[user,id,revision,input.type,x.policy,query,input.order??'asc',fingerprint(rows)]));
  await recordContext(store,user,id,revision,input.type,{policyVersion:x.policy.version});
 }
 for(const t of types.filter(type=>!type.type.startsWith('@file:')))await recordContext(store,user,id,revision,t.type,{policyVersion:t.policyVersion});
 await store.authorize(user,id,'view');if(await store.head(id)!==revision)throw new Fault(409,'Schema changed; reload inspection');return result;
}
