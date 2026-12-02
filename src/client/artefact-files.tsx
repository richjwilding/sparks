import {ReviewControl} from './review-tracker';
import {DataCoverage} from './data-acquisition';
import {SourceFileLink} from './source-file-link';
import {HtmlSourceReview} from './html-source-review';
import {ChartReview,datasetNameIssue,normalizeDatasetName,scaleOptions,shownValue,unitBadge,unitOption,unitOptions,type Measurement} from './chart-review';
import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Paperclip,Search,Workflow,Layers3,Table2,ArrowRight,FileText,Database} from 'lucide-react';
import {PythonAnalysisReview} from './python-analysis';
import {FileScanBadge,FileSecurityPanel,type ScanReceipt} from './file-security';

type Upload={pdfCoverage?:{pages:number;missing:{from:number;to:number}[]};malwareScan?:ScanReceipt;source?:{kind:string;url?:string;connector?:string;uri?:string;importedAt?:string;malwareScan?:string};id:string;name:string;format:string;sections:{label:string;rows:number}[]};
function missingPdfPages(file:Upload){
 const missing=file.pdfCoverage?.missing;
 return missing?.length?`PDF text unavailable on pages ${missing.map(({from,to})=>from===to?String(from):`${from}–${to}`).join(', ')}.`:'';
}
type Dataset={provisional?:{origin:string;reason:string};provisionalEvidence?:unknown[];acceptanceStatus?:string;checksCount?:number;rowCount?:number;flagged?:boolean;kind?:string;name:string;fileId?:string;fileIds?:string[];mode:'live'|'snapshot';version:number;region?:[number,number,number,number]|null;textRegion?:[number,number,number,number]|null;partitioned?:boolean;reviewSource?:boolean;spec:unknown};
type ExtractionPlan={brief:string;target:string;version:number;fields:{id:string;label:string}[];sources:{fileId:string;subject:string}[];coverage:{fieldId:string;fileId:string;status:string;reason:string|null;searches:unknown[];captures:unknown[]}[]};
type Inventory={extractionPlan?:ExtractionPlan|null;files:Upload[];datasets:Dataset[];chartDrafts?:{fileId:string;page:number;names:string[]}[]};
type Api=(path:string,body?:unknown)=>Promise<any>;
const empty:Inventory={files:[],datasets:[]};

type SavedEntry=Parameters<typeof shownValue>[0]&{period:string;periodLabel?:string};
type SavedSeries={id:string;label:string;entries:SavedEntry[]};
type TableRow=Record<string,string|number|boolean|null>;
type RecipeColumn={key:string;title?:string;type?:string;measurement?:Measurement};
const displayValue=(value:TableRow[string]|undefined)=>value==null?'—':typeof value==='number'?value.toLocaleString(undefined,{maximumSignificantDigits:15}):String(value);

type Issue={issue:string;row?:number;column?:number;field?:string;resultOffset?:number};
type WarningTarget={field:string;row:number};
function ExtractionWarnings({warnings,total=warnings?.length??0,load,onJump}:{warnings?:unknown[];total?:number;
 load?:(offset:number)=>Promise<{warnings:unknown[]}>;onJump?:(issue:Issue)=>void}){
 const [open,setOpen]=useState(false),[offset,setOffset]=useState(0);
 const [items,setItems]=useState<unknown[]>([]),[error,setError]=useState('');
 const latest=useRef(load);latest.current=load;
 useEffect(()=>{
  if(!open)return;
  let active=true;setError('');setItems([]);
  if(latest.current)latest.current(offset).then(data=>{if(active)setItems(data.warnings)},e=>{if(active)setError(e.message)});
  else setItems((warnings??[]).slice(offset,offset+8));
  return ()=>{active=false};
 },[open,offset,warnings]);
 if(!total)return null;
 return <div className="extraction-warnings"><button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>
  {open?'▾':'▸'} {total} extraction {total===1?'warning':'warnings'}</button>
  {open&&<>{error?<p role="alert">{error}</p>:<ul>{items.map((item,i)=>{
   const w=typeof item==='string'?{issue:item}:item as Issue;
   if(!w?.issue)return null;
   const location=[w.row&&'Row '+w.row,w.column&&'Column '+w.column].filter(Boolean).join(', ');
   const label=(location?location+' · ':'')+w.issue;
   return <li key={i}>{onJump&&w.field&&w.resultOffset!=null?<button type="button" onClick={()=>onJump(w)}>{label}</button>:label}</li>;
  })}</ul>}{total>8&&<nav aria-label="Warning pages"><button disabled={!offset} onClick={()=>setOffset(offset-8)}>Previous warnings</button>
   <small>{offset+1}–{Math.min(offset+8,total)} of {total}</small>
   <button disabled={offset+8>=total} onClick={()=>setOffset(offset+8)}>Next warnings</button></nav>}</>}
 </div>;
}

function SavedDataTable({rows,series,columns,previewColumns,editHeader,target}:{rows:TableRow[];series?:SavedSeries[];
 columns?:RecipeColumn[];previewColumns?:RecipeColumn[];target?:WarningTarget;editHeader?:(column:RecipeColumn,index:number)=>React.ReactNode}){
 const selected=useRef<HTMLTableCellElement>(null);
 useLayoutEffect(()=>{if(target){selected.current?.focus({preventScroll:true});selected.current?.scrollIntoView({block:'nearest',inline:'nearest'})}},[rows,target]);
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
   {columns?.map((column,index)=><th scope="col" key={column.key}>{editHeader?editHeader(column,index):<>{column.title?.trim()||column.key}
    {column.measurement&&<small> {column.measurement.unit==='number'&&column.measurement.sourceUnit?column.measurement.sourceUnit:unitBadge(column.measurement)}{column.measurement.scale!==1&&' '+scaleOptions.find(([scale])=>scale===column.measurement?.scale)?.[1]}</small>}</>}
   </th>)}</tr></thead><tbody>
   {rows.map((row,index)=><tr key={index}>{columns?.map(column=>{
    const value=row[column.key];
    const measurement=previewColumns?previewColumns.find(item=>item.key===column.key)?.measurement:column.measurement;
    const highlight=target?.row===index&&target.field===column.key;
    return <td key={column.key} ref={highlight?selected:undefined} tabIndex={highlight?-1:undefined} className={highlight?'warning-target':undefined}>{displayValue(typeof value==='number'&&measurement?shownValue({value,measurement}):value)}</td>;
   })}</tr>)}
  </tbody></table>}
 </div>;
}

type ComposeInput={dataset:string;fields?:Record<string,string>;constants?:Record<string,TableRow[string]>};
type CombinedSpec={columns:{key:string}[];keyFields:string[];inputs:ComposeInput[]};
type Reading={id:string;value:TableRow[string];reported?:TableRow[string];label?:string;dataset:string;
 measurement?:{unit:string;currency?:string;scale:number;sourceUnit?:string};source:{fileId:string;section:number;row:number;column?:number;page?:number;region?:number[];label:string}};
type CombinedCell={accepted:string|null;conflict:boolean;decision?:{user:string;at:string};readings:Reading[]};
type CombinedRow={id:string;cells:Record<string,CombinedCell>};
type CombinedPage={version:number;columns:{key:string}[];rows:CombinedRow[];totalRows:number;nextOffset:number|null};

type SourceGrid={rows:{row:number;cells:TableRow[string][]}[];totalRows:number;nextRow:number|null};
function SheetEvidence({artefact,dataset,file,api,onClose,onAdjust}:{artefact:string;dataset:Dataset;file:Upload;api:Api;onClose:()=>void;onAdjust:()=>void}){
 const spec=dataset.spec as {section:number;startRow:number;columns:(RecipeColumn&{column:number;fromText?:{row:number}})[];delimiter?:string;splitColumns?:unknown};
 const [start,setStart]=useState(Math.floor(((spec.startRow||1)-1)/100)*100+1),[offset,setOffset]=useState(0);
 const [sheet,setSheet]=useState<SourceGrid|null>(null),[page,setPage]=useState<any>(null),[error,setError]=useState(''),[sourceError,setSourceError]=useState('');
 const [focus,setFocus]=useState<{row:number;column?:number}|null>(null),[pane,setPane]=useState('data');
 const focused=useRef<HTMLTableCellElement>(null);
 useEffect(()=>{let live=true;setSheet(null);setSourceError('');api('/api/artefact-file-read',{artefact,fileId:file.id,section:spec.section,startRow:start,limit:100}).then(d=>{if(live)setSheet(d)},e=>{if(live)setSourceError(e.message)});return()=>{live=false}},[artefact,file.id,spec.section,start]);
 useEffect(()=>{let live=true;setPage(null);setError('');api('/api/query',{artefact,query:{dataset:'uploaded-file',name:dataset.name,offset,limit:100}}).then(d=>{if(!live)return;if(d.provenance.recipeVersion!==dataset.version){setError('The saved version changed. Reopen this dataset.');return}setPage(d)},e=>{if(live)setError(e.message)});return()=>{live=false}},[artefact,dataset.name,dataset.version,offset]);
 useEffect(()=>{focused.current?.scrollIntoView({block:'nearest',inline:'nearest'})},[sheet,focus]);
 function selectedSourceColumn(row:SourceGrid['rows'][number]){
  if(!focus||row.row!==focus.row)return;
  if(row.cells.length===1&&(spec.splitColumns||spec.delimiter))return 1;
  return focus.column;
 }
 return <section className="sheet-evidence" data-pane={pane}><header className="artefact-files-header"><button onClick={onClose}>← Datasets</button><div><h2>{dataset.name.replaceAll('_',' ')}</h2><SourceFileLink name={file.name} url={file.source?.url}/></div><button onClick={onAdjust}>Adjust extraction</button><ReviewControl itemKey={'dataset/'+dataset.name} version={dataset.version}/></header>
 <nav className="review-pane-tabs">{['document','data'].map(id=><button key={id} aria-pressed={pane===id} onClick={()=>setPane(id)}>{id==='document'?'Source rows':'Extracted data'}</button>)}</nav>
 <div className="sheet-evidence-columns"><section><h3>{file.sections[spec.section-1]?.label??'Source rows'}</h3><button disabled={start<=1} onClick={()=>setStart(Math.max(1,start-100))}>Previous source rows</button><button disabled={!sheet?.nextRow} onClick={()=>setStart(sheet!.nextRow!)}>Next source rows</button>
 {sourceError?<p role="alert">{sourceError}</p>:!sheet?<p role="status">Loading source rows…</p>:<table className="dataset-table"><tbody>{sheet.rows.map(r=><tr key={r.row} data-active={r.row===focus?.row}><th>{r.row}</th>{r.cells.map((v,i)=><td key={i} ref={i+1===selectedSourceColumn(r)?focused:undefined} data-active={i+1===selectedSourceColumn(r)}>{displayValue(v)}</td>)}</tr>)}</tbody></table>}</section>
 <section><h3>Extracted data</h3><button disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-100))}>Previous values</button><button disabled={page?.nextOffset==null} onClick={()=>setOffset(page.nextOffset)}>Next values</button>
 {error?<p role="alert">{error}</p>:!page?<p role="status">Loading saved values…</p>:<table className="dataset-table"><thead><tr>{spec.columns.map(c=><th key={c.key}>{c.title||c.key} {c.measurement&&unitBadge(c.measurement)}</th>)}</tr></thead><tbody>{page.rows.map((r:any)=><tr key={r.id}>{spec.columns.map(c=><td key={c.key}><button disabled={!r.source?.row} onClick={()=>{const row=c.fromText?.row??r.source.row;setFocus({row,column:c.column});setStart(Math.floor((row-1)/100)*100+1);setPane('document')}}>{displayValue(r[c.key])}</button></td>)}</tr>)}</tbody></table>}</section></div></section>;
}

