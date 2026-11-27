import {ReviewControl} from './review-tracker';
import {SourceFileLink} from './source-file-link';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {DocumentViewControls,datasetNameIssue,normalizeDatasetName,unitOptions,scaleOptions,unitOption,type Measurement} from './chart-review';

type Column={key:string;column:number;type:string;title?:string;header?:string;measurement?:Measurement};
type Change={key:string;row:number;value:string};
type Spec={section:number;headerRow?:number;startRow:number;endRow:number;columns:Column[];corrections?:Change[]};
type Page={label:string;start:number;end:number;total:number;source:{row:number;cells:unknown[]}[];
 rows:{row:number;values:Record<string,unknown>;originals?:Record<string,{original:unknown;reviewed:string}>;positions:Record<string,[number,number]>}[]};
type Props={file:{id:string;name:string;source?:{url?:string};sections:{label:string;rows:number}[]};dataset?:{name:string;spec:unknown;version:number;mode:'live'|'snapshot'};artefact:string;
 api:(path:string,body?:unknown)=>Promise<any>;disabled:boolean;onClose:()=>void;onSaved:()=>void};

export function HtmlSourceReview({artefact,file,dataset,api,disabled,onClose,onSaved}:Props){
 const initial=dataset?.spec as Spec|undefined;
 const [section,setSection]=useState(initial?.section??(file.sections.length>1?2:1));
 const [name,setName]=useState(dataset?.name??''),[mode,setMode]=useState(dataset?.mode??'snapshot');
 const [base,setBase]=useState<Spec|null>(initial??null),[spec,setSpec]=useState<Spec|null>(initial??null);
 const [start,setStart]=useState<number>(),[page,setPage]=useState<Page|null>(null),[error,setError]=useState('');
 const [saving,setSaving]=useState(false),[focus,setFocus]=useState<[number,number]|null>(null);
 const [split,setSplit]=useState(50),[advanced,setAdvanced]=useState(false),[draft,setDraft]=useState('');
 const layout=useRef<HTMLDivElement>(null);
 function dragSplit(x:number){const rect=layout.current?.getBoundingClientRect();if(rect)setSplit(Math.min(75,Math.max(25,(x-rect.left)*100/rect.width)))}
 const dataRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  let current=true;
  setAdvanced(false);setPage(null);setBase(null);setSpec(null);setStart(undefined);setFocus(null);setError('');
  async function load(){
   const detected=section===initial?.section?initial:section===1?{section,startRow:1,endRow:file.sections[0].rows,columns:[{key:'passage',type:'text',column:1}]}:
    await api('/api/file-datasets/suggest',{artefact,fileId:file.id,section});
   if(current){setBase(detected);setSpec(detected)}
  }
  load().catch(e=>{if(current)setError(e.message)});
  return ()=>{current=false};
 },[artefact,file.id,section]);
 useEffect(()=>{
  if(!base)return;
  let current=true;setPage(null);setError('');
  api('/api/html-source-review',{artefact,fileId:file.id,spec:base,startRow:start}).then(result=>{if(current)setPage(result)},e=>{if(current)setError(e.message)});
  return ()=>{current=false};
 },[artefact,file.id,base,start]);
 function changeColumn(index:number,change:Partial<Column>){setSpec(s=>s&&({...s,columns:s.columns.map((c,i)=>i===index?{...c,...change}:c)}))}
 function changeCell(row:number,key:string,value:string,original:string){
  setSpec(s=>s&&({...s,corrections:[...(s.corrections??[]).filter(c=>c.row!==row||c.key!==key),...(value===original?[]:[{row,key,value}])]}));
 }
 function locate(pos:[number,number],side:'source'|'data'){
  setFocus(pos);
  const container=side==='data'?dataRef.current:null;
  container?.querySelector('[data-pos="'+pos.join(':')+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
 }
 async function save(){
  if(!spec||saving)return;
  setSaving(true);setError('');
  try{await api('/api/file-datasets',{artefact,fileId:file.id,name,mode,spec,expectedVersion:dataset?.version??0});onSaved()}
  catch(e){setError((e as Error).message)}finally{setSaving(false)}
 }
 const [adjusting,setAdjusting]=useState(!dataset),[mobilePane,setMobilePane]=useState('data');
 const extractionPicker=<label>Extract from <select aria-label="Extraction section" value={section} disabled={saving} onChange={e=>setSection(Number(e.target.value))}>{file.sections.map((s,i)=><option key={i} value={i+1}>{s.label}</option>)}</select></label>;
 return <div className="html-review" data-pane={mobilePane}>
  <header className="artefact-files-header"><button onClick={onClose} disabled={saving}>← Datasets</button><div><h2>{dataset?.name??'New HTML dataset'}</h2><small><SourceFileLink name={file.name} url={file.source?.url}/></small></div>{dataset&&!adjusting&&<button onClick={()=>setAdjusting(true)}>Adjust extraction</button>}{dataset&&<ReviewControl itemKey={'dataset/'+dataset.name} version={dataset.version}/>}</header>
  <nav className="review-pane-tabs" aria-label="Reviewer panes">{['document','data'].map(id=><button key={id} aria-pressed={mobilePane===id} onClick={()=>setMobilePane(id)}>{id==='document'?'Document':'Extracted data'}</button>)}</nav><div className="html-review-panes" ref={layout} style={{'--html-source-split':split+'%'} as React.CSSProperties}>
   <section aria-label="Original HTML source" className="html-source-pane"><header><h3>Original report</h3></header>
    {page&&<OriginalDocument key={[artefact,file.id,section,page.start].join(':')} {...{api,artefact,section,focus}} fileId={file.id} extraction={page} onPick={pos=>locate(pos,'data')}/>}
   </section>
   <div className="chart-pane-divider" role="separator" aria-label="Resize HTML source and dataset panes" aria-orientation="vertical" tabIndex={0} aria-valuemin={25} aria-valuemax={75} aria-valuenow={Math.round(split)}
    onPointerDown={e=>{if(e.button===0){e.currentTarget.setPointerCapture(e.pointerId);dragSplit(e.clientX)}}}
    onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))dragSplit(e.clientX)}}
    onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();setSplit(Math.max(25,Math.min(75,split+(e.key==='ArrowLeft'?-5:5))))}}}/>
   <section aria-label="Editable extracted table"><header><h3>Extracted data</h3></header>{!dataset&&extractionPicker}<div className="html-grid-scroll" ref={dataRef}>
   {spec&&base&&page&&<table className="dataset-table html-edits"><thead><tr><th>Row</th>{spec.columns.map((c,i)=><th key={c.key}>
    {!adjusting?<span>{c.title??c.header??c.key} {c.measurement?.sourceUnit}</span>:<input aria-label={'Title for '+c.key} value={c.title??c.header??c.key} maxLength={120} onChange={e=>changeColumn(i,{title:e.target.value})}/>}
    {adjusting&&c.type==='number'&&<div className="html-units"><select aria-label={'Unit for '+c.key} value={unitOption(c.measurement)} onChange={e=>{const [kind,currency]=e.target.value.split(':');changeColumn(i,{measurement:kind?{unit:kind as Measurement['unit'],currency:currency||null,scale:c.measurement?.scale??1,sourceUnit:''}:undefined})}}>{unitOptions.map(([v,l])=><option value={v} key={v}>{l}</option>)}</select>
     <select aria-label={'Reported scale for '+c.key} value={c.measurement?.scale??1} onChange={e=>changeColumn(i,{measurement:{unit:'number',currency:null,sourceUnit:'',...c.measurement,scale:Number(e.target.value)}})}>{scaleOptions.map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></div>}
   </th>)}</tr></thead><tbody>{page.rows.map(r=><tr key={r.row}><th>{r.row}</th>{spec.columns.map((c,i)=>{
    const pos=r.positions[c.key],value=r.values[c.key],change=spec.corrections?.find(x=>x.row===r.row&&x.key===c.key);
    const shown=typeof value==='number'?value/(base.columns[i].measurement?.scale??1):value;
    const original=String(r.originals?.[c.key]?.original??shown??'');
    return <td key={c.key} title={change?'Corrected · original: '+original:undefined} data-corrected={!!change} data-pos={pos?.join(':')} className={pos&&focus?.join(':')===pos.join(':')?'source-focus':''}><input readOnly={!adjusting} aria-label={c.key+' row '+r.row} value={change?.value??original} onFocus={()=>{if(pos){locate(pos,'source');if(!adjusting)setMobilePane('document')}}} onChange={e=>changeCell(r.row,c.key,e.target.value,original)}/></td>
   })}</tr>)}</tbody></table>}</div></section>
  </div>
  {error&&<p role="alert">{error}</p>}{!error&&!page&&<p role="status">Loading source table…</p>}
  {advanced&&<div className="html-review-recipe">{dataset&&extractionPicker}<label>Extraction recipe<textarea value={draft} onChange={e=>setDraft(e.target.value)} rows={5}/></label>
   <button onClick={async()=>{try{const next=JSON.parse(draft);if(next.section!==section)throw Error('Choose the matching extraction section first.');await api('/api/html-source-review',{artefact,fileId:file.id,spec:next});setSpec(next);setBase(next);setStart(undefined);setAdvanced(false);setError('')}catch(e){setError((e as Error).message)}}}>Apply recipe</button></div>}
  <footer className="html-review-footer"><button hidden={!adjusting} aria-expanded={advanced} disabled={!spec||saving} onClick={()=>{setDraft(JSON.stringify(spec,null,2));setAdvanced(!advanced)}}>Recipe</button>{page&&<div><button disabled={page.start===1||saving} onClick={()=>setStart(Math.max(1,page.start-30))}>Previous</button><small>Source rows {page.start}–{page.end} of {page.total}</small><button disabled={page.end===page.total||saving} onClick={()=>setStart(page.end+1)}>Next</button></div>}
  {!dataset&&<label>Dataset name <input value={name} onChange={e=>setName(normalizeDatasetName(e.target.value))}/></label>}
  <select hidden={!adjusting} aria-label="Dataset mode" value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="snapshot">Snapshot</option><option value="live">Live</option></select>
  <button hidden={!adjusting} disabled={disabled||!page||saving||!!datasetNameIssue(name)} onClick={()=>void save()}>{saving?'Saving…':'Save dataset'}</button></footer>
 </div>
}

