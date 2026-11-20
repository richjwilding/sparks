import {ChartReview,datasetNameIssue,normalizeDatasetName,scaleOptions,shownValue,unitBadge} from './chart-review';
import React,{useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Paperclip} from 'lucide-react';

type Upload={id:string;name:string;format:string;sections:{label:string;rows:number}[]};
type Dataset={kind?:string;name:string;fileId:string;mode:'live'|'snapshot';version:number;region?:[number,number,number,number]|null;textRegion?:[number,number,number,number]|null;partitioned?:boolean;reviewSource?:boolean;spec:unknown};
type Inventory={files:Upload[];datasets:Dataset[];chartDrafts?:{fileId:string;page:number;names:string[]}[]};
type Api=(path:string,body?:unknown)=>Promise<any>;
const empty:Inventory={files:[],datasets:[]};

type SavedEntry=Parameters<typeof shownValue>[0]&{period:string;periodLabel?:string};
type SavedSeries={id:string;label:string;entries:SavedEntry[]};
type TableRow=Record<string,string|number|boolean|null>;
const displayValue=(value:TableRow[string]|undefined)=>value==null?'—':typeof value==='number'?value.toLocaleString(undefined,{maximumSignificantDigits:15}):String(value);

function SavedDataTable({rows,series,columns}:{rows:TableRow[];series?:SavedSeries[];columns?:string[]}){
 const periods=new Map(series?.flatMap(row=>row.entries.map(entry=>[entry.period,entry.periodLabel??entry.period] as const)));
 return <div className="dataset-table-scroll" tabIndex={0} role="region" aria-label="Dataset table">
  {series?<table className="dataset-table"><thead><tr><th scope="col">Series</th><th scope="col">Unit / scale</th>
   {[...periods].map(([period,label])=><th scope="col" key={period}>{label}</th>)}</tr></thead><tbody>
   {series.map(row=>{
    const entries=new Map(row.entries.map(entry=>[entry.period,entry]));
    const measurement=row.entries[0]?.measurement;
    const consistent=row.entries.every(entry=>entry.measurement?.unit===measurement?.unit&&entry.measurement?.currency===measurement?.currency&&entry.measurement?.scale===measurement?.scale);
    const formatUnit=(entry:SavedEntry)=>{
     const unit=unitBadge(entry.measurement);
     const scale=scaleOptions.find(([value])=>value===(entry.measurement?.scale??1)&&value!==1)?.[1];
     return scale?(unit==='—'?scale:unit+' '+scale):unit;
    };
    return <tr key={row.id}><th scope="row">{row.label}</th><td>{consistent&&row.entries[0]?formatUnit(row.entries[0]):'Varies'}</td>
     {[...periods.keys()].map(period=>{
      const entry=entries.get(period);
      return <td key={period}>{entry?displayValue(shownValue(entry)):'—'}{!consistent&&entry?.value!=null&&entry.measurement&&<small> {formatUnit(entry)}</small>}</td>;
     })}
    </tr>;
   })}
  </tbody></table>:<table className="dataset-table"><thead><tr>
   {columns?.map(column=><th scope="col" key={column}>{column}</th>)}</tr></thead><tbody>
   {rows.map((row,index)=><tr key={index}>{columns?.map(column=><td key={column}>{displayValue(row[column])}</td>)}</tr>)}
  </tbody></table>}
 </div>;
}

function encoded(file:File):Promise<string>{
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onerror=()=>reject(new Error('Could not read '+file.name));
  reader.onload=()=>resolve(String(reader.result).split(',')[1]);
  reader.readAsDataURL(file);
 });
}