const sourcePageSize=100;
function readingUnit(reading:Reading){
 const measurement=reading.measurement;
 return measurement?.currency||(measurement?.unit==='number'?measurement.sourceUnit:measurement?.unit)||'—';
}
function CombinedReview({artefact,dataset,files,api,disabled,onClose,onExtend}:{artefact:string;dataset:Dataset;files:Upload[];api:Api;disabled:boolean;onClose:()=>void;onExtend:()=>void}){
 const [mobilePane,setMobilePane]=useState<'values'|'source'>('values');
 const comparison=useRef<HTMLElement>(null);
 const [page,setPage]=useState<CombinedPage|null>(null),[offset,setOffset]=useState(0);
 const [filter,setFilter]=useState(''),[conflicts,setConflicts]=useState(false),[refresh,setRefresh]=useState(0);
 const [selected,setSelected]=useState<{row:string;field:string;reading:string}|null>(null);
 const [showRowSources,setShowRowSources]=useState<string|null>(null);
 const [source,setSource]=useState<{png?:string;text?:string;boxes?:number[][];grid?:SourceGrid}|null>(null);
 const [sourcePage,setSourcePage]=useState<{reading:string;start:number}|null>(null);
 const [size,setSize]=useState<[number,number]>([1,1]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const viewport=useRef<HTMLDivElement>(null);
 const cell=page?.rows.find(row=>row.id===selected?.row)?.cells[selected?.field??''];
 const reading=cell?.readings.find(item=>item.id===selected?.reading);
 const file=files.find(item=>item.id===reading?.source.fileId);
 const sourceStart=sourcePage&&sourcePage.reading===reading?.id?sourcePage.start:
  Math.floor(Math.max(0,(reading?.source.row??1)-1)/sourcePageSize)*sourcePageSize+1;
 const visibleFields=page?.columns.filter(({key})=>!['method','quality'].includes(key))??[];
 const spec=dataset.spec as CombinedSpec;
 const matchingFields=spec.keyFields;
 const pivot=matchingFields.length===2&&matchingFields.includes('series')&&matchingFields.includes('category')&&
  spec.columns.filter(({key})=>!['method','quality'].includes(key)).every(({key})=>['series','category','value'].includes(key))&&
  spec.columns.some(({key})=>key==='value');
 const bySeries=new Map<TableRow[string],Map<TableRow[string],CombinedRow>>(),periods=new Set<TableRow[string]>();
 if(pivot)for(const row of page?.rows??[]){
  const series=row.cells.series?.readings[0]?.value,period=row.cells.category?.readings[0]?.value;
  if(series==null||period==null)continue;
  const entries=bySeries.get(series)??new Map<TableRow[string],CombinedRow>();
  entries.set(period,row);bySeries.set(series,entries);periods.add(period);
 }
 const periodHeaders=[...periods].sort((a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true}));
 const legacyGrouped=visibleFields.some(({key})=>key==='category')&&!matchingFields.includes('category')&&
  page?.rows.some(row=>row.cells.category?.conflict);
 const sourceWidth=Math.max(0,...(source?.grid?.rows.map(row=>row.cells.length)??[]));
 useEffect(()=>{
  let active=true;
  void api('/api/file-datasets/review-combined',{artefact,name:dataset.name,offset,limit:pivot?100:15,conflicts,...(filter?{fileId:filter}:{})})
   .then(result=>{if(active)setPage(result)},error=>{if(active)setError(error.message)});
  return ()=>{active=false};
 },[artefact,dataset.name,offset,filter,conflicts,refresh,pivot]);
 useEffect(()=>{
  let active=true;
  setSource(null);setSize([1,1]);
  if(!reading||!file)return;
  const {fileId,section,row,region,column}=reading.source;
  const pdfPage=reading.source.page??Number(file.sections[section-1]?.label.replace(/^Page /,''));
  const task=file.format==='pdf'&&Number.isInteger(pdfPage)
   ?Promise.all([api('/api/file-chart-page',{artefact,fileId,page:pdfPage}),
      region?Promise.resolve(null):api('/api/file-chart-layout',{artefact,fileId,page:pdfPage}).catch(()=>null)])
     .then(([image,layout])=>{
      const cells:{box:number[];column:number}[]=layout?.rows.find((item:{row:number})=>item.row===row)?.cells??[];
      const exact=cells.find(cell=>cell.column===Number(column)-1);
      return {png:image.png,boxes:region?[region]:exact?[exact.box]:cells.map(cell=>cell.box)};
     })
   :['csv','json','xls','xlsx'].includes(file.format)
    ?api('/api/artefact-file-read',{artefact,fileId,section,startRow:sourceStart,limit:sourcePageSize}).then(grid=>({grid}))
    :api('/api/artefact-file-read',{artefact,fileId,section,row}).then(result=>({text:result.text}));
  void task.then(result=>{if(active)setSource(result)},error=>{if(active)setError(error.message)});
  return ()=>{active=false};
 },[artefact,reading?.id,file?.id,sourceStart]);
 useEffect(()=>{
  const pane=viewport.current;
  if(!pane||!source)return;
  const highlight=pane.querySelector(source.grid?'[data-source-selected]':'.chart-cell-highlight');
  if(source.grid||size[0]>1){
   if(highlight)pane.scrollTop+=highlight.getBoundingClientRect().top-pane.getBoundingClientRect().top-30;
   else pane.scrollTop=0;
  }
 },[source,size]);
 async function accept(item:Reading){
  if(!selected||!page)return;
  setBusy(true);setError('');
  try{
   await api('/api/file-datasets/review-combined',{artefact,name:dataset.name,rowId:selected.row,field:selected.field,readingId:item.id,expectedVersion:page.version});
   setRefresh(value=>value+1);
  }catch(error){setError((error as Error).message)}
  finally{setBusy(false)}
 }
 useEffect(()=>{if(selected)comparison.current?.scrollIntoView({block:'nearest'})},[selected?.row,selected?.field]);
 function openReading(location:{row:string;field:string;reading:string}){
  setSourcePage(null);setSelected(location);
 }
 function changeFilter(){setOffset(0);setSelected(null);setShowRowSources(null);setError('')}
 function renderValue(row:CombinedRow,key:string){
  const value=row.cells[key],accepted=value?.readings.find(item=>item.id===value.accepted);
  const preferred=(filter?value?.readings.find(item=>item.source.fileId===filter):undefined)??accepted??value?.readings[0];
  const sourceCount=new Set(value?.readings.map(item=>item.source.fileId)).size;
  const unsettled=value?.conflict&&!value.decision;
  const choices=unsettled?[...new Map(value.readings.map(item=>[JSON.stringify([item.value,readingUnit(item)]),item])).values()]:[];
  return unsettled?<div className="combined-conflict">
   <small>Choose a reading</small>
   {choices.map(item=><button type="button" key={item.id} aria-pressed={selected?.reading===item.id}
    aria-label={'Compare '+displayValue(item.value)+' for '+key}
    onClick={()=>openReading({row:row.id,field:key,reading:item.id})}>
    {displayValue(item.value)} {readingUnit(item)==='—'?'':readingUnit(item)}
   </button>)}
  </div>:preferred?<button type="button" className="combined-cell"
   aria-pressed={selected?.row===row.id&&selected?.field===key}
   onClick={()=>{setError('');openReading({row:row.id,field:key,reading:preferred.id})}}>
   {displayValue((accepted??preferred).value)}
   {sourceCount>1&&<small>{sourceCount} sources</small>}
  </button>:'—';
 }
 return <section className="combined-review" data-pane={mobilePane} aria-label="Review combined dataset">
  <header className="artefact-files-header"><div className="artefact-file-actions"><button type="button" onClick={onClose}>← Datasets</button>
   <h2>{dataset.name}</h2><ReviewControl itemKey={'dataset/'+dataset.name} version={dataset.version}/><button type="button" disabled={disabled} onClick={onExtend}>Edit merge</button></div></header>
  {error&&<p role="alert">{error}</p>}
  <nav className="review-pane-tabs" aria-label="Merge review views"><button aria-pressed={mobilePane==='values'} onClick={()=>setMobilePane('values')}>Merged values</button><button aria-pressed={mobilePane==='source'} disabled={!reading} onClick={()=>setMobilePane('source')}>Source evidence</button></nav>
  <div className="combined-review-columns">
   <section className="combined-source" aria-label="Value source">
    {reading&&file?<><header><strong>{file.name}</strong><small>{reading.source.label} · Row {reading.source.row}</small></header>
     {source?.grid&&<div className="artefact-file-actions combined-source-pagination" aria-label="Source pagination">
      <button type="button" disabled={sourceStart===1} onClick={()=>setSourcePage({reading:reading.id,start:Math.max(1,sourceStart-sourcePageSize)})}>Previous source rows</button>
      <small>{source.grid.rows[0]?.row??0}–{source.grid.rows.at(-1)?.row??0} of {source.grid.totalRows}</small>
      <button type="button" disabled={source.grid.nextRow===null} onClick={()=>setSourcePage({reading:reading.id,start:source.grid?.nextRow??1})}>Next source rows</button>
     </div>}
     <div ref={viewport} className="combined-source-document">
      {source?.png?<div className="chart-review-page">
       <img alt={file.name+' '+reading.source.label} src={'data:image/png;base64,'+source.png} onLoad={event=>setSize([event.currentTarget.naturalWidth,event.currentTarget.naturalHeight])}/>
       {size[0]>1&&source.boxes?.map(([x,y,w,h],index)=><span key={index} className="chart-cell-highlight" aria-hidden="true"
        style={{left:x/size[0]*100+'%',top:y/size[1]*100+'%',width:w/size[0]*100+'%',height:h/size[1]*100+'%'}}/>)}
      </div>:source?.grid?<table className="dataset-table combined-source-grid" aria-label="Source rows">
       <thead><tr><th scope="col">Row</th>{Array.from({length:sourceWidth},(_,index)=><th scope="col" key={index}>Column {index+1}</th>)}</tr></thead>
       <tbody>{source.grid.rows.map(row=>{
        const matched=row.row===reading.source.row;
        return <tr key={row.row} data-source-selected={matched||undefined}><th scope="row">{row.row}</th>
         {Array.from({length:sourceWidth},(_,index)=><td key={index}
          data-source-cell={matched&&reading.source.column===index+1||undefined}>{displayValue(row.cells[index])}</td>)}
        </tr>;
       })}</tbody>
      </table>:source?.text?<pre>{source.text}</pre>:<p>Loading source…</p>}
     </div>
    </>:<p>Select a value to open its source.</p>}
   </section>
   <section className="combined-values" aria-label="Combined values">
    <h3>Merged dataset</h3>
    {legacyGrouped&&<p role="status">Several years were grouped into one row. Edit the merge and include category in the matching fields.</p>}
    <p className="combined-review-help">Select a value to see its source. Choose a highlighted reading to compare or accept it.</p>
    <div className="artefact-file-actions">
     <label>Source file <select value={filter} onChange={event=>{changeFilter();setFilter(event.target.value)}}>
      <option value="">All sources</option>{files.filter(file=>dataset.fileIds?.includes(file.id)).map(file=><option key={file.id} value={file.id}>{file.name}</option>)}
     </select></label>
     <label><span><input type="checkbox" checked={conflicts} onChange={event=>{changeFilter();setConflicts(event.target.checked)}}/> Needs review</span></label>
    </div>
    {cell&&selected&&<section ref={comparison} className="combined-readings" aria-label="Source readings">
     <header><h3>Compare sources for {selected.field}</h3><p>{cell.accepted?('Value in use: '+displayValue(cell.readings.find(item=>item.id===cell.accepted)?.value)): 'No value selected'}{cell.decision&&' · Chosen by '+cell.decision.user+' on '+new Date(cell.decision.at).toLocaleDateString()}</p></header>
     <div className="dataset-table-scroll"><table className="dataset-table" aria-label="Compare source readings">
      <thead><tr><th scope="col">Value</th><th scope="col">Unit</th><th scope="col">Reported</th><th scope="col">Source</th><th scope="col">Decision</th></tr></thead>
      <tbody>{cell.readings.map(item=><tr key={item.id} data-source-selected={item.id===reading?.id||undefined}>
       <td>{displayValue(item.value)}</td><td>{readingUnit(item)}</td><td>{displayValue(item.reported)}</td>
       <td><button type="button" aria-pressed={item.id===reading?.id} onClick={()=>{openReading({...selected,reading:item.id});setMobilePane('source')}}>
        {files.find(file=>file.id===item.source.fileId)?.name??item.dataset}
       </button>{item.label&&<small className="combined-source-label">{item.label}</small>}</td>
       <td>{item.id===cell.accepted?<strong className="reading-in-use">In use</strong>:cell.conflict&&<button type="button"
        disabled={disabled||busy} aria-label={'Accept '+displayValue(item.value)+' from '+(files.find(file=>file.id===item.source.fileId)?.name??item.dataset)}
        onClick={()=>void accept(item)}>Use this value</button>}</td>
      </tr>)}</tbody>
     </table></div>
    </section>}
    {page&&<><div className="dataset-table-scroll">
     {pivot?<table className="dataset-table combined-pivot" aria-label="Merged series by period">
      <thead><tr><th scope="col">Series</th>{periodHeaders.map(period=><th scope="col" key={JSON.stringify(period)}>{String(period)}</th>)}</tr></thead>
      <tbody>{[...bySeries].map(([series,entries])=><tr key={JSON.stringify(series)}><th scope="row">{String(series)}</th>
       {periodHeaders.map(period=>{
        const row=entries.get(period);
        return <td key={JSON.stringify(period)}>{row?renderValue(row,'value'):'—'}</td>;
       })}
      </tr>)}</tbody>
     </table>:<table className="dataset-table"><thead><tr><th scope="col">Sources</th>{visibleFields.map(({key})=><th scope="col" key={key}>{key==='category'?'Period':key}</th>)}</tr></thead>
      <tbody>{page.rows.map(row=><tr key={row.id}><td><button type="button" aria-label="Show row sources"
       aria-expanded={showRowSources===row.id} onClick={()=>setShowRowSources(current=>current===row.id?null:row.id)}>
       {new Set(Object.values(row.cells).flatMap(cell=>cell.readings.map(item=>item.source.fileId))).size} files
      </button></td>{visibleFields.map(({key})=>{
       return <td key={key}>{renderValue(row,key)}</td>;
      })}</tr>)}</tbody>
     </table>}
    </div>
    {!page.rows.length&&<p>No matching rows.</p>}
    {(offset>0||page.nextOffset!==null)&&<div className="artefact-file-actions">
     <button type="button" disabled={!offset} onClick={()=>{setSelected(null);setOffset(0)}}>First rows</button>
     <button type="button" disabled={page.nextOffset===null} onClick={()=>{setSelected(null);setOffset(page.nextOffset??0)}}>Next rows</button>
    </div>}</>}
    {showRowSources&&<div className="combined-readings" aria-label="Sources for this row">
     {[...new Map(Object.entries(page?.rows.find(row=>row.id===showRowSources)?.cells??{}).flatMap(([field,cell])=>
      cell.readings.map(item=>[item.source.fileId,{field,item}] as const))).values()].map(({field,item})=>
      <button type="button" key={item.source.fileId} onClick={()=>openReading({row:showRowSources,field,reading:item.id})}>
       {files.find(file=>file.id===item.source.fileId)?.name??item.dataset}
      </button>)}
    </div>}

   </section>
  </div>
 </section>;
}

