import {Fault} from './data.mjs';
import {createHash} from 'node:crypto';
import {canonical} from '../worker/record-schemas.mjs';
const hash=v=>createHash('sha256').update(canonical(v)).digest('hex');
export function validateAnalysisFilter(value){
 const list=(v,max)=>Array.isArray(v)&&v.length<=max&&v.every(id=>typeof id==='string'&&id.length>0&&id.length<=200)&&new Set(v).size===v.length;
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['analysisId','scope','categoryIds','includeRecordIds','excludeRecordIds'].includes(k))||typeof value.analysisId!=='string'||!/^[a-f0-9-]{36}$/.test(value.analysisId)||value.scope!==undefined&&!['personal','shared'].includes(value.scope)||!list(value.categoryIds,20)||!value.categoryIds.length||value.includeRecordIds!==undefined&&!list(value.includeRecordIds,Number.MAX_SAFE_INTEGER)||value.excludeRecordIds!==undefined&&!list(value.excludeRecordIds,Number.MAX_SAFE_INTEGER))throw new Fault(400,'Invalid analysis filter');
 const excluded=new Set(value.excludeRecordIds??[]);if((value.includeRecordIds??[]).some(id=>excluded.has(id)))throw new Fault(400,'A record cannot be both included and excluded');return value;
}
export function resolveAnalysisFilter(filter,parent,query,selectionHash){
 if(parent.operation!=='label'||!parent.manifest.query||parent.manifest.inline&&parent.manifest.inline.kind!=='context'||parent.manifest.records.length||!Array.isArray(parent.output?.labels))throw new Fault(400,'Filter from a completed source-query label result');
 if(hash(parent.manifest.query)!==hash(query)||parent.manifest.selectionHash!==selectionHash)throw new Fault(409,'The source scope changed; rerun the relevance review');
 const categories=new Set(parent.taxonomy.categories.map(c=>c.id));if(filter.categoryIds.some(id=>!categories.has(id)))throw new Fault(400,'Unknown filter category');
 const rows=new Map(parent.manifest.rows.map(r=>[r.id,r])),selected=new Set(),labels=parent.output.labels;
 for(const label of labels)if(label.status==='proposed'&&label.categoryIds.some(id=>filter.categoryIds.includes(id)))selected.add(label.recordId);
 for(const id of [...(filter.includeRecordIds??[]),...(filter.excludeRecordIds??[])])if(!rows.has(id))throw new Fault(400,'Review overrides must belong to the reviewed collection');
 for(const id of filter.includeRecordIds??[])selected.add(id);for(const id of filter.excludeRecordIds??[])selected.delete(id);
 if(!selected.size)throw new Fault(400,'No correspondence is included; review the relevance results first');
 return {rows:new Map([...rows].filter(([id])=>selected.has(id))),provenance:{...filter,outputHash:hash(parent.output),candidateRecords:labels.length,selectedRecords:selected.size,excludedRecords:labels.length-selected.size,needsReview:labels.filter(l=>l.status==='needs-review').length,taxonomy:{id:parent.taxonomy.id,version:parent.taxonomy.version}}};
}
