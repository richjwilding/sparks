import {chartDatasetNames,configureFlowReview,configureChartReader,configureChartReview,rememberChartDataset} from './chart-datasets';
import {validParentOrigin} from './parent-origin.mjs';
import {analysisClient} from './analytics';
import {observePreparations} from './preparation.mjs';
export {definePreparation} from './preparation.mjs';
import React,{useCallback,useEffect,useState} from 'react';
import {onDataLoadingChange} from './ui/data-loading';
import {Toaster} from './ui/sonner';
import {SDK_VERSION} from './version.mjs';
import {createRoot} from 'react-dom/client';
export default React;
export {useState,useEffect,useMemo,useCallback,useRef,useReducer,useContext,useId,useLayoutEffect,Fragment,createContext,createElement,memo,forwardRef} from 'react';
let next=0;
const maxInFlight=8,maxQueuedReads=64;
const queuedReads:(()=>void)[]=[];
const pending=new Map<number,{resolve:(value:any)=>void;reject:(reason:Error)=>void;timer:ReturnType<typeof setTimeout>}>();
const parentOrigin=new URLSearchParams(location.search).get('parent');
if(!parentOrigin||!validParentOrigin(parentOrigin))throw Error('Invalid wrapper origin');
const expectedParent=parentOrigin;
const transport=new MessageChannel();
onDataLoadingChange(visible=>transport.port1.postMessage({channel:'builder-data-loading',visible}));
observePreparations((trace,input)=>{trace={...trace,inputs:trace.inputs.map((item:any)=>({...item,sources:Array.isArray(input[item.id])?chartDatasetNames(input[item.id] as object[]):[]}))};const bounded=JSON.stringify(trace).length<=190000?trace:{...trace,inputs:trace.inputs.map(({sample,columns,...item}:any)=>({...item,previewOmitted:true})),steps:trace.steps.map(({sample,columns,...item}:any)=>({...item,previewOmitted:true}))};transport.port1.postMessage({channel:'builder-preparation-v1',trace:bounded})});
transport.port1.onmessage=event=>{
 if(event.data?.channel==='builder-chart-review-capability'){configureFlowReview(event.data.allowed?((id,step)=>transport.port1.postMessage({channel:'builder-flow-review',id,step})):undefined);configureChartReview(event.data.allowed?(name=>transport.port1.postMessage({channel:'builder-chart-review',name})):undefined);return;}
 if(event.data?.channel==='builder-records-changed-v1'){for(const listener of recordListeners)listener(event.data.types??[]);return;}
 if(event.data?.channel!=='builder-response-v1')return;
 const item=pending.get(event.data.id);if(!item)return;pending.delete(event.data.id);clearTimeout(item.timer);
 if(event.data.error)item.reject(Error(event.data.error));else item.resolve(event.data.result);
 dispatchQueuedReads();
};
const association=/\/preview\/([a-f0-9]{64})\//.exec(location.pathname)?.[1];
if(!association)throw Error('Missing frame association');
parent.postMessage({channel:'builder-ready-v1',binding:association},expectedParent,[transport.port2]);
function dispatchQueuedReads(){
 while(pending.size<maxInFlight&&queuedReads.length)queuedReads.shift()!();
}
function call(operation:string,payload:unknown):Promise<any>{
 return new Promise((resolve,reject)=>{
  const send=()=>{
   const id=++next;
   const timer=setTimeout(()=>{
    pending.delete(id);
    reject(Error('Gateway timed out'));
    dispatchQueuedReads();
   },20000);
   pending.set(id,{resolve,reject,timer});
   try{transport.port1.postMessage({channel:'builder-sdk-v1',id,operation,payload});}
   catch(error){clearTimeout(timer);pending.delete(id);reject(error);}
  };
  if(operation==='query'){
   if(queuedReads.length>=maxQueuedReads){reject(Error('Too many pending requests'));return;}
   queuedReads.push(send);
   dispatchQueuedReads();
  }else if(pending.size<maxInFlight)send();
  else reject(Error('Too many pending requests'));
 });
}
export async function query(q:Record<string,unknown>={}){
 const page=await call('query',q);
 if(q.dataset==='uploaded-file'&&typeof q.name==='string'&&Array.isArray(page?.rows))rememberChartDataset(q.name,page.rows);
 return page;
}
configureChartReader((name,offset)=>query({dataset:'uploaded-file',name,offset,limit:25}));
export type SavedScenario={name:string;value:Record<string,number>;version:number;scope:'personal'};
const scenarioListeners=new Set<()=>void>();
export async function saveScenario(name:string,value:Record<string,number>,expectedVersion=0):Promise<SavedScenario>{const result=await call('save',{name,value,expectedVersion,requestId:crypto.randomUUID(),scope:'personal'});for(const listener of scenarioListeners)listener();return result;}
export function loadScenarios():Promise<SavedScenario[]>{return call('scenarios',{});}
export function loadScenario(name:string):Promise<SavedScenario|null>{return call('scenarios',{name});}
export function useScenarios(){
 const [generation,setGeneration]=useState(0),[state,setState]=useState<{data:SavedScenario[]|null;loading:boolean;error:string|null}>({data:null,loading:true,error:null});
 const reload=useCallback(()=>setGeneration(n=>n+1),[]);
 useEffect(()=>{scenarioListeners.add(reload);return()=>{scenarioListeners.delete(reload)}},[reload]);
 useEffect(()=>{let active=true;setState({data:null,loading:true,error:null});loadScenarios().then(data=>{if(active)setState({data,loading:false,error:null})},e=>{if(active)setState({data:null,loading:false,error:e.message})});return()=>{active=false}},[generation]);
 return {...state,reload};
}
export function useQuery(q:Record<string,unknown>={}){const [generation,setGeneration]=useState(0),[state,setState]=useState<{data:any;loading:boolean;error:string|null}>({data:null,loading:true,error:null});const reload=useCallback(()=>setGeneration(n=>n+1),[]);const key=JSON.stringify(q);useEffect(()=>{let active=true;setState({data:null,loading:true,error:null});query(q).then(data=>{if(active)setState({data,loading:false,error:null});},e=>{if(active)setState({data:null,loading:false,error:e.message});});return()=>{active=false;};},[key,generation]);return {...state,reload};}
export type ArtefactRecord<T>={id:string;type:string;value:T;version:number;schemaVersion:number;scope:'personal'|'shared';canWrite?:boolean};
export type RecordInfo={type:string;scope:'personal'|'shared';policyVersion:number;canWrite:boolean};
const recordListeners=new Set<(types:string[],local?:boolean)=>void>(),blockedRecords=new Set<string>(),recordSaves=new Map<string,number>();
export function loadRecord<T=Record<string,unknown>>(type:string,id:string):Promise<ArtefactRecord<T>|null>{return call('record',{action:'read',type,id})}
export function loadRecordInfo(type:string):Promise<RecordInfo>{return call('record',{action:'info',type})}
export async function saveRecord<T=Record<string,unknown>>(type:string,id:string,value:T,expectedVersion=0):Promise<ArtefactRecord<T>>{
 const key=type+':'+id;recordSaves.set(key,(recordSaves.get(key)??0)+1);
 try{const result=await call('record',{action:'save',type,id,value,expectedVersion,requestId:crypto.randomUUID()});blockedRecords.delete(key);return result}catch(e){blockedRecords.add(key);throw e}finally{recordSaves.set(key,(recordSaves.get(key)??1)-1);for(const listener of recordListeners)listener([type],true)}
}
export function useRecord<T=Record<string,unknown>>(type:string,id:string,options:{autoRefresh?:boolean}={}){
 const [generation,setGeneration]=useState(0),[stale,setStale]=useState(false),[state,setState]=useState<{data:ArtefactRecord<T>|null;loading:boolean;error:string|null;scope:'personal'|'shared'|null;canWrite:boolean;policyVersion:number;refreshing:boolean}>({data:null,loading:true,refreshing:false,error:null,scope:null,canWrite:false,policyVersion:0});const loaded=React.useRef<string|null>(null),recordKey=type+':'+id;const reload=useCallback(()=>setGeneration(n=>n+1),[]),autoRefresh=options.autoRefresh===true;
 useEffect(()=>{let active=true;const listener=(types:string[],local=false)=>{if(!types.includes(type)||(local&&!autoRefresh))return;if(autoRefresh&&!blockedRecords.has(type+':'+id)&&!(recordSaves.get(type+':'+id)??0)){reload();return}if(!local&&(!autoRefresh||blockedRecords.has(type+':'+id)))setStale(true);if(!autoRefresh)void loadRecordInfo(type).then(info=>{if(active)setState(previous=>({...previous,...info}))},e=>{if(active)setState(previous=>({...previous,error:e.message,canWrite:false}))})};recordListeners.add(listener);return()=>{active=false;recordListeners.delete(listener)}},[type,id,autoRefresh,reload]);
 useEffect(()=>{let active=true;const initial=loaded.current!==recordKey;setState(previous=>({...previous,...(initial?{data:null,scope:null,canWrite:false}:{}),loading:initial,refreshing:!initial,error:null}));Promise.all([loadRecord<T>(type,id),loadRecordInfo(type)]).then(([data,info])=>{if(active){loaded.current=recordKey;blockedRecords.delete(type+':'+id);setStale(false);setState({data,loading:false,refreshing:false,error:null,...info})}},e=>{if(active)setState(previous=>({...previous,loading:false,refreshing:false,error:e.message,canWrite:false}))});return()=>{active=false}},[type,id,generation]);return {...state,stale,reload};
}
export function currency(n:number){return new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP',notation:Math.abs(n)>=1e6?'compact':'standard',maximumFractionDigits:2}).format(n);}
class Boundary extends React.Component<{children:React.ReactNode},{error:string|null}>{state={error:null as string|null};static getDerivedStateFromError(e:Error){return{error:e.message}}componentDidCatch(e:Error){transport.port1.postMessage({channel:'builder-preview-error-v1',message:e.message.slice(0,1000)})}render(){return this.state.error?<main><h1>Preview error</h1><p role="alert">{this.state.error}</p></main>:this.props.children}}
export function mount(App:React.ComponentType){document.documentElement.dataset.platformSdk=SDK_VERSION;createRoot(document.getElementById('root')!).render(<Boundary><App/><Toaster/></Boundary>);}

export * from './charts';

export * from './ui';

export const {reviewRelevance,discoverCategories,applyLabels,startAnalysis,getAnalysis,cancelAnalysis,saveAnalysis,readAnalysis,listAnalyses,analyse}=analysisClient(call);
