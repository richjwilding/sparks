import {SourceFileLink} from './source-file-link';
import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,CircleHelp,FileText,GripVertical,Hand,Minus,Plus,Search,Trash2,X} from 'lucide-react';

export type Measurement={unit:string;currency:string|null;scale:number;sourceUnit:string};
type Point={draftKey?:string;series:string;category:string;value:number|null;method:'vision'|'manual'|'text';quality:'estimated'|'exact'|'unresolved';sourceRow?:number;sourceLabel?:string;sourceHeading?:string;sourcePeriod?:string;sourceValue?:number;measurement?:Measurement;sourceMeasurement?:Measurement};
type PickPoint={value:number|null;measurement?:Measurement};
type Region=[number,number,number,number];
type PdfCell={column:number;text:string;box:Region};
type PdfRow={row:number;cells:PdfCell[]};
type Cursor={x:number;y:number};
type Pinch={point:Cursor;distance:number;zoom:number};
type TrackpadGesture=Event & {clientX:number;clientY:number;scale:number};
const pinchCenter=([first,second]:Cursor[])=>({x:(first.x+second.x)/2,y:(first.y+second.y)/2});
const pinchDistance=([first,second]:Cursor[])=>Math.max(1,Math.hypot(first.x-second.x,first.y-second.y));
type SearchMatch={section:number;row:number;excerpt:string};
type Pick={row:number;columns:number[]};
type Footnote={marker:string;text:string|null;sourceRows:number[];complete:boolean;
 references:{row:number;label:string;seriesRows:number[]}[]};
type TableSelection={
 suggestion:{header:number;start:number;end:number;columns?:number[];seriesRows?:number[]}|null;
 points?:Point[];
 noteRows?:number[];
 footnotes?:Footnote[];
};
type Drag={origin:[number,number];base:Region|null;kind:string};
type Api=(path:string,body?:unknown,signal?:AbortSignal)=>Promise<any>;
type LabelSuggestion={row:number;label:string;status:'review'|'suggested'};
type SavedChart={name:string;version:number;page:number;region?:Region|null;textRegion?:Region|null;partitioned?:boolean};

export const unitOptions=[['','—'],['number','Number'],['percent','Percent'],['index-points','Index points'],
 ['currency:','Currency (unspecified)'],['currency-per-share:','Currency per share (unspecified)'],
 ...['EUR','GBP','USD','CAD','AUD','JPY','CHF'].flatMap(code=>[
  ['currency:'+code,code],['currency-per-share:'+code,code+' / share']
 ])];
const periodUnits=[['','Unspecified'],['year','Years'],['quarter','Quarters'],['month','Months'],['week','Weeks'],['day','Days']] as const;
type PeriodUnit=typeof periodUnits[number][0];
const accuracyGlyph={exact:'=',estimated:'≈',unresolved:'?'} as const;
const columnDefaults={series:292,unit:96,value:84};
const columnMinimums={series:110,unit:84,value:72};
const columnMaximum=700;
type ColumnKind=keyof typeof columnDefaults;
export const scaleOptions=[[1,'Ones'],[1000,'Thousands'],[1000000,'Millions'],[1000000000,'Billions']] as const;
export function unitOption(measurement?:Measurement){
 if(!measurement)return '';
 return measurement.unit.startsWith('currency')?measurement.unit+':'+(measurement.currency??''):measurement.unit;
}
const currencySymbols:Record<string,string>={EUR:'€',GBP:'£',USD:'$',CAD:'CA$',AUD:'A$',JPY:'¥',CHF:'CHF'};
export function unitBadge(measurement?:Measurement){
 if(!measurement)return '—';
 if(measurement.unit.startsWith('currency')){
  const symbol=measurement.currency?currencySymbols[measurement.currency]??measurement.currency:
   measurement.sourceUnit.match(/[€£¥$]/)?.[0]??'¤';
  return measurement.unit==='currency-per-share'?symbol+'/sh':symbol;
 }
 return measurement.unit==='percent'?'%':measurement.unit==='index-points'?'Index':'#';
}
const toggleExclusion=(keys:string[],key:string)=>keys.includes(key)?keys.filter(value=>value!==key):[...keys,key];
export const normalizeDatasetName=(name:string)=>name.trimStart().toLowerCase().replace(/\s+/g,'_');
export function datasetNameIssue(name:string){
 if(!name)return 'Enter a dataset name.';
 if(name.length>60)return 'Use 60 characters or fewer.';
 if(!/^[a-z]/.test(name))return 'Start the name with a letter.';
 if(!/^[a-z0-9_-]+$/.test(name))return 'Use letters, numbers, underscores or hyphens.';
 return '';
}
function sharedSeriesPrefix(labels:string[]){
 if(labels.length<2)return '';
 const lead=labels[0];
 const parts=[...lead.matchAll(/(?:\s+[–—-]\s+|:\s+|\s+)/g)];
 const edges=parts.filter(part=>part[0].trim());
 const wordBreaks=parts.filter(part=>lead.slice(0,part.index).trim().split(/\s+/).length>=2);
 for(const part of [...edges.reverse(),...wordBreaks.reverse()]){
  const prefix=lead.slice(0,part.index+part[0].length);
  if(labels.every(label=>label.toLowerCase().startsWith(prefix.toLowerCase())&&label.slice(prefix.length).trim()))return prefix;
 }
 return '';
}
const rowKey=(point:Point)=>point.sourceRow?'row:'+point.sourceRow:point.draftKey??'label:'+point.series;
function shift(value:number|null,places:number){
 if(value===null||!Number.isFinite(value)||places===0)return value;
 const [mantissa,exponent='0']=value.toString().split('e');
 return Number(mantissa+'e'+(Number(exponent)+places));
}
export const shownValue=(point:PickPoint)=>shift(point.value,-Math.log10(point.measurement?.scale??1));

function group(points:Point[]){
 const groups=new Map<string,{point:Point;index:number}[]>();
 points.forEach((point,index)=>{
  const entries=groups.get(point.series)??[];
  entries.push({point,index});
  groups.set(point.series,entries);
 });
 return [...groups];
}

function Footnotes({notes}:{notes:Footnote[]}){
 if(!notes.length)return null;
 return <section className="chart-footnotes" aria-label="Table footnotes">
  <h3>Footnotes</h3>
  <dl>{notes.map(note=><div key={note.marker}>
   <dt>[{note.marker}]{note.references.length?' '+note.references.map(reference=>reference.label).join(', '):''}</dt>
   <dd>{note.text??'Definition outside selection'}{note.text&&!note.complete&&<small> · Partially selected</small>}</dd>
  </div>)}</dl>
 </section>;
}