type Position=[number,number];
type ReportFragment={data:string;first:number|null;last:number|null};
type FrozenReport={stylesheet:string;anchor:number|null;table:number|null;fragments:ReportFragment[]};

function mountReport(doc:Document,report:FrozenReport,positions:Position[],onPick:(p:Position)=>void,onError:(e:Error)=>void){
 const win=doc.defaultView!;
 const cells=new Map<string,HTMLElement[]>();
 const wanted=new Set(positions.map(p=>p.join(':')));
 const pending=new Map<number,Promise<void>>();
 let disposed=false,revision=0;
 const blocks=report.fragments.map((_,i)=>{
  const block=doc.createElement('div');
  block.className='report-fragment';block.dataset.index=String(i);doc.body.append(block);
  return block;
 });
 function mark(el:HTMLElement,row:number,col:number){
  const key=row+':'+col;
  if(!wanted.has(key))return;
  const list=cells.get(key);if(list)list.push(el);else cells.set(key,[el]);
  el.dataset.pos??=key;el.classList.add('used');
 }
 async function materialize(i:number){
  const bytes=Uint8Array.from(atob(report.fragments[i].data),c=>c.charCodeAt(0));
  const html=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
  if(disposed)return;
  const block=blocks[i],before=block.getBoundingClientRect();
  block.innerHTML=html;
  block.classList.add('ready');
  if(report.table!==null){
   block.querySelectorAll<HTMLTableCellElement>('[data-t="'+report.table+'"]').forEach(cell=>{
    const row=Number(cell.dataset.r),col=Number(cell.dataset.c);
    for(let r=row;r<row+cell.rowSpan;r++)for(let c=col;c<col+cell.colSpan;c++)mark(cell,r,c);
   });
  }else if(report.anchor!==null){
   block.querySelectorAll<HTMLElement>('[data-p]').forEach(el=>mark(el,Number(el.dataset.p),1));
  }
  if(before.bottom<=0)win.scrollBy(0,block.getBoundingClientRect().height-before.height);
 }
 function load(i:number){
  let promise=pending.get(i);
  if(!promise){
   promise=materialize(i).catch(e=>{if(!disposed)onError(e)});
   pending.set(i,promise);
  }
  return promise;
 }
 const observer=new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting){
   observer.unobserve(entry.target);void load(Number((entry.target as HTMLElement).dataset.index));
  }
 },{root:doc,rootMargin:'1400px 0px'});
 function pick(event:MouseEvent){
  const pos=(event.target as Element)?.closest<HTMLElement>('[data-pos]')?.dataset.pos;
  if(pos){const [r,c]=pos.split(':').map(Number);onPick([r,c])}
 }
 doc.addEventListener('click',pick);
 async function jump(pos:Position|undefined,highlight:boolean){
  const token=++revision;
  const candidates=pos?report.fragments.flatMap((f,i)=>f.first!==null&&f.last!==null&&pos[0]>=f.first&&pos[0]<=f.last?[i]:[]):[];
  if(!candidates.length)candidates.push(report.anchor??0);
  await Promise.all(candidates.map(load));
  if(disposed||token!==revision)return;
  doc.querySelectorAll('.active').forEach(el=>el.classList.remove('active'));
  const found=pos?cells.get(pos.join(':')):undefined;
  if(highlight)found?.forEach(el=>el.classList.add('active'));
  const target=found?.[0]??blocks[candidates[0]];
  target.scrollIntoView({block:found?'center':'start',inline:'nearest'});
  // Start prefetching around the destination, including when it is deep inside a filing.
  blocks.forEach((block,i)=>{if(!pending.has(i))observer.observe(block)});
 }
 return {jump,dispose(){disposed=true;observer.disconnect();doc.removeEventListener('click',pick);doc.body.replaceChildren()}};
}