function encoded(file:File):Promise<string>{
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onerror=()=>reject(new Error('Could not read '+file.name));
  reader.onload=()=>resolve(String(reader.result).split(',')[1]);
  reader.readAsDataURL(file);
 });
}

type PdfRegion=[number,number,number,number];
type PdfCandidate={page:number;kind:'table'|'figure'|'text-hit'|'text-block';region?:PdfRegion;captureRegion?:PdfRegion;caption?:string;footnotes?:string[];score?:number;signal?:string;labels?:string[];text?:string};
type CandidateAssessment={status:string;reason?:string;numericValues?:number;missingValues?:number;series?:string[];periods?:string[]};

function PdfFileViewer({artefact,file,section,onSection,api}:{artefact:string;file:Upload;section:number;onSection:(section:number)=>void;api:Api}){
 const page=Number(file.sections[section-1]?.label.match(/^Page (\d+)$/)?.[1]);
 const request=useRef(0);
 const [image,setImage]=useState<{page:number;png:string}|null>(null);
 const [size,setSize]=useState<[number,number]|null>(null);
 const [viewport,setViewport]=useState<[number,number]>([0,0]);
 const [zoom,setZoom]=useState(1);
 const [dragging,setDragging]=useState(false);
 const viewportRef=useRef<HTMLDivElement>(null),surfaceRef=useRef<HTMLDivElement>(null);
 const drag=useRef<{id:number;x:number;y:number;left:number;top:number}|null>(null);
 const zoomAnchor=useRef<{x:number;y:number;clientX:number;clientY:number}|null>(null);
 const fit=size&&viewport[0]&&viewport[1]?Math.min(viewport[0]/size[0],viewport[1]/size[1]):0;
 const [query,setQuery]=useState('');
 const [search,setSearch]=useState<{phrase:string;next:number|null;inspected:number;total:number}|null>(null);
 const [results,setResults]=useState<PdfCandidate[]|null>(null);
 const [index,setIndex]=useState(0);
 const [assessment,setAssessment]=useState<CandidateAssessment|null>(null);
 const [busy,setBusy]=useState('');
 const [error,setError]=useState('');
 const candidate=results?.[index];
 const pageRegions=(results??[]).flatMap((result,position)=>
  result.page===page&&result.region?[{region:result.region,position,kind:result.kind}]:[]);
 useEffect(()=>{
  if(!results||candidate?.page===page)return;
  const next=results.findIndex(result=>result.page===page);
  if(next!==-1){setIndex(next);setAssessment(null)}
 },[page,results,candidate?.page]);
 const pageReady=image?.page===page;
 useEffect(()=>{
  let active=true;
  if(Number.isInteger(page))void api('/api/file-chart-page',{artefact,fileId:file.id,page}).then(
   result=>{if(active){setSize(null);setImage({page,png:result.png})}},
   failure=>{if(active)setError(failure.message)});
  return ()=>{active=false};
 },[artefact,file.id,page]);
 useLayoutEffect(()=>{
  const node=viewportRef.current;
  if(!node)return;
  const measure=()=>setViewport([node.clientWidth,node.clientHeight]);
  const observer=new ResizeObserver(measure);
  observer.observe(node);measure();
  return ()=>observer.disconnect();
 },[]);
 function changeZoom(next:number,point?:{x:number;y:number}){
  const level=Math.max(1,Math.min(5,next)),pane=viewportRef.current,surface=surfaceRef.current;
  if(level===zoom||!pane||!surface)return;
  const bounds=pane.getBoundingClientRect(),imageBounds=surface.getBoundingClientRect();
  const clientX=point?.x??bounds.left+pane.clientWidth/2,clientY=point?.y??bounds.top+pane.clientHeight/2;
  if(imageBounds.width&&imageBounds.height)zoomAnchor.current={
   x:(clientX-imageBounds.left)/imageBounds.width,y:(clientY-imageBounds.top)/imageBounds.height,clientX,clientY};
  setZoom(level);
 }
 useLayoutEffect(()=>{
  const anchor=zoomAnchor.current,pane=viewportRef.current,surface=surfaceRef.current;
  zoomAnchor.current=null;
  if(!anchor||!pane||!surface)return;
  const bounds=surface.getBoundingClientRect();
  pane.scrollLeft+=bounds.left+anchor.x*bounds.width-anchor.clientX;
  pane.scrollTop+=bounds.top+anchor.y*bounds.height-anchor.clientY;
 },[zoom]);
 useEffect(()=>{
  const node=viewportRef.current;
  if(!node)return;
  const wheel=(event:WheelEvent)=>{
   if(!event.ctrlKey&&!event.metaKey)return;
   event.preventDefault();
   changeZoom(zoom*Math.exp(-event.deltaY/160),{x:event.clientX,y:event.clientY});
  };
  node.addEventListener('wheel',wheel,{passive:false});
  return ()=>node.removeEventListener('wheel',wheel);
 },[zoom]);
 function stopPan(event:React.PointerEvent){
  if(drag.current?.id!==event.pointerId)return;
  drag.current=null;setDragging(false);
 }
 useEffect(()=>()=>{request.current++},[]);
 function choose(next:PdfCandidate[],at:number){
  setIndex(at);setAssessment(null);
  const target=next[at]?.page;
  if(target===undefined)return;
  const match=file.sections.findIndex(item=>item.label==='Page '+target);
  if(match!==-1)onSection(match+1);
 }
 async function run(label:string,action:(token:number)=>Promise<void>){
  const token=++request.current;
  setBusy(label);setError('');
  try{await action(token)}
  catch(failure){if(request.current===token)setError((failure as Error).message)}
  finally{if(request.current===token)setBusy('')}
 }
 async function detect(token:number,imagesOnly=false){
  setSearch(null);setResults(null);setAssessment(null);
  const result=await api('/api/file-pdf-regions',{artefact,fileId:file.id,page,imagesOnly});
  if(request.current!==token)return;
  setResults(result.candidates);choose(result.candidates,0);
 }
 async function find(token:number,phrase:string,offset=0){
  setAssessment(null);
  const result=await api('/api/file-pdf-candidates',{artefact,fileId:file.id,query:phrase,pageOffset:offset,limit:180});
  if(request.current!==token)return;
  const previous=offset?results??[]:[];
  const combined=[...previous,...result.candidates];
  setSearch({phrase,next:result.nextPageOffset,inspected:offset+result.pagesInspected,total:result.matchingPages});
  setResults(combined);
  choose(combined,result.candidates.length?previous.length:Math.max(0,previous.length-1));
  if(result.warnings?.length)setError('Layout unavailable on '+result.warnings.map((warning:{page:number})=>'page '+warning.page).join(', ')+'.');
 }
 return <div className="pdf-file-viewer">
  <div className="artefact-file-actions">
   <button type="button" disabled={!!busy||!pageReady} onClick={()=>void run('Detecting regions…',detect)}>Detect regions</button>
   <button type="button" disabled={!!busy||!pageReady} onClick={()=>void run('Finding image regions…',token=>detect(token,true))}>Show image regions</button>
   <form className="pdf-candidate-search" onSubmit={event=>{event.preventDefault();if(query.trim()&&!busy&&pageReady)void run('Searching candidates…',token=>find(token,query.trim()))}}>
    <input aria-label="Find PDF candidates" placeholder="Find tables or figures" value={query} maxLength={160} onChange={event=>setQuery(event.target.value)}/>
    <button type="submit" disabled={!!busy||!pageReady||!query.trim()}>Search</button>
   </form>
  </div>
  {search&&<small>{search.inspected} of {search.total} matching pages inspected</small>}
  {results&&<div className="artefact-file-actions">
   {candidate?<><button type="button" disabled={!!busy||index===0} onClick={()=>choose(results,index-1)}>Previous candidate</button>
    <span aria-live="polite">{index+1} of {results.length} · Page {candidate.page}</span>
    <button type="button" disabled={!!busy||index===results.length-1} onClick={()=>choose(results,index+1)}>Next candidate</button></>:<span>No candidates found</span>}
   {search?.next!=null&&<button type="button" disabled={!!busy} onClick={()=>void run('Searching candidates…',token=>find(token,search.phrase,search.next!))}>Scan more pages</button>}
  </div>}
  {candidate&&<div className="pdf-candidate-detail">
   <div className="artefact-file-actions">
    <strong>{candidate.kind==='text-hit'?'Text match':candidate.kind==='text-block'?'Text section':candidate.kind==='table'?'Table candidate':'Figure candidate'}</strong>
    {candidate.signal&&<small>{candidate.signal.replaceAll('-',' ')}</small>}
    {candidate.score!==undefined&&<small title="Relative search ranking, not a confidence percentage">Search score {candidate.score}</small>}
    {candidate.kind!=='text-block'&&<button type="button" disabled={!!busy||!pageReady||!candidate.region} onClick={()=>void run('Scoring candidate…',async token=>{
     const result=await api('/api/file-pdf-capture',{artefact,fileId:file.id,page:candidate.page,region:candidate.captureRegion??candidate.region});
     if(request.current===token)setAssessment(result.assessment);
    })}>Score candidate</button>}
   </div>
   {candidate.caption&&<p><strong>{candidate.caption}</strong></p>}
   {!!candidate.footnotes?.length&&<details><summary>Table footnotes</summary><ul>{candidate.footnotes.map((note,index)=><li key={index}>{note}</li>)}</ul></details>}
   {candidate.kind==='text-block'?<>
    {!!candidate.labels?.length&&<p>{candidate.labels.join(' · ')}</p>}
    {candidate.text&&<details><summary>Read section text</summary><p>{candidate.text}</p></details>}
   </>:(candidate.text||!!candidate.labels?.length)&&<small>{candidate.text??candidate.labels?.join(' · ')}</small>}
   {assessment&&<div role="status">
    {assessment.status==='readable'?<><strong>Readable as a text table</strong><p>{assessment.numericValues} numeric values · {assessment.missingValues} missing</p>
     <small>{[assessment.series?.join(', '),assessment.periods?.join(', ')].filter(Boolean).join(' · ')}</small></>:
     <p>{assessment.reason&&assessment.reason!=='no_readable_table'?assessment.reason:'No readable text table in this region.'}</p>}
   </div>}
  </div>}
  {busy&&<p role="status">{busy}</p>}
  {error&&<p role="alert">{error}</p>}
  <div className="artefact-file-actions pdf-view-controls" aria-label="PDF zoom controls">
   <button type="button" aria-label="Zoom out" disabled={!pageReady||zoom<=1} onClick={()=>changeZoom(zoom/1.3)}>−</button>
   <button type="button" disabled={!pageReady||zoom===1} onClick={()=>changeZoom(1)} title="Reset to fit height">Fit height</button>
   <button type="button" aria-label="Zoom in" disabled={!pageReady||zoom>=5} onClick={()=>changeZoom(zoom*1.3)}>+</button>
   {zoom>1&&<small>{Math.round(zoom*100)}% of fit</small>}
  </div>
  <div ref={viewportRef} className={'pdf-file-viewport'+(dragging?' is-panning':zoom>1?' can-pan':'')}
   tabIndex={0} role="region" aria-label="PDF page viewer"
   onPointerDown={event=>{
    if(zoom<=1||event.pointerType==='touch'||event.button!==0||(event.target as HTMLElement).closest('button'))return;
    const pane=event.currentTarget;
    drag.current={id:event.pointerId,x:event.clientX,y:event.clientY,left:pane.scrollLeft,top:pane.scrollTop};
    pane.setPointerCapture(event.pointerId);setDragging(true);event.preventDefault();
   }} onPointerMove={event=>{
    const start=drag.current;
    if(start?.id!==event.pointerId)return;
    event.currentTarget.scrollLeft=start.left+start.x-event.clientX;
    event.currentTarget.scrollTop=start.top+start.y-event.clientY;
   }} onPointerUp={stopPan} onPointerCancel={stopPan} onLostPointerCapture={stopPan}>
   {pageReady&&image&&<div ref={surfaceRef} className="pdf-file-page"
    style={size&&fit?{width:size[0]*fit*zoom,height:size[1]*fit*zoom}:{width:0,height:0}}>
    <img className="file-source-image" alt={'PDF page '+page} src={'data:image/png;base64,'+image.png} draggable={false}
     onLoad={event=>setSize([event.currentTarget.naturalWidth,event.currentTarget.naturalHeight])}/>
    {size&&results&&pageRegions.map(({region,position,kind})=><div key={position}
     className={'pdf-candidate-overlay'+(position===index?' is-selected':'')} style={{
      left:100*region[0]/size[0]+'%',top:100*region[1]/size[1]+'%',
      width:100*region[2]/size[0]+'%',height:100*region[3]/size[1]+'%'
     }}>
     <button type="button" className="pdf-candidate-marker" disabled={!!busy}
      aria-label={`Select candidate ${position+1}, ${kind==='text-hit'?'text match':kind}`}
      aria-pressed={position===index} onClick={()=>choose(results,position)}>{position+1}</button>
    </div>)}
   </div>}
  </div>
 </div>;
}

