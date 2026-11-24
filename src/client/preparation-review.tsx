import React,{useEffect,useRef,useState} from 'react';
import {CalculationStep,CalculationDetails,ExplanationSkeleton} from './calculation-flow';
import {PythonAnalysisReview} from './python-analysis';
function Sample({value}:{value:any}){
 if(Array.isArray(value)&&value.some(v=>v&&typeof v==='object'&&!Array.isArray(v))){const keys=[...new Set(value.flatMap(v=>v&&typeof v==='object'?Object.keys(v):[]))];return <div className="preparation-table"><table><thead><tr>{keys.map(key=><th key={key}>{key}</th>)}</tr></thead><tbody>{value.map((row,i)=><tr key={i}>{keys.map(key=><td key={key}>{row?.[key]&&typeof row[key]==='object'?<Sample value={row[key]}/>:typeof row?.[key]==='number'&&!/^(year|period|vintage)$/i.test(key)?row[key].toLocaleString(undefined,{maximumSignificantDigits:12}):String(row?.[key]??'—')}</td>)}</tr>)}</tbody></table></div>}
 if(value&&typeof value==='object')return <div>{Object.entries(value).map(([key,item])=><details key={key}><summary>{key}</summary><Sample value={item}/></details>)}</div>;
 return <span>{String(value??'—')}</span>;
}
function Observed({value}:{value:any}){if(value?.previewOmitted)return <p>{value.count?.toLocaleString()} {value.kind==='rows'?'rows':'values'}. Sample omitted because the capture is large.</p>;return value?<><p className="preparation-observed">{value.count?.toLocaleString()} {value.kind==='rows'?'rows':'values'} · first {value.kind==='rows'?'five rows':'values'} sampled</p><Sample value={value.sample}/></>:<p>No result captured from the current preview.</p>}
export function PreparationReview({artefact,revision,traces,api,onClose,onOpenDataset=()=>{},onEditAnalysis=()=>{},initialAnalysis}:{artefact:string;revision:string;traces:any[];api:(path:string,body?:unknown)=>Promise<any>;onClose:()=>void;onOpenDataset?:(name:string)=>void;onEditAnalysis?:(name:string)=>void;initialAnalysis?:string|null}){
 const [project,setProject]=useState<any>(null),[selected,setSelected]=useState(''),[view,setView]=useState('flow'),[explanations,setExplanations]=useState<Record<string,any>>({}),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const attempts=useRef(new Set<string>()),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;let active=true;void Promise.all([api('/api/preparation-review',{artefact,action:'inspect'}),api('/api/artefact-files?artefact='+encodeURIComponent(artefact))]).then(([value,inventory])=>{if(active){setProject({...value,datasets:inventory.datasets});setSelected(initialAnalysis?'python:'+initialAnalysis:value.definitions[0]?'js:'+value.definitions[0].id:value.analyses?.[0]?'python:'+value.analyses[0].name:'')}},e=>{if(active)setError(e.message)});return()=>{active=false;mounted.current=false}},[artefact,revision]);
 const python=selected.startsWith('python:')?selected.slice(7):null;
 const definition=project?.definitions.find((d:any)=>'js:'+d.id===selected),trace=traces.find(t=>t.revision===revision&&t.id===definition?.id),explanation=explanations[selected];
 async function explain(){if(!definition||busy)return;const identity=selected;setBusy(true);setError('');try{const result=await api('/api/preparation-review',{artefact,action:'explain',id:definition.id});if(mounted.current)setExplanations(previous=>({...previous,[identity]:result}))}catch(e){if(mounted.current)setError((e as Error).message)}finally{if(mounted.current)setBusy(false)}}
 useEffect(()=>{if(!definition||explanation||busy||attempts.current.has(selected))return;attempts.current.add(selected);void explain()},[selected,definition?.id,explanation,busy]);
 return <div className="preparation-backdrop"><section className="preparation-review" role="dialog" aria-modal="true" aria-label="Data preparation reviewer">
  <header><div><h2>How this Spark works</h2><p>Follow the calculation, then expand the code or data to check the details.</p></div><button onClick={onClose} aria-label="Close data preparation reviewer">×</button></header>
  {error&&<p role="alert" className="error">{error}</p>}
  {!project?<p>Loading calculations…</p>:!selected?<p>This Spark has no saved analysis or named preparation steps to inspect yet.</p>:<>
   <nav><label>Calculation <select aria-label="Calculation" value={selected} onChange={e=>{setSelected(e.target.value);setView('flow');setError('')}}>{project.definitions.map((d:any)=><option key={'js:'+d.id} value={'js:'+d.id}>{d.id.replaceAll('_',' ')} · JavaScript</option>)}{project.analyses?.map((d:any)=><option key={'python:'+d.name} value={'python:'+d.name}>{d.name.replaceAll('_',' ')} · Python</option>)}</select></label>
   {!python&&<><button aria-pressed={view==='flow'} onClick={()=>setView('flow')}>Flow</button><button aria-pressed={view==='code'} onClick={()=>setView('code')}>Code</button><button disabled={busy} onClick={()=>void explain()}>{busy?'Explaining…':explanation?'Refresh explanation':'Explain the logic'}</button></>}</nav>
   {python?<PythonAnalysisReview key={python} artefact={artefact} name={python} datasets={project.datasets??[]} api={api} disabled inspectionOnly backLabel="Edit script" onClose={()=>onEditAnalysis(python)} onSaved={()=>{}} onOpenDataset={onOpenDataset}/>:<>
    {explanation&&<p className="preparation-summary">{explanation.summary}</p>}{busy&&!explanation&&<ExplanationSkeleton/>}
    {!trace&&<p role="status">No run has been captured for this calculation. Open the relevant view in Preview, then inspect it here.</p>}{trace&&<p className="preparation-observed">Latest preview run · {new Date(trace.observedAt).toLocaleTimeString()} · {trace.status}</p>}
    {view==='code'?<pre className="preparation-code">{project.modules[definition.file]}</pre>:<>
     <div className="preparation-inputs">{definition.inputs.map((id:string)=><details key={id}><summary>Input: {id}</summary><Observed value={trace?.inputs?.find((i:any)=>i.id===id)}/></details>)}</div>
     <div className="calculation-flow">{definition.steps.map((step:any,index:number)=>{const result=trace?.steps?.find((s:any)=>s.id===step.id),described=explanation?.steps.find((s:any)=>s.id===step.id);return <CalculationStep number={index+1} title={described?.title??'Step '+(index+1)} className="preparation-step" badge={step.id===definition.output?'Final result':undefined} key={step.id}>
      {described?<p>{described.text}</p>:busy?<ExplanationSkeleton/>:<p>Generate the explanation to see what this step does.</p>}
      {result?.error&&<p role="alert" className="error">{result.error}</p>}
      <CalculationDetails sections={[
       {label:'Inspect inputs · '+step.inputs.length,content:<>{step.inputs.map((id:string)=><section key={id}><h4>{id}</h4><Observed value={trace?.inputs?.find((i:any)=>i.id===id)??trace?.steps?.find((s:any)=>s.id===id)}/></section>)}</>},
       {label:'Inspect output'+(result?.count!==undefined?' · '+result.count.toLocaleString()+(result.kind==='rows'?' rows':' values'):''),content:<Observed value={result}/>},
       {label:'View step code',content:<><small>{step.title}</small><pre>{project.modules[definition.file].split('\n').slice(step.line-1,step.endLine).join('\n')}</pre></>}
      ]}/>

     </CalculationStep>})}</div>
    </>}
   </>}
  </>}
 </section></div>;
}
