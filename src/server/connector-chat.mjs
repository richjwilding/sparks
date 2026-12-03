import {createHash} from 'node:crypto';
import {canonical} from '../worker/record-schemas.mjs';
import {Fault} from './data.mjs';
const digest=rows=>createHash('sha256').update(canonical(rows)).digest('hex');
const maxQueries=4;

// Only trusted registrations or published, owner-loaded queries choose source tools.
// The answering model never receives arbitrary source-dispatch authority.
export async function connectorChatEvidence(registry,user,artefact,text,signal){
 if(!artefact.mcpSources?.length)return {rows:[],native:[],provenance:[],moreAvailable:false};
 if(!registry)throw new Fault(503,'Connected chat sources are unavailable');
 const loaded=artefact.releaseId?artefact.connectorQueryPlans??[]:await registry.data.plans(artefact);
 const queries=[];
 for(const id of artefact.mcpSources){
  const provider=registry.providers.get(id);
  if(!provider)throw new Fault(503,'An enabled chat source is not installed');
  await registry.access(user,id);
  if(provider.chatQuery){
   if(typeof provider.chatQuery!=='function')throw new Fault(503,'Invalid installed chat query configuration');
   const plan=await provider.chatQuery({text,limit:20,signal});
   if(!plan||typeof plan!=='object'||Array.isArray(plan)||Object.keys(plan).some(key=>!['tool','arguments'].includes(key)))
    throw new Fault(503,'The installed chat query must return a read tool and arguments');
   queries.push({dataset:provider.transport==='typed-http'?'typed':'mcp',connector:id,...plan});
  }else{
   const published=loaded.filter(query=>query.connector===id);
   if(!published.length)throw new Fault(409,'Load this connector’s dashboard data and republish, or ask its operator to configure chatQuery.');
   queries.push(...published);
  }
 }
 const selected=[...new Map(queries.map(query=>[canonical(query),query])).values()];
 const rows=[],native=[],provenance=[];
 for(const query of selected.slice(0,maxQueries)){
  if(signal?.aborted)throw new Fault(409,'Private chat was cancelled');
  registry.validateQuery(artefact,query);
  const grant=await registry.access(user,query.connector,query.tool);
  const result=await registry.query(user,artefact,query,{signal,fresh:true});
  rows.push(...result.rows.map(row=>({...row,id:query.connector+':'+query.tool+':'+row.id})));
  native.push({query:structuredClone(query),schemaHash:grant.tool.schemaHash,rowsHash:digest(result.rows)});
  provenance.push(result.provenance);
 }
 return {rows,native,provenance,moreAvailable:selected.length>maxQueries};
}

// Re-reading through the effective data policy under the current reader and matching every returned
// block is a conservative proof for a private chat answer. Changed payloads are
// hidden, not filtered from an already-derived answer. This does not enable snapshots.
export async function verifyConnectorChat(registry,user,artefact,native,signal){
 if(!Array.isArray(native)||native.length>maxQueries||!registry&&native.length)
  throw new Fault(403,'The source evidence for this reply cannot be verified');
 for(const entry of native){
  registry.validateQuery(artefact,entry.query);
  const grant=await registry.access(user,entry.query.connector,entry.query.tool);
  if(grant.tool.schemaHash!==entry.schemaHash)throw new Fault(409,'The source schema for this reply changed');
  const current=await registry.query(user,artefact,entry.query,{signal,fresh:true});
  if(digest(current.rows)!==entry.rowsHash)throw new Fault(403,'The source evidence for this reply changed; ask again');
 }
}
