import React,{useEffect,useState} from 'react';

type Acquisition = {
 receipts?: {url:string}[];
 originals?: {fileId?:string;status:string}[];
 verifiedDatasets?: {name:string;origin:string}[];
 coverage?: {status:string}[];
};

export function buildCaption(state?:Acquisition,checked=false){
 if(checked)return 'Build checks passed';
 const coverage=state?.coverage??[];
 const linked=coverage.filter(item=>item.status==='covered').length;
 const files=new Set(state?.originals?.filter(item=>item.status==='attached'&&item.fileId).map(item=>item.fileId)).size;
 const sources=new Set(state?.receipts?.map(item=>item.url)).size;
 const verified=state?.verifiedDatasets?.filter(item=>item.origin!=='approved-search').length??0;
 const detail=[];
 if(files)detail.push(files+' source file'+(files===1?'':'s')+' attached');
 else if(sources)detail.push(sources+' potential source'+(sources===1?'':'s')+' found');
 if(verified)detail.push(verified+' dataset'+(verified===1?'':'s')+' checked for readable rows');
 if(coverage.length)detail.push(linked+' of '+coverage.length+' requirements linked');
 return detail.join(' · ');
}

// Only the mounted frame may display its outstanding reads. Several widgets can query concurrently.
export function usePreviewReads(){
 const [pending,setPending]=useState({binding:'',count:0});
 function start(binding:string){
  setPending(previous=>({binding,count:previous.binding===binding?previous.count+1:1}));
  return ()=>setPending(previous=>previous.binding===binding?{binding,count:previous.count-1}:previous);
 }
 return {binding:pending.count>0?pending.binding:null,start};
}

export function PreviewProgress({building=false,reading=false,compact=false,detail='',delayed=false}:{building?:boolean;reading?:boolean;compact?:boolean;detail?:string;delayed?:boolean}){
 const [visible,setVisible]=useState(!delayed);
 useEffect(()=>{
  if(!delayed)return;
  const timer=setTimeout(()=>setVisible(true),400);
  return ()=>clearTimeout(timer);
 },[delayed]);
 if(delayed&&!visible)return null;
 return <div className={'spark-progress '+(compact?'compact':'large')} role="status">
  <span aria-hidden="true" className={'spark-progress-mark '+(building?'building':'loading')}/>
  <span>{building?'Building your Spark':reading||compact?'Loading data':'Loading preview'}{detail&&<small>{detail}</small>}</span>
 </div>;
}
