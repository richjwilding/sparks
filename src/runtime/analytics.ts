import {toast} from './ui/sonner';
type Transport=(operation:string,payload:unknown)=>Promise<any>;
export type AnalysisTaxonomy={id:string;version:number;multiLabel:boolean;categories:readonly {id:string;name:string;definition:string;keywords:readonly string[]}[]};
export type AnalysisFilter={analysisId:string;scope?:'personal'|'shared';categoryIds:string[];includeRecordIds?:string[];excludeRecordIds?:string[]};
export type AnalysisInputs={query:Record<string,unknown>;filter:AnalysisFilter;inline?:never;records?:never}|{inline?:unknown;query?:Record<string,unknown>;records?:{type:string;id:string}[];filter?:never};
export type AnalysisRequest={instructions:string;inputVersion:string;requestId?:string;inputs:AnalysisInputs} & ({operation:'relevance';method:'decision';taxonomy?:never;outputSchema?:never}|{operation:'extract';method:'llm';outputSchema:Record<string,unknown>;taxonomy?:never;extraction?:{channelIds?:string[];dateFrom?:string;dateTo?:string};resumeFrom?:string}|{operation:'analyse';method:'llm';outputSchema?:Record<string,unknown>;taxonomy?:never}|{operation:'discover';method:'llm'|'heuristic';taxonomy?:never;outputSchema?:never}|{operation:'label';method:'llm'|'heuristic';taxonomy:AnalysisTaxonomy;outputSchema?:never});

