import {ReviewControl} from './review-tracker';
import React,{useEffect,useRef,useState} from 'react';
import {CalculationStep,CalculationDetails,ExplanationSkeleton} from './calculation-flow';
import {preparationFlows} from './preparation-flows';
import {PythonAnalysisReview} from './python-analysis';
function Sample({value}:{value:any}){
 if(Array.isArray(value)&&value.some(v=>v&&typeof v==='object'&&!Array.isArray(v))){const keys=[...new Set(value.flatMap(v=>v&&typeof v==='object'?Object.keys(v):[]))];return <div className="preparation-table"><table><thead><tr>{keys.map(key=><th key={key}>{key}</th>)}</tr></thead><tbody>{value.map((row,i)=><tr key={i}>{keys.map(key=><td key={key}>{row?.[key]&&typeof row[key]==='object'?<Sample value={row[key]}/>:typeof row?.[key]==='number'&&!/^(year|period|vintage)$/i.test(key)?row[key].toLocaleString(undefined,{maximumSignificantDigits:12}):String(row?.[key]??'—')}</td>)}</tr>)}</tbody></table></div>}
 if(value&&typeof value==='object')return <div>{Object.entries(value).map(([key,item])=><details key={key}><summary>{key}</summary><Sample value={item}/></details>)}</div>;
 return <span>{String(value??'—')}</span>;
}
function Observed({value}:{value:any}){if(value?.previewOmitted)return <p>{value.count?.toLocaleString()} {value.kind==='rows'?'rows':'values'}. Sample omitted because the capture is large.</p>;return value?<><p className="preparation-observed">{value.count?.toLocaleString()} {value.kind==='rows'?'rows':'values'} · first {value.kind==='rows'?'five rows':'values'} sampled</p><Sample value={value.sample}/></>:<p>No sample is available for this step. Samples appear after the dashboard finishes calculating in Preview.</p>}
export function PreparationReview({artefact,revision,traces,api,onClose,onAskStep,onOpenDataset=()=>{},onEditAnalysis=()=>{},initialAnalysis,initialFlow}:{artefact:string;revision:string;traces:any[];api:(path:string,body?:unknown)=>Promise<any>;onClose:()=>void;onAskStep?:(title:string,reference:string)=>void;onOpenDataset?:(name:string)=>void;onEditAnalysis?:(name:string)=>void;initialAnalysis?:string|null;initialFlow?:{id:string;step:string}|null}){
 const [project,setProject]=useState<any>(null),[selected,setSelected]=useState(''),[view,setView]=useState('flow'),[explanations,setExplanations]=useState<Record<string,any>>({}),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [pendingFor,setPendingFor]=useState(''),[progress,setProgress]=useState<{stage:string;attempt?:number;draft?:any}|null>(null);
 useEffect(()=>{
  if(!pendingFor)return;
  let closed=false,timer:ReturnType<typeof setTimeout>;
  async function poll(){
   try{
    const update=await api('/api/preparation-review',{artefact,action:'progress',id:pendingFor.slice(3),revision});
    if(!closed&&update.stage!=='waiting')setProgress(update);
   }catch{/* The explanation request reports terminal errors. */}
   if(!closed)timer=setTimeout(poll,1200);
  }
  timer=setTimeout(poll,400);
  return()=>{closed=true;clearTimeout(timer)};
 },[pendingFor,artefact,revision,api]);
 const attempts=useRef(new Set<string>()),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;let active=true;void Promise.all([api('/api/preparation-review',{artefact,action:'inspect'}),api('/api/artefact-files?artefact='+encodeURIComponent(artefact))]).then(([value,inventory])=>{if(active){setProject({...value,datasets:inventory.datasets});setSelected(initialFlow&&value.definitions.some((d:any)=>d.id===initialFlow.id)?'js:'+initialFlow.id:initialAnalysis?'python:'+initialAnalysis:value.definitions[0]?'js:'+value.definitions[0].id:value.analyses?.[0]?'python:'+value.analyses[0].name:'')}},e=>{if(active)setError(e.message)});return()=>{active=false;mounted.current=false}},[artefact,revision]);
 const python=selected.startsWith('python:')?selected.slice(7):null;
 const definition=project?.definitions.find((d:any)=>'js:'+d.id===selected),trace=traces.find(t=>t.revision===revision&&t.id===definition?.id),pending=busy&&pendingFor===selected,explanation=explanations[selected]??(pending?progress?.draft:null);
 const [target,setTarget]=useState(initialFlow?.step??'');
 const flows=definition?preparationFlows(definition,target):[];
 const chosen=flows.find(flow=>flow.target.id===target)??(flows.length===1?flows[0]:undefined);
 const overview=!chosen;
 const shownSteps=chosen?.steps??[];
 const labelFor=(id:string)=>project?.labels?.[definition.id]?.[id]??definition.steps.find((s:any)=>s.id===id)?.title??id;
 async function explain(){if(!definition||busy)return;const identity=selected;setProgress(null);setPendingFor(identity);setBusy(true);setError('');try{const result=await api('/api/preparation-review',{artefact,action:'explain',id:definition.id});if(mounted.current)setExplanations(previous=>({...previous,[identity]:result}))}catch(e){if(mounted.current)setError((e as Error).message)}finally{if(mounted.current){setPendingFor('');setProgress(null);setBusy(false)}}}
 useEffect(()=>{if(!definition||explanation||busy||attempts.current.has(selected))return;attempts.current.add(selected);void explain()},[selected,definition?.id,explanation,busy]);
 return <div className="logic-workspace"><section className="preparation-review" role="region" aria-label="Data preparation reviewer">
  <header><div><h2>How this Spark works</h2><p>Follow the calculation, then expand the code or data to check the details.</p></div><button onClick={onClose} aria-label="Close data preparation reviewer">×</button></header>
  {error&&<p role="alert" className="error">{error}</p>}
  {!project?<p>Loading calculations…</p>:!selected?<p>This Spark has no saved analysis or named preparation steps to inspect yet.</p>:<>
   <nav><label>Calculation <select aria-label="Calculation" value={selected} onChange={e=>{setSelected(e.target.value);setTarget('');setView('flow');setError('')}}>{project.definitions.map((d:any)=><option key={'js:'+d.id} value={'js:'+d.id}>{d.id.replaceAll('_',' ')} · JavaScript</option>)}{project.analyses?.map((d:any)=><option key={'python:'+d.name} value={'python:'+d.name}>{d.name.replaceAll('_',' ')} · Python</option>)}</select></label>
   {!python&&<><button aria-pressed={view==='flow'} onClick={()=>setView('flow')}>Flow</button><button aria-pressed={view==='code'} onClick={()=>setView('code')}>Code</button><button disabled={busy} onClick={()=>void explain()}>{busy?'Explaining…':explanation?'Refresh explanation':'Explain the logic'}</button></>}</nav>
   {python?<PythonAnalysisReview key={python} artefact={artefact} name={python} datasets={project.datasets??[]} api={api} disabled inspectionOnly backLabel="Edit script" onClose={()=>onEditAnalysis(python)} onSaved={()=>{}} onOpenDataset={onOpenDataset}/>:<>
     {pending&&<p role="status" className="preparation-observed">{progress?.stage==='review'?'Step 2 of 2 · Checking the draft below against the calculation code.':progress?.stage==='drafting'?'Step 1 of 2 · Writing the explanation.':'Opening the explanation…'}{(progress?.attempt??0)>1?' Retrying this step.':''}</p>}
    {explanation&&overview&&<p className="preparation-summary">{explanation.summary}</p>}{pending&&!explanation&&<ExplanationSkeleton/>}
    {trace&&<p className="preparation-observed">Latest preview run · {new Date(trace.observedAt).toLocaleTimeString()} · {trace.status}</p>}
    {view==='code'?<pre className="preparation-code">{project.modules[definition.file]}</pre>:<>
     {overview&&<section aria-label="Dashboard results" className="preparation-flow-cards">{flows.map(flow=>{
      const id=flow.target.id,description=explanation?.steps.find((step:any)=>step.id===id);
      return <button type="button" key={id} onClick={()=>setTarget(id)}><strong>{labelFor(id)}</strong><span>{description?.text?.split(/(?<=\.)\s|\n/)[0]??flow.target.title}</span><small>View {flow.steps.length} {flow.steps.length===1?'step':'steps'} →</small></button>;
     })}</section>}
     {chosen&&flows.length>1&&<div className="preparation-flow-heading"><button onClick={()=>setTarget('')}>← Dashboard results</button><h3>{labelFor(chosen.target.id)}</h3></div>}
     <div className="calculation-flow">{shownSteps.map((step:any,index:number)=>{const source=project.modules[definition.file],excerpt=project.stepSources?.[definition.id]?.[step.id];const result=trace?.steps?.find((s:any)=>s.id===step.id),described=explanation?.steps.find((s:any)=>s.id===step.id);return <CalculationStep number={index+1} title={described?.title??step.title} className="preparation-step" badge={step.id===definition.output?'Final result':undefined} key={step.id} action={<ReviewControl itemKey={'step/'+definition.id+'/'+step.id} revision={project.revision}/>}>
      {described?<p>{described.text}</p>:pending?<ExplanationSkeleton/>:<p>Generate the explanation to see what this step does.</p>}
      {result?.error&&<p role="alert" className="error">{result.error}</p>}
      <CalculationDetails sections={[
       {label:'Inspect inputs · '+step.inputs.length,content:<>{step.inputs.map((id:string)=><section key={id}><h4>{id}</h4>{(trace?.inputs?.find((i:any)=>i.id===id)?.sources??[]).filter((name:string)=>project.datasets?.some((d:any)=>d.name===name)).map((name:string)=><button key={name} onClick={()=>onOpenDataset(name)}>Review source · {name}</button>)}<Observed value={trace?.inputs?.find((i:any)=>i.id===id)??trace?.steps?.find((s:any)=>s.id===id)}/></section>)}</>},
       {label:'Inspect output'+(result?.count!==undefined?' · '+result.count.toLocaleString()+(result.kind==='rows'?' rows':' values'):''),content:<Observed value={result}/>},
       {label:'View step code',content:<><small>{step.title}</small><pre>{excerpt?source.slice(excerpt.start,excerpt.end):source.split('\n').slice(step.line-1,step.endLine).join('\n')}</pre>{excerpt&&[...excerpt.helpers,...(excerpt.dependencies??[])].map((helper:{name:string;start:number;end:number})=><section key={helper.start}><h4>{helper.name} {excerpt.helpers.includes(helper)&&<ReviewControl itemKey={'helper/'+definition.file+'/'+helper.name} revision={project.revision}/>}</h4><pre>{source.slice(helper.start,helper.end)}</pre></section>)}</>}
      ]}/>
      {onAskStep&&<button className="ask-step" onClick={()=>onAskStep(described?.title??step.title,definition.id+'/'+step.id+' (revision '+revision+')')}>Ask about this step</button>}

     </CalculationStep>})}</div>
    </>}
   </>}
  </>}
 </section></div>;
}