export function ArtefactFilePanel({artefact,api,disabled,chatDrop=true,pane,paneMode,sourceNames,onInspectPreparation,coverageState,inventoryVersion,onContent,onFiles,onBusy,reviewName,onReviewOpened,onInspectAnalysis,editAnalysis,onEditOpened}:{artefact:string;api:Api;disabled:boolean;chatDrop?:boolean;pane:HTMLDivElement|null;paneMode:'dataset'|'files';sourceNames?:string[];onInspectPreparation?:()=>void;coverageState:any;inventoryVersion:string;onContent:(content:{artefact:string;files:boolean;datasets:boolean})=>void;reviewName?:string|null;onInspectAnalysis?:(name:string)=>void;editAnalysis?:string|null;onEditOpened?:()=>void;onReviewOpened?:()=>void;onFiles:()=>void;onBusy:(busy:boolean)=>void}){
 const picker=useRef<HTMLInputElement>(null);
 const toolbar=useRef<HTMLDivElement>(null);
 const uploadCurrent=useRef<(files:File[])=>Promise<void>>(async()=>{});
 const mounted=useRef(true);
 const inFlight=useRef(false);
 const gridRequest=useRef(0),recipeRequest=useRef(0);
 const savedRequest=useRef(0);
 const [inventory,setInventory]=useState<Inventory>(empty);
 const [showFlagged,setShowFlagged]=useState(false);
 const [datasetSearch,setDatasetSearch]=useState(''),[datasetFilter,setDatasetFilter]=useState('all');
 const visibleDatasets=inventory.datasets.filter(dataset=>showFlagged||!dataset.flagged);
 const flaggedCount=inventory.datasets.length-inventory.datasets.filter(dataset=>!dataset.flagged).length;
 const [pending,setPending]=useState(false);
 const [removeConfirm,setRemoveConfirm]=useState<string|null>(null);
 const [removeFileConfirm,setRemoveFileConfirm]=useState<string|null>(null);
 const [html,setHtml]=useState<{file:Upload;dataset?:Dataset}|null>(null);
 const [viewFile,setViewFile]=useState<Upload|null>(null);
 const [combined,setCombined]=useState<Dataset|null>(null);
 const [analysisName,setAnalysisName]=useState<string|null>(null);
 const [analysisPath,setAnalysisPath]=useState<string[]>([]),[sourceJump,setSourceJump]=useState<string|null>(null);
 const [analysisNavigationRevision,setAnalysisNavigationRevision]=useState(0);
 const [analysisRecipes,setAnalysisRecipes]=useState<{name:string;version:number;inputs?:any[];columns?:RecipeColumn[]}[]>([]);
 const hasFiles=inventory.files.length>0;
 const hasDatasets=!!(inventory.datasets.length||inventory.chartDrafts?.length||inventory.extractionPlan||analysisRecipes.length);
 useEffect(()=>{onContent({artefact,files:hasFiles,datasets:hasDatasets})},[artefact,hasFiles,hasDatasets,onContent]);
 // Follow the saved recipe inputs, preserving the distinction between the queried
 // dataset and the extracts used to build it.
 const chartInputs=new Set(sourceNames);
 if(sourceNames)for(const name of chartInputs){
  const dataset=inventory.datasets.find(d=>d.name===name);
  const inputs=dataset?.kind==='combined'?(dataset.spec as CombinedSpec)?.inputs?.map(i=>i.dataset):
   analysisRecipes.find(r=>r.name===name)?.inputs?.map(i=>i.query?.name);
  for(const input of inputs??[])if(input)chartInputs.add(input);
 }
 const catalogueEntries:Dataset[]=[...(sourceNames?inventory.datasets:visibleDatasets),...analysisRecipes.filter(recipe=>!inventory.datasets.some(dataset=>dataset.name===recipe.name)).map((recipe):Dataset=>({name:recipe.name,kind:'analysis',mode:'snapshot',version:recipe.version,spec:{columns:recipe.columns??[]}}))].filter(dataset=>{
  if(sourceNames&&!chartInputs.has(dataset.name))return false;
  if(sourceJump&&dataset.name!==sourceJump)return false;
  const kind=['analysis','combined','provisional'].includes(dataset.kind??'')?dataset.kind:'file';
  if(!sourceJump&&datasetFilter!=='all'&&datasetFilter!==kind)return false;
  const recipe=analysisRecipes.find(item=>item.name===dataset.name),columns=(dataset.spec as {columns?:RecipeColumn[]})?.columns??[];
  const words=[dataset.name,...columns.flatMap(column=>[column.key,column.title]),...inventory.files.filter(file=>file.id===dataset.fileId||dataset.fileIds?.includes(file.id)).map(file=>file.name),...recipe?.inputs?.map(input=>input.query?.name??input.record?.type)??[]].filter(Boolean).join(' ').toLowerCase();
  return !!sourceJump||words.includes(datasetSearch.trim().toLowerCase());
 }).sort((a,b)=>Number(sourceNames?.includes(b.name)??false)-Number(sourceNames?.includes(a.name)??false)||a.name.localeCompare(b.name));
 const [composeBase,setComposeBase]=useState<Dataset|null>(null);
 const [composing,setComposing]=useState(false);
 const [composeName,setComposeName]=useState(''),[composeSources,setComposeSources]=useState<string[]>([]),[composeKeys,setComposeKeys]=useState<string[]>([]);
 const [chartDataset,setChartDataset]=useState<Dataset|null>(null);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [fileId,setFileId]=useState('');
 const [name,setName]=useState('');
 const nameIssueId=useId();
 const [mode,setMode]=useState<'live'|'snapshot'>('live');
 const [recipe,setRecipe]=useState('');
 const [detecting,setDetecting]=useState(false);
 const [preview,setPreview]=useState<any>(null);
 const [chartFile,setChartFile]=useState<Upload|null>(null);
 const [openChartDraft,setOpenChartDraft]=useState(false);
 const [editing,setEditing]=useState(false);
 const [saved,setSaved]=useState<{name:string;offset:number;page:any;target?:WarningTarget}|null>(null);
 const [openDataset,setOpenDataset]=useState<string|null>(null);
 const [grid,setGrid]=useState<any>(null);
 const [section,setSection]=useState(1);
 const [sheetEvidence,setSheetEvidence]=useState<{dataset:Dataset;file:Upload}|null>(null);
 const [selectedRecipe,setSelectedRecipe]=useState<{name:string;version:number}|null>(null);
 const version=selectedRecipe?.name===name?selectedRecipe.version:0;
 const nameIssue=datasetNameIssue(name)||(!version&&inventory.datasets.some(dataset=>dataset.name===name)?'That dataset name is already in use.':'');
 useEffect(()=>{
  if(!reviewName||!pane||paneMode!=='dataset')return;
  const dataset=inventory.datasets.find(dataset=>dataset.name===reviewName);
  if(!dataset)return;
  if(dataset.kind==='combined')setCombined(dataset);
  else editDataset(dataset);
  onReviewOpened?.();
 },[reviewName,pane,paneMode,inventory.datasets]);
 useEffect(()=>{if(!editAnalysis||!pane||paneMode!=='dataset')return;setAnalysisName(editAnalysis);setAnalysisPath([]);setSourceJump(null);onEditOpened?.()},[editAnalysis,pane,paneMode]);
 const refresh=async()=>{
  const [result,project]=await Promise.all([api('/api/artefact-files?artefact='+encodeURIComponent(artefact)),api('/api/python-analysis',{artefact,action:'inspect'}).catch(error=>{if(error.status===403)return {recipes:[]};throw error})]);
  if(mounted.current){setInventory(result);setAnalysisRecipes(project.recipes)}
 };
 useEffect(()=>{
  mounted.current=true;
  void refresh().catch(error=>{if(mounted.current)setError(error.message)});
  return ()=>{mounted.current=false};
 },[artefact,disabled,pane,paneMode,inventoryVersion]);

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
     if(file.size>32*1024**2)throw new Error('File exceeds 32 MiB');
     const saved:Upload=await api('/api/artefact-files',{artefact,name:file.name,bytes:await encoded(file)});
     const gap=missingPdfPages(saved);
     if(gap)errors.push(file.name+' — '+gap);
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
  const inside=(event:DragEvent)=>chatDrop&&insideChat(event)||(event.target instanceof Node&&!!pane?.contains(event.target));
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
 },[disabled,pane,chatDrop]);
 useEffect(()=>{
  if(!pane||paneMode==='files'){setSheetEvidence(null);setHtml(null);setCombined(null);setComposing(false);setChartFile(null);setChartDataset(null);setEditing(false);setRemoveConfirm(null)}
  if(!pane||paneMode==='dataset'){setViewFile(null);setRemoveFileConfirm(null)}
 },[pane,paneMode]);
 useEffect(()=>{
  if(viewFile&&viewFile.format!=='pdf'&&viewFile.sections.length)void inspect();
 },[artefact,viewFile,section]);
 function detectRecipe(file:Upload|undefined,section:number){
  const request=++recipeRequest.current;
  const rows=file?.sections[section-1]?.rows;
  setDetecting(false);setPreview(null);
  setRecipe(rows?JSON.stringify({section,startRow:1,endRow:rows,columns:[{key:'value',column:1,type:'text'}]},null,2):'');
  if(!rows||!file||!['csv','json','xls','xlsx'].includes(file.format))return;
  setDetecting(true);setError('');
  void api('/api/file-datasets/suggest',{artefact,fileId:file.id,section})
   .then(result=>{if(mounted.current&&recipeRequest.current===request)setRecipe(JSON.stringify(result,null,2))},
    error=>{if(mounted.current&&recipeRequest.current===request)setError(error.message)})
   .finally(()=>{if(mounted.current&&recipeRequest.current===request)setDetecting(false)});
 }
 function selectFile(id:string,detect=false){
  gridRequest.current++;
  savedRequest.current++;
  setSaved(null);
  setFileId(id);
  setSection(1);
  setGrid(null);
  const file=inventory.files.find(item=>item.id===id);
  if(detect)detectRecipe(file,1);
  else{recipeRequest.current++;setDetecting(false);setRecipe('');setPreview(null)}
 }

 function newDataset(id:string){
  selectFile(id,true);
  setName('');
  setSelectedRecipe(null);
  setMode('live');
  setEditing(true);
 }

 function startComposition(dataset:Dataset|null){
  setCombined(null);setComposing(true);setComposeBase(dataset);setError('');
  const spec=dataset?.spec as CombinedSpec|undefined;
  setComposeName(dataset?.name??'');setComposeSources(spec?.inputs.map(input=>input.dataset)??[]);setComposeKeys(spec?.keyFields??[]);
 }
 const selectedInputs=inventory.datasets.filter(dataset=>composeSources.includes(dataset.name));
 const inputFields=(dataset:Dataset)=>{
  const mapping=(composeBase?.spec as CombinedSpec|undefined)?.inputs.find(input=>input.dataset===dataset.name);
  return mapping?.fields?[...Object.keys(mapping.fields),...Object.keys(mapping.constants??{})]:
   (dataset.spec as CombinedSpec).columns.map(({key})=>key).filter(key=>!['method','quality'].includes(key));
 };
 const commonKeys=selectedInputs[0]?inputFields(selectedInputs[0]).filter(key=>selectedInputs.every(dataset=>inputFields(dataset).includes(key))):[];
 const suggestedKeys=['series','category'].filter(key=>commonKeys.includes(key));
 const effectiveKeys=[...new Set([...composeKeys,...(selectedInputs.some(dataset=>dataset.kind==='chart')&&suggestedKeys.length===2?suggestedKeys:[])])];
 async function saveComposition(){
  setPending(true);setError('');
  try{
   const prior=composeBase?.spec as CombinedSpec|undefined;
   const dataset=await api('/api/file-datasets/compose',{artefact,name:composeName,expectedVersion:composeBase?.version??0,
    keyFields:effectiveKeys,inputs:composeSources.map(name=>prior?.inputs.find(input=>input.dataset===name)??{dataset:name})});
   setInventory(current=>({...current,datasets:[...current.datasets.filter(item=>item.name!==dataset.name),dataset]}));
   setComposing(false);setCombined(dataset);
  }catch(error){setError((error as Error).message)}
  finally{setPending(false)}
 }

 async function inspectSaved(name:string,offset=0,grouped=inventory.datasets.some(dataset=>dataset.name===name&&dataset.kind==='chart'),target?:WarningTarget){
  const request=++savedRequest.current;
  setOpenDataset(name);setError('');
  try{
   const page=await api('/api/query',{artefact,query:{dataset:'uploaded-file',name,offset,limit:10,...(grouped?{shape:'series'}:{})}});
   if(mounted.current&&savedRequest.current===request)setSaved({name,offset,page:{...page,grouped},target});
  }catch(error){if(mounted.current&&savedRequest.current===request)setError((error as Error).message)}
 }

 function editDataset(dataset:Dataset){
  setSheetEvidence(null);
  if(dataset.kind==='provisional'){void inspectSaved(dataset.name);return}
  if(dataset.kind==='analysis'&&onInspectAnalysis){onInspectAnalysis(dataset.name);return}
  if(dataset.kind==='analysis'){setAnalysisName(dataset.name);setAnalysisPath([]);setSourceJump(null);return}
  const file=inventory.files.find(item=>item.id===dataset.fileId);
  if(file&&['html','htm'].includes(file.format)){setHtml({file,dataset});return}
  if(file?.format==='pdf'){
   savedRequest.current++;setSaved(null);setOpenDataset(null);
   setEditing(false);setRemoveConfirm(null);setOpenChartDraft(false);setChartDataset(dataset);setChartFile(file);
   return;
  }
  if(file&&['csv','xls','xlsx'].includes(file.format)&&Array.isArray((dataset.spec as any)?.columns)){setSheetEvidence({dataset,file});return}
  selectDataset(dataset);
 }
 function returnToAnalysis(){setSheetEvidence(null);setHtml(null);savedRequest.current++;recipeRequest.current++;gridRequest.current++;setAnalysisNavigationRevision(value=>value+1);setSourceJump(null);setCombined(null);setChartFile(null);setChartDataset(null);setEditing(false);setOpenDataset(null);setSaved(null);void refresh().catch(error=>setError(error.message))}
 function openAnalysisSource(target:string,index:number){
  const dataset=inventory.datasets.find(item=>item.name===target);if(!dataset){setError('Source dataset is no longer available.');return}
  setError('');setCombined(null);setChartFile(null);setChartDataset(null);setEditing(false);
  if(dataset.kind==='analysis'){
   const frames=[analysisName!,...analysisPath],existing=frames.indexOf(target);
   setAnalysisPath(existing>=0?frames.slice(1,existing+1):[...analysisPath.slice(0,index),target]);setSourceJump(null);
  }else{
   setAnalysisPath(path=>path.slice(0,index));setSourceJump(target);
   if(dataset.kind==='combined')setCombined(dataset);else{editDataset(dataset);if(!inventory.files.some(file=>file.id===dataset.fileId&&file.format==='pdf'))void inspectSaved(target)}
  }
 }
 function createDataset(file:Upload){
  if(['html','htm'].includes(file.format)){setHtml({file});return}
  setEditing(false);setRemoveConfirm(null);
  if(file.format==='pdf'){setOpenChartDraft(false);setChartDataset(null);setChartFile(file);return}
  newDataset(file.id);
 }
 function selectDataset(dataset:Dataset){
  setRemoveConfirm(null);
  recipeRequest.current++;setDetecting(false);
  gridRequest.current++;
  setEditing(true);
  setFileId(dataset.fileId??'');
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

 const editableRecipe=(()=>{
  try{
   const parsed=JSON.parse(recipe);
   return Array.isArray(parsed?.columns)&&parsed.columns.every((column:RecipeColumn)=>typeof column?.key==='string')?parsed:null;
  }catch{return null}
 })();
 function updateColumn(index:number,change:Partial<RecipeColumn>){
  if(!editableRecipe)return;
  recipeRequest.current++;setDetecting(false);
  const columns=editableRecipe.columns.map((column:RecipeColumn,i:number)=>i===index?{...column,...change}:column);
  setRecipe(JSON.stringify({...editableRecipe,columns},null,2));
 }
 function setColumnMeasurement(index:number,unit:string,scale:number){
  const [kind,currency]=unit.split(':');
  updateColumn(index,{measurement:kind||scale!==1?{unit:kind||'number',currency:currency||null,scale,
   sourceUnit:kind==='number'?editableRecipe.columns[index]?.measurement?.sourceUnit??'':''}:undefined});
 }

 function editPreviewHeader(column:RecipeColumn,index:number){
  const measurement=column.measurement;
  return <div className="dataset-preview-heading">
   <input aria-label={'Title for '+column.key} value={column.title??''} placeholder={column.key} maxLength={120}
    onChange={event=>updateColumn(index,{title:event.target.value})}/>
   {column.type==='number'&&<div className="dataset-preview-units">
    <select aria-label={'Unit or currency for '+column.key} value={unitOption(measurement)}
     onChange={event=>setColumnMeasurement(index,event.target.value,measurement?.scale??1)}>
     {unitOptions.map(([value,label])=><option key={value} value={value}>{value==='number'?'Number / custom unit':label}</option>)}
    </select>
    <select aria-label={'Scale for '+column.key} value={measurement?.scale??1}
     onChange={event=>setColumnMeasurement(index,unitOption(measurement),Number(event.target.value))}>
     {scaleOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}
    </select>
    {measurement?.unit==='number'&&<input aria-label={'Custom unit for '+column.key}
     value={measurement.sourceUnit} maxLength={60} placeholder="e.g. kg"
     onChange={event=>updateColumn(index,{measurement:{...measurement,sourceUnit:event.target.value}})}/>}
   </div>}
  </div>;
 }

 async function configure(previewOnly:boolean){
  if(inFlight.current||disabled||nameIssue)return;
  inFlight.current=true;
  setPending(true);
  setError('');
  setNotice('');
  try{
   const spec=JSON.parse(recipe);
   const result=await api('/api/file-datasets',{artefact,name,fileId,spec,mode,expectedVersion:version,preview:previewOnly});
   if(!mounted.current)return;
   setPreview({...result,previewColumns:spec.columns});
   if(!previewOnly){
    setSelectedRecipe(null);setEditing(false);setPreview(null);
    await refresh();
    void inspectSaved(name);
    setNotice('');
   }
  }catch(error){if(mounted.current)setError((error as Error).message)}
  finally{inFlight.current=false;if(mounted.current)setPending(false)}
 }

 async function toggleDatasetFlag(dataset:Dataset){
  if(disabled||inFlight.current)return;
  inFlight.current=true;setPending(true);setError('');setNotice('');
  try{
   const updated=await api('/api/file-datasets/flag',{artefact,name:dataset.name,expectedVersion:dataset.version,flagged:!dataset.flagged});
   if(!mounted.current)return;
   setInventory(current=>({...current,datasets:current.datasets.map(item=>item.name===dataset.name?updated:item)}));
   if(updated.flagged&&openDataset===dataset.name){savedRequest.current++;setSaved(null);setOpenDataset(null)}
   setNotice((updated.flagged?'Flagged for review: ':'Restored: ')+dataset.name);
  }catch(error){if(mounted.current)setError((error as Error).message)}
  finally{inFlight.current=false;if(mounted.current)setPending(false)}
 }
 function flagControl(dataset:Dataset){
  return <button type="button" disabled={disabled||pending}
   aria-label={(dataset.flagged?'Clear flag for ':'Flag for review ')+dataset.name}
   onClick={()=>void toggleDatasetFlag(dataset)}>{dataset.flagged?'Clear flag':'Flag for review'}</button>;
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
  <input ref={picker} type="file" aria-label="Choose Spark files" accept=".json,.html,.htm,.pdf,.md,.csv,.xls,.xlsx,.pptx,.docx" multiple hidden
   onChange={event=>{void upload(Array.from(event.currentTarget.files??[]));event.currentTarget.value=''}}/>
  {!pane&&pending&&<span role="status">Uploading files…</span>}
  {!pane&&notice&&<span role="status">{notice}</span>}
  {!pane&&error&&<p role="alert">{error}</p>}
  {pane&&createPortal(<section className={'artefact-files dataset-pane'+(chartFile||html?' dataset-chart-open':'')} aria-label={paneMode==='files'?'Spark files':'Spark datasets'}>
   {paneMode==='dataset'&&analysisName!==null&&[analysisName,...analysisPath].map((frame,index)=><div className="analysis-navigation-frame" hidden={!!sourceJump||index!==analysisPath.length} key={artefact+':'+index+':'+frame}><PythonAnalysisReview editorOnly onInspect={()=>onInspectAnalysis?.(frame)} artefact={artefact} name={frame} backLabel={index?'← Back to '+[analysisName,...analysisPath][index-1]:undefined} refreshKey={analysisNavigationRevision} datasets={inventory.datasets} api={api} disabled={disabled} onOpenDataset={target=>openAnalysisSource(target,index)} onClose={()=>{if(index){setAnalysisPath(path=>path.slice(0,index-1));setAnalysisNavigationRevision(value=>value+1)}else{setAnalysisName(null);setAnalysisPath([]);returnToAnalysis()}}} onSaved={()=>void refresh()}/></div>)}
   {paneMode==='dataset'&&sourceJump&&<header className="analysis-source-navigation"><button type="button" onClick={returnToAnalysis}>← Back to {analysisPath.at(-1)??(analysisName||'New analysis')}</button><span>Source dataset · current version</span><strong>{sourceJump}</strong></header>}
   {paneMode==='files'?<>
    <header className="artefact-files-header"><h2>Files</h2>
     <button type="button" disabled={disabled||pending} onClick={()=>picker.current?.click()}><Paperclip size={15} aria-hidden="true"/>Add files</button>
    </header>
    <div className="artefact-files-body">
     <FileSecurityPanel/>
     {!inventory.files.length&&<p>No uploaded files yet.</p>}
     {!!inventory.files.length&&<ul aria-label="Uploaded files">{inventory.files.map(file=><li key={file.id}>
      <div className="artefact-file-actions"><span>{file.name} <FileScanBadge scan={file.malwareScan}/>{file.source&&<small className="file-import-source" title={(file.source.url??file.source.uri??'')+' · Imported '+(file.source.importedAt??'')}>{file.source.kind==='web'?'Web · '+file.source.url:'Source · '+file.source.connector+' · '+file.source.uri}</small>}</span>
       <button type="button" aria-label={'View '+file.name} onClick={()=>{selectFile(file.id);setViewFile(file)}}>View</button>
       <button type="button" aria-label={'Remove '+file.name} disabled={disabled||pending} onClick={()=>setRemoveFileConfirm(file.id)}>Remove</button>
      </div>
      {missingPdfPages(file)&&<small role="status">{missingPdfPages(file)}</small>}
      {removeFileConfirm===file.id&&<div className="artefact-file-actions">
       {inventory.datasets.some(dataset=>dataset.fileId===file.id||dataset.fileIds?.includes(file.id))?<><p>Remove the datasets that use this file first.</p></>:<>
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
      {viewFile.format==='pdf'&&<PdfFileViewer key={viewFile.id} artefact={artefact} file={viewFile} section={section}
       api={api} onSection={next=>{gridRequest.current++;setSection(next);setGrid(null)}}/>}
      {!viewFile.sections.length&&<p>No text sections found.</p>}
      {grid&&<><pre>{grid.rows.map((row:{row:number;text:string})=>row.row+'  '+row.text).join('\n')}</pre>
       {grid.nextRow&&<button type="button" onClick={()=>void inspect(grid.nextRow)}>Next text rows</button>}</>}
     </fieldset>}
     {notice&&<p role="status">{notice}</p>}
     {error&&<p role="alert">{error}</p>}
    </div>
   </>:analysisName!==null&&!sourceJump?null:sheetEvidence?<SheetEvidence key={sheetEvidence.dataset.name+sheetEvidence.dataset.version} {...sheetEvidence} artefact={artefact} api={api} onClose={()=>{setSheetEvidence(null);if(sourceJump)returnToAnalysis()}} onAdjust={()=>{selectDataset(sheetEvidence.dataset);setSheetEvidence(null)}}/>:html?<HtmlSourceReview key={html.file.id+'/'+(html.dataset?.name??'new')} artefact={artefact} file={html.file} dataset={html.dataset} api={api} disabled={disabled}
    onClose={()=>sourceJump?returnToAnalysis():setHtml(null)} onSaved={()=>{setHtml(null);if(sourceJump)returnToAnalysis();else void refresh().catch(e=>setError(e.message))}}/>:combined?<CombinedReview artefact={artefact} dataset={combined} files={inventory.files} api={api} disabled={disabled}
    onClose={()=>{if(sourceJump)returnToAnalysis();else{setCombined(null);void refresh().catch(error=>setError(error.message))}}}
    onExtend={()=>{void api('/api/artefact-files?artefact='+encodeURIComponent(artefact)).then((result:Inventory)=>{
     const current=result.datasets.find(dataset=>dataset.name===combined.name);
     if(current){setInventory(result);startComposition(current)}
    }).catch(error=>setError(error.message))}}/>:!chartFile?<>{!sourceJump&&!sourceNames&&<header className="artefact-files-header"><div className="artefact-file-actions"><h2>Datasets</h2>
    <button type="button" disabled={disabled||pending||!inventory.datasets.length} onClick={()=>setAnalysisName('')}>New Python analysis</button>
    <button type="button" disabled={disabled||pending||visibleDatasets.filter(dataset=>dataset.kind!=='combined').length<2}
     onClick={()=>startComposition(null)}>Combine datasets</button>
    {!!flaggedCount&&<label><input type="checkbox" checked={showFlagged} onChange={event=>setShowFlagged(event.target.checked)}/> Show flagged ({flaggedCount})</label>}
   </div></header>}
   <div className="artefact-files-body">
   {!sourceNames&&!sourceJump&&onInspectPreparation&&<section className="dataset-calculation-link"><div><strong>Dashboard calculations</strong><p>See how this Spark turns saved rows into the values on screen.</p></div><button type="button" onClick={onInspectPreparation}>Inspect calculation</button></section>}
   {!sourceNames&&!sourceJump&&<DataCoverage state={coverageState}/>}
   {!sourceNames&&inventory.extractionPlan&&<details className="artefact-file-plan">
    <summary>Extraction plan · {inventory.extractionPlan.target}</summary>
    <p>{inventory.extractionPlan.brief}</p>
    <table><thead><tr><th>Field</th>{inventory.extractionPlan.sources.map(source=><th key={source.fileId}>{source.subject}</th>)}</tr></thead>
     <tbody>{inventory.extractionPlan.fields.map(field=><tr key={field.id}><th>{field.label}</th>
      {inventory.extractionPlan!.sources.map(source=>{
       const cell=inventory.extractionPlan!.coverage.find(cell=>cell.fieldId===field.id&&cell.fileId===source.fileId);
       return <td key={source.fileId} title={cell?.reason??undefined}>{cell?.status.replaceAll('-',' ')}
        {cell?.reason&&<p>{cell.reason}</p>}</td>;
      })}</tr>)}</tbody></table>
   </details>}
   {composing&&<fieldset disabled={disabled||pending}>
    <legend>{composeBase?'Update combined dataset':'Combine datasets'}</legend>
    <label>Dataset name <input value={composeName} readOnly={!!composeBase} onChange={event=>setComposeName(normalizeDatasetName(event.target.value))}/></label>
    {composeName&&datasetNameIssue(composeName)&&<p role="alert">{datasetNameIssue(composeName)}</p>}
    <div className="artefact-file-actions">{inventory.datasets.filter(dataset=>dataset.kind!=='combined'&&(showFlagged||!dataset.flagged||composeSources.includes(dataset.name))).map(dataset=><label key={dataset.name}>
     <span><input type="checkbox" checked={composeSources.includes(dataset.name)} onChange={event=>{
      setComposeSources(current=>event.target.checked?[...current,dataset.name]:current.filter(value=>value!==dataset.name));
      if(!composeBase)setComposeKeys([]);
     }}/>{dataset.name}</span></label>)}</div>
    {selectedInputs.length>=2&&<><small>Matching fields identify one row. For chart data, Series and Period keep different years separate.</small>
     <div className="artefact-file-actions">{[...new Set([...composeKeys,...commonKeys])].map(key=><label key={key}><span>
      <input type="checkbox" checked={effectiveKeys.includes(key)} disabled={effectiveKeys.includes(key)&&!composeKeys.includes(key)} onChange={event=>
       setComposeKeys(current=>event.target.checked?[...current,key]:current.filter(value=>value!==key))}/>{key==='category'?'Period (category)':key}</span></label>)}</div></>}
    <div className="artefact-file-actions"><button type="button" onClick={()=>setComposing(false)}>Cancel</button>
     <button type="button" disabled={!!datasetNameIssue(composeName)||composeSources.length<2||!effectiveKeys.length} onClick={()=>void saveComposition()}>Save combined dataset</button></div>
   </fieldset>}
   <section className="dataset-catalog" aria-label="Dataset catalogue">
    {!sourceNames&&!sourceJump&&<><div className="dataset-catalog-overview"><div><span className="analysis-eyebrow">Available to this Spark</span><h3>{inventory.datasets.length} datasets</h3><p>{inventory.files.length} {inventory.files.length===1?'source file':'source files'} <span>·</span> {analysisRecipes.length} Python {analysisRecipes.length===1?'analysis':'analyses'}</p></div><button type="button" onClick={onFiles}>Manage source files</button></div>
    <div className="dataset-catalog-tools"><label><Search size={15}/><input type="search" aria-label="Search datasets" placeholder="Search datasets, fields or sources" value={datasetSearch} onChange={event=>setDatasetSearch(event.target.value)}/></label><select aria-label="Dataset type" value={datasetFilter} onChange={event=>setDatasetFilter(event.target.value)}><option value="all">All datasets</option><option value="file">File extracts</option><option value="analysis">Python analyses</option><option value="combined">Combined datasets</option><option value="provisional">Provisional search data</option></select></div></>}
    <ul className="dataset-catalog-grid" aria-label="Saved datasets">{catalogueEntries.map(dataset=>{
     const file=inventory.files.find(file=>file.id===dataset.fileId),analysis=analysisRecipes.find(recipe=>recipe.name===dataset.name),configuredOnly=!inventory.datasets.some(item=>item.name===dataset.name);
     const columns=((dataset.spec as {columns?:RecipeColumn[]})?.columns??[]),kind=dataset.kind==='analysis'?'Python analysis':dataset.kind==='combined'?'Combined data':dataset.kind==='provisional'?'Provisional search data':'File extract';
     const sources=dataset.kind==='analysis'?analysis?.inputs?.map(input=>input.query?.name??input.record?.type??input.query?.dataset).filter(Boolean):dataset.kind==='combined'?dataset.fileIds?.map(id=>inventory.files.find(file=>file.id===id)?.name):[file?.name];
     const expanded=openDataset===dataset.name;
     return <li key={dataset.name} className={'dataset-card '+(expanded?'dataset-card-expanded':'')}>
      <header><span className={'dataset-kind-icon kind-'+(dataset.kind??'file')}>{dataset.kind==='analysis'?<Workflow size={19}/>:dataset.kind==='combined'?<Layers3 size={19}/>:<Table2 size={19}/>}</span><div><small>{sourceNames&&!sourceNames.includes(dataset.name)?'Source extract · ':''}{kind}</small><h3>{sourceNames?<button className="dataset-name-link" onClick={()=>dataset.kind==='combined'?setCombined(dataset):editDataset(dataset)}>{dataset.name}</button>:dataset.name}</h3></div>{expanded&&<ReviewControl itemKey={'dataset/'+dataset.name} version={dataset.version}/>}<span className={'dataset-state '+(configuredOnly?'needs-run':dataset.flagged?'needs-review':'')}>{configuredOnly?'Not run':dataset.provisionalEvidence?.length?'Provisional':dataset.flagged?'Needs review':'Ready'}</span>
       {!sourceNames&&!configuredOnly&&<details className="dataset-card-menu"><summary aria-label={'More actions for '+dataset.name}>···</summary><div>{flagControl(dataset)}<button type="button" disabled={disabled||pending} onClick={()=>setRemoveConfirm(dataset.name)}>{dataset.kind==='analysis'?'Remove output':'Remove dataset'}</button></div></details>}
      </header>
      <p className="dataset-card-source" title={sources?.join(', ')}>{dataset.kind==='analysis'?<ArrowRight size={13}/>:<FileText size={13}/>}<span>{dataset.kind==='combined'?dataset.fileIds?.map((id,i)=>{const source=inventory.files.find(f=>f.id===id);return source&&<React.Fragment key={id}>{i>0&&' + '}<SourceFileLink name={source.name} url={source.source?.url}/></React.Fragment>}):file?<SourceFileLink name={file.name} url={file.source?.url}/>:sources?.join(' + ')||(dataset.kind==='provisional'?'User-approved search excerpts':'Managed inputs')}{dataset.kind==='analysis'&&' → '+dataset.name}</span></p>
      <div className="dataset-card-fields">{columns.slice(0,5).map(column=><span key={column.key} title={column.type??''}>{column.title??column.key}</span>)}{columns.length>5&&<small>+{columns.length-5}</small>}</div>
      <div className="dataset-card-meta">{sourceNames&&<span>Current v{dataset.version}</span>}<span>{columns.length} fields</span>{dataset.rowCount!==undefined&&<span>{dataset.rowCount.toLocaleString()} rows</span>}<span>{configuredOnly?'Script v'+analysis?.version:dataset.mode==='snapshot'?'Snapshot':'Live'}</span>{dataset.kind==='analysis'&&analysis&&<span>Python v{analysis.version}</span>}{dataset.kind==='analysis'&&!configuredOnly&&<span>{dataset.acceptanceStatus==='passed'?`${dataset.checksCount??0} examples passed`:'Unchecked'}</span>}</div>
      <footer><button type="button" className="dataset-card-primary" aria-label={(dataset.kind==='analysis'?'Inspect analysis ':dataset.kind==='combined'?'Review combined data ':(dataset.reviewSource||file&&['htm','html'].includes(file.format))?'Review source for ':'Edit ')+dataset.name} disabled={disabled||pending} onClick={()=>dataset.kind==='combined'?setCombined(dataset):editDataset(dataset)}>{dataset.kind==='analysis'?'Inspect analysis':dataset.kind==='combined'?'Review combined data':dataset.kind==='provisional'?'Review evidence':(dataset.reviewSource||file&&['htm','html'].includes(file.format))?'Review source':'Edit extraction'}<ArrowRight size={13}/></button>
       {dataset.kind==='analysis'&&<button type="button" aria-label={'Edit script '+dataset.name} onClick={()=>{setAnalysisName(dataset.name);setAnalysisPath([]);setSourceJump(null)}}>Edit script</button>}
       {!configuredOnly&&<button type="button" aria-label={(expanded?'Hide data for ':'View data for ')+dataset.name} aria-expanded={expanded} onClick={()=>{if(expanded){savedRequest.current++;setOpenDataset(null);setSaved(null)}else void inspectSaved(dataset.name)}}>{expanded?'Hide data':'View data'}</button>}
      </footer>
      {expanded&&(saved?.name===dataset.name?<section className="saved-dataset-results" aria-label="Saved extraction results">
       <small>Available to this Spark · {saved.page.totalRows} {saved.page.grouped?'series':'rows'}{saved.page.provenance.periodUnit&&' · '+saved.page.provenance.periodUnit+' periods'}</small><ExtractionWarnings key={dataset.name+':'+saved.page.provenance.recipeVersion} warnings={saved.page.provenance.warnings}
        total={saved.page.provenance.warningCount??saved.page.provenance.warnings?.length}
        load={saved.page.provenance.warningCount!=null&&!saved.page.grouped?offset=>api('/api/file-datasets/warnings',{artefact,name:dataset.name,offset,version:saved.page.provenance.recipeVersion}):undefined}
        onJump={issue=>{if(issue.resultOffset!=null&&issue.field)void inspectSaved(dataset.name,issue.resultOffset,false,{row:0,field:issue.field})}}/>{dataset.kind==='provisional'&&<details open><summary>Approved search evidence</summary>{saved.page.rows.map((row:any)=><div key={row.id}>{Object.entries(row.source.evidence).map(([field,reading]:[string,any])=><blockquote key={field}><strong>{field}: {String(reading.sourceValue)}</strong>{reading.kind==='proposed-label'&&<small>Proposed label · not quoted verbatim</small>}<p>{reading.quote}</p><details><summary>Search context</summary><p>{reading.excerpt}</p></details><a href={reading.url} target="_blank" rel="noopener noreferrer">{reading.title}</a></blockquote>)}</div>)}</details>}
       {saved.page.rows.length?<SavedDataTable rows={saved.page.rows} target={saved.target} series={saved.page.grouped?saved.page.rows:undefined} columns={columns}/>:<p>No rows</p>}
       {saved.page.provenance.footnotes?.length>0&&<details><summary>Footnotes</summary><ul>{saved.page.provenance.footnotes.map((note:{marker:string;text:string|null})=><li key={note.marker}>[{note.marker}] {note.text??'Definition outside selection'}</li>)}</ul></details>}
       {(saved.offset>0||saved.page.nextOffset!==null)&&<div className="artefact-file-actions"><button type="button" disabled={!saved.offset} onClick={()=>void inspectSaved(dataset.name,Math.max(0,saved.offset-10))}>Previous</button><span>{saved.offset+1}–{saved.offset+saved.page.rows.length} of {saved.page.totalRows}</span><button type="button" disabled={saved.page.nextOffset===null} onClick={()=>void inspectSaved(dataset.name,saved.page.nextOffset)}>Next</button></div>}
      </section>:!error&&<p role="status">Loading data…</p>)}
      {removeConfirm===dataset.name&&<div className="dataset-remove-confirm"><span>Remove {dataset.kind==='analysis'?'output for ':''}{dataset.name}?</span><button type="button" disabled={pending} onClick={()=>void remove(dataset)}>Confirm removal</button><button type="button" onClick={()=>setRemoveConfirm(null)}>Cancel</button></div>}
     </li>;
    })}</ul>
    {sourceNames&&!catalogueEntries.length&&<p role="status">No matching source datasets are available in the current catalogue.</p>}
    {!sourceNames&&!catalogueEntries.length&&<div className="dataset-catalog-empty"><Database size={25}/><h3>{datasetSearch?'No matching datasets':'Build a dataset from your sources'}</h3><p>{datasetSearch?'Try a source name or field name.':'Extract a table from a file or use Python to calculate from saved data.'}</p>{!inventory.files.length&&<button type="button" onClick={onFiles}>Open Files</button>}</div>}
   </section>
   {!sourceNames&&!!inventory.chartDrafts?.length&&<section className="dataset-draft-section"><h3>Extractions to review</h3>{inventory.chartDrafts.map(draft=>{const file=inventory.files.find(file=>file.id===draft.fileId);return file&&<div className="dataset-draft-card" key={draft.fileId}><div><strong>{draft.names.join(', ')||'PDF extraction'}</strong><small>{file.name} · Page {draft.page}</small></div><button type="button" disabled={disabled||pending} onClick={()=>{setChartDataset(null);setOpenChartDraft(true);setChartFile(file)}}>Review draft</button></div>})}</section>}
   {!sourceNames&&!!inventory.files.length&&<details className="dataset-source-section" open={!inventory.datasets.length}><summary>Create from a source file · {inventory.files.length} files</summary>{inventory.files.map(file=><div className="dataset-source-row" key={file.id}><FileText size={16}/><div><strong><SourceFileLink name={file.name} url={file.source?.url}/></strong><small>{file.format.toUpperCase()} · {visibleDatasets.filter(dataset=>dataset.fileId===file.id).length} extracts</small></div><button type="button" disabled={disabled||pending} onClick={()=>createDataset(file)}>New dataset<span className="sr-only"> from {file.name}</span></button></div>)}</details>}
  {editing&&<fieldset disabled={disabled||pending}>
   <legend>{selectedRecipe?.name??'New dataset'} {selectedRecipe&&<ReviewControl itemKey={'dataset/'+selectedRecipe.name} version={selectedRecipe.version}/>}</legend>
   <label>File <select aria-label="File" value={fileId} onChange={event=>selectFile(event.target.value,true)}>
    <option value="">Choose a file</option>
    {inventory.files.map(file=><option key={file.id} value={file.id}>{file.name}</option>)}
   </select></label>
   {fileId&&<div className="artefact-file-actions">
    <label>Source section <select aria-label="Source section" value={section} onChange={event=>{
     const next=Number(event.target.value);gridRequest.current++;setSection(next);setGrid(null);
     detectRecipe(inventory.files.find(file=>file.id===fileId),next);
    }}>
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
   {detecting&&<p role="status">Detecting columns…</p>}
   <details><summary>Extraction recipe</summary>
    <textarea aria-label="Extraction recipe" rows={8} value={recipe} onChange={event=>{
     recipeRequest.current++;setDetecting(false);setRecipe(event.target.value);setPreview(null);
    }} spellCheck={false}/>
   </details>
   {inventory.files.some(file=>file.id===fileId&&['csv','json','xls','xlsx'].includes(file.format))&&
    <button type="button" disabled={detecting} onClick={()=>detectRecipe(inventory.files.find(file=>file.id===fileId),section)}>Detect columns</button>}
   <div className="artefact-file-actions">
    <button type="button" disabled={detecting||!!nameIssue||!fileId||!recipe} onClick={()=>void configure(true)}>Preview rows</button>
    <button type="button" disabled={!!nameIssue||!preview||preview.status==='needs_review'} onClick={()=>void configure(false)}>Save dataset</button>
   </div>
   {preview&&<><p>{preview.totalRows} rows · {preview.status.replaceAll('_',' ')}</p>
    <ExtractionWarnings warnings={preview.warnings}/>
    {!!preview.rows?.length&&<SavedDataTable rows={preview.rows} columns={editableRecipe?.columns} previewColumns={preview.previewColumns} editHeader={editPreviewHeader}/>}</>}
  </fieldset>}
  {notice&&<p role="status">{notice}</p>}
  {error&&<p role="alert">{error}</p>}
  </div></>:<ChartReview reviewStatus={chartDataset&&<ReviewControl itemKey={'dataset/'+chartDataset.name} version={chartDataset.version}/>} artefact={artefact} fileId={chartFile.id} fileName={chartFile.name} fileUrl={chartFile.source?.url} reextract={chartDataset&&chartDataset.kind!=='chart'?{name:chartDataset.name,page:(chartDataset.spec as {section:number}).section}:undefined} existing={chartDataset?.kind==='chart'?{name:chartDataset.name,version:chartDataset.version,page:(chartDataset.spec as {section:number}).section,region:chartDataset.region,textRegion:chartDataset.textRegion,partitioned:chartDataset.partitioned}:null} pageNumbers={chartFile.sections.map(part=>Number(part.label.replace('Page ',''))).filter(Number.isInteger)}
   openDraft={openChartDraft} reservedNames={inventory.datasets.map(dataset=>dataset.name)} api={api} onClose={()=>{if(sourceJump)returnToAnalysis();else{setChartFile(null);setChartDataset(null)}}} onSaved={(datasets:Dataset[])=>{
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