type Notices={loading:(text:string,options?:any)=>unknown;success:(text:string,options?:any)=>unknown;error:(text:string,options?:any)=>unknown;dismiss:(id?:string)=>unknown};
export function analysisProgress(job:any,operation:string){
 const docs=job.unit==='document',noun=docs?'documents':'records',n=(v:number)=>v.toLocaleString();
 let title=job.stage==='retrieving'?`Collecting ${noun}…`:job.stage==='checking-access'?'Checking source access…':job.stage==='expanding'?'Checking document context…':job.stage==='preparing'?'Preparing analysis…':job.stage==='merging'?'Combining category suggestions…':operation==='discover'?'Finding categories…':operation==='label'?`Reviewing ${noun}…`:'Analysing data…';
 const pieces:string[]=[];const collected=docs?job.retrievedDocuments:job.retrievedRecords;
 if(typeof collected==='number')pieces.push(`${n(collected)} ${noun} collected`);
 if(typeof job.analysedDocuments==='number'&&typeof job.totalDocuments==='number')pieces.push(`${n(job.analysedDocuments)} of ${n(job.totalDocuments)} reviewed`);
 if(typeof job.decisionStats?.calls==='number')pieces.push(`${n(job.decisionStats.calls)} decision requests completed`);
 else if(typeof job.totalBatches==='number')pieces.push(`${n(job.completedBatches??0)} of ${n(job.totalBatches)} batches`);
 else if(typeof job.pagesFetched==='number')pieces.push(`${n(job.pagesFetched)} pages read`);
 return {title,description:pieces.join(' · ')};
}
export function analysisClient(call:Transport,notices:Notices=toast){
 const summaries=new Map<string,Map<string,{status:string;categoryIds:string[]}>>();
 const remember=(r:any)=>{if(r?.operation==='label'&&Array.isArray(r.output?.labels)){summaries.set(r.id,new Map(r.output.labels.map((l:any)=>[l.recordId,{status:l.status,categoryIds:l.categoryIds}])));if(summaries.size>20)summaries.delete(summaries.keys().next().value!)}return r};
 const getAnalysis=async(id:string)=>{const job=await call('analytics',{action:'get',id});if(job.result)remember(job.result);return job};
 const cancelAnalysis=(id:string)=>call('analytics',{action:'cancel',id});
 const readAnalysis=async(id:string,scope:'personal'|'shared'='personal')=>remember(await call('analytics',{action:'read',id,scope}));
 const startAnalysis=async(request:AnalysisRequest)=>{
  const f=request.inputs.filter;let inputs:Record<string,unknown>=request.inputs;
  if(f){if(!summaries.has(f.analysisId)){const parent=f.scope?await readAnalysis(f.analysisId,f.scope):(await getAnalysis(f.analysisId)).result;if(!parent)throw Error('Relevance review expired; reopen a saved review or rerun it');remember(parent)}const rows=summaries.get(f.analysisId);if(rows){const included=(id:string)=>{const l=rows.get(id);return !!l&&l.status==='proposed'&&l.categoryIds.some(c=>f.categoryIds.includes(c))};inputs={...inputs,filter:{...f,...(f.includeRecordIds?{includeRecordIds:f.includeRecordIds.filter(id=>!rows.has(id)||!included(id))}:{}),...(f.excludeRecordIds?{excludeRecordIds:f.excludeRecordIds.filter(id=>!rows.has(id)||included(id))}:{})}}}}
  return call('analytics',{action:'start',request:{...request,inputs,requestId:request.requestId??crypto.randomUUID()}});
 };
 const saveAnalysis=(id:string,options:{scope:'personal'|'shared';name:string;requestId?:string})=>call('analytics',{action:'save',id,...options,requestId:options.requestId??crypto.randomUUID()});
 const listAnalyses=()=>call('analytics',{action:'list'});
 const analyse=async(request:AnalysisRequest,options:{signal?:AbortSignal;onProgress?:(job:any)=>void;notify?:boolean}={})=>{
  if(options.signal?.aborted)throw new DOMException('Analysis cancelled','AbortError');let job:any=null,stopped=false;const notify=options.notify??!options.onProgress,id='analysis-'+crypto.randomUUID();
  const stop=()=>{stopped=true;if(job?.id)void cancelAnalysis(job.id).catch(()=>{})};options.signal?.addEventListener('abort',stop,{once:true});if(notify)notices.loading('Starting analysis…',{id,duration:Infinity,closeButton:false});
  try{job=await startAnalysis(request);if(stopped)stop();for(;;){if(stopped||options.signal?.aborted)throw new DOMException('Analysis cancelled','AbortError');options.onProgress?.(job);
   if(job.status==='completed'){if(notify)notices.success('Results ready',{id,description:`${job.result?.coverage?.records??''} ${job.result?.coverage?.unit==='document'?'documents':'records'} reviewed`,duration:2400,action:null,closeButton:true});return remember(job.result)}
   if(!['queued','running'].includes(job.status)){if(job.status==='cancelled')stopped=true;throw Object.assign(new Error(job.error??'Analysis '+job.status),{analysisId:job.id})}
   if(notify){const text=analysisProgress(job,request.operation);notices.loading(text.title,{id,description:text.description,duration:Infinity,closeButton:false,action:{label:'Stop',onClick:stop}})}
   await new Promise(resolve=>setTimeout(resolve,400));job=await getAnalysis(job.id);
  }}catch(e){if(notify){if(stopped||options.signal?.aborted)notices.dismiss(id);else notices.error('Analysis could not finish',{id,description:e instanceof Error?e.message:String(e),duration:6000,action:null,closeButton:true})}throw e}finally{options.signal?.removeEventListener('abort',stop)}
 };
 const reviewRelevance=(request:{query:Record<string,unknown>;description:string;exclusions?:string;candidateLimit?:number;pageSize?:number;minScore?:number;inputVersion:string;requestId?:string},options:Parameters<typeof analyse>[1]={})=>analyse({operation:'relevance',method:'decision',instructions:'Review correspondence against the described work and exclusions',inputVersion:request.inputVersion,requestId:request.requestId,inputs:{query:request.query,inline:{workDescription:request.description,exclusions:request.exclusions??'',pageSize:request.pageSize??request.candidateLimit??50,minScore:request.minScore??0.005}}},{notify:true,...options});
 const discoverCategories=(request:Omit<Extract<AnalysisRequest,{operation:'discover'}>,'operation'>,options:Parameters<typeof analyse>[1]={})=>analyse({...request,operation:'discover'},options);
 const applyLabels=(request:Omit<Extract<AnalysisRequest,{operation:'label'}>,'operation'>,options:Parameters<typeof analyse>[1]={})=>analyse({...request,operation:'label'},options);
 return {reviewRelevance,discoverCategories,applyLabels,startAnalysis,getAnalysis,cancelAnalysis,saveAnalysis,readAnalysis,listAnalyses,analyse};
}