function OriginalDocument({api,artefact,fileId,section,focus,extraction,onPick}:{
 api:Props['api'];artefact:string;fileId:string;section:number;focus:Position|null;
 extraction:Page;onPick:(position:Position)=>void}){
 const positions=useMemo(()=>extraction.rows.flatMap(r=>Object.values(r.positions)),[extraction]);
 const firstRow=positions[0]?.[0]??extraction.source[0]?.row??1;
 const [report,setReport]=useState<FrozenReport|null>(null),[error,setError]=useState(''),[attempt,retry]=useState(0);
 const frame=useRef<HTMLIFrameElement>(null),[loaded,setLoaded]=useState(0);
 const renderer=useRef<ReturnType<typeof mountReport>|null>(null);
 const [zoom,setZoom]=useState(100),[pan,setPan]=useState(true);
 const scale=useRef(100),panEnabled=useRef(true);panEnabled.current=pan;
 const apply=useRef<(value:number,x?:number,y?:number)=>void>(()=>{});
 const currentPick=useRef(onPick);currentPick.current=onPick;
 useEffect(()=>{
  let active=true;setError('');
  api('/api/html-source-document',{artefact,fileId,section,row:firstRow,continuous:true}).then(result=>{
   if(active)setReport(result);
  },e=>{if(active)setError(e.message)});
  return ()=>{active=false};
 },[artefact,fileId,section,firstRow,attempt]);
 const markup=useMemo(()=>report&&`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'"><style>
 html{background:white;overflow-anchor:none}body{box-sizing:border-box;width:960px;margin:0;padding:16px;background:white;color:black}
 ${report.stylesheet}
 .report-fragment{display:flow-root;min-height:1200px}.report-fragment.ready{min-height:0}
 html{touch-action:pan-x pan-y}.pan{touch-action:none}.pan body,.pan .used{cursor:grab;user-select:none}.dragging body,.dragging .used{cursor:grabbing}
 .used{box-shadow:inset 0 0 0 1px #61a780;cursor:pointer}
 .active,.active *{background:#b4e2c5!important;color:#123923!important}.active{outline:2px solid #24724e;outline-offset:-2px}
 </style><body></body>`,[report]);
 useEffect(()=>{
  const doc=frame.current?.contentDocument;
  if(!doc?.querySelector('meta[http-equiv]')||!report)return;
  const view=mountReport(doc,report,positions,pos=>currentPick.current(pos),e=>setError(e.message));
  renderer.current=view;
  return ()=>{view.dispose();renderer.current=null};
 },[report,positions,loaded,attempt]);
 useEffect(()=>{
  const viewport=frame.current,doc=viewport?.contentDocument;
  const win=doc?.defaultView;
  if(!viewport||!doc?.body||!win)return;
  function applyZoom(value:number,x=win!.innerWidth/2,y=win!.innerHeight/2){
   if(!Number.isFinite(value))return;
   const percent=Math.min(300,Math.max(50,value));
   const body=doc!.body,old=Number(body.style.zoom)||1;
   const fit=Math.min(1,doc!.documentElement.clientWidth/Math.max(960,body.scrollWidth));
   const next=fit*percent/100;
   const sx=(win!.scrollX+x)/old,sy=(win!.scrollY+y)/old;
   body.style.zoom=String(next);
   win!.scrollTo(sx*next-x,sy*next-y);
   scale.current=percent;setZoom(Math.round(percent));
  }
  apply.current=applyZoom;
  function resize(){applyZoom(scale.current)}
  resize();const observer=new ResizeObserver(resize);observer.observe(viewport);
  const abort=new AbortController(),options={signal:abort.signal,passive:false};
  type Point={x:number;y:number};
  let drag:{id:number;start:Point;last:Point}|null=null,moved=false;
  let gestureScale=0;
  const touches=new Map<number,Point>();
  function pair(){
   const [a,b]=Array.from(touches.values());
   return a&&b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.hypot(a.x-b.x,a.y-b.y)}:null;
  }
  function down(e:PointerEvent){
   if(e.button!==0)return;
   const point={x:e.clientX,y:e.clientY};
   if(e.pointerType==='touch')touches.set(e.pointerId,point);
   if(touches.size>1){drag=null;moved=true;return}
   moved=false;
   if(panEnabled.current){e.preventDefault();drag={id:e.pointerId,start:point,last:point}}
  }
  function move(e:PointerEvent){
   const point={x:e.clientX,y:e.clientY};
   if(touches.has(e.pointerId)){
    const before=pair();touches.set(e.pointerId,point);const after=pair();
    if(before&&after&&before.distance>0){
     e.preventDefault();applyZoom(scale.current*after.distance/before.distance,before.x,before.y);
     win!.scrollBy(before.x-after.x,before.y-after.y);return;
    }
   }
   if(!drag||drag.id!==e.pointerId)return;
   if(!moved&&Math.hypot(point.x-drag.start.x,point.y-drag.start.y)<4)return;
   if(!moved){doc!.documentElement.setPointerCapture(e.pointerId);doc!.documentElement.classList.add('dragging')}
   e.preventDefault();moved=true;
   win!.scrollBy(drag.last.x-point.x,drag.last.y-point.y);drag.last=point;
  }
  function end(e:PointerEvent){
   touches.delete(e.pointerId);
   if(drag?.id===e.pointerId)drag=null;
   doc!.documentElement.classList.remove('dragging');
  }
  doc.addEventListener('pointerdown',down,options);doc.addEventListener('pointermove',move,options);
  doc.addEventListener('pointerup',end,options);doc.addEventListener('pointercancel',end,options);
  doc.addEventListener('click',e=>{if(moved){e.preventDefault();e.stopImmediatePropagation();moved=false}},{...options,capture:true});
  doc.addEventListener('wheel',e=>{
   if(!e.ctrlKey)return;
   e.preventDefault();if(gestureScale)return;
   const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?win.innerHeight:1);
   applyZoom(scale.current*Math.exp(-delta/120),e.clientX,e.clientY);
  },options);
  doc.addEventListener('gesturestart',e=>{e.preventDefault();gestureScale=scale.current},options);
  doc.addEventListener('gesturechange',e=>{
   e.preventDefault();const g=e as MouseEvent&{scale:number};
   if(gestureScale&&touches.size<2)applyZoom(gestureScale*g.scale,g.clientX,g.clientY);
  },options);
  doc.addEventListener('gestureend',()=>{gestureScale=0},options);
  return ()=>{abort.abort();observer.disconnect();apply.current=()=>{}};
 },[loaded,report]);
 useEffect(()=>{frame.current?.contentDocument?.documentElement.classList.toggle('pan',pan)},[loaded,report,pan]);
 function jump(){void renderer.current?.jump(focus??positions[0],!!focus)}
 useEffect(jump,[report,loaded,focus,positions,attempt]);
 return <><nav className="html-document-nav" aria-label="Report navigation">
  <DocumentViewControls zoom={zoom} pan={pan} changeZoom={value=>apply.current(value)} fitDocument={()=>apply.current(100)}
   togglePan={()=>setPan(value=>!value)} panOffTitle="Switch to text selection"/>
  {report?.anchor!=null&&<button onClick={jump}>Back to selection</button>}
 </nav>
 {error?<p role="alert">{error} <button onClick={()=>{setReport(null);retry(n=>n+1)}}>Retry</button></p>:!markup?<p role="status">Loading report…</p>:
 <>{report?.anchor===null&&<small>The saved selection could not be located in this report.</small>}
 <iframe ref={frame} title="Original HTML report" sandbox="allow-same-origin" srcDoc={markup} onLoad={()=>setLoaded(n=>n+1)}/></>}</>;
}
