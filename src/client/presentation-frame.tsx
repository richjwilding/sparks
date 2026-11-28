// Untrusted PPTX-generated DOM lives only in this opaque-origin sandbox.
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {parseZip,buildPresentation,renderSlide,RECOMMENDED_ZIP_LIMITS} from '@aiden0z/pptx-renderer';
import type {PresentationData,FontFaceConfig,PptxFiles} from '@aiden0z/pptx-renderer';
import * as echarts from 'echarts/core';
import {ObjectInspector,SelectionOverlay} from './presentation-inspector';
import {SlideFormatToolbar} from './slide-format-toolbar';
import {FrameworkStyles} from './framework-styles';
import type {Patch,SlideEditor,RiskChange} from './presentation-inspector';
import {usePreviewDebounce} from './use-preview-debounce';
import {draftPresentation} from './presentation-draft';
import {SlideViewport} from './slide-viewport';

function ToolIcon({name}:{name:'undo'|'redo'|'select'|'pan'}){return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><g transform={name==='redo'?'translate(24 0) scale(-1 1)':undefined}><path d={name==='undo'||name==='redo'?'M9 4 4 9l5 5M4 9h9a6 6 0 0 1 0 12':name==='select'?'M4 3 11 21l3-7 7-3Z':'M8 13V6a2 2 0 0 1 4 0v6-8a2 2 0 0 1 4 0v8-5a2 2 0 0 1 4 0v8c0 4-3 7-7 7h-1c-2 0-4-1-5-3l-4-6a2 2 0 0 1 3-3l2 3'}/></g></svg>}
const send=(data:object)=>parent.postMessage({type:'sparks-presentation',...data},'*');
function NativeSlide({deck,index,fonts,scale=1,onReady}:{deck:PresentationData;index:number;fonts:FontFaceConfig[];scale?:number;onReady?:()=>void}){
 const root=useRef<HTMLDivElement>(null),charts=useRef(new Set<echarts.EChartsType>()),last=useRef(0);const [ready,setReady]=useState(0);
 useEffect(()=>{
  const target=root.current;if(!target)return;let alive=true;
  const handle=renderSlide(deck,deck.slides[index],{externalMedia:'block',pdfjs:false,fontFaces:fonts,chartInstances:charts.current,onNavigate:()=>{},onNodeError:()=>{if(alive)send({warning:'Some slide elements could not be displayed.'})}});
  // Pinned renderer emits one child per visible slide node, after master/layout nodes.
  // Bind by native model order, not by text content (which need not be unique).
  const nodes=deck.slides[index].nodes.filter(n=>!n.hidden),elements=Array.from(handle.element.children).slice(-nodes.length);
  if(elements.length===nodes.length)nodes.forEach((node,i)=>{(elements[i] as HTMLElement).dataset.nativeId=String(node.id)});
  handle.element.style.transformOrigin='top left';
  // Percentage sizing lets the parent viewport own zoom and pan without rerendering text.
  handle.element.style.transform='';target.replaceChildren(handle.element);
  // CSS zoom participates in layout/paint, unlike a permanently composited transform.
  // When the viewport settles it resizes this target, so glyphs/SVG repaint at final scale.
  const resize=()=>{handle.element.style.zoom=String(target.clientWidth/deck.width)};
  const observer=new ResizeObserver(resize);observer.observe(target);resize();
  handle.ready.then(()=>{if(alive){for(const chart of charts.current)chart.setOption({animation:false});setReady(n=>n+1);onReady?.()}}).catch(()=>{if(alive)send({error:'This slide could not be rendered.'})});
  return()=>{alive=false;observer.disconnect();handle.dispose();target.replaceChildren()};
 },[deck.slides[index],fonts]);
 useEffect(()=>{
  // Transform cheaply during gestures; redraw only chart canvases at bounded intervals/end.
  const redraw=()=>{last.current=performance.now();for(const chart of [...charts.current]){
   if(chart.isDisposed())continue;const dom=chart.getDom(),area=Math.max(1,dom.clientWidth*dom.clientHeight);
   const ratio=Math.max(.25,Math.min(4,Math.sqrt(8_000_000/area),(window.devicePixelRatio||1)*scale));
   if(Math.abs(Number(dom.dataset.renderRatio??window.devicePixelRatio)-ratio)<.15){dom.dataset.renderRatio=String(ratio);continue;}
   const option=chart.getOption();chart.dispose();charts.current.delete(chart);
   const next=echarts.init(dom,undefined,{devicePixelRatio:ratio});next.setOption(option);charts.current.add(next);dom.dataset.renderRatio=String(ratio);
  }};
  const timer=setTimeout(redraw,performance.now()-last.current>250?0:160);return()=>clearTimeout(timer);
 },[scale,deck.slides[index],ready]);
 return <div ref={root} className="native-slide" style={{width:'100%',height:'100%',overflow:'hidden',pointerEvents:'none'}}/>;
}
function Thumbnail({deck,index,fonts}:{deck:PresentationData;index:number;fonts:FontFaceConfig[]}){
 const root=useRef<HTMLDivElement>(null),[visible,setVisible]=useState(false);
 useEffect(()=>{const el=root.current;if(!el)return;const observer=new IntersectionObserver(entries=>setVisible(entries[0].isIntersecting),{root:el.closest('nav'),rootMargin:'150px'});observer.observe(el);return()=>observer.disconnect()},[]);
 return <div ref={root} style={{width:'100%',aspectRatio:`${deck.width}/${deck.height}`}}>{visible&&<NativeSlide deck={deck} index={index} fonts={fonts} scale={.15}/>}</div>;
}
function App(){
 const [data,setData]=useState<{deck:PresentationData;files:PptxFiles;fonts:FontFaceConfig[];key:string;revision?:string;capture:boolean;canEdit:boolean;inventory:{id:string;title:string}[]}|null>(null),[page,setPage]=useState(0),[scale,setScale]=useState(1),[error,setError]=useState('');
 const [editor,setEditor]=useState<SlideEditor|null>(null),[selectMode,setSelectMode]=useState(false),[textMode,setTextMode]=useState(false),[inspector,setInspector]=useState(true),[selected,setSelected]=useState<number|null>(null),[patches,setPatches]=useState<Patch[]>([]),[past,setPast]=useState<{objects:Patch[];palette:RiskChange[]}[]>([]),[future,setFuture]=useState<{objects:Patch[];palette:RiskChange[]}[]>([]),[pending,setPending]=useState(false),[externalBusy,setExternalBusy]=useState(false),[editorError,setEditorError]=useState(''),[notice,setNotice]=useState('');
 const [activeFramework,setActiveFramework]=useState('risk');
 const [paletteOpen,setPaletteOpen]=useState(false),[paletteChanges,setPaletteChanges]=useState<RiskChange[]>([]);const paletteGesture=useRef<{score:number;at:number}|null>(null);const paletteDraft=useRef<RiskChange[]>([]),prepared=useRef<SlideEditor|null>(null);paletteDraft.current=paletteChanges;
 const framework=editor?.frameworks?.find(f=>f.id===activeFramework)??editor?.frameworks?.[0];
 const definitions=framework?framework.values.map((v,i)=>({score:i+1,label:v.label,fill:v.fill,color:v.color,count:v.count})):editor?.riskPalette??[];
 const [inlineDirty,setInlineDirty]=useState(false);
 const [dragPreview,setDragPreview]=useState<Patch|null>(null);
 const [settledPalette,flushPalette]=usePreviewDebounce(paletteChanges);
 useEffect(()=>flushPalette(paletteDraft.current),[data?.files,flushPalette]);
 const previewPalette=paletteChanges.length?settledPalette:paletteChanges;
 const shown=useRef<PresentationData|null>(null),accepted=useRef<PresentationData|null>(null);
 const live=useMemo(()=>{if(!data)return {deck:null,error:''};try{return {deck:editor?draftPresentation(data.files,data.deck,editor,page,dragPreview?[...patches.filter(p=>p.id!==dragPreview.id),dragPreview]:patches,previewPalette,framework?.id):data.deck,error:''}}catch(e){return {deck:shown.current??data.deck,error:e instanceof Error?e.message:'Could not preview this edit.'}}},[data?.files,data?.deck,editor,page,patches,previewPalette,dragPreview,framework?.id]);
 shown.current=accepted.current??live.deck;
 const generation=useRef(0),loadedRevision=useRef<string|undefined>(undefined),lastKey=useRef(''),loadedFonts=useRef<FontFace[]>([]),dirty=useRef(false),editing=useRef(false),draft=useRef<Patch[]>([]),request=useRef<{body:string;id:string}|null>(null);
 draft.current=patches;dirty.current=patches.length>0||paletteChanges.length>0||inlineDirty;editing.current=selectMode||paletteOpen||!!editor;
 useEffect(()=>send({dirty:patches.length>0||paletteChanges.length>0||inlineDirty}),[patches,paletteChanges,inlineDirty]);
 useEffect(()=>{
  const receive=async(e:MessageEvent)=>{
   if(e.source!==parent)return;const m=e.data;
   if(m?.type==='sparks-presentation-inventory'){if(m.key===lastKey.current&&Array.isArray(m.inventory))setData(d=>d?{...d,inventory:m.inventory.slice(0,30)}:d);return}
   if(m?.type==='sparks-editor-context'){prepared.current=m.context;if(m.context.fileId!==lastKey.current||m.context.revision!==loadedRevision.current){if(dirty.current)setEditorError('The saved version changed while you were editing. Your draft is retained. Discard it to load the latest version.');return}if(!m.preload||editing.current){setEditor(current=>current?.revision===m.context.revision&&current?.fileId===m.context.fileId?current:m.context);setPending(false);setEditorError('')}return}
   if(m?.type==='sparks-editor-error'){if(m.fileId&&m.fileId!==lastKey.current)return;setEditorError(String(m.error).slice(0,500));setPending(false);return}
   if(m?.type==='sparks-editor-busy'){setExternalBusy(!!m.busy);return}
   if(m?.type==='sparks-editor-saved'){if(m.fileId&&m.fileId!==lastKey.current)return;accepted.current=shown.current;dirty.current=false;draft.current=[];paletteDraft.current=[];setPaletteChanges([]);setPatches([]);setPast([]);setFuture([]);request.current=null;setEditorError('');setNotice('Saved');prepared.current=null;setEditor(null);setPending(true);return}
   if(m?.type==='sparks-presentation-probe'){send({ready:true});return}if(m?.type!=='sparks-presentation-load')return;
   if(dirty.current&&m.key===lastKey.current){setEditorError('The saved version changed while you were editing. Your draft is retained. Discard it and reload before saving against the new version.');send({rendered:true});return}
   const g=++generation.current,created:FontFace[]=[];setError('');
   try{
    const {bytes,fonts,key,revision,capture=false,canEdit=false,page:requested=0,inventory=[]}=m;
    if(!(bytes instanceof ArrayBuffer)||bytes.byteLength>16*1024*1024||!Array.isArray(fonts)||fonts.length>8)throw Error();
    const faces:FontFaceConfig[]=fonts;for(const f of faces){if(!(f.source instanceof ArrayBuffer)||f.source.byteLength>2*1024*1024)throw Error();const face=new FontFace(f.family,f.source,f.descriptors);await face.load();(document.fonts as any).add(face);created.push(face)}
    await document.fonts.ready;const files=await parseZip(bytes,RECOMMENDED_ZIP_LIMITS),deck=buildPresentation(files,{lazySlides:true});
    if(deck.slides.length<1||deck.slides.length>30||!Number.isFinite(deck.width)||!Number.isFinite(deck.height)||deck.width<=0||deck.height<=0||deck.width>10000||deck.height>10000)throw Error();
    if(g!==generation.current){for(const f of created)(document.fonts as any).delete(f);return}for(const f of loadedFonts.current)(document.fonts as any).delete(f);loadedFonts.current=created;
    const sameFile=lastKey.current===key;lastKey.current=key;loadedRevision.current=revision;accepted.current=null;setDragPreview(null);setData({deck,files,fonts:faces,key,revision,capture,canEdit,inventory:Array.isArray(inventory)?inventory.slice(0,30):[]});setPage(p=>capture?Math.max(0,Math.min(requested,deck.slides.length-1)):sameFile?Math.min(p,deck.slides.length-1):0);
    if(prepared.current?.revision!==revision||prepared.current?.fileId!==key)prepared.current=null;
    if(!sameFile){dirty.current=false;draft.current=[];paletteDraft.current=[];setPatches([]);setPaletteChanges([]);setPast([]);setFuture([]);request.current=null;send({dirty:false});setSelected(null);setSelectMode(canEdit);setTextMode(false);setInspector(false);setPaletteOpen(false);setEditor(null);editing.current=canEdit}
    if(canEdit&&editing.current){if(prepared.current?.revision===revision&&prepared.current?.fileId===key){setEditor(prepared.current);setPending(false)}else{setPending(true);send({editorOpen:true})}}else setPending(false);
   }catch{for(const f of created)(document.fonts as any).delete(f);if(g===generation.current){setData(null);setError('This PowerPoint preview could not be displayed. You can still download the native file.');send({error:'This PowerPoint preview could not be displayed.'})}}
  };
  window.addEventListener('message',receive);send({ready:true});return()=>{generation.current++;window.removeEventListener('message',receive);for(const f of loadedFonts.current)(document.fonts as any).delete(f)};
 },[]);
 function stage(p:Patch){const previous=draft.current,next=[...draft.current.filter(v=>v.id!==p.id),p];draft.current=next;request.current=null;setNotice('');setPast(a=>[...a,{objects:previous,palette:paletteDraft.current}].slice(-100));setFuture([]);setPatches(next);}
 function stagePalette(c:RiskChange){if(patches.length){setEditorError('Save or discard the object draft before changing the palette.');return}request.current=null;setNotice('');if(!paletteGesture.current||paletteGesture.current.score!==c.score||Date.now()-paletteGesture.current.at>500)setPast(a=>[...a,{objects:draft.current,palette:paletteDraft.current}].slice(-100));paletteGesture.current={score:c.score,at:Date.now()};setFuture([]);const original=definitions.find(d=>d.score===c.score),next={score:c.score,...(c.label!==undefined&&c.label!==original?.label?{label:c.label}:{}),...(c.fill&&c.fill.toUpperCase()!==original?.fill.toUpperCase()?{fill:c.fill.toUpperCase()}:{}),...(c.color&&c.color.toUpperCase()!==original?.color.toUpperCase()?{color:c.color.toUpperCase()}:{})};const updated=[...paletteDraft.current.filter(d=>d.score!==c.score),...(next.fill||next.color||next.label!==undefined?[next]:[])];paletteDraft.current=updated;setPaletteChanges(updated);}
 function openPalette(){if(patches.length){setEditorError('Save or discard the object draft before editing the shared styles.');return}const binding=editor?.slides[page]?.objects.find(o=>o.id===selected)?.binding;if(binding)setActiveFramework(binding.frameworkId);setPaletteOpen(true);setInspector(false);setSelectMode(false);}
 function save(mode='edit',checkpoint=false){window.dispatchEvent(new Event('sparks-finish-text'));if(pending||externalBusy||!editor)return;flushPalette(paletteDraft.current);mode=mode==='edit'&&paletteChanges.length?(framework?'framework':'palette'):mode;const changes=draft.current;const savedDefinitions=mode==='framework'?paletteChanges.map(c=>({id:framework!.values[c.score-1].id,...(c.label!==undefined?{label:c.label}:{}),...(c.fill?{fill:c.fill}:{}),...(c.color?{color:c.color}:{})})):paletteChanges;const body=JSON.stringify({mode,checkpoint,slideId:editor.slides[page]?.id,changes,frameworkId:framework?.id,definitions:savedDefinitions});if(request.current?.body!==body)request.current={body,id:crypto.randomUUID()};setPending(true);setEditorError('');send({save:true,editorRevision:editor.revision,fileVersion:editor.version,mode,checkpoint,slideId:editor.slides[page]?.id,changes,frameworkId:framework?.id,definitions:savedDefinitions,requestId:request.current!.id})}
 function undo(){if(past.length){setFuture(a=>[{objects:patches,palette:paletteChanges},...a].slice(0,100));const last=past.at(-1)!;draft.current=last.objects;paletteDraft.current=last.palette;setPatches(last.objects);setPaletteChanges(last.palette);flushPalette(last.palette);setPast(a=>a.slice(0,-1));request.current=null}else save('undo')}
 function redo(){if(future.length){setPast(a=>[...a,{objects:patches,palette:paletteChanges}].slice(-100));draft.current=future[0].objects;paletteDraft.current=future[0].palette;setPatches(future[0].objects);setPaletteChanges(future[0].palette);flushPalette(future[0].palette);setFuture(a=>a.slice(1));request.current=null}else save('redo')}
 function discard(){window.dispatchEvent(new Event('sparks-finish-text'));flushPalette([]);dirty.current=false;draft.current=[];paletteDraft.current=[];setPaletteChanges([]);setPatches([]);setPast([]);setFuture([]);setEditorError('');request.current=null;setNotice('Draft discarded');if(prepared.current&&prepared.current.revision!==loadedRevision.current){setPending(true);send({reload:true})}}
 function choosePage(n:number){window.dispatchEvent(new Event('sparks-finish-text'));if(draft.current.length||paletteDraft.current.length){setEditorError('Save or discard your draft before changing slides.');return}setPage(n);setSelected(null);setPast([]);setFuture([]);}
 function activateTool(tool:'select'|'text'|'pan'){
  window.dispatchEvent(new Event('sparks-finish-text'));if(pending||externalBusy)return;
  if(tool!=='pan'&&paletteDraft.current.length){setEditorError('Save or discard the styles draft before editing objects.');return}
  setPaletteOpen(false);setSelectMode(tool!=='pan');setTextMode(tool==='text');
  if(tool!=='pan'&&!editor){if(prepared.current?.revision===data?.revision&&prepared.current?.fileId===data?.key){setEditor(prepared.current);setPending(false)}else{setPending(true);send({editorOpen:true})}}
 }
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{if(!data?.canEdit||pending||externalBusy)return;const target=e.target as HTMLElement,text=!!target.closest('input,textarea,select,[contenteditable=true]'),command=e.metaKey||e.ctrlKey;
   if(command&&e.key.toLowerCase()==='s'){e.preventDefault();e.stopPropagation();if(dirty.current)save();return}
   if(text)return;
   if(command&&(e.key.toLowerCase()==='z'||e.key.toLowerCase()==='y')){e.preventDefault();e.stopPropagation();const isRedo=e.key.toLowerCase()==='y'||e.shiftKey;if(isRedo){if(future.length||editor?.canRedo)redo()}else if(past.length||editor?.canUndo)undo();return}
   if(!command&&!e.altKey){if(e.key==='Escape'){setSelected(null);setInspector(false);setTextMode(false)}else if(e.key.toLowerCase()==='v'){e.preventDefault();activateTool('select')}else if(e.key.toLowerCase()==='h'){e.preventDefault();activateTool('pan')}else if(e.key.toLowerCase()==='t'){e.preventDefault();activateTool('text')}}
  };window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);
 },[data?.canEdit,pending,externalBusy,editor,past,future,patches,paletteChanges]);
 if(error)return <p role="alert">{error}</p>;if(!data)return <p role="status">Loading presentation…</p>;
 const {fonts,key,capture,canEdit,inventory}=data,deck=shown.current??data.deck,captureWidth=Math.min(1200,2400*deck.width/deck.height),slide=editor?.slides[page],locked=pending||externalBusy;
 if(capture)return <div data-capture-slide style={{width:captureWidth,height:captureWidth*deck.height/deck.width}}><NativeSlide deck={deck} index={page} fonts={fonts} onReady={()=>{document.documentElement.dataset.rendered='true'}}/></div>;
 return <main className={'presentation-frame'+(canEdit?' has-editor':'')}>
  {canEdit&&<div className="presentation-editbar" role="toolbar" aria-label="Slide editing">
   <div className="slide-history-tools" role="group" aria-label="Edit history"><button aria-label="Undo slide edit" title="Undo (⌘Z / Ctrl+Z)" disabled={locked||(!past.length&&!editor?.canUndo)} onClick={undo}><ToolIcon name="undo"/> <span>Undo</span></button><button aria-label="Redo slide edit" title="Redo (⌘⇧Z / Ctrl+Shift+Z / Ctrl+Y)" disabled={locked||(!future.length&&!editor?.canRedo)} onClick={redo}><ToolIcon name="redo"/> <span>Redo</span></button></div>
   <div className="native-mode-switch" role="group" aria-label="Editing tools"><button aria-label="Select & edit" title="Select and move objects (V)" aria-pressed={selectMode&&!textMode} disabled={locked} onClick={()=>activateTool('select')}><ToolIcon name="select"/> Select</button><button title="Edit existing text (T)" aria-label="Text tool" aria-pressed={selectMode&&textMode} disabled={locked} onClick={()=>activateTool('text')}>T Text</button><button title="Pan slide (H)" aria-pressed={!selectMode} disabled={locked} onClick={()=>activateTool('pan')}><ToolIcon name="pan"/> Pan</button></div>
   <SlideFormatToolbar object={slide?.objects.find(o=>o.id===selected)} patch={patches.find(p=>p.id===selected)} disabled={locked||paletteOpen} onPatch={stage}/>
   <button aria-label="Inspector" title="Object formatting and precise dimensions" disabled={!editor||locked} onClick={()=>{if(paletteChanges.length){setEditorError('Save or discard the styles draft before editing objects.');return}setPaletteOpen(false);setSelectMode(true);setInspector(v=>!v)}} aria-pressed={inspector}>Format</button>
   {(editor?.frameworks?.length||editor?.riskPalette?.some(d=>d.count>0))&&<button aria-pressed={paletteOpen} disabled={locked} onClick={openPalette}>Styles &amp; categories</button>}
   <div className="native-save-tools" role="group" aria-label="Save slide changes"><span className="native-edit-status" role="status">{pending?'Saving…':(patches.length||paletteChanges.length||inlineDirty)?'Unsaved draft':notice||'All changes saved'}</span><button disabled={locked||(!patches.length&&!paletteChanges.length&&!inlineDirty)} onClick={discard}>Discard</button><button className="native-save" disabled={locked||(!patches.length&&!paletteChanges.length&&!inlineDirty)} onClick={()=>save()}>Save changes</button><details className="native-save-options"><summary aria-label="Save options">▾</summary><button disabled={locked||(!patches.length&&!paletteChanges.length&&!inlineDirty)} onClick={()=>save('edit',true)}>Save as new version</button></details></div>
  </div>}
  <nav className="presentation-slides" aria-label="Slides">{deck.slides.map((s,i)=><button key={i} aria-current={i===page?'true':undefined} onClick={()=>choosePage(i)}><Thumbnail deck={deck} index={i} fonts={fonts}/><span>{i+1}. {inventory[i]?.title??'Slide'}</span></button>)}</nav>
  <SlideViewport alt={inventory[page]?.title??'Slide '+(page+1)} resetKey={key+':'+(inventory[page]?.id??deck.slides[page].slidePath)} dimensions={{w:deck.width,h:deck.height}} onScale={setScale}><div style={{width:'100%',height:'100%',position:'relative'}}><NativeSlide deck={deck} index={page} fonts={fonts} scale={scale} onReady={()=>send({rendered:true})}/>{selectMode&&!paletteOpen&&slide&&!locked&&<SelectionOverlay objects={slide.objects} width={slide.width} height={slide.height} selected={selected} patches={patches} textMode={textMode} onSelect={setSelected} onPreviewMove={p=>setDragPreview(p?{id:p.id,set:{...patches.find(v=>v.id===p.id)?.set,...p.set}}:null)} onTextDirty={setInlineDirty} onPatch={p=>{setDragPreview(null);stage(p)}}/>}</div></SlideViewport>
  <div className="presentation-navigation"><button disabled={page===0||locked} onClick={()=>choosePage(page-1)}>Previous</button><span>Slide {page+1} of {deck.slides.length}</span><button disabled={page===deck.slides.length-1||locked} onClick={()=>choosePage(page+1)}>Next</button></div>
  {live.error&&<div className="native-editor-error" role="alert">Preview: {live.error}</div>}
  {editorError&&<div className="native-editor-error" role="alert">{editorError}</div>}
  {selectMode&&!paletteOpen&&slide&&inspector&&<ObjectInspector objects={slide.objects} selected={selected} patches={patches} disabled={locked} onSelect={setSelected} onPatch={stage} onClose={()=>setInspector(false)} onPalette={openPalette} palette={editor?.riskPalette??[]}/>}
  {paletteOpen&&editor&&<FrameworkStyles frameworks={editor.frameworks} selectedFramework={framework?.id} onFramework={id=>{if(paletteChanges.length){setEditorError('Save or discard changes before switching frameworks.');return}setActiveFramework(id);setPast([]);setFuture([])}} definitions={definitions} changes={paletteChanges} disabled={locked} onChange={stagePalette} onCommit={()=>{paletteGesture.current=null;flushPalette(paletteDraft.current)}} onClose={()=>setPaletteOpen(false)}/>}
 </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
