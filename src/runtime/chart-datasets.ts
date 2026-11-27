import type {SourceReader} from '../charts/chart-source';

const sources=new WeakMap<object,string>();
const queried=new Set<string>();
export let reviewChartDataset:((name:string)=>void)|undefined;
export function configureChartReview(review:((name:string)=>void)|undefined){reviewChartDataset=review}
let reader:SourceReader;
export function configureChartReader(read:SourceReader){reader=read}
export const readChartDataset:SourceReader=(name,offset)=>reader(name,offset);
export function rememberChartDataset(name:string,rows:unknown[]){
 queried.add(name);sources.set(rows,name);
 for(const row of rows)if(row&&typeof row==='object')sources.set(row,name);
}
export function chartDatasetNames(rows:object[],declared?:string[]){
 if(declared?.length)return declared.every(name=>queried.has(name))?[...new Set(declared)]:[];
 const original=sources.get(rows);
 if(original)return [original];
 const names=new Set<string>();
 for(const row of rows){
  const name=sources.get(row);
  if(!name)return [];
  names.add(name);
 }
 return [...names];
}

type FlowOpener=(id:string,step:string)=>void;
let openFlow:FlowOpener|undefined;
const listeners=new Set<()=>void>();
export function configureFlowReview(open:FlowOpener|undefined){openFlow=open;for(const notify of listeners)notify()}
export function getFlowReview(){return openFlow}
export function subscribeFlowReview(notify:()=>void){listeners.add(notify);return ()=>{listeners.delete(notify)}}