export function ArtefactFilePanel({artefact,api,disabled,pane,paneMode,onFiles,onBusy}:{artefact:string;api:Api;disabled:boolean;pane:HTMLDivElement|null;paneMode:'dataset'|'files';onFiles:()=>void;onBusy:(busy:boolean)=>void}){
 const picker=useRef<HTMLInputElement>(null);
 const toolbar=useRef<HTMLDivElement>(null);
 const uploadCurrent=useRef<(files:File[])=>Promise<void>>(async()=>{});
 const mounted=useRef(true);
 const inFlight=useRef(false);
 const gridRequest=useRef(0);
 const savedRequest=useRef(0);
 const [inventory,setInventory]=useState<Inventory>(empty);
 const [pending,setPending]=useState(false);
 const [removeConfirm,setRemoveConfirm]=useState<string|null>(null);
 const [removeFileConfirm,setRemoveFileConfirm]=useState<string|null>(null);
 const [viewFile,setViewFile]=useState<Upload|null>(null);
 const [sourceImage,setSourceImage]=useState('');
 const [chartDataset,setChartDataset]=useState<Dataset|null>(null);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [fileId,setFileId]=useState('');
 const [name,setName]=useState('');
 const nameIssueId=useId();
 const [mode,setMode]=useState<'live'|'snapshot'>('live');
 const [recipe,setRecipe]=useState('');
 const [preview,setPreview]=useState<any>(null);
 const [chartFile,setChartFile]=useState<Upload|null>(null);
 const [openChartDraft,setOpenChartDraft]=useState(false);
 const [editing,setEditing]=useState(false);
 const [saved,setSaved]=useState<{name:string;offset:number;page:any}|null>(null);
 const [openDataset,setOpenDataset]=useState<string|null>(null);
 const [grid,setGrid]=useState<any>(null);
 const [section,setSection]=useState(1);
 const [selectedRecipe,setSelectedRecipe]=useState<{name:string;version:number}|null>(null);
 const version=selectedRecipe?.name===name?selectedRecipe.version:0;
 const nameIssue=datasetNameIssue(name)||(!version&&inventory.datasets.some(dataset=>dataset.name===name)?'That dataset name is already in use.':'');
 const refresh=async()=>{
  const result=await api('/api/artefact-files?artefact='+encodeURIComponent(artefact));
  if(mounted.current)setInventory(result);
 };
 useEffect(()=>{
  mounted.current=true;
  void refresh().catch(error=>{if(mounted.current)setError(error.message)});
  return ()=>{mounted.current=false};
 },[artefact,disabled,pane,paneMode]);

 async function upload(files:File[]){
  if(disabled||inFlight.current||!files.length)return;
  inFlight.current=true;
  setPending(true);
  onBusy(true);
  setError('');
  setNotice('');
  const errors:string[]=[];
  let count=0;
  try{
   for(const file of files){
    if(!mounted.current)break;
    try{
     if(file.size>16*1024**2)throw new Error('File exceeds 16 MB');
     await api('/api/artefact-files',{artefact,name:file.name,bytes:await encoded(file)});
     count++;
    }catch(error){errors.push(file.name+' — '+(error as Error).message)}
   }
   await refresh();
  }catch(error){errors.push((error as Error).message)}
  finally{
   inFlight.current=false;
   onBusy(false);
   if(mounted.current){
    setPending(false);
    if(count)setNotice(count===1?'1 file added to this Spark':`${count} files added to this Spark`);
    setError(errors.join('\n'));
   }
  }
 }

 uploadCurrent.current=upload;
 useEffect(()=>{
  const chat=toolbar.current?.closest('.chat');
  if(!chat)return;
  const hasFiles=(event:DragEvent)=>event.dataTransfer?.types.includes('Files');
  const insideChat=(event:DragEvent)=>event.target instanceof Node&&chat.contains(event.target);
  const inside=(event:DragEvent)=>insideChat(event)||(event.target instanceof Node&&!!pane?.contains(event.target));
  function dragOver(event:DragEvent){
   if(!hasFiles(event))return;
   event.preventDefault();
   const allowed=inside(event)&&!disabled&&!inFlight.current;
   if(event.dataTransfer)event.dataTransfer.dropEffect=allowed?'copy':'none';
   chat?.classList.toggle('chat-file-drop',allowed&&insideChat(event));
  }
  function stop(){chat?.classList.remove('chat-file-drop')}
  function leave(event:DragEvent){if(!(event.relatedTarget instanceof Node)||!chat?.contains(event.relatedTarget))stop()}
  function drop(event:DragEvent){
   const files=Array.from(event.dataTransfer?.files??[]);
   if(!files.length&&!hasFiles(event))return;
   event.preventDefault();
   stop();
   if(inside(event))void uploadCurrent.current(files);
  }
  window.addEventListener('dragover',dragOver);
  window.addEventListener('dragleave',leave);
  window.addEventListener('dragend',stop);
  window.addEventListener('drop',drop);
  return ()=>{
   stop();
   window.removeEventListener('dragover',dragOver);
   window.removeEventListener('dragleave',leave);
   window.removeEventListener('dragend',stop);
   window.removeEventListener('drop',drop);
  };
 },[disabled,pane]);
 useEffect(()=>{
  if(!pane||paneMode==='files'){setChartFile(null);setChartDataset(null);setEditing(false);setRemoveConfirm(null)}
  if(!pane||paneMode==='dataset'){setViewFile(null);setRemoveFileConfirm(null)}
 },[pane,paneMode]);
 useEffect(()=>{
  if(!viewFile)return;
  let active=true;
  setSourceImage('');
  if(viewFile.format!=='pdf'&&viewFile.sections.length)void inspect();
  if(viewFile.format==='pdf'){
   const page=Number(viewFile.sections[section-1]?.label.match(/^Page (\d+)$/)?.[1]);
   if(Number.isInteger(page))void api('/api/file-chart-page',{artefact,fileId:viewFile.id,page})
    .then(result=>{if(active)setSourceImage(result.png)},error=>{if(active)setError(error.message)});
  }
  return ()=>{active=false};
 },[artefact,viewFile,section]);
 function selectFile(id:string){
  gridRequest.current++;
  savedRequest.current++;
  setSaved(null);
  setFileId(id);
  setSection(1);
  setGrid(null);
  const file=inventory.files.find(item=>item.id===id);
  setRecipe(file?JSON.stringify({section:1,startRow:1,endRow:file.sections[0]?.rows??1,columns:[{key:'value',column:1,type:'text'}]},null,2):'');
  setPreview(null);
 }

 function newDataset(id:string){
  selectFile(id);
  setName('');
  setSelectedRecipe(null);
  setMode('live');
  setEditing(true);
 }

 async function inspectSaved(name:string,offset=0,grouped=inventory.datasets.some(dataset=>dataset.name===name&&dataset.kind==='chart')){
  const request=++savedRequest.current;
  setOpenDataset(name);setError('');
  try{
   const page=await api('/api/query',{artefact,query:{dataset:'uploaded-file',name,offset,limit:10,...(grouped?{shape:'series'}:{})}});
   if(mounted.current&&savedRequest.current===request)setSaved({name,offset,page:{...page,grouped}});
  }catch(error){if(mounted.current&&savedRequest.current===request)setError((error as Error).message)}
 }

 function editDataset(dataset:Dataset){
  if(dataset.kind==='chart'){
   const file=inventory.files.find(item=>item.id===dataset.fileId);
   if(file){setOpenChartDraft(false);setChartDataset(dataset);setChartFile(file)}
   return;
  }
  selectDataset(dataset);
 }
 function createDataset(file:Upload){
  setEditing(false);setRemoveConfirm(null);
  if(file.format==='pdf'){setOpenChartDraft(false);setChartDataset(null);setChartFile(file);return}
  newDataset(file.id);
 }
 function selectDataset(dataset:Dataset){
  setRemoveConfirm(null);
  gridRequest.current++;
  setEditing(true);
  setFileId(dataset.fileId);
  setSection((dataset.spec as {section:number}).section);
  setGrid(null);
  setName(dataset.name);
  setSelectedRecipe({name:dataset.name,version:dataset.version});
  setMode(dataset.mode);
  setRecipe(JSON.stringify(dataset.spec,null,2));
  setPreview(null);
  setSaved(null);
  savedRequest.current++;setOpenDataset(null);
 }

 async function inspect(startRow=1){
  const request=++gridRequest.current;
  setError('');
  try{
   const result=await api('/api/artefact-file-read',{artefact,fileId,section,startRow,limit:10});
   if(mounted.current&&gridRequest.current===request)setGrid(result);
  }catch(error){if(mounted.current)setError((error as Error).message)}
 }

 async function configure(previewOnly:boolean){
  if(inFlight.current||disabled||nameIssue)return;
  inFlight.current=true;
  setPending(true);
  setError('');
  setNotice('');
  try{
   const result=await api('/api/file-datasets',{artefact,name,fileId,spec:JSON.parse(recipe),mode,expectedVersion:version,preview:previewOnly});
   if(!mounted.current)return;
   setPreview(result);
   if(!previewOnly){
    setSelectedRecipe(null);setEditing(false);setPreview(null);
    await refresh();
    void inspectSaved(name);
    setNotice('');
   }
  }catch(error){if(mounted.current)setError((error as Error).message)}
  finally{inFlight.current=false;if(mounted.current)setPending(false)}
 }

 async function remove(dataset:Dataset){
  if(disabled||inFlight.current)return;
  inFlight.current=true;
  setPending(true);setError('');setNotice('');
  try {
   await api('/api/file-datasets/remove',{artefact,name:dataset.name,expectedVersion:dataset.version});
   savedRequest.current++;
   setInventory(current=>({...current,datasets:current.datasets.filter(item=>item.name!==dataset.name)}));
   setEditing(false);setSaved(null);setOpenDataset(null);setSelectedRecipe(null);setRemoveConfirm(null);
   setNotice('Removed dataset '+dataset.name);
  }catch(error){setError((error as Error).message)}
  finally{inFlight.current=false;setPending(false)}
 }

 async function deleteFile(file:Upload){
  if(disabled||inFlight.current)return;
  inFlight.current=true;
  setPending(true);setError('');setNotice('');
  try{
   await api('/api/artefact-files/remove',{artefact,fileId:file.id});
   setInventory(current=>({...current,files:current.files.filter(item=>item.id!==file.id)}));
   if(viewFile?.id===file.id){setViewFile(null);setGrid(null);gridRequest.current++}
   setRemoveFileConfirm(null);
   setNotice('Removed file '+file.name);
  }catch(error){setError((error as Error).message)}
  finally{inFlight.current=false;setPending(false)}
 }

 return <div className="artefact-file-toolbar" ref={toolbar}>
  <input ref={picker} type="file" aria-label="Choose Spark files" accept=".pdf,.md,.csv,.xls,.xlsx,.pptx,.docx" multiple hidden
   onChange={event=>{void upload(Array.from(event.currentTarget.files??[]));event.currentTarget.value=''}}/>
  {!pane&&pending&&<span role="status">Uploading files…</span>}
  {!pane&&notice&&<span role="status">{notice}</span>}
  {!pane&&error&&<p role="alert">{error}</p>}
  {pane&&createPortal(<section className={'artefact-files dataset-pane'+(chartFile?' dataset-chart-open':'')} aria-label={paneMode==='files'?'Spark files':'Spark datasets'}>
   {paneMode==='files'?<>
    <header className="artefact-files-header"><h2>Files</h2>
     <button type="button" disabled={disabled||pending} onClick={()=>picker.current?.click()}><Paperclip size={15} aria-hidden="true"/>Add files</button>
    </header>
    <div className="artefact-files-body">
     {!inventory.files.length&&<p>No uploaded files yet.</p>}
     {!!inventory.files.length&&<ul aria-label="Uploaded files">{inventory.files.map(file=><li key={file.id}>
      <div className="artefact-file-actions"><span>{file.name}</span>
       <button type="button" aria-label={'View '+file.name} onClick={()=>{selectFile(file.id);setViewFile(file)}}>View</button>
       <button type="button" aria-label={'Remove '+file.name} disabled={disabled||pending} onClick={()=>setRemoveFileConfirm(file.id)}>Remove</button>
      </div>
      {removeFileConfirm===file.id&&<div className="artefact-file-actions">
       {inventory.datasets.some(dataset=>dataset.fileId===file.id)?<><p>Remove the datasets that use this file first.</p></>:<>
        <p>Remove this file from the Spark?</p>
        <button type="button" disabled={disabled||pending} onClick={()=>void deleteFile(file)}>Confirm file removal</button></>}
       <button type="button" onClick={()=>setRemoveFileConfirm(null)}>Cancel</button>
      </div>}
     </li>)}</ul>}
     {viewFile&&<fieldset><legend>{viewFile.name}</legend>
      {viewFile.sections.length>0&&<div className="artefact-file-actions"><label>Source section <select aria-label="File source section" value={section} onChange={event=>{
       gridRequest.current++;setSection(Number(event.target.value));setGrid(null);
      }}>{viewFile.sections.map((part,index)=><option key={index} value={index+1}>{part.label}</option>)}</select></label>
       <button type="button" onClick={()=>void inspect()}>View text</button>
      </div>}
      {sourceImage&&<img className="file-source-image" alt={viewFile.sections[section-1]?.label} src={'data:image/png;base64,'+sourceImage}/>}
      {!viewFile.sections.length&&<p>No text sections found.</p>}
      {grid&&<><pre>{grid.rows.map((row:{row:number;text:string})=>row.row+'  '+row.text).join('\n')}</pre>
       {grid.nextRow&&<button type="button" onClick={()=>void inspect(grid.nextRow)}>Next text rows</button>}</>}
     </fieldset>}
     {notice&&<p role="status">{notice}</p>}
     {error&&<p role="alert">{error}</p>}
    </div>
   </>:!chartFile?<><header className="artefact-files-header"><h2>Datasets</h2></header>
   <div className="artefact-files-body">
   {!inventory.files.length&&<p>No source files yet. <button type="button" onClick={onFiles}>Open Files</button></p>}
   {!!inventory.files.length&&<ul aria-label="Datasets by source file">{inventory.files.map(file=>{
    const datasets=inventory.datasets.filter(dataset=>dataset.fileId===file.id);
    const drafts=inventory.chartDrafts?.filter(draft=>draft.fileId===file.id)??[];
    return <li key={file.id} className="dataset-file-group">
     <div className="artefact-file-actions"><span>{file.name}</span>
      <button type="button" disabled={disabled||pending} onClick={()=>createDataset(file)}>New dataset<span className="sr-only"> from {file.name}</span></button>
     </div>
     {drafts.map(draft=><div className="artefact-file-actions" key={draft.fileId}>
      <strong>{draft.names.join(', ')||'PDF extraction'}</strong><small>Draft · Page {draft.page}</small>
      <button type="button" disabled={disabled||pending} onClick={()=>{
       setChartDataset(null);setOpenChartDraft(true);setChartFile(file);
      }}>Review draft</button>
     </div>)}
     {!datasets.length&&!drafts.length&&<small>No datasets</small>}
     {!!datasets.length&&<ul aria-label={'Datasets from '+file.name}>{datasets.map(dataset=><li key={dataset.name}>
      <div className="artefact-file-actions"><strong>{dataset.name}</strong><small>{dataset.mode==='snapshot'?'Snapshot':'Live'}</small>
       <button type="button" aria-label={(openDataset===dataset.name?'Hide data for ':'View data for ')+dataset.name} aria-expanded={openDataset===dataset.name}
        onClick={()=>{if(openDataset===dataset.name){savedRequest.current++;setOpenDataset(null);setSaved(null)}else void inspectSaved(dataset.name)}}>{openDataset===dataset.name?'Hide data':'View data'}</button>
       <button type="button" aria-label={(dataset.reviewSource?'Review source for ':'Edit ')+dataset.name} disabled={disabled||pending} onClick={()=>editDataset(dataset)}>{dataset.reviewSource?'Review source':'Edit'}</button>
       <button type="button" aria-label={'Remove '+dataset.name} disabled={disabled||pending} onClick={()=>setRemoveConfirm(dataset.name)}>Remove</button>
      </div>
      {openDataset===dataset.name&&(saved?.name===dataset.name?<section className="saved-dataset-results" aria-label="Saved extraction results">
       <small>Available to this Spark · {saved.page.totalRows} {saved.page.grouped?'series':'rows'}{saved.page.provenance.periodUnit&&' · '+saved.page.provenance.periodUnit+' periods'}</small>
       {saved.page.provenance.warnings?.map((warning:string,index:number)=><p key={index}>{warning}</p>)}
       {saved.page.rows.length?<SavedDataTable rows={saved.page.rows}
        series={saved.page.grouped?saved.page.rows:undefined}
        columns={(dataset.spec as {columns?:{key:string}[]}).columns?.map(column=>column.key)}/>:<p>No rows</p>}
       {saved.page.provenance.footnotes?.length>0&&<details><summary>Footnotes</summary>
        <ul>{saved.page.provenance.footnotes.map((note:{marker:string;text:string|null})=>
         <li key={note.marker}>[{note.marker}] {note.text??'Definition outside selection'}</li>)}</ul>
       </details>}
       {(saved.offset>0||saved.page.nextOffset!==null)&&<div className="artefact-file-actions">
        <button type="button" disabled={!saved.offset} onClick={()=>void inspectSaved(dataset.name,Math.max(0,saved.offset-10))}>Previous</button>
        <span>{saved.offset+1}–{saved.offset+saved.page.rows.length} of {saved.page.totalRows}</span>
        <button type="button" disabled={saved.page.nextOffset===null} onClick={()=>void inspectSaved(dataset.name,saved.page.nextOffset)}>Next</button>
       </div>}
      </section>:!error&&<p role="status">Loading data…</p>)}
      {removeConfirm===dataset.name&&<div className="artefact-file-actions"><span>Remove {dataset.name}?</span>
       <button type="button" disabled={disabled||pending} onClick={()=>void remove(dataset)}>Confirm removal</button>
       <button type="button" onClick={()=>setRemoveConfirm(null)}>Cancel</button>
      </div>}
     </li>)}</ul>}
    </li>;
   })}</ul>}
  {editing&&<fieldset disabled={disabled||pending}>
   <legend>{selectedRecipe?.name??'New dataset'}</legend>
   <label>File <select aria-label="File" value={fileId} onChange={event=>selectFile(event.target.value)}>
    <option value="">Choose a file</option>
    {inventory.files.map(file=><option key={file.id} value={file.id}>{file.name}</option>)}
   </select></label>
   {fileId&&<div className="artefact-file-actions">
    <label>Source section <select aria-label="Source section" value={section} onChange={event=>{gridRequest.current++;setSection(Number(event.target.value));setGrid(null)}}>
     {inventory.files.find(file=>file.id===fileId)?.sections.map((part,index)=>
      <option key={index} value={index+1}>{index+1}. {part.label} ({part.rows} rows)</option>)}
    </select></label>
    <button type="button" onClick={()=>void inspect()}>Inspect source rows</button>
   </div>}
   {grid&&<><pre>{grid.rows.map((row:{row:number;text:string})=>row.row+'  '+row.text).join('\n')}</pre>
    {grid.nextRow&&<button type="button" onClick={()=>void inspect(grid.nextRow)}>Next source rows</button>}</>}
   <label>Dataset name <input value={name} aria-invalid={!!name&&!!nameIssue} aria-describedby={name&&nameIssue?nameIssueId:undefined}
    onChange={event=>{setName(normalizeDatasetName(event.target.value));setPreview(null)}} placeholder="sales_actuals"/>
    {name&&nameIssue&&<small className="dataset-name-error" id={nameIssueId}>{nameIssue}</small>}
   </label>
   <label>Data mode <select aria-label="Data mode" value={mode} onChange={event=>{setMode(event.target.value as Dataset['mode']);setPreview(null)}}>
    <option value="live">Live</option><option value="snapshot">Snapshot</option>
   </select></label>
   <label>Extraction recipe <textarea rows={8} value={recipe} onChange={event=>{setRecipe(event.target.value);setPreview(null)}} spellCheck={false}/></label>
   <div className="artefact-file-actions">
    <button type="button" disabled={!!nameIssue||!fileId||!recipe} onClick={()=>void configure(true)}>Preview rows</button>
    <button type="button" disabled={!!nameIssue||!preview||preview.status==='needs_review'} onClick={()=>void configure(false)}>Save dataset</button>
   </div>
   {preview&&<><p>{preview.totalRows} rows · {preview.status.replaceAll('_',' ')}</p>
    {preview.warnings?.map((warning:string,index:number)=><p key={index}>{warning}</p>)}
    {!!preview.rows?.length&&<SavedDataTable rows={preview.rows} columns={Object.keys(preview.rows[0]).filter(key=>key!=='id'&&key!=='source')}/>}</>}
  </fieldset>}
  {notice&&<p role="status">{notice}</p>}
  {error&&<p role="alert">{error}</p>}
  </div></>:<ChartReview artefact={artefact} fileId={chartFile.id} fileName={chartFile.name} existing={chartDataset?{name:chartDataset.name,version:chartDataset.version,page:(chartDataset.spec as {section:number}).section,region:chartDataset.region,textRegion:chartDataset.textRegion,partitioned:chartDataset.partitioned}:null} pageNumbers={chartFile.sections.map(part=>Number(part.label.replace('Page ',''))).filter(Number.isInteger)}
   openDraft={openChartDraft} reservedNames={inventory.datasets.map(dataset=>dataset.name)} api={api} onClose={()=>{setChartFile(null);setChartDataset(null)}} onSaved={(datasets:Dataset[])=>{
    const names=new Set(datasets.map(dataset=>dataset.name));
    setInventory(current=>({...current,datasets:[...current.datasets.filter(item=>!names.has(item.name)),...datasets]}));
    void refresh().catch(error=>{if(mounted.current)setError(error.message)});
    setEditing(false);setNotice(datasets.length>1?'Saved '+datasets.length+' datasets':'');
    if(datasets.length===1)void inspectSaved(datasets[0].name,0,true);
    else{savedRequest.current++;setOpenDataset(null);setSaved(null)}
   }}/> }
  </section>,pane)}
 </div>;
}