export function ChartReview({reviewStatus,artefact,fileId,fileName,fileUrl,pageNumbers,existing,reextract,reservedNames,openDraft,api,onClose,onSaved}:{reviewStatus?:React.ReactNode;artefact:string;fileId:string;fileName:string;fileUrl?:string;existing:SavedChart|null;reextract?:{name:string;page:number};reservedNames:string[];openDraft?:boolean;pageNumbers:number[];api:Api;onClose:()=>void;onSaved:(datasets:any[])=>void}){
 const image=useRef<HTMLImageElement>(null);
 const documentPane=useRef<HTMLDivElement>(null),splitPane=useRef<HTMLDivElement>(null);
 const searchMark=useRef<HTMLSpanElement>(null);
 const restoredSource=useRef(false);
 const [savedTextRows,setSavedTextRows]=useState<number[]>([]);
 const [imageReady,setImageReady]=useState(false);
 const zoomAnchor=useRef<{point:Cursor;target:Cursor}|null>(null);
 const touches=useRef(new Map<number,Cursor>());
 const touchPinch=useRef<Pinch|null>(null);
 const trackpadPinch=useRef<{point:Cursor;zoom:number}|null>(null);
 const touchSelection=useRef<Region|null>(null);
 const panDrag=useRef<{x:number;y:number;left:number;top:number}|null>(null);
 const pendingSearch=useRef<AbortController|null>(null);
 const [adjusting,setAdjusting]=useState(!existing),[mobilePane,setMobilePane]=useState('data');
 const [focusedPoint,setFocusedPoint]=useState<Point|null>(null);
 const [split,setSplit]=useState(50),[zoom,setZoom]=useState(100),[pan,setPan]=useState(!!existing);
 const [searchText,setSearchText]=useState(''),[searchBusy,setSearchBusy]=useState(false);
 const [searchResult,setSearchResult]=useState<{query:string;match?:SearchMatch;offset:number;total:number}|null>(null);
 const anchor=useRef<Drag|null>(null);
 const regionRequest=useRef(0);
 const settle=useRef<ReturnType<typeof setTimeout>|null>(null);
 const pendingTable=useRef<AbortController|null>(null);
 const edits=useRef(new Map<string,Point>());
 const renamed=useRef(new Map<number,string>());
 const suggested=useRef(new Map<string,LabelSuggestion[]>());
 const pointKey=(point:Point)=>point.sourceRow+':'+(point.sourcePeriod??point.category);
 const [waiting,setWaiting]=useState(false);
 const [labelStatus,setLabelStatus]=useState('');
 const [labelReview,setLabelReview]=useState<number[]>([]);
 function cancelTable(){
  regionRequest.current++;
  if(settle.current){clearTimeout(settle.current);settle.current=null}
  pendingTable.current?.abort();
  pendingTable.current=null;
 }
 useEffect(()=>()=>{cancelTable();pendingSearch.current?.abort()},[]);

 const [page,setPage]=useState(existing?.page??reextract?.page??pageNumbers[0]??1),[png,setPng]=useState(''),[region,setRegion]=useState<Region|null>(null);
 const [draft,setDraft]=useState<Point[]>([]),[proposed,setProposed]=useState<Point[]>([]);
 const [periodUnit,setPeriodUnit]=useState<PeriodUnit>('');
 const [excludedRows,setExcludedRows]=useState<string[]>([]);
 const [excludedPeriods,setExcludedPeriods]=useState<string[]>([]);
 const includedDraft=draft.filter(point=>!excludedRows.includes(rowKey(point))&&!excludedPeriods.includes(point.category));

 const [noteRows,setNoteRows]=useState<number[]>([]),[notes,setNotes]=useState<Footnote[]>([]);
 const [busy,setBusy]=useState(!!existing),[error,setError]=useState(''),[source,setSource]=useState<any>(null);
 const nameFieldId=useId();
 const [touchedNames,setTouchedNames]=useState<number[]>([]);
 const [sections,setSections]=useState([{id:0,name:existing?.name??''}]);
 const nextSection=useRef(1),nextManualRow=useRef(0);
 const [owners,setOwners]=useState<Record<string,number>>({});
 const [movedRows,setMovedRows]=useState<string[]>([]);
 const movingRow=useRef<string|null>(null);
 const [dropTarget,setDropTarget]=useState<number|null>(null);
 const owner=(key:string)=>owners[key]??0;
 const saveableSections=sections.map(section=>({...section,rows:includedDraft.filter(point=>owner(rowKey(point))===section.id)}))
  .filter(section=>section.rows.length);
 const existingEmpty=!!existing&&!saveableSections.some(section=>section.id===0);
 const nameIssues=new Map(saveableSections.map(section=>{
  const duplicate=saveableSections.some(other=>other.id!==section.id&&other.name===section.name);
  const reserved=section.name!==existing?.name&&reservedNames.includes(section.name);
  return [section.id,datasetNameIssue(section.name)||(duplicate||reserved?'That dataset name is already in use.':'')] as const;
 }));
 const validNames=![...nameIssues.values()].some(Boolean);
 const [viewPage,setViewPage]=useState<number|null>(null);
 const [pageInput,setPageInput]=useState<string|null>(null);
 const displayPage=viewPage??page;
 const section=pageNumbers.indexOf(displayPage)+1;
 const canSelect=displayPage===page;
 const activeMatch=searchResult?.match?.section===section?searchResult.match:null;
 const [lockedRegion,setLockedRegion]=useState(false);
 const [method,setMethod]=useState<'text'|'vision'>('text');
 const [tableRegion,setTableRegion]=useState<Region|null>(null);
 const [selection,setSelection]=useState<TableSelection|null>(null);
 const [layout,setLayout]=useState<PdfRow[]>([]);
 const [mapping,setMapping]=useState(false);
 const visibleRegion=method==='text'?tableRegion:region;
 type Staged={page:number;rows:Point[];footnotes?:Footnote[];noteRows?:number[];periodUnit?:PeriodUnit|null;datasetName?:string;sections?:{datasetName:string;seriesRows:number[]}[]};
 const [staged,setStaged]=useState<Staged|null>(null);
 function openStaged(staged:Staged){
  setViewPage(null);setPage(staged.page);setDraft(staged.rows);
  setNoteRows(staged.noteRows??[]);setNotes(staged.footnotes??[]);setPeriodUnit(staged.periodUnit??'');
  setSavedTextRows([...new Set(staged.rows.flatMap(point=>point.sourceRow?[point.sourceRow]:[]))]);
  if(staged.sections){
   setSections(staged.sections.map((section,id)=>({id,name:section.datasetName})));
   setOwners(Object.fromEntries(staged.sections.flatMap((section,id)=>section.seriesRows.map(row=>['row:'+row,id]))));
   nextSection.current=staged.sections.length;
  }else if(staged.datasetName)setSections([{id:0,name:staged.datasetName}]);
 }
 useEffect(()=>{
  let active=true;
  const query=new URLSearchParams({artefact,file:fileId});
  void api('/api/file-chart-draft?'+query).then(result=>{if(active){setStaged(result.draft);if(openDraft&&result.draft)openStaged(result.draft)}},error=>{if(active)setError(error.message)});
  return ()=>{active=false};
 },[artefact,fileId,openDraft]);
 useEffect(()=>{
  setRegion(null);setTableRegion(null);setSelection(null);setMapping(false);cancelTable();setWaiting(false);setLabelStatus('');
 },[page]);
 useLayoutEffect(()=>{
  let active=true;
  touches.current.clear();touchPinch.current=null;trackpadPinch.current=null;anchor.current=null;panDrag.current=null;
  if(documentPane.current){documentPane.current.scrollTop=0;documentPane.current.scrollLeft=0}
  setImageReady(false);setPng('');setLayout([]);setSource(null);
  void api('/api/file-chart-page',{artefact,fileId,page:displayPage}).then(async result=>{
   if(!active)return;
   setPng(result.png);
   try{
    const geometry=await api('/api/file-chart-layout',{artefact,fileId,page:displayPage});
    if(active)setLayout(geometry.rows);
   }catch{/* The crop text reader still works when cell geometry is unavailable. */}
  },error=>{if(active)setError(error.message)});
  return ()=>{active=false};
 },[artefact,fileId,displayPage]);
 useEffect(()=>{
  if(!existing)return;
  let active=true;
  async function load(){
   try{
    let offset:number|null=0,region=existing?.region??null,vision=false;
    const points:Point[]=[];
    while(offset!==null){
     const result=await api('/api/query',{artefact,query:{dataset:'uploaded-file',name:existing?.name,offset,limit:100}});
     if(offset===0&&active){setNoteRows(result.provenance.noteRows??[]);setNotes(result.provenance.footnotes??[]);setPeriodUnit(result.provenance.periodUnit??'')}
     if(result.provenance.recipeVersion!==existing?.version)throw Error('Dataset changed. Reopen it before editing.');
     for(const point of result.rows){
      region??=point.source?.region??null;
      vision||=!!point.source?.region;
      points.push({series:point.series,category:point.category,value:point.value,method:point.method,
       quality:point.quality,measurement:point.measurement,sourceMeasurement:point.sourceMeasurement,sourceValue:point.sourceValue,...(point.sourceRow?{sourceRow:point.sourceRow,sourceLabel:point.sourceLabel,sourceHeading:point.sourceHeading,sourcePeriod:point.sourcePeriod}:{})});
     }
     offset=result.nextOffset;
    }
    if(active){
     const textRows=points.flatMap(point=>point.sourceRow?[point.sourceRow]:[]);
     setDraft(points);
     setRegion(region);
     setTableRegion(existing?.textRegion??null);
     if(!textRows.length&&region)setMethod('vision');
     setSavedTextRows([...new Set(textRows)]);
     setLockedRegion(vision);
    }
   }catch(error){if(active)setError((error as Error).message)}
   finally{if(active)setBusy(false)}
  }
  void load();
  return ()=>{active=false};
 },[artefact,existing?.name,existing?.version]);
 function navigate(next:number){
  if(!pageNumbers.includes(next))return;
  if(draft.length||proposed.length||busy||mapping||waiting){setViewPage(next===page?null:next);return}
  setViewPage(null);setPage(next);
 }
 async function find(query:string,offset=0){
  if(!query)return;
  pendingSearch.current?.abort();
  const controller=new AbortController();
  pendingSearch.current=controller;
  setSearchBusy(true);setError('');
  try{
   const {matches,totalRows}=await api('/api/artefact-file-read',{artefact,fileId,query,offset,limit:1,context:0},controller.signal);
   if(controller.signal.aborted)return;
   const match:SearchMatch|undefined=matches[0];
   setSearchResult({query,match,offset,total:totalRows});
  }catch(error){if(!controller.signal.aborted)setError((error as Error).message)}
  finally{if(pendingSearch.current===controller){pendingSearch.current=null;setSearchBusy(false)}}
 }
 useEffect(()=>{if(searchResult?.match)navigate(pageNumbers[searchResult.match.section-1])},[searchResult]);
 function clearSearch(){
  pendingSearch.current?.abort();pendingSearch.current=null;
  setSearchBusy(false);setSearchText('');setSearchResult(null);
 }
 useEffect(()=>{
  if(!searchMark.current||!documentPane.current)return;
  const match=searchMark.current.getBoundingClientRect(),pane=documentPane.current;
  pane.scrollTop+=match.top-pane.getBoundingClientRect().top-pane.clientHeight/2;
 },[activeMatch,layout,imageReady]);
 function resizeSplit(value:number){setSplit(Math.min(75,Math.max(25,Math.round(value))))}
 function dragSplit(event:React.PointerEvent){
  const bounds=splitPane.current?.getBoundingClientRect();
  if(bounds?.width)resizeSplit((event.clientX-bounds.left)/bounds.width*100);
 }
 function alignZoom(anchor:{point:Cursor;target:Cursor}){
  const pane=documentPane.current,bounds=image.current?.getBoundingClientRect();
  if(!pane||!bounds)return;
  pane.scrollLeft+=bounds.left+anchor.point.x*bounds.width-anchor.target.x;
  pane.scrollTop+=bounds.top+anchor.point.y*bounds.height-anchor.target.y;
 }
 function applyZoom(value:number,anchor?:{point:Cursor;target:Cursor}){
  const next=Math.round(Math.min(300,Math.max(50,value)));
  if(next===zoom){if(anchor)alignZoom(anchor);return}
  zoomAnchor.current=anchor??null;
  setZoom(next);
 }
 function imagePoint(cursor:Cursor){
  const bounds=image.current?.getBoundingClientRect();
  if(!bounds?.width||!bounds.height)return;
  return {x:(cursor.x-bounds.left)/bounds.width,y:(cursor.y-bounds.top)/bounds.height};
 }
 function changeZoom(value:number,from?:Cursor){
  const pane=documentPane.current;
  if(!pane)return;
  const viewport=pane.getBoundingClientRect();
  const target=from??{x:viewport.left+pane.clientWidth/2,y:viewport.top+pane.clientHeight/2};
  const point=imagePoint(target);
  applyZoom(value,point?{point,target}:undefined);
 }
 function fitDocument(){
  changeZoom(100);
  if(zoomAnchor.current&&documentPane.current&&image.current){
   zoomAnchor.current.point.x=0;
   zoomAnchor.current.target.x=image.current.getBoundingClientRect().left+documentPane.current.scrollLeft;
  }else if(documentPane.current)documentPane.current.scrollLeft=0;
 }
 useLayoutEffect(()=>{
  if(zoomAnchor.current)alignZoom(zoomAnchor.current);
  zoomAnchor.current=null;
 },[zoom]);
 useEffect(()=>{
  const pane=documentPane.current;
  if(!pane)return;
  function wheel(event:WheelEvent){
   if(!event.ctrlKey||!image.current)return;
   event.preventDefault();
   if(trackpadPinch.current)return;
   const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?pane!.clientHeight:1);
   changeZoom(zoom*Math.exp(-delta/120),{x:event.clientX,y:event.clientY});
  }
  function startGesture(event:Event){
   const {clientX:x,clientY:y}=event as TrackpadGesture;
   const point=imagePoint({x,y});
   if(!point||!Number.isFinite(x)||!Number.isFinite(y))return;
   event.preventDefault();
   trackpadPinch.current={point,zoom};
  }
  function moveGesture(event:Event){
   const gesture=trackpadPinch.current;
   const {clientX:x,clientY:y,scale}=event as TrackpadGesture;
   if(!gesture||![x,y,scale].every(Number.isFinite))return;
   event.preventDefault();
   applyZoom(gesture.zoom*scale,{point:gesture.point,target:{x,y}});
  }
  function endGesture(){trackpadPinch.current=null}
  pane.addEventListener('wheel',wheel,{passive:false});
  pane.addEventListener('gesturestart',startGesture,{passive:false});
  pane.addEventListener('gesturechange',moveGesture,{passive:false});
  pane.addEventListener('gestureend',endGesture);
  return ()=>{
   pane.removeEventListener('wheel',wheel);
   pane.removeEventListener('gesturestart',startGesture);
   pane.removeEventListener('gesturechange',moveGesture);
   pane.removeEventListener('gestureend',endGesture);
  };
 },[zoom]);
 function trackTouch(event:React.PointerEvent){
  touches.current.set(event.pointerId,{x:event.clientX,y:event.clientY});
  const pair=[...touches.current.values()];
  if(pair.length!==2||touchPinch.current)return;
  const point=imagePoint(pinchCenter(pair));
  if(!point)return;
  touchPinch.current={point,distance:pinchDistance(pair),zoom};
  if(anchor.current)(method==='text'?setTableRegion:setRegion)(touchSelection.current);
  anchor.current=null;panDrag.current=null;
 }
 function endTouch(event:React.PointerEvent){
  touches.current.delete(event.pointerId);
  const gesture=touchPinch.current!==null;
  if(touches.current.size===0)touchPinch.current=null;
  return gesture;
 }
 function position(event:React.PointerEvent){
  const node=image.current!, rect=node.getBoundingClientRect();
  return [Math.max(0,Math.min(node.naturalWidth,Math.round((event.clientX-rect.left)*node.naturalWidth/rect.width))),
   Math.max(0,Math.min(node.naturalHeight,Math.round((event.clientY-rect.top)*node.naturalHeight/rect.height)))] as const;
 }
 function highlighted(rect:Region|null){
  if(!rect||method!=='text')return [];
  const [left,top,width,height]=rect;
  return layout.flatMap(row=>row.cells.flatMap(cell=>{
   const [x,y,w,h]=cell.box;
   const withinColumns=cell.column===0
    ?Math.min(x+w,left+width)-Math.max(x,left)>=Math.min(3,w/2)
    :x+w/2>=left&&x+w/2<=left+width;
   return withinColumns&&y+h/2>=top&&y+h/2<=top+height?[{row:row.row,...cell}]:[];
  }));
 }
 const keepSavedRows=!!existing?.partitioned&&savedTextRows.length>0;
 const selectedCells=canSelect&&method==='text'?(tableRegion&&!keepSavedRows?highlighted(tableRegion):layout.flatMap(row=>
  savedTextRows.includes(row.row)?row.cells.map(cell=>({row:row.row,...cell})):[])):[];
 useLayoutEffect(()=>{
  if((!existing&&!openDraft)||restoredSource.current||busy||!imageReady||!canSelect||!documentPane.current||!image.current)return;
  const bounds=image.current.getBoundingClientRect(),pane=documentPane.current;
  const top=(keepSavedRows&&method==='text'?undefined:visibleRegion?.[1])??Math.min(...selectedCells.map(cell=>cell.box[1]));
  if(!Number.isFinite(top))return;
  pane.scrollTop+=bounds.top+top/image.current.naturalHeight*bounds.height-pane.getBoundingClientRect().top-24;
  restoredSource.current=true;
 },[existing,busy,imageReady,canSelect,visibleRegion,layout,savedTextRows]);
 const focusRow=focusedPoint?.sourceRow?selectedCells.filter(cell=>cell.row===focusedPoint.sourceRow):[];
 const focusValue=focusedPoint?.sourceValue??(focusedPoint?shownValue(focusedPoint):null);
 const matched=focusRow.filter(cell=>cell.column>0&&focusValue!=null&&cell.text.trim().replace(/,/g,'')===String(focusValue));
 const focusCells=matched.length===1?matched:focusRow;
 useLayoutEffect(()=>{
  if(focusedPoint&&canSelect&&imageReady)documentPane.current?.querySelector('.focused-source-cell,.chart-region-overlay:last-child')?.scrollIntoView({block:'nearest',inline:'nearest'});
 },[focusedPoint,canSelect,imageReady,layout]);
 function fitSelection(){
  const pane=documentPane.current,node=image.current;if(!pane||!node?.naturalWidth)return;
  const boxes=focusCells.length?focusCells.map(cell=>cell.box):visibleRegion?[visibleRegion]:selectedCells.map(cell=>cell.box);
  if(!boxes.length)return;
  const x=Math.min(...boxes.map(b=>b[0])),y=Math.min(...boxes.map(b=>b[1])),w=Math.max(...boxes.map(b=>b[0]+b[2]))-x,h=Math.max(...boxes.map(b=>b[1]+b[3]))-y;
  const rect=node.getBoundingClientRect(),view=pane.getBoundingClientRect();
  applyZoom(zoom*Math.min((pane.clientWidth-40)/(w*rect.width/node.naturalWidth),(pane.clientHeight-40)/(h*rect.height/node.naturalHeight)),{point:{x:(x+w/2)/node.naturalWidth,y:(y+h/2)/node.naturalHeight},target:{x:view.left+pane.clientWidth/2,y:view.top+pane.clientHeight/2}});
 }
 function pixels(box:Region){
  const node=image.current;
  if(!node?.naturalWidth||!node.naturalHeight)return {};
  return {left:(100*box[0]/node.naturalWidth)+'%',top:(100*box[1]/node.naturalHeight)+'%',
   width:(100*box[2]/node.naturalWidth)+'%',height:(100*box[3]/node.naturalHeight)+'%'};
 }
 function selectionRect(event:React.PointerEvent,drag:Drag):Region{
  const [x,y]=position(event),[ox,oy]=drag.origin;
  let left=ox,top=oy,right=x,bottom=y;
  if(drag.base){
   const [bx,by,bw,bh]=drag.base;
   left=bx;top=by;right=bx+bw;bottom=by+bh;
   if(drag.kind==='move'){
    const width=image.current!.naturalWidth,height=image.current!.naturalHeight;
    left=Math.max(0,Math.min(width-bw,bx+x-ox));top=Math.max(0,Math.min(height-bh,by+y-oy));
    right=left+bw;bottom=top+bh;
   }else{
    if(drag.kind.includes('w'))left=x;
    if(drag.kind.includes('e'))right=x;
    if(drag.kind.includes('n'))top=y;
    if(drag.kind.includes('s'))bottom=y;
   }
  }
  return [Math.min(left,right),Math.min(top,bottom),Math.abs(right-left),Math.abs(bottom-top)];
 }
 function clearTablePreview(){
  setDraft(current=>current.filter(point=>!point.sourceRow));
  setSavedTextRows([]);
  setNoteRows([]);setNotes([]);setLabelReview([]);setLabelStatus('');
  setWaiting(false);
 }
 async function mapTableRegion(rect:Region){
  cancelTable();
  const request=regionRequest.current;
  setSelection(null);setError('');setWaiting(true);setLabelStatus('');
  if(rect[2]<8||rect[3]<8){setMapping(false);clearTablePreview();return}
  const cells=highlighted(rect);
  const grouped=new Map<number,number[]>();
  for(const cell of cells)grouped.set(cell.row,[...(grouped.get(cell.row)??[]),cell.column]);
  const picks:Pick[]=[...grouped].map(([row,columns])=>({row,columns}));
  if(cells.length){
   const bounds=[
    Math.floor(Math.min(...cells.map(cell=>cell.box[0])))-2,
    Math.floor(Math.min(...cells.map(cell=>cell.box[1])))-2,
    Math.ceil(Math.max(...cells.map(cell=>cell.box[0]+cell.box[2])))+2,
    Math.ceil(Math.max(...cells.map(cell=>cell.box[1]+cell.box[3])))+2
   ];
   const [x,y,w,h]=rect;
   const snap=(edge:number,nearest:number)=>Math.abs(edge-nearest)<=14?nearest:edge;
   const left=Math.max(0,snap(x,bounds[0])),top=Math.max(0,snap(y,bounds[1]));
   const right=Math.min(image.current!.naturalWidth,snap(x+w,bounds[2]));
   const bottom=Math.min(image.current!.naturalHeight,snap(y+h,bounds[3]));
   setTableRegion([left,top,right-left,bottom-top]);
  }
  setMapping(true);
  try{
   const result=await api('/api/file-chart-text-region',{artefact,fileId,page,region:rect,...(picks.length?{picks}:{})});
   if(regionRequest.current!==request)return;
   setSelection(result);
   if(result.suggestion||result.points?.length)queueTableRead(result.suggestion,result,request);
   else clearTablePreview();
  }catch(error){if(regionRequest.current===request){setError((error as Error).message);clearTablePreview()}}
  finally{if(regionRequest.current===request)setMapping(false)}
 }
 async function loadText(startRow=1){
  setError('');
  try{setSource(await api('/api/artefact-file-read',{artefact,fileId,section,startRow,limit:15}))}
  catch(error){setError((error as Error).message)}
 }
 async function queueTableRead(range:TableSelection['suggestion'],picked:TableSelection|null,request=regionRequest.current){
  setWaiting(true);setLabelStatus('');
  const controller=new AbortController();
  pendingTable.current=controller;
  const input={artefact,fileId,page,...range};
  try{
   const rows=picked?.points??(await api('/api/file-chart-text',input,controller.signal)).rows;
   if(regionRequest.current!==request)return;
   setDraft(current=>[...rows.map((point:Point)=>{
    const saved=edits.current.get(pointKey(point));
    const label=renamed.current.get(point.sourceRow!);
    return {...point,...saved,...(label?{series:label}:{})};
   }),...current.filter(point=>!point.sourceRow)]);
   setSavedTextRows([]);
   setLabelReview([]);
   setNoteRows(picked?.noteRows??[]);
   setNotes(picked?.footnotes??[]);
   setWaiting(false);
   if(!range){pendingTable.current=null;return}
   const key=JSON.stringify([page,range.header,range.start,range.end,range.seriesRows??null]);
   function apply(answers:LabelSuggestion[]){
    const labels=new Map(answers.map(answer=>[answer.row,answer]));
    setLabelReview(answers.filter(answer=>answer.status==='review').map(answer=>answer.row));
    setDraft(current=>current.map(point=>{
     const answer=point.sourceRow?labels.get(point.sourceRow):null;
     return answer&&!renamed.current.has(answer.row)?{...point,series:answer.label}:point;
    }));
   }
   const cached=suggested.current.get(key);
   if(cached){apply(cached);pendingTable.current=null;return}
   settle.current=setTimeout(async()=>{
    settle.current=null;
    if(regionRequest.current!==request)return;
    setLabelStatus('Suggesting series names…');
    try{
     const {suggestions:answers}=await api('/api/file-chart-labels',input,controller.signal);
     if(regionRequest.current!==request)return;
     suggested.current.set(key,answers);
     apply(answers);setLabelStatus('');
    }catch{if(regionRequest.current===request)setLabelStatus('Naming suggestions are unavailable. You can edit the source labels.')}
    finally{if(pendingTable.current===controller)pendingTable.current=null}
   },2000);
  }catch(error){
   if(regionRequest.current===request){setError((error as Error).message);clearTablePreview()}
   if(pendingTable.current===controller)pendingTable.current=null;
  }
 }
 async function readVision(){
  if(!region||region[2]<8||region[3]<8||busy)return;
  setBusy(true);setError('');setProposed([]);
  try{const response=await api('/api/file-chart-vision',{artefact,fileId,page,region});setProposed(response.rows)}
  catch(error){setError((error as Error).message)}
  finally{setBusy(false)}
 }
 async function save(){
  if(busy||existingEmpty||!validNames||!saveableSections.length)return;
  setBusy(true);setError('');
  const validRegion=(value:Region|null)=>value&&value[2]>=8&&value[3]>=8?value:null;
  const datasets=saveableSections.map(section=>({name:section.name,
   rows:section.rows.map(({draftKey,...point})=>point),expectedVersion:section.id===0?existing?.version??0:0}));
  try{
   const saved=await api('/api/file-chart-save',{artefact,fileId,page,region:validRegion(region),
    textRegion:validRegion(tableRegion),datasets,noteRows,periodUnit:periodUnit||null,
    partitioned:sections.length>1||!!existing?.partitioned});
   onSaved(saved);onClose();
  }catch(error){setError((error as Error).message)}
  finally{setBusy(false)}
 }
 function edit(index:number,change:Partial<Point>){
  const original=draft[index];
  if(!original)return;
  const updated={...original,...change,method:'manual' as const};
  if(original.sourceRow)edits.current.set(pointKey(original),updated);
  setDraft(current=>current.map((point,i)=>i===index?updated:point));
 }
 const series=new Map<string,{point:Point;index:number}[]>();
 draft.forEach((point,index)=>{
  const key=rowKey(point);
  series.set(key,[...(series.get(key)??[]),{point,index}]);
 });
 const entriesBySection=sections.map(section=>({
  ...section,rows:[...series].filter(([key])=>owner(key)===section.id)
 }));
 const headings=new Map<string,string[]>();
 for(const [key,[{point}]] of series){
  const heading=point.sourceHeading;
  if(heading)headings.set(heading,[...(headings.get(heading)??[]),key]);
 }
 const emptySplit=entriesBySection.find(section=>section.id!==0&&!section.rows.length);
 const quickGroups=sections.length>1?[...headings].filter(([,keys])=>keys.every(key=>owner(key)===0&&!movedRows.includes(key))):[];
 function createSplit(name=''){
  const id=nextSection.current++;
  setSections(current=>[...current,{id,name}]);
  return id;
 }
 function moveRows(keys:string[],target:number){
  setOwners(current=>({...current,...Object.fromEntries(keys.map(key=>[key,target]))}));
  setMovedRows(current=>[...new Set([...current,...keys])]);
 }
 function moveGroup(heading:string,keys:string[]){
  const slug=heading.toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,60);
  const name=/^[a-z]/.test(slug)&&!sections.some(section=>section.name===slug)?slug:'';
  const target=emptySplit?.id??createSplit(name);
  if(emptySplit&&!emptySplit.name&&name)
   setSections(current=>current.map(section=>section.id===target?{...section,name}:section));
  moveRows(keys,target);
 }
 function deleteSplit(id:number){
  const keys=entriesBySection.find(section=>section.id===id)?.rows.map(([key])=>key)??[];
  moveRows(keys,0);
  setSections(current=>current.filter(section=>section.id!==id));
 }
 function endRowDrag(){
  movingRow.current=null;setDropTarget(null);
 }
 const periods=[...new Set(draft.map(point=>point.category))];
 const [newPeriod,setNewPeriod]=useState('');
 const [columnWidths,setColumnWidths]=useState<Record<string,number>>({});
 const tableViewport=useRef<HTMLDivElement>(null);
 const [tableViewportWidth,setTableViewportWidth]=useState(0);
 useEffect(()=>{
  if(!tableViewport.current)return;
  const observer=new ResizeObserver(([entry])=>setTableViewportWidth(entry.contentRect.width));
  observer.observe(tableViewport.current);
  return ()=>observer.disconnect();
 },[]);

 const columnDrag=useRef<{key:string;x:number;width:number}|null>(null);
 const widthOf=(kind:ColumnKind,key:string=kind)=>columnWidths[key]??columnDefaults[kind];
 function resizeColumn(kind:ColumnKind,key:string,width:number){
  const next=Math.max(columnMinimums[kind],Math.min(columnMaximum,Math.round(width)));
  setColumnWidths(current=>current[key]===next?current:{...current,[key]:next});
 }
 function columnHandle(kind:ColumnKind,label:string,key:string=kind){
  const width=widthOf(kind,key);
  return <span className="chart-column-resize" role="separator" aria-orientation="vertical"
   aria-label={'Resize '+label+' column'} aria-valuemin={columnMinimums[kind]} aria-valuemax={columnMaximum}
   aria-valuenow={width} tabIndex={0} title={'Resize '+label+' column'}
   onPointerDown={event=>{
    if(event.button!==0)return;
    columnDrag.current={key,x:event.clientX,width};
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
   }}
   onPointerMove={event=>{
    const drag=columnDrag.current;
    if(drag?.key===key)resizeColumn(kind,key,drag.width+event.clientX-drag.x);
   }}
   onLostPointerCapture={()=>{if(columnDrag.current?.key===key)columnDrag.current=null}}
   onKeyDown={event=>{
    if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
    event.preventDefault();
    resizeColumn(kind,key,width+(event.key==='ArrowLeft'?-1:1)*(event.shiftKey?24:8));
   }}/>;
 }
 const pinSeries=tableViewportWidth>widthOf('series')+
  Math.max(120,...periods.map(period=>widthOf('value','period:'+period)))+16;
 const gridWidth=widthOf('series')+widthOf('unit')+
  periods.reduce((total,period)=>total+widthOf('value','period:'+period),0);

 function blankPoint(series:string,category:string):Point{
  return {series,category,value:null,method:'manual',quality:'unresolved'};
 }
 function addSeries(){
  const name='New series';
  if(draft.some(point=>point.series===name))return;
  const draftKey='manual:'+nextManualRow.current++;
  setDraft(current=>[...current,...(periods.length?periods:['Period 1']).map(period=>({...blankPoint(name,period),draftKey}))]);
 }
 function addPeriod(){
  const label=newPeriod.trim();
  if(!label||draft.some(point=>point.category===label))return;
  const additions=[...series.values()].map(([{point}])=>({...blankPoint(point.series,label),
   draftKey:point.draftKey,measurement:point.measurement,sourceMeasurement:point.sourceMeasurement,
   ...(point.sourceRow?{sourceRow:point.sourceRow,sourceLabel:point.sourceLabel,sourceHeading:point.sourceHeading}:{})}));
  setDraft(current=>[...current,...additions]);
  setNewPeriod('');
 }
 function renameSeries(entries:{point:Point;index:number}[],label:string){
  if(!label.trim())return;
  const ids=new Set(entries.map(entry=>entry.index));
  if(entries[0].point.sourceRow)renamed.current.set(entries[0].point.sourceRow,label);
  setDraft(current=>current.map((point,index)=>ids.has(index)?{...point,series:label,draftKey:rowKey(point)}:point));
 }
 function editMeasurement(entries:{point:Point;index:number}[],option:string,scale:number){
  const [unit,currency]=option.split(':');
  const byIndex=new Map(entries.map(entry=>[entry.index,entry.point]));
  setDraft(current=>current.map((point,index)=>{
   if(!byIndex.has(index))return point;
   const sourceMeasurement=point.sourceMeasurement??(point.sourceValue!==undefined?point.measurement:undefined);
   const measurement=unit||scale!==1?{unit:unit||'number',currency:currency||null,scale,
    sourceUnit:sourceMeasurement?.sourceUnit??''}:undefined;
   const updated={...point,sourceMeasurement,measurement,value:shift(shownValue(point),Math.log10(scale))};
   if(point.sourceRow)edits.current.set(pointKey(point),updated);
   return updated;
  }));
 }
 function renamePeriod(period:string,label:string){
  if(!label.trim()||period===label||draft.some(point=>point.category===label))return;
  setExcludedPeriods(current=>current.map(value=>value===period?label:value));
  if(columnWidths['period:'+period]!==undefined)resizeColumn('value','period:'+label,columnWidths['period:'+period]);
  setDraft(current=>current.map(point=>{
   if(point.category!==period)return point;
   const updated={...point,category:label,sourcePeriod:point.sourcePeriod??period};
   if(point.sourceRow)edits.current.set(pointKey(point),updated);
   return updated;
  }));
 }
 return <section className="chart-review" data-pane={mobilePane} aria-label="Inspect PDF chart">
  <header className="artefact-files-header"><div className="chart-review-title">
   <button type="button" disabled={busy} onClick={onClose}>← Datasets</button>
   <div><h2>{existing?existing.name.replaceAll('_',' '):reextract?'Re-extract '+reextract.name:'New dataset'}</h2><div className="chart-review-filename"><SourceFileLink name={fileName} url={fileUrl}/></div></div>
  </div>{existing&&!adjusting&&<button disabled={busy} onClick={()=>{setAdjusting(true);setFocusedPoint(null)}}>Adjust extraction</button>}{reviewStatus}{reextract&&<p>Choose the table on the report page and save it under a new dataset name.</p>}</header>
  <nav className="review-pane-tabs" aria-label="Reviewer panes">{['document','data'].map(id=><button key={id} aria-pressed={mobilePane===id} onClick={()=>setMobilePane(id)}>{id==='document'?'Document':'Extracted data'}</button>)}</nav>
  <div ref={splitPane} className="chart-review-columns" style={{'--chart-document-split':split+'%'} as React.CSSProperties}>
   <section className="chart-review-source" aria-label="Report viewer">
    <div className="chart-viewer-toolbar">
     <div className="chart-review-pagebar">
      <form className="chart-viewer-controls chart-page-navigation" aria-label="Page navigation" onSubmit={event=>{
       event.preventDefault();
       const next=Number(pageInput??displayPage);
       setPageInput(null);navigate(next);
      }}>
       <button type="button" aria-label="Previous page" title="Previous page" disabled={section<=1} onClick={()=>navigate(pageNumbers[section-2])}><ChevronLeft size={16}/></button>
       <input aria-label="PDF page" title="Type a page number and press Enter" type="text" inputMode="numeric" pattern="[0-9]+" maxLength={String(pageNumbers.at(-1)??1).length}
        value={pageInput??displayPage} onFocus={event=>event.target.select()} onBlur={()=>setPageInput(null)}
        onChange={event=>setPageInput(event.target.value.replace(/[^0-9]/g,''))}/>
       <span aria-hidden="true">/</span><span aria-label={pageNumbers.length+' pages'}>{pageNumbers.length}</span>
       <button type="button" aria-label="Next page" title="Next page" disabled={section>=pageNumbers.length} onClick={()=>navigate(pageNumbers[section])}><ChevronRight size={16}/></button>
      </form>
      <DocumentViewControls zoom={zoom} pan={pan} changeZoom={changeZoom} fitDocument={fitDocument}
       togglePan={()=>{if(adjusting)setPan(current=>!current)}} panOffTitle="Switch to region selection" fixedPan={!adjusting}/>
      {existing&&<button disabled={!canSelect||!imageReady} onClick={fitSelection}>Fit to selection</button>}
      <button type="button" disabled={!png} aria-label={source?'Hide page text':'Inspect page text'} title={source?'Hide page text':'Inspect page text'}
       onClick={()=>source?setSource(null):void loadText()}><FileText size={15}/></button>
     </div>
     <form className="chart-viewer-search" onSubmit={event=>{event.preventDefault();void find(searchText.trim())}}>
      <input type="text" aria-label="Search report" placeholder="Search report" value={searchText} maxLength={200} onChange={event=>setSearchText(event.target.value)}/>
      <button type="submit" aria-label="Find in report" disabled={!searchText.trim()||searchBusy}><Search size={15}/></button>
      {searchResult&&<><button type="button" aria-label="Previous search result" disabled={searchBusy||searchResult.offset===0} onClick={()=>void find(searchResult.query,searchResult.offset-1)}><ChevronLeft size={16}/></button>
       <button type="button" aria-label="Next search result" disabled={searchBusy||searchResult.offset+1>=searchResult.total} onClick={()=>void find(searchResult.query,searchResult.offset+1)}><ChevronRight size={16}/></button>
       <button type="button" aria-label="Clear report search" onClick={clearSearch}><X size={15}/></button></>}
     </form>
     {(searchBusy||searchResult)&&<div className="chart-viewer-match" role="status">{searchBusy?'Searching…':searchResult?.match?
      <><strong>{searchResult.offset+1} of {searchResult.total} · Page {pageNumbers[searchResult.match.section-1]}</strong> {searchResult.match.excerpt}</>:'No matches'}</div>}
     {!canSelect&&<button type="button" onClick={()=>setViewPage(null)}>Return to dataset page {page}</button>}
    </div>
    <div ref={documentPane} className="chart-document-viewport" aria-label="PDF document" role="region" tabIndex={0}>
    {source&&<><pre>{source.rows.map((row:any)=>row.row+'  '+row.text).join('\n')}</pre>
     {source.nextRow&&<button type="button" onClick={()=>void loadText(source.nextRow)}>Next text rows</button>}</>}
    {png&&<div className={'chart-review-page'+(pan?' chart-document-pan':'')} style={{width:zoom+'%'}} onPointerDown={event=>{
     if(event.button!==0)return;
     if(event.pointerType==='touch'){
      event.currentTarget.setPointerCapture(event.pointerId);
      trackTouch(event);
      if(touchPinch.current)return;
      touchSelection.current=visibleRegion;
     }
     if(pan&&documentPane.current){
      const pane=documentPane.current;
      panDrag.current={x:event.clientX,y:event.clientY,left:pane.scrollLeft,top:pane.scrollTop};
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
     }
     if(!adjusting||!canSelect||busy||(method==='vision'&&(proposed.length||lockedRegion)))return;
     if(method==='text'&&event.pointerType!=='touch'){cancelTable();setWaiting(true);setMapping(false);setLabelStatus('')}
     const control=(event.target as HTMLElement).closest<HTMLElement>('[data-adjust]');
     const kind=control?.dataset.adjust??'draw';
     const origin:[number,number]=[...position(event)];
     anchor.current={origin,kind,base:kind==='draw'?null:visibleRegion};
     event.currentTarget.setPointerCapture(event.pointerId);
     if(kind==='draw')(method==='text'?setTableRegion:setRegion)([...origin,0,0]);
    }} onPointerMove={event=>{
     if(event.pointerType==='touch'&&touches.current.has(event.pointerId)){
      trackTouch(event);
      const gesture=touchPinch.current,pair=[...touches.current.values()];
      if(gesture){
       if(pair.length===2){
        applyZoom(gesture.zoom*pinchDistance(pair)/gesture.distance,{point:gesture.point,target:pinchCenter(pair)});
       }
       return;
      }
     }
     const drag=panDrag.current,pane=documentPane.current;
     if(drag&&pane){pane.scrollLeft=drag.left+drag.x-event.clientX;pane.scrollTop=drag.top+drag.y-event.clientY;return}
     if(!anchor.current)return;
     (method==='text'?setTableRegion:setRegion)(selectionRect(event,anchor.current));
    }} onPointerUp={event=>{
     if(event.pointerType==='touch'&&endTouch(event))return;
     if(panDrag.current){panDrag.current=null;return}
     if(!anchor.current)return;
     const rect=selectionRect(event,anchor.current);
     anchor.current=null;
     (method==='text'?setTableRegion:setRegion)(rect);
     if(method==='text')void mapTableRegion(rect);
    }} onPointerCancel={event=>{
     if(event.pointerType==='touch'){
      if(endTouch(event))return;
      if(anchor.current)(method==='text'?setTableRegion:setRegion)(touchSelection.current);
     }
     panDrag.current=null;if(anchor.current){anchor.current=null;if(event.pointerType!=='touch')setWaiting(false)}
    }}>
     <img ref={image} src={'data:image/png;base64,'+png} alt={'PDF page '+displayPage} draggable={false} onLoad={()=>setImageReady(true)}/>
     {imageReady&&activeMatch&&layout.find(row=>row.row===activeMatch.row)?.cells.map((cell,index)=><span className="chart-search-highlight" key={cell.column} ref={index===0?searchMark:undefined} style={pixels(cell.box)} aria-hidden="true"/>)}
     {selectedCells.map(cell=><span className={'chart-cell-highlight'+(focusCells.includes(cell)?' focused-source-cell':'')} data-selected-cell={cell.row+':'+cell.column} key={cell.row+':'+cell.column}
       aria-hidden="true" style={pixels(cell.box)}/>)}
     {canSelect&&visibleRegion&&image.current?.naturalWidth&&<div className="chart-region-overlay" style={pixels(visibleRegion)}>
      {!pan&&visibleRegion[2]>=8&&visibleRegion[3]>=8&&(method==='text'||(!lockedRegion&&!proposed.length))&&
       ['nw','ne','sw','se','w','s','e','move'].map(handle=><button type="button" key={handle} tabIndex={-1}
        className={'chart-selection-handle handle-'+handle} data-adjust={handle}
        aria-label={handle==='move'?'Move selection':handle==='w'?'Resize left edge':handle==='s'?'Resize bottom edge':handle==='e'?'Resize right edge':'Resize selection '+handle}/>)}
     </div>}
    </div>}
    {adjusting&&canSelect&&png&&<details className="chart-review-coordinates"><summary>Enter region coordinates</summary><fieldset aria-label="Chart region in pixels" disabled={busy||(method==='vision'&&(lockedRegion||!!proposed.length))}>
     {['Left','Top','Width','Height'].map((label,index)=><label key={label}>{label} <input type="number" min="0" max="1600"
      value={visibleRegion?.[index]??''} onChange={event=>{const next:Region=[...(visibleRegion??[0,0,0,0])];next[index]=Number(event.target.value);(method==='text'?setTableRegion:setRegion)(next)}}/></label>)}
     {method==='text'&&<button type="button" disabled={!tableRegion||mapping} onClick={()=>tableRegion&&void mapTableRegion(tableRegion)}>Apply selection</button>}
    </fieldset></details>}
    </div>
   </section>
   <div className="chart-pane-divider" role="separator" aria-label="Resize report and dataset panes" aria-orientation="vertical"
    tabIndex={0} aria-valuemin={25} aria-valuemax={75} aria-valuenow={split}
    onPointerDown={event=>{if(event.button===0){event.currentTarget.setPointerCapture(event.pointerId);dragSplit(event)}}}
    onPointerMove={event=>{if(event.currentTarget.hasPointerCapture(event.pointerId))dragSplit(event)}}
    onKeyDown={event=>{
     if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();resizeSplit(split+(event.key==='ArrowLeft'?-5:5))}
    }}/>
   <section className="chart-review-data">
    {!adjusting?<><h3>Extracted data</h3>{error?<p role="alert">{error}</p>:busy?<p role="status">Loading saved values…</p>:!draft.length?<p>No saved values.</p>:<div className="saved-grid-scroll"><table className="dataset-table"><thead><tr><th>Series</th><th>Unit</th>{periods.map(period=><th key={period}>{period}</th>)}</tr></thead><tbody>{group(draft).map(([label,entries])=><tr key={label}><th>{label}</th><td>{unitBadge(entries[0].point.measurement)} {scaleOptions.find(([n])=>n!==1&&n===entries[0].point.measurement?.scale)?.[1]}</td>{periods.map(period=>{const point=entries.find(e=>e.point.category===period)?.point;return <td key={period}>{point?<button aria-pressed={focusedPoint===point} onClick={()=>{setViewPage(null);setFocusedPoint(point);setMobilePane('document')}}>{shownValue(point)??'—'}</button>:'—'}</td>})}</tr>)}</tbody></table></div>}{focusedPoint&&<small>{focusedPoint.series} · {focusedPoint.category} · {matched.length===1?'Source cell':focusRow.length?'Source row':'Source region'} on page {page}</small>}<Footnotes notes={notes}/></>:<>
    <div className="chart-review-method" aria-label="Extraction method">
     <button type="button" aria-pressed={method==='text'} onClick={()=>setMethod('text')}>Text table</button>
     <button type="button" aria-pressed={method==='vision'} onClick={()=>{cancelTable();setWaiting(false);setMapping(false);setLabelStatus('');if(!region&&tableRegion)setRegion(tableRegion);setMethod('vision')}}>Vision</button>
    </div>
    {error&&<p role="alert">{error}</p>}
    {method==='text'?<div className="chart-label-status" role="status">
     {mapping?'Finding table cells…':waiting?'Reading table cells…':labelStatus||
      (selection&&!selection.suggestion&&!selection.points?.length?'Adjust the box to include matching table columns.':!draft.length?'Select table cells on the PDF.':'')}
    </div>:<button type="button" disabled={busy||!region||region[2]<8||region[3]<8} onClick={()=>void readVision()}>{busy?'Reading region…':'Read selected region with vision'}</button>}
    {!!proposed.length&&<div><h3>Vision proposal</h3>
     {group(proposed).map(([label,entries])=><details key={label} open>
      <summary>{label} · {entries.length} estimates</summary>
      <ul>{entries.map(({point})=><li key={point.category}>{point.category} · {point.value??'Unresolved'}</li>)}</ul>
     </details>)}
     <button type="button" onClick={()=>{setDraft(current=>[...current,...proposed.filter(point=>!current.some(row=>row.series===point.series&&row.category===point.category))]);setProposed([]);setLockedRegion(true)}}>Add proposals without replacing edits</button>
     <button type="button" onClick={()=>setProposed([])}>Dismiss proposal</button></div>}
    {staged&&!openDraft&&<button type="button" disabled={busy||!!draft.length||!!proposed.length}
     onClick={()=>openStaged(staged)}>Open Pi draft from page {staged.page}</button>}
    {!!draft.length&&<div className="chart-table-controls"><label className="chart-period-unit">Period unit
     <select aria-label="Period unit" value={periodUnit} disabled={busy||waiting||mapping}
      onChange={event=>setPeriodUnit(event.target.value as PeriodUnit)}>
      {periodUnits.map(([value,label])=><option key={value} value={value}>{label}</option>)}
     </select>
    </label>
     <button type="button" disabled={busy||waiting||mapping||!!emptySplit||sections.length>=20} onClick={()=>createSplit()}>Split dataset</button>
    </div>}
    {!!quickGroups.length&&<div className="chart-split-controls">
     <small>Split by source group</small>
     <div className="chart-group-picker" aria-label="Move row groups">
      {quickGroups.map(([heading,keys])=><button key={heading} type="button" disabled={busy||waiting||mapping||(!emptySplit&&sections.length>=20)}
       onClick={()=>moveGroup(heading,keys)}>{heading} <small>{keys.length}</small></button>)}
     </div>
    </div>}
    <div ref={tableViewport} className={'chart-table-preview'+(pinSeries?' chart-pin-series':'')}
     style={{scrollPaddingInlineStart:pinSeries?widthOf('series')+8:0}} aria-busy={mapping||waiting}>
     {!!draft.length&&<table className="chart-edit-grid" aria-label="Editable dataset table" style={{width:gridWidth}}>
      <colgroup><col style={{width:widthOf('series')}}/><col style={{width:widthOf('unit')}}/>
       {periods.map(period=><col key={period} style={{width:widthOf('value','period:'+period)}}/>) }</colgroup>
      <thead><tr>
      <th scope="col" className="chart-grid-label">Series name{columnHandle('series','series name')}</th><th scope="col">Unit / scale{columnHandle('unit','unit and scale')}</th>
      {periods.map((period,index)=><th key={period} scope="col"
       className={excludedPeriods.includes(period)?'chart-period-excluded':undefined}><div className="chart-grid-period">
       <button className="chart-grid-exclude" type="button" aria-label={'Exclude period '+period} aria-pressed={excludedPeriods.includes(period)}
        title={(excludedPeriods.includes(period)?'Include ':'Exclude ')+period}
        disabled={busy||waiting||mapping} onClick={()=>setExcludedPeriods(current=>toggleExclusion(current,period))}><X size={12}/></button>
       <input aria-label={'Period '+(index+1)} defaultValue={period} disabled={busy||waiting||mapping}
        onBlur={event=>renamePeriod(period,event.target.value.trim())}/>
      </div>{columnHandle('value',period,'period:'+period)}</th>)}
     </tr></thead>
     {entriesBySection.map((section,sectionIndex)=>{
      const label=section.name||'Dataset '+(sectionIndex+1);
      const issue=section.name||touchedNames.includes(section.id)?nameIssues.get(section.id):'';
      const issueId=nameFieldId+'-'+section.id;
      const prefix=sections.length>1||existing?.partitioned?sharedSeriesPrefix(section.rows.map(([,entries])=>entries[0].point.series)):'';
      return <tbody key={section.id} aria-label={label} data-drop-target={dropTarget===section.id||undefined}
       onDragOver={event=>{
        if(!movingRow.current||owner(movingRow.current)===section.id)return;
        event.preventDefault();event.dataTransfer.dropEffect='move';
        setDropTarget(section.id);
       }} onDragLeave={event=>{
        if(!(event.relatedTarget instanceof Node&&event.currentTarget.contains(event.relatedTarget)))setDropTarget(current=>current===section.id?null:current);
       }} onDrop={event=>{
        if(!movingRow.current)return;
        event.preventDefault();
        if(owner(movingRow.current)!==section.id)moveRows([movingRow.current],section.id);
        endRowDrag();
       }}>
      <tr className="chart-dataset-section"><th scope="rowgroup" className="chart-grid-label">
       <div className="chart-section-name"><label>Dataset name <input aria-label={sectionIndex===0?'Dataset name':'Dataset name '+(sectionIndex+1)}
        value={section.name} readOnly={!!existing&&section.id===0} disabled={busy||waiting||mapping}
        aria-invalid={!!issue} aria-describedby={issue?issueId:undefined}
        onBlur={()=>setTouchedNames(current=>current.includes(section.id)?current:[...current,section.id])}
        placeholder="e.g. turnover" onChange={event=>{
         const name=normalizeDatasetName(event.target.value);
         setSections(current=>current.map(item=>item.id===section.id?{...item,name}:item));
        }}/></label>
        {!!section.id&&<button type="button" className="chart-delete-split" aria-label={'Delete split '+label}
         title="Delete split and return its rows to the first dataset" disabled={busy||waiting||mapping}
         onClick={()=>deleteSplit(section.id)}><Trash2 size={14}/></button>}
       </div>
       {issue&&<small className="dataset-name-error" id={issueId}>{issue}</small>}
      </th><td colSpan={periods.length+1}>{section.rows.length?section.rows.length+' series':'Drop rows here'}</td></tr>
      {section.rows.map(([key,entries])=>{
       const index=[...series.keys()].indexOf(key);
       const first=entries[0].point;
       return <tr key={key} className={excludedRows.includes(key)?'chart-row-excluded':undefined}>
        <th scope="row" className="chart-grid-label">
         <div className="chart-grid-name">
         {sections.length>1&&<button type="button" className="chart-row-handle" draggable={!(busy||waiting||mapping)}
          aria-label={'Move '+first.series} title="Drag to another dataset, or use the up and down arrow keys"
          disabled={busy||waiting||mapping}
          onDragStart={event=>{
           movingRow.current=key;
           event.dataTransfer.effectAllowed='move';
           event.dataTransfer.setData('text/plain',first.series);
          }} onDragEnd={endRowDrag}
          onKeyDown={event=>{
           if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return;
           const target=sections[sectionIndex+(event.key==='ArrowUp'?-1:1)];
           if(!target)return;
           event.preventDefault();moveRows([key],target.id);
          }}><GripVertical size={13}/></button>}
         <button className="chart-grid-exclude" type="button" aria-label={'Exclude series '+(index+1)}
          aria-pressed={excludedRows.includes(key)} title={(excludedRows.includes(key)?'Include ':'Exclude ')+first.series}
          disabled={busy||waiting||mapping} onClick={()=>setExcludedRows(current=>toggleExclusion(current,key))}><X size={12}/></button>
         <input aria-label={'Series name '+(index+1)} value={first.series.slice(prefix.length)} disabled={busy||waiting||mapping}
          title={[first.series,[first.sourceHeading,first.sourceLabel].filter(Boolean).join(' — ')].filter(Boolean).join('\n')}
          onChange={event=>{const value=first.series.slice(0,prefix.length)+event.target.value;const ids=new Set(entries.map(entry=>entry.index));
           if(first.sourceRow)renamed.current.set(first.sourceRow,value);
           setDraft(current=>current.map((point,i)=>ids.has(i)?{...point,series:value,draftKey:rowKey(point)}:point));
          }} onBlur={event=>renameSeries(entries,(first.series.slice(0,prefix.length)+event.target.value).trim())}/>
         <span className="chart-grid-references">
          {notes.filter(note=>note.references.some(reference=>reference.seriesRows.includes(first.sourceRow??-1)))
           .map(note=><sup title={note.text??'Definition outside selection'} key={note.marker}>[{note.marker}]</sup>)}
          {first.sourceRow&&<span className="chart-grid-review-slot"
           title={labelReview.includes(first.sourceRow)?'Check suggested series label':undefined}
           aria-label={labelReview.includes(first.sourceRow)?'Check suggested series label':undefined}>
           {labelReview.includes(first.sourceRow)&&<CircleHelp size={13}/>}
          </span>}
         </span></div>
        </th>
        <td className="chart-grid-unit"><div>
         <span className={'chart-unit-badge'+(first.measurement?'':' chart-grid-default')} title={unitOptions.find(([value])=>value===unitOption(first.measurement))?.[1]}>
          <span aria-hidden="true">{unitBadge(first.measurement)}</span>
          <select aria-label={'Unit '+(index+1)} value={unitOption(first.measurement)} disabled={busy||waiting||mapping}
           onChange={event=>editMeasurement(entries,event.target.value,first.measurement?.scale??1)}>
           {unitOptions.map(([value,label])=><option value={value} key={value}>{label}</option>)}
          </select>
         </span>
         <span className={'chart-unit-badge'+((first.measurement?.scale??1)===1?' chart-grid-default chart-scale-default':'')}>
          <span aria-hidden="true">{scaleOptions.find(([value])=>value===(first.measurement?.scale??1))?.[1]}</span>
          <select aria-label={'Scale '+(index+1)} value={first.measurement?.scale??1} disabled={busy||waiting||mapping}
           onChange={event=>editMeasurement(entries,unitOption(first.measurement),Number(event.target.value))}>
           {scaleOptions.map(([value,label])=><option value={value} key={value}>{label}</option>)}
          </select>
         </span>
        </div></td>
        {periods.map(period=>{
         const cell=entries.find(entry=>entry.point.category===period);
         const className=excludedPeriods.includes(period)?'chart-period-excluded':undefined;
         if(!cell)return <td key={period} className={className}><span>—</span></td>;
         return <td key={period} className={className}><div className="chart-value-cell">
          <input aria-label={'Value '+(cell.index+1)} type="number" step="any" value={shownValue(cell.point)??''} disabled={busy||waiting||mapping}
           title={cell.point.sourceValue!==undefined?`Reported: ${cell.point.sourceValue} ${(cell.point.sourceMeasurement??cell.point.measurement)?.sourceUnit??''}`:undefined}
           onChange={event=>edit(cell.index,{value:event.target.value===''?null:shift(event.target.valueAsNumber,Math.log10(cell.point.measurement?.scale??1)),
            quality:event.target.value===''?'unresolved':cell.point.quality==='unresolved'?'estimated':cell.point.quality})}/>
          <span className={'chart-accuracy-control chart-accuracy-'+cell.point.quality} title={cell.point.quality}>
           <span aria-hidden="true">{accuracyGlyph[cell.point.quality]}</span>
           <select aria-label={'Accuracy '+(cell.index+1)} disabled={busy||waiting||mapping||cell.point.value===null} value={cell.point.quality}
            onChange={event=>edit(cell.index,{quality:event.target.value as Point['quality']})}>
            <option value="unresolved" disabled>Unresolved</option><option value="estimated">Estimated</option><option value="exact">Exact</option>
           </select>
          </span>
         </div></td>;
        })}
       </tr>;
      })}
     </tbody>})}</table>}
     <div className="artefact-file-actions chart-table-edit-actions">
      <button type="button" disabled={busy||waiting||mapping||draft.some(point=>point.series==='New series')} onClick={addSeries}>Add series</button>
      {!!draft.length&&<><input aria-label="New period" placeholder="New period" value={newPeriod} onChange={event=>setNewPeriod(event.target.value)}/>
       <button type="button" disabled={busy||waiting||mapping||!newPeriod.trim()||draft.some(point=>point.category===newPeriod.trim())} onClick={addPeriod}>Add period</button></>}
      {!!(excludedRows.length+excludedPeriods.length)&&<button type="button"
       onClick={()=>{setExcludedRows([]);setExcludedPeriods([])}}>Restore excluded</button>}

     </div>
    </div>
    <Footnotes notes={selection?.footnotes?.length?selection.footnotes:notes}/></>}
    </section>
  </div>
  {adjusting&&<footer className="chart-review-save">
    {!busy&&existingEmpty&&<small>Keep at least one included row in the existing dataset before saving.</small>}
    {!validNames&&(saveableSections.length>1||saveableSections.some(section=>section.name))&&<small>Check the dataset names before saving.</small>}
    <button type="button" disabled={busy||waiting||mapping||existingEmpty||!validNames||!saveableSections.length||includedDraft.some(point=>!point.series.trim())}
     onClick={()=>void save()}>{saveableSections.length>1?'Save '+saveableSections.length+' datasets':existing?'Save changes':'Save reviewed snapshot'}</button>
  </footer>}
 </section>;
}

export function DocumentViewControls({zoom,pan,changeZoom,fitDocument,togglePan,panOffTitle,fixedPan=false}:{
 zoom:number;pan:boolean;changeZoom:(value:number)=>void;fitDocument:()=>void;togglePan:()=>void;panOffTitle:string;fixedPan?:boolean
}){return <div className="chart-viewer-controls" role="group" aria-label="Zoom and pan">
       <button type="button" aria-label="Zoom out" disabled={zoom<=50} onClick={()=>changeZoom(zoom-25)}><Minus size={15}/></button>
       <button type="button" title="Fit to pane width" aria-label="Fit to pane width" onClick={fitDocument}>{zoom}%</button>
       <button type="button" aria-label="Zoom in" disabled={zoom>=300} onClick={()=>changeZoom(zoom+25)}><Plus size={15}/></button>
       <button type="button" hidden={fixedPan} aria-label="Pan document" title={pan?panOffTitle:'Pan document'} aria-pressed={pan} onClick={togglePan}><Hand size={15}/></button>
      </div>}
