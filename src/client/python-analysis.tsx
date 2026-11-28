import {PythonReviews,ReviewControl} from './review-tracker';
import {CalculationStep,CalculationDetails,ExplanationSkeleton} from './calculation-flow';
import React,{useEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowRight,Code2,Database,GitBranch,Play,Table2,ArrowUpRight,Sparkles} from 'lucide-react';
type Api=(path:string,body?:unknown)=>Promise<any>;
const terminal=(status:string)=>['completed','failed','cancelled','interrupted'].includes(status);
const parse=(text:string,fallback:any)=>{try{return JSON.parse(text)}catch{return fallback}};
const format=(value:any,key='')=>value==null?'—':typeof value==='number'&&/^(year|period)$/i.test(key)?String(value):typeof value==='number'?value.toLocaleString(undefined,{maximumSignificantDigits:12}):typeof value==='object'?JSON.stringify(value):String(value);
function AnnotatedCode({source,section}:{source:string;section:any}){
 const lines=source.split('\n'),parts:React.ReactNode[]=[];let cursor=section.line;
 for(const note of section.notes??[]){
  if(note.line>cursor)parts.push(<pre key={'code-'+cursor}>{lines.slice(cursor-1,note.line-1).join('\n')+'\n'}</pre>);
  parts.push(<aside key={'note-'+note.line} className="analysis-code-commentary" aria-label={'Commentary for line '+note.line}><small>Line {note.line}</small><p>{note.text}</p></aside>);cursor=note.line;
 }
 if(cursor<=section.endLine)parts.push(<pre key={'code-'+cursor}>{lines.slice(cursor-1,section.endLine).join('\n')}</pre>);
 return <div className="analysis-notebook-code-body">{parts}</div>;
}
function NotebookFlow({name,version,flow,source,notebook,busy,onGenerate,onCode}:{name:string;version:number;flow:any;source:string;notebook:any;busy:boolean;onGenerate:()=>void;onCode:(line:number)=>void}){
 const cells=flow.cells??[],sections=notebook?.sections??cells.reduce((groups:any[],cell:any)=>{
  const kind=cell.kind==='libraries'?'libraries':cell.kind==='helpers'?'helpers':'logic',last=groups.at(-1);
  if(last?.kind===kind){last.endLine=cell.endLine;last.cells.push(cell.id)}else groups.push({kind,title:cell.kind==='libraries'?cell.title:kind==='helpers'?'Reusable calculations':'Calculate the result',text:kind==='libraries'?'Prepare the libraries used by this calculation.':kind==='helpers'?'These supporting functions are available to the calculation.':'Open the code to inspect the calculation, or generate its plain-English walkthrough.',line:cell.line,endLine:cell.endLine,cells:[cell.id]});return groups;
 },[]);
 return <div className="analysis-notebook" aria-label="Analysis walkthrough">
  <header><div><span className="analysis-eyebrow">How it works</span></div><button type="button" disabled={busy} onClick={onGenerate}>{busy?'Explaining…':notebook?'Refresh explanation':'Explain the logic'}</button></header>
  {busy&&<ExplanationSkeleton/>}
  {sections.map((section:any,index:number)=><CalculationStep key={section.cells.join(',')} number={index+1} title={section.title} className="analysis-notebook-cell">
   <div className="analysis-notebook-content"><PythonReviews name={name} version={version} cells={section.cells}/>{section.context&&<p className="analysis-stage-context"><span>Starting with</span>{section.context}</p>}<p>{section.text}</p>{section.output&&<p className="analysis-stage-output"><span>Produces</span>{section.output}</p>}
    <CalculationDetails sections={[{label:'Show code · Lines '+section.line+'–'+section.endLine,content:<div className="analysis-notebook-code"><button type="button" aria-label={'Edit code from line '+section.line} onClick={()=>onCode(section.line)}>Open in editor <ArrowUpRight size={12}/></button><AnnotatedCode source={source} section={section}/></div>}]}/>

   </div></CalculationStep>)}
  {notebook&&<small className="analysis-notebook-notice">AI annotations · describes the current code, not an execution trace</small>}
 </div>;
}
function DataPreview({title,subtitle,request,api,onLoaded,sourceLink}:{title:string;subtitle:string;request:any;api:Api;onLoaded?:(page:any)=>void;sourceLink?:{name:string;open:()=>void}}){
 const [result,setPage]=useState<any>(null),[offset,setOffset]=useState(0),[error,setError]=useState(''),[loading,setLoading]=useState(false),[search,setSearch]=useState('');
 const identity=JSON.stringify(request),loaded=useRef(onLoaded);loaded.current=onLoaded;
 useEffect(()=>{setOffset(0);setPage(null);setSearch('')},[identity]);
 useEffect(()=>{
  let disposed=false;setPage(null);setError('');if(!request)return;
  setLoading(true);
  void api('/api/python-analysis',{...request,action:'preview',offset,limit:50}).then(result=>{if(!disposed){setPage({...result,requestIdentity:identity,pageOffset:offset});loaded.current?.(result)}}).catch(error=>{if(!disposed)setError(error.message)}).finally(()=>{if(!disposed)setLoading(false)});
  return()=>{disposed=true};
 },[identity,offset]);
 const page=result?.requestIdentity===identity&&result?.pageOffset===offset?result:null;
 const columns=page?.columns??[],rows=page?.rows.filter((row:any)=>!search||columns.some((column:any)=>(format(row[column.key],column.key)+' '+String(row[column.key])).toLowerCase().includes(search.toLowerCase())))??[];
 return <section className="analysis-data-panel" aria-label={title}>
  <header><div><h3>{title}</h3>{sourceLink&&<button type="button" className="analysis-source-link" aria-label={'Open source dataset '+sourceLink.name} onClick={sourceLink.open}>{sourceLink.name}<ArrowUpRight size={12}/></button>}<p>{subtitle}</p></div>{page&&<span className="analysis-count">{page.totalRows.toLocaleString()} rows</span>}</header>
  {loading&&<p className="analysis-empty" role="status">Loading data…</p>}
  {error&&<p className="analysis-preview-error" role="alert">{error}</p>}
  {!request&&!loading&&<p className="analysis-empty">{title==='Output data'?'Run the analysis to save its output here.':'Choose a managed input to inspect its rows.'}</p>}
  {page&&<><div className="analysis-data-tools"><input type="search" aria-label={'Find in '+title.toLowerCase()+' page'} placeholder="Find in this page" value={search} onChange={event=>setSearch(event.target.value)}/><small>{columns.length} fields</small></div>
   <div className="dataset-table-scroll" tabIndex={0}><table className="dataset-table"><thead><tr><th className="analysis-row-number" scope="col">#</th>{columns.map((column:any)=><th key={column.key} scope="col"><span>{column.title??column.key}</span><small>{column.measurement?.currency??column.measurement?.sourceUnit??column.type??''}</small></th>)}</tr></thead>
    <tbody>{rows.map((row:any,index:number)=><tr key={row.id??index}><td className="analysis-row-number">{offset+page.rows.indexOf(row)+1}</td>{columns.map((column:any)=><td key={column.key} title={format(row[column.key],column.key)}>{typeof row[column.key]==='object'&&row[column.key]!==null?<details><summary>{Array.isArray(row[column.key])?row[column.key].length+' entries':'Object'}</summary><pre>{JSON.stringify(row[column.key],null,2)}</pre></details>:format(row[column.key],column.key)}</td>)}</tr>)}</tbody>
   </table>{!rows.length&&<p className="analysis-empty">{page.totalRows?'No matches on this page.':'No rows returned.'}</p>}</div>
   <footer><button type="button" disabled={!offset||loading} onClick={()=>setOffset(Math.max(0,offset-50))}>Previous</button><span>{page.totalRows?offset+1:0}–{offset+page.rows.length} of {page.totalRows}</span><button type="button" disabled={page.nextOffset===null||loading} onClick={()=>setOffset(page.nextOffset)}>Next</button></footer>
  </>}
 </section>;
}
function AcceptanceChecks({report,stale}:{report:any;stale:boolean}){
 if(!report||report.status==='unchecked')return <p className="analysis-check-note">No acceptance examples recorded. Add the intended calculation and run to check it.</p>;
 const contract=report.contract;
 return <details className="analysis-acceptance" open={report.status!=='passed'}><summary>{stale?'Previous run · ':''}{report.status==='passed'?`${report.results.length} acceptance examples passed`:report.status==='needs_clarification'?'Clarification needed':'Acceptance examples failed'}</summary>
 <p>AI-designed examples checked against the intended calculation. These help find mistakes; they do not prove every result.</p>
 {contract&&<><p>{contract.summary}</p><ul>{contract.requirements.map((item:any)=><li key={item.id}>{item.text}</li>)}</ul></>}
 {contract?.referenceSource&&<details><summary>Independent reference calculation</summary><pre>{contract.referenceSource}</pre></details>}
 {report.questions?.map((question:string)=><p key={question}>{question}</p>)}
 {contract?.cases.map((example:any)=>{const result=report.results?.find((item:any)=>item.id===example.id);return <details key={example.id} open={result&&!result.passed}><summary>{result?.passed?'Passed':'Failed'} · {example.label}</summary>
 {Object.entries(example.inputs).map(([name,rows])=><ExampleTable key={name} title={'Example input · '+name} rows={rows as any[]}/>)}
 <div className="analysis-check-comparison"><ExampleTable title="Expected output" rows={example.expected}/><ExampleTable title="Actual output" rows={result?.actual??[]}/></div>{result?.error&&<p role="alert">{result.error}</p>}</details>})}
 </details>;
}
function ExampleTable({title,rows}:{title:string;rows:any[]}){
 const keys=[...new Set(rows.flatMap(row=>Object.keys(row)))];
 return <section aria-label={title}><h4>{title}</h4><div className="dataset-table-scroll"><table className="dataset-table"><thead><tr>{keys.map(key=><th key={key}>{key}</th>)}</tr></thead><tbody>{rows.map((row,index)=><tr key={index}>{keys.map(key=><td key={key}>{format(row[key],key)}</td>)}</tr>)}</tbody></table>{!rows.length&&<p>No rows</p>}</div></section>;
}
export function PythonAnalysisReview({artefact,name,datasets,api,disabled,onClose,onSaved,onOpenDataset,refreshKey=0,backLabel='← Datasets',inspectionOnly=false,editorOnly=false,onInspect}:{artefact:string;name:string;datasets:{name:string}[];api:Api;disabled:boolean;onClose:()=>void;onSaved:()=>void;onOpenDataset:(name:string)=>void;refreshKey?:number;backLabel?:string;inspectionOnly?:boolean;editorOnly?:boolean;onInspect?:()=>void}){
 const [info,setInfo]=useState<any>(null),[source,setSource]=useState('def analyse(inputs, parameters):\n    return [{"result": len(next(iter(inputs.values())))}]\n');
 const [title,setTitle]=useState(name),[inputs,setInputs]=useState(JSON.stringify(datasets[0]?[{name:'data',query:{dataset:'uploaded-file',name:datasets[0].name}}]:[],null,2));
 const [intent,setIntent]=useState('');
 const [parameters,setParameters]=useState('{}'),[columns,setColumns]=useState('[{"key":"result","type":"number"}]');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[job,setJob]=useState<any>(null),[tab,setTab]=useState<'flow'|'code'>(editorOnly?'code':'flow');
 const [flow,setFlow]=useState<any>(null),[flowError,setFlowError]=useState(''),[flowBusy,setFlowBusy]=useState(false),[flowRetry,setFlowRetry]=useState(0);
 const [notebook,setNotebook]=useState<any>(null),[notebookBusy,setNotebookBusy]=useState(false),[notebookError,setNotebookError]=useState('');
 const notebookAttempts=useRef(new Set<string>());
 const [explanationOpen,setExplanationOpen]=useState(false),[explanation,setExplanation]=useState<any>(null),[explanationBusy,setExplanationBusy]=useState(false),[explanationError,setExplanationError]=useState('');
 const [inputName,setInputName]=useState(''),[inputView,setInputView]=useState<'accepted'|'current'>('accepted'),[inputCounts,setInputCounts]=useState<Record<string,number>>({}),[dataRevision,setDataRevision]=useState(0);
 const alive=useRef(true),code=useRef<HTMLTextAreaElement>(null);
 const invoke=(input:unknown)=>api('/api/python-analysis',{artefact,...input as object});
 function load(result:any){setInfo(result);setIntent(result.intent??'');setSource(result.source);setInputs(JSON.stringify(result.inputs,null,2));setParameters(JSON.stringify(result.parameters,null,2));setColumns(JSON.stringify(result.columns,null,2));setJob(result.latestRun??null);setInputView(result.accepted?'accepted':'current')}
 useEffect(()=>{alive.current=true;let disposed=false;
  if(name)void invoke({action:'inspect',name}).then(result=>{if(!disposed)load(result)}).catch(error=>{if(!disposed)setError(error.message)});else setInputView('current');
  return()=>{disposed=true;alive.current=false};
 },[artefact,name]);
 useEffect(()=>{
  if(!refreshKey||!name)return;let disposed=false;
  void invoke({action:'inspect',name}).then(result=>{if(!disposed)setInfo((current:any)=>({...result,latestVersion:current?.latestVersion??result.latestVersion}))}).catch(error=>{if(!disposed)setError(error.message)});
  return()=>{disposed=true};
 },[refreshKey]);
 useEffect(()=>{
  if(!job||terminal(job.status))return;
  let disposed=false;
  const timer=window.setInterval(()=>{void invoke({action:'get',id:job.id}).then(async result=>{if(disposed)return;setJob(result);if(terminal(result.status)){setBusy(false);if(result.status==='completed'){const latest=await invoke({action:'inspect',name:result.dataset});if(disposed)return;setInfo(latest);setInputView('accepted');setDataRevision(value=>value+1);onSaved()}else if(result.error)setError(result.error)}}).catch(error=>{if(!disposed){setBusy(false);setError(error.message)}})},700);
  return()=>{disposed=true;window.clearInterval(timer)};
 },[job?.id,job?.status]);
 useEffect(()=>{
  if(tab!=='flow')return;let disposed=false;setFlow(null);setFlowError('');setFlowBusy(true);
  const timer=window.setTimeout(()=>{void invoke({action:'flow',source}).then(result=>{if(!disposed)setFlow({...result,sourceText:source})}).catch(error=>{if(!disposed)setFlowError(error.message)}).finally(()=>{if(!disposed)setFlowBusy(false)})},450);
  return()=>{disposed=true;window.clearTimeout(timer)};
 },[tab,source,artefact,flowRetry]);
 const bindings=parse(inputs,[]),validBindings=Array.isArray(bindings)?bindings.filter((input:any)=>input&&typeof input.name==='string'):[],accepted=info?.accepted;
 const parsedColumns=parse(columns,[]),shownColumns=Array.isArray(parsedColumns)?parsedColumns.filter((column:any)=>column&&typeof column.key==='string'):[];
 const shownInputs=inputView==='accepted'&&accepted?accepted.inputs:validBindings.map((input:any)=>({name:input.name,source:input.query?.name??input.record?.type??input.query?.dataset}));
 const chosen=shownInputs.some((input:any)=>input.name===inputName)?inputName:shownInputs[0]?.name;
 function datasetTarget(input:any){const target=input?.query?.dataset==='uploaded-file'?input.query.name:input?.kind==='dataset'?input.source:null;return target&&target!==title&&datasets.some(dataset=>dataset.name===target)?target:null}
 const selectedInput=shownInputs.find((input:any)=>input.name===chosen),sourceTarget=inputView==='accepted'&&accepted?datasetTarget(selectedInput):datasetTarget(validBindings.find((input:any)=>input.name===chosen));
 const active=job&&!terminal(job.status),locked=inspectionOnly||disabled||busy||!!active;
 const dirty=!!info&&(intent!==(info.intent??'')||source!==info.source||JSON.stringify(parse(inputs,null))!==JSON.stringify(info.inputs)||JSON.stringify(parse(parameters,null))!==JSON.stringify(info.parameters)||JSON.stringify(parse(columns,null))!==JSON.stringify(info.columns));
 async function save(run=false){
  if(locked)return;setBusy(true);setError('');
  try{
   const configuration={name:title,source,...(intent.trim()?{intent}:{}),inputs:JSON.parse(inputs),parameters:JSON.parse(parameters),columns:JSON.parse(columns),expectedVersion:info?.latestVersion??info?.version??0};
   const saved=await invoke({action:'configure',...configuration});if(!alive.current)return;
   const latest=await invoke({action:'inspect',name:saved.name});if(!alive.current)return;setInfo(latest);onSaved();
   if(run){const result=await invoke({action:'start',name:title,expectedVersion:saved.version,requestId:crypto.randomUUID()});if(alive.current)setJob(result)}else{setJob(null);setBusy(false)}
  }catch(error){if(alive.current){setError((error as Error).message);setBusy(false)}}
 }
 async function cancel(){if(!job)return;try{setJob(await invoke({action:'cancel',id:job.id}));setBusy(false)}catch(error){setError((error as Error).message)}}
 function showCode(line:number){setEditorPage('Script');setTab('code');window.setTimeout(()=>{const editor=code.current;if(!editor)return;const lines=source.split('\n'),start=lines.slice(0,line-1).reduce((n,text)=>n+text.length+1,0);editor.focus();editor.setSelectionRange(start,start+(lines[line-1]?.length??0));editor.scrollTop=Math.max(0,(line-3)*20)},0)}
 const explanationContext={source,inputs:validBindings,parameters:parse(parameters,null),columns:shownColumns};
 const explanationIdentity=JSON.stringify([artefact,explanationContext,refreshKey]);
 const notebookCurrent=notebook?.identity===explanationIdentity;
 const explanationCurrent=explanation?.identity===explanationIdentity;
 async function generateExplanation(){
  if(explanationBusy)return;setExplanationBusy(true);setExplanationError('');
  const identity=explanationIdentity;
  try{const result=await invoke({action:'explain',...explanationContext});if(alive.current)setExplanation({...result,identity})}
  catch(error){if(alive.current)setExplanationError((error as Error).message)}finally{if(alive.current)setExplanationBusy(false)}
 }
 async function generateNotebook(){
  if(notebookBusy)return;setNotebookBusy(true);setNotebookError('');const identity=explanationIdentity;
  try{const result=await invoke({action:'notebook',...explanationContext});if(alive.current)setNotebook({...result,identity})}
  catch(error){if(alive.current)setNotebookError((error as Error).message)}finally{if(alive.current)setNotebookBusy(false)}
 }
 useEffect(()=>{
  if(editorOnly||!info||dirty||notebookBusy||notebookCurrent||notebookAttempts.current.has(explanationIdentity))return;
  notebookAttempts.current.add(explanationIdentity);void generateNotebook();
 },[info,dirty,explanationIdentity,notebookBusy,notebookCurrent]);
 const inputRequest=chosen?{artefact,name:title,input:chosen,view:accepted?inputView:'current',...(inputView==='current'||!accepted?{inputs:validBindings}:{}),revision:refreshKey+':'+dataRevision}:null;
 // Revision is a client refresh key only, not part of the API contract.
 const [editorPage,setEditorPage]=useState('Script');
 const previewApi:Api=(path,body:any)=>{const {revision,...request}=body??{};return api(path,request)};
 return <section className="artefact-files-body python-analysis-review" aria-label="Python analysis reviewer">
  <header className="analysis-review-heading"><button type="button" onClick={onClose}>{backLabel}</button><div><span className="analysis-eyebrow">Python analysis</span><h2>{name||info?.name||'New analysis'}</h2></div><div className="analysis-review-actions" hidden={inspectionOnly}><button type="button" disabled={locked||!title} onClick={()=>void save()}>Save script</button><button className="primary" type="button" disabled={locked||!title} onClick={()=>void save(true)}><Play size={13}/> Save and run</button>{active&&<button type="button" onClick={()=>void cancel()}>Stop</button>}</div></header>
  {!info&&<label>Dataset name<input aria-label="Analysis dataset name" value={title} disabled={locked} onChange={e=>setTitle(e.target.value.toLowerCase().replace(/\s+/g,'_'))}/></label>}
  <div className="analysis-status-bar" role="status">{accepted&&<ReviewControl itemKey={'dataset/'+name} version={accepted.datasetVersion}/>}<span className="analysis-badge">{info?'Script v'+info.version:'New script'}</span><span>{accepted?'Saved result · v'+accepted.recipeVersion+' · '+accepted.rowCount+' rows':'No saved output yet'}</span>{dirty&&<span className="analysis-draft-mark">Unsaved changes</span>}{job&&<span className={'analysis-run-status status-'+job.status}>{job.status}</span>}</div>
  {error&&<p role="alert" className="error">{error}</p>}
  {!editorOnly&&<section className="analysis-overview" aria-label="Analysis summary"><h3>What this analysis does</h3>
   {notebookCurrent||explanationCurrent?<p className="analysis-overview-summary">{notebookCurrent?notebook.summary:explanation.summary}</p>:<div className="analysis-overview-pending">{notebookBusy?<ExplanationSkeleton/>:<p>{dirty?'The calculation has changed. Update its description for the current code.':'A short description will appear here.'}</p>}{!notebookBusy&&<button type="button" disabled={!!name&&!info} onClick={()=>void generateNotebook()}>Generate summary</button>}</div>}
   {notebookError&&!notebookBusy&&<p role="alert" className="analysis-preview-error">{notebookError}</p>}
  </section>}
  {editorOnly&&<nav aria-label="Script editor views" className="editor-sections">{['Script','Run results','Configuration'].map(view=><button key={view} aria-pressed={view===editorPage} onClick={()=>setEditorPage(view)}>{view}</button>)}</nav>}
  <div hidden={editorOnly&&editorPage!=='Configuration'}>   <details className="analysis-request" open={!name&&!info?true:undefined}><summary>Original request and requirements</summary><p>The request retained for this analysis. Editing it changes the acceptance checks on the next run; it does not edit the code.</p><label className="analysis-intent">Analysis requirements<textarea aria-label="Analysis requirements" value={intent} disabled={locked} rows={4} placeholder="Describe the result and rules to check." onChange={event=>setIntent(event.target.value)}/></label></details></div>
  {editorOnly&&<div className="analysis-editor-navigation"><button type="button" disabled={!name||!info} onClick={onInspect}>View saved explanation in Data logic</button>{validBindings.map((input:any)=>{const target=datasetTarget(input);return target?<button type="button" key={input.name} aria-label={"Open source dataset "+target} onClick={()=>onOpenDataset(target)}>Source: {target}</button>:null})}</div>}
  <AcceptanceChecks report={job?.acceptance??accepted?.acceptance} stale={dirty||!!job&&job.recipeVersion!==info?.version||!job?.acceptance&&accepted?.recipeVersion!==info?.version}/>
  <div hidden={editorOnly&&editorPage!=='Script'}><div className="analysis-view-tabs" role="tablist" aria-label="Analysis view">{!editorOnly&&<button id="analysis-flow-tab" role="tab" aria-selected={tab==='flow'} aria-controls="analysis-flow-panel" onClick={()=>setTab('flow')}><GitBranch size={15}/> Flow</button>}<button id="analysis-code-tab" role="tab" aria-selected={tab==='code'} aria-controls="analysis-code-panel" onClick={()=>setTab('code')}><Code2 size={15}/> Code</button><button type="button" className="analysis-explain-toggle" hidden={tab!=='code'&&!explanationOpen} aria-expanded={explanationOpen} disabled={!!name&&!info} onClick={()=>{setExplanationOpen(value=>!value);if(!explanationOpen&&!explanation&&!explanationBusy)void generateExplanation()}}><Sparkles size={14}/>{explanationOpen?'Hide explanation':'Explain'}</button>{!explanationOpen&&<span>{tab==='flow'?'Annotated stages · expand code when needed':'Python · analyse(inputs, parameters)'}</span>}</div>
  <div className={'analysis-workbench'+(explanationOpen?' explanation-open':'')}><div className="analysis-workbench-main">
  {tab==='flow'?<div id="analysis-flow-panel" role="tabpanel" aria-labelledby="analysis-flow-tab" className="analysis-flow-canvas">
   <div className="analysis-flow-inputs">{validBindings.map((input:any)=>{const target=datasetTarget(input);return <button type="button" className={'analysis-flow-dataset '+(chosen===input.name?'selected':'')} key={input.name} aria-label={target?'Open source dataset '+target:'Preview input '+input.name} title={target?'Open source dataset '+target:'Preview current input'} onClick={()=>{if(target)onOpenDataset(target);else{setInputName(input.name);setInputView('current')}}}><Database size={16}/><span><strong>{input.name}</strong><small>{input.query?.name??input.record?.type??input.query?.dataset??'Managed input'}</small></span>{target?<ArrowUpRight size={13}/>:<ArrowDown size={13}/>}</button>})}</div>
   {!!validBindings.length&&<div className="analysis-flow-connector"><ArrowDown size={16}/></div>}
   {flowBusy&&<p className="analysis-empty" role="status">Reading code structure…</p>}
   {flowError&&<div className="analysis-preview-error" role="alert">{flowError} <button type="button" onClick={()=>setFlowRetry(value=>value+1)}>Retry flow</button></div>}
   {flow?.sourceText===source&&<NotebookFlow name={name} version={dirty?-1:info?.version} flow={flow} source={source} notebook={notebookCurrent?notebook:null} busy={notebookBusy} onGenerate={()=>void generateNotebook()} onCode={showCode}/>}
   <div className="analysis-flow-connector"><ArrowDown size={16}/></div><div className="analysis-flow-output"><Table2 size={17}/><div><strong>{title||'Output dataset'}</strong><small>{shownColumns.map((column:any)=>column.title??column.key).join(' · ')}</small></div><span>{accepted?accepted.rowCount+' rows':'Not run'}</span></div>
  </div>:<div id="analysis-code-panel" role="tabpanel" aria-labelledby="analysis-code-tab"><PythonReviews name={name} version={dirty?-1:info?.version}/><textarea ref={code} className="analysis-code-editor" aria-label="Python analysis script" spellCheck={false} value={source} readOnly={inspectionOnly} disabled={locked&&!inspectionOnly} onChange={e=>setSource(e.target.value)} rows={14}/></div>}
  </div>{explanationOpen&&<aside className="analysis-explanation" aria-label="Analysis explanation">
   <header><Sparkles size={15}/><div><h3>What this does</h3><small>AI explanation · current code</small></div>{explanationCurrent&&<button type="button" aria-label="Refresh explanation" disabled={explanationBusy} onClick={()=>void generateExplanation()}>↻</button>}</header>
   {explanationBusy&&<ExplanationSkeleton/>}
   {explanationError&&<p role="alert">{explanationError}</p>}
   {!explanationCurrent&&!explanationBusy&&<div className="analysis-explanation-stale"><p>{explanation?'Refresh the explanation for the current code and inputs.':'Explain the calculation and the choices to check.'}</p><button type="button" onClick={()=>void generateExplanation()}>{explanation?'Update explanation':'Generate explanation'}</button></div>}
   {explanationCurrent&&<><p className="analysis-explanation-summary">{explanation.summary}</p><ol>{explanation.steps.map((step:any,index:number)=><li key={index}><span>{step.text}</span><button type="button" title={'View code at line '+step.lines[0]} onClick={()=>showCode(step.lines[0])}>Code</button></li>)}</ol><h4>Check against your data</h4><ul>{explanation.checks.map((check:string,index:number)=><li key={index}>{check}</li>)}</ul>{!!explanation.cautions.length&&<><h4>Choices to check</h4><ul className="analysis-explanation-cautions">{explanation.cautions.map((caution:string,index:number)=><li key={index}>{caution}</li>)}</ul></>}
   <footer title={explanation.model?.id}>Generated {new Date(explanation.generatedAt).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'})}</footer></>}
  </aside>}</div></div>
  <div hidden={editorOnly&&editorPage!=='Run results'}><details className="analysis-data-disclosure" open={editorOnly||undefined}><summary>Inspect input and output data</summary><div className="analysis-inspection-heading"><div><h3>Inspect the data</h3><p>{inputView==='accepted'&&accepted?'Inputs and output from the saved result.':'Current inputs are a preview; output stays on the last saved run.'}</p></div><div className="analysis-view-tabs analysis-data-mode" role="group" aria-label="Input data version"><button type="button" disabled={!accepted} aria-pressed={inputView==='accepted'} onClick={()=>setInputView('accepted')}>Saved run</button><button type="button" aria-pressed={inputView==='current'} onClick={()=>setInputView('current')}>Current data</button></div></div>
  <div className="analysis-data-grid"><div><label className="analysis-input-picker">Input <select aria-label="Input dataset" value={chosen??''} onChange={event=>setInputName(event.target.value)}>{shownInputs.map((input:any)=><option key={input.name} value={input.name}>{input.name} · {input.source??'Managed input'}</option>)}</select>{chosen&&inputCounts[chosen]!==undefined&&<small>{inputCounts[chosen]} rows</small>}</label><DataPreview title="Input data" sourceLink={sourceTarget?{name:sourceTarget,open:()=>onOpenDataset(sourceTarget)}:undefined} subtitle={chosen?(inputView==='accepted'&&accepted?'Used by saved run · '+chosen:'Current preview · '+chosen):'No input selected'} request={inputRequest} api={previewApi} onLoaded={page=>{if(chosen)setInputCounts(current=>({...current,[chosen]:page.totalRows}))}}/></div><div><div className="analysis-output-label"><ArrowRight size={15}/> {accepted?'Saved output · script v'+accepted.recipeVersion:'Output'}</div><DataPreview title="Output data" subtitle={title||'New output dataset'} request={accepted?{artefact,name:title,view:'accepted',revision:refreshKey+':'+dataRevision}:null} api={previewApi}/></div></div>
  </details></div><div hidden={editorOnly&&editorPage!=='Configuration'}><details open={editorOnly||undefined} className="analysis-configuration"><summary>Parameters and data bindings</summary><label>Parameters<textarea aria-label="Analysis parameters" spellCheck={false} value={parameters} disabled={locked} onChange={e=>setParameters(e.target.value)} rows={3}/></label><label>Named dataset queries or records<textarea aria-label="Analysis inputs" value={inputs} disabled={locked} onChange={e=>setInputs(e.target.value)} rows={5}/></label><label>Output columns and units<textarea aria-label="Analysis output columns" value={columns} disabled={locked} onChange={e=>setColumns(e.target.value)} rows={5}/></label></details>
  {!!info?.history?.length&&<details className="analysis-configuration"><summary>Script history · {info.history.length} versions</summary>{info.history.map((item:any)=><button type="button" key={item.version} disabled={locked} onClick={()=>void invoke({action:'inspect',name:title,version:item.version}).then(result=>{if(!alive.current)return;setSource(result.source);setIntent(result.intent??'');setParameters(JSON.stringify(result.parameters,null,2));setInputs(JSON.stringify(result.inputs,null,2));setColumns(JSON.stringify(result.columns,null,2))}).catch(error=>setError(error.message))}>Load v{item.version}</button>)}</details>}
 </div>
 </section>;
}
