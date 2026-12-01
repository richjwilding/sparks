import {createHash} from 'node:crypto';
import {Fault} from './data.mjs';

const identifier={type:'string',pattern:'^[a-z][a-z0-9_]{0,59}$'};
const field=(properties)=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
export function requestsChart(question){
 return /\b(?:add|build|create|draw|make|plot|show)\b[^.!?\n]{0,60}\b(?:chart|graph|plot)\b|^\s*(?:chart|graph|plot)\s+\S/i.test(question);
}
export async function needsPython(question,history,classify,signal){
 // Common arithmetic requests can take the worker path without another model call.
 if(/\b(?:calculate|compute|sum of|average of|weighted average|median of|standard deviation|compound annual growth|CAGR|percentage change|percentage point difference)\b/i.test(question))return true;
 const result=await classify({
  instructions:'Classify the requested operation. Return direct only for conversation, explaining an existing fact or formula, looking up a reported value, or comparing already reported values without arithmetic. Return calculate for any new numeric quantity, counts, totals, differences, changes, ratios, conversions, statistical analysis or aggregation, even where arithmetic seems easy. Resolve follow-ups using the conversation. Choose calculate if arithmetic might be needed. Classify intent only.',
  input:{question,history},outputSchema:field({route:{enum:['direct','calculate']}}),signal,maxOutputTokens:256,
 });
 return result.output?.route!=='direct';
}
export function chatAnswerSchema(names){
 return {anyOf:[
  field({answer:{type:'string',minLength:1}}),
  field({presentation:{enum:['bar','pie','table','meter']},intent:{type:'string',minLength:1,maxLength:300},name:identifier,
   datasets:{type:'array',items:{enum:names},uniqueItems:true,minItems:1,maxItems:3},
   columns:{type:'array',minItems:1,maxItems:30,items:field({key:{...identifier,not:{enum:['id','source','constructor','prototype']}},type:{enum:['text','number','boolean','date']}})},
   source:{type:'string',minLength:1,maxLength:16000}}),
 ]};
}
export async function runChatCalculation({python,gateway,user,artefact,plan,signal,manifest}){
 const inputs={},bindings=[],inputCounts=[];
 let bytes=0,count=0;
 for(const [index,name] of plan.datasets.entries()){
  const alias='table_'+(index+1),binding={dataset:'uploaded-file',name};
  const rows=[];let offset=0;
  do{
   signal.throwIfAborted();
   const query={...binding,offset,limit:100},page=await gateway.query(user,artefact,query);
   const encoded=JSON.stringify(page.rows);
   bytes+=Buffer.byteLength(encoded);count+=page.rows.length;
   if(count>10000||bytes>8*1024*1024||page.totalRows>10000)throw new Fault(413,'The calculation exceeds the private analysis input limit.');
   manifest.samples.push({query,returned:page.rows.length,totalRows:page.totalRows,digest:createHash('sha256').update(encoded).digest('hex')});
   rows.push(...page.rows);
   if(page.nextOffset!=null&&page.nextOffset<=offset)throw new Fault(409,'Dataset paging did not advance.');
   offset=page.nextOffset;
  }while(offset!=null);
  inputCounts.push({dataset:name,rows:rows.length});
  inputs[alias]=rows;bindings.push({name:alias,query:binding});
 }
 const execution=await python.worker.run({source:plan.source,inputs,parameters:{}},{scope:user+':'+artefact,signal});
 const rows=python.validateRows(execution.rows,plan.columns);
 if(Buffer.byteLength(JSON.stringify(rows))>256*1024)throw new Fault(413,'Narrow the result to 256 KiB for inspection in chat.');
 return {presentation:plan.presentation,recipe:{name:plan.name,source:plan.source,intent:plan.intent,columns:plan.columns,inputs:bindings},rows,inputCounts,inputCount:count};
}
