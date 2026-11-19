import {labelReferences} from './label-references.mjs';
import {validateValue,canonical} from '../worker/record-schemas.mjs';
export function validateLabels(rows,output,taxonomy){
 const ids=new Set(taxonomy.categories.map(c=>c.id)),byId=new Map(rows.map(r=>[r.id,r])),labels=output.labels;
 const invalid=why=>{throw Error('Labels failed validation: '+why+'; no classification was accepted')};
 if(labels.length!==rows.length||new Set(labels.map(l=>l.recordId)).size!==rows.length)invalid('the classifier must return each input record exactly once');
 for(const [i,l]of labels.entries()){const prefix='record '+(i+1)+': ',row=byId.get(l.recordId);if(!row)invalid(prefix+'unknown input record ID');if(l.categoryIds.some(id=>!ids.has(id))||new Set(l.categoryIds).size!==l.categoryIds.length)invalid(prefix+'unknown or duplicate category IDs');if(!taxonomy.multiLabel&&l.categoryIds.length>1)invalid(prefix+'multiple categories in a single-label taxonomy');if(l.categoryIds.length&&!l.evidence||l.evidence&&!(row.evidenceTexts??[row.text]).some(text=>text.includes(l.evidence)))invalid(prefix+'evidence must be an exact excerpt of that source record');if(l.status==='proposed'&&!l.categoryIds.length||l.status!=='proposed'&&l.categoryIds.length)invalid(prefix+'status and assigned categories disagree')}
}
async function* batches(factory,operation,limit){let batch=[],bytes=2;for await(const row of factory()){const size=Buffer.byteLength(canonical({id:row.id,text:row.text}))+128;if(batch.length&&(bytes+size+1>limit||operation==='label'&&batch.length>=25||batch.some(r=>r.id===row.id))){yield batch;batch=[];bytes=2}batch.push(row);bytes+=size+(batch.length>1?1:0)}if(batch.length)yield batch}
const stop=new Set('about after again also before between could from have into just more only other please related should some than that their them then there these they this through using were what when where which while with would project data major categories records'.split(' '));
export async function classify({operation,method,args,spool,extras,model,taxonomy,verify,progress,heuristic}){
 const limit=method==='llm'?(model.batchBytes?await model.batchBytes(args):90000):90000;
 const factory=async function*(){const recordLimit=limit-128;if(recordLimit<64)throw Error('The configured model input budget is too small for document metadata');if(spool)yield*spool.parts(recordLimit);for(const row of extras){let text=row.text,partIndex=0;while(text.length){let lo=0,hi=text.length;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(Buffer.byteLength(canonical({id:row.id,text:text.slice(0,mid)}))<=recordLimit)lo=mid;else hi=mid-1}if(lo<text.length&&/[\uD800-\uDBFF]/.test(text[lo-1]))lo--;if(!lo)throw Error('Model input budget cannot hold a document fragment');const fragment=text.slice(0,lo);yield {...row,text:fragment,evidenceTexts:[fragment],partIndex:partIndex++};text=text.slice(lo)}}};
 const partCounts=new Map();let totalBatches=0;await progress({stage:'preparing'});for await(const batch of batches(factory,operation,limit)){totalBatches++;for(const row of batch)partCounts.set(row.id,(partCounts.get(row.id)??0)+1)}
 if(!partCounts.size)throw Error('No documents to categorise');
 let expected=totalBatches+(operation==='discover'&&method==='llm'&&totalBatches>1?1:0);const decisions=new Map(),results=[],usage=[];let completed=0,analysed=0,firstModel=null;
 const counts=new Map(),focusWords=(args.instructions.toLowerCase().match(/[a-z]{5,}/g)??[]).filter(w=>!stop.has(w));let lexicalId=null,lexicalWords=new Set(),focused=false;
 const flushLexical=()=>{for(const word of lexicalWords)counts.set(word,(counts.get(word)??0)+(focused?3:1));lexicalWords=new Set();focused=false};
 let safeLabelRecords=25;
 for await(const original of batches(factory,operation,limit)){const pending=[original];while(pending.length){const part=pending.shift();
  if(operation==='label'&&part.length>safeLabelRecords){const smaller=[];for(let i=0;i<part.length;i+=safeLabelRecords)smaller.push(part.slice(i,i+safeLabelRecords));expected+=smaller.length-1;pending.unshift(...smaller);continue}
  if(args.signal.aborted)throw Error('Analysis cancelled');await progress({stage:'analysing',totalDocuments:partCounts.size,completedBatches:completed,totalBatches:expected,analysedDocuments:analysed});await verify(part);
  let result;if(method==='heuristic'){
   if(operation==='discover'){for(const r of part){if(lexicalId!==null&&lexicalId!==r.id)flushLexical();lexicalId=r.id;for(const word of r.text.toLowerCase().match(/[a-z]{5,}/g)??[])if(!stop.has(word))lexicalWords.add(word);focused||=focusWords.some(f=>r.text.toLowerCase().includes(f.slice(0,6)))}result={output:{categories:[]},model:null,usage:null}}
   else result={output:heuristic('label',part,taxonomy,args.instructions),model:null,usage:null};
  }else{
   const records=part.map(r=>({id:r.id,text:r.text,...(partCounts.get(r.id)>1?{documentPart:r.partIndex+1,totalDocumentParts:partCounts.get(r.id)}:{})}));
   let split=false;
   for(let repair=0;repair<2;repair++){
    if(repair){if(args.signal.aborted)throw Error('Analysis cancelled');await verify(part)}
    const refs=operation==='label'?labelReferences(records,args.outputSchema,usage.length+1):null;
    const inputRecords=refs?.records??records;
    const instructions='Each record ID identifies one SOURCE DOCUMENT. Indexed chunks have been joined in order. If documentPart is present this is a bounded part of an oversized document: make a supported provisional decision for that part; the backend will consolidate all parts into one document decision and abstain on disagreement. '+args.instructions+(refs?' The record id fields supplied in THIS batch are the only valid output recordId values. Return each exactly once, even when unmatched. Never use document IDs, thread IDs, message IDs or IDs quoted inside the source text. Keep evidence and reasons concise.':'')+(repair?' The previous response failed validation. Recheck every supplied batch reference, include all records exactly once, and copy evidence verbatim.':'');
    try{result=await model({...args,input:Array.isArray(args.input)?inputRecords:{...args.input,records:inputRecords},outputSchema:refs?.outputSchema??args.outputSchema,instructions})}
    catch(e){if(operation!=='label'||e.code!=='MODEL_OUTPUT_LIMIT'||part.length<2)throw e;usage.push({...e.usage,status:'output-limit',inputRecords:part.length});safeLabelRecords=Math.ceil(part.length/2);pending.unshift(part);split=true;break}
    if(refs){try{validateValue(refs.outputSchema,result.output);result={...result,output:refs.restore(result.output)};validateLabels(part,result.output,taxonomy)}catch(e){usage.push({...result.usage,status:'validation-failed',inputRecords:part.length});if(repair===0)continue;throw Error('Label batch failed validation after one repair: '+e.message+'; no classification was accepted')}}
    usage.push(result.usage);break;
   }
   if(split)continue;
  }
  firstModel??=result.model;try{validateValue(args.outputSchema,result.output)}catch{throw Error('Analysis output failed schema validation; no result was saved')}
  if(operation==='label'){validateLabels(part,result.output,taxonomy);for(const l of result.output.labels){const list=decisions.get(l.recordId)??[];list.push({...l,part:list.length+1});decisions.set(l.recordId,list);if(list.length===partCounts.get(l.recordId))analysed++}}
  else{results.push(result);for(const r of part)if(r.partIndex+1===partCounts.get(r.id))analysed++}
  completed++;await progress({stage:'analysing',totalDocuments:partCounts.size,completedBatches:completed,totalBatches:expected,analysedDocuments:analysed});
 }}
 if(operation==='label'){
  const labels=[],documentParts=[];
  for(const [id,parts]of decisions){let label=parts[0];if(parts.length>1){documentParts.push({recordId:id,decisions:parts});if(method==='heuristic'){const ids=[...new Set(parts.flatMap(p=>p.categoryIds))];label={...label,categoryIds:taxonomy.multiLabel?ids:ids.length===1?ids:[],status:ids.length?(taxonomy.multiLabel||ids.length===1?'proposed':'needs-review'):'unmatched',evidence:parts.find(p=>p.evidence)?.evidence??''}}
   else if(parts.some(p=>canonical({status:p.status,ids:[...p.categoryIds].sort()})!==canonical({status:label.status,ids:[...label.categoryIds].sort()})))label={recordId:id,categoryIds:[],status:'needs-review',evidence:parts.find(p=>p.evidence)?.evidence??'',reason:'Parts of this document suggest different or uncertain categories. Review the whole document.'};
  }const {part,...visible}=label;labels.push(visible)}
  if(labels.length!==partCounts.size)throw Error('Document coverage validation failed');return {output:{labels},documentParts,model:method==='llm'?firstModel:null,usage:usage.length===1?usage[0]:null,batchUsage:method==='llm'?usage:[],documentCount:partCounts.size};
 }
 if(method==='heuristic'){flushLexical();return {output:{categories:[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,8).map(([word])=>({id:word,name:word[0].toUpperCase()+word.slice(1),definition:'Proposed lexical topic containing “'+word+'”; review its suitability for the requested focus.',keywords:[word]}))},model:null,usage:null,documentCount:partCounts.size}}
 if(results.length===1)return {...results[0],batchUsage:usage,documentCount:partCounts.size};
 await progress({stage:'merging',completedBatches:completed,totalBatches:expected,analysedDocuments:partCounts.size});await verify();const merged=await model({...args,instructions:args.instructions+' Merge these category proposals into at most 20 reusable categories. Do not treat proposal counts as source facts.',input:{batchProposals:results.map(r=>r.output),...(!Array.isArray(args.input)&&args.input.sourceQuery?{sourceQuery:args.input.sourceQuery}:{})}});validateValue(args.outputSchema,merged.output);usage.push(merged.usage);await progress({stage:'merging',completedBatches:completed+1,totalBatches:expected,analysedDocuments:partCounts.size});return {...merged,batchUsage:usage,documentCount:partCounts.size};
}
