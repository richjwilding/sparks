import {usePreviewReads,PreviewProgress,buildCaption} from './preview-progress';
import {AppearancePicker,sendPreviewAppearance} from './appearance';
import * as Menu from '@radix-ui/react-dropdown-menu';
import {confirmAction} from './studio-controls';
import {confirmNativeNavigation} from './presentation-edit-guard';
import {ChatPicker,SharedOriginalChatView,Discussion,InlineCalculation,calculationTitle,calculationDisplays,preferredCalculationDisplay,CalculationResult,type CalculationDisplay,type DashboardResult} from './spark-chats';
import {AcquisitionPanel} from './data-acquisition';
import {PanelTop,Scaling,GripVertical,SlidersHorizontal,Plus,Settings2,Plug,BookOpen,Pin,ChevronDown,ChevronsUpDown,UserRound,Check} from 'lucide-react';
import {WorkspaceToolbar} from './workspace-toolbar';
import {PreparationReview} from './preparation-review';
import {ArtefactFilePanel} from './artefact-files';
import {DocumentOutline} from './document-outline';
import {WorkbookPreview} from './workbook-preview';
import {DatabaseInspector} from './inspection';
import {PresentationPreview} from './presentation-preview';
import {workspaceTarget,workspaceLogin,originalChatTarget} from '../shared/spark-links.mjs';
import {ConnectionsDialog} from './connector-settings';
import {AdminWorkspace} from './admin-dialog';
import {ReviewDialog as LegacyReviewDialog} from './review-dialog';
import {WholeFileReview,ReviewDialog,ReviewControl,ReviewContext,useReviewTracker} from './review-tracker';
import {ModelPicker} from './model-picker';
import {SkillsDialog} from './skills-dialog';
import {PublicationDialog} from './publication-dialog';
import {PublishedViewer} from './published-viewer';
import {Brand,SparkMark} from './brand';
import {ExperimentList,ExperimentDetails,useRecentSparks,RecentSparkButtons} from './experiment-list';
import React,{useEffect,useRef,useState} from 'react';
import {ActivityPanel,MarkdownMessage,TurnOutcome,WebBuildPlan,SharedExperimentChat} from './chat';
import {chatTimeline} from './activity-sequence.mjs';
import {presentMessage} from './message-presentation.mjs';
import {CollaborationSettings} from './collaboration-settings';
import {DataPolicyControl} from './data-policy-control';
import {dataFreshnessLabel} from '../shared/data-freshness.mjs';
import {NewExperiment} from './new-experiment';
import {History} from './history';
import {createRoot} from 'react-dom/client';
async function api(path:string,body?:unknown,signal?:AbortSignal){const r=await fetch(path,body===undefined?{signal}:{signal,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const result=await r.json();if(!r.ok){const e=new Error(result.error??'Request failed');(e as any).status=r.status;throw e;}return result;}
const money=(n:number)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP',notation:'compact',maximumFractionDigits:2}).format(n);
function Visual({visual,shared=false}:{visual:any;shared?:boolean}){if(!visual||!['bar','table'].includes(visual.kind)||!Array.isArray(visual.rows)||visual.rows.length>1000)return <p>Unsupported visual</p>;const max=Math.max(1,...visual.rows.map((r:any)=>Number(r.value)||0));return <div className="private-visual"><small>{shared?'SHARED EXAMPLE':'PRIVATE VIEW'} · SYNTHETIC DATA · FIXTURE V1</small>{visual.kind==='bar'?visual.rows.map((r:any,i:number)=><div className="mini-bar" key={i}><span>{r.label}</span><i style={{width:Math.max(2,Number(r.value)/max*100)+'%'}}/><b>{money(r.value)}</b></div>):<table><tbody>{visual.rows.map((r:any,i:number)=><tr key={i}><td>{r.label}</td><td>{money(r.value)}</td></tr>)}</tbody></table>}<p>{visual.totalRows} permitted records · no source changes</p></div>}
const datasetSetupTools=new Set(['acquire_data','plan_file_extraction','find_pdf_candidates','select_pdf_table','read_pdf_chart_table','collect_candidate_fields','suggest_file_dataset','configure_file_dataset','extend_uploaded_dataset','prepare_report_comparison']);
const displayNames={bar:'Bar chart',pie:'Pie chart',table:'Table',meter:'Meters'};
function DashboardExperiment({cards,artefact,canEdit,onChange,onNew,onSelectCard,onReviewDataset}:{cards:DashboardResult[];artefact:string;canEdit:boolean;onChange:(cards:DashboardResult[])=>void;onNew:()=>void;onSelectCard:(card:DashboardResult)=>void;onReviewDataset?:(name:string,resume?:()=>void)=>void}){
 const [editing,setEditing]=useState(false);
 const [dragTarget,setDragTarget]=useState<string|null>(null);
 function move(id:string,index:number){
  const previous=cards.findIndex(card=>card.id===id);
  if(previous<0||index<0||index>=cards.length||previous===index)return;
  const next=[...cards];
  next.splice(index,0,next.splice(previous,1)[0]);
  onChange(next);
 }
 const [region,setRegion]=useState('');
 const regionColumn=(card:DashboardResult)=>card.calculation.recipe.columns.find(column=>column.key.toLowerCase()==='region')?.key;
 const regions=[...new Set(cards.flatMap(card=>{
  const key=regionColumn(card);
  return key?card.calculation.rows.flatMap(row=>typeof row[key]==='string'?[row[key] as string]:[]):[];
 }))].sort();
 return <section className="dashboard-experiment" aria-label="Dashboard" data-editing={editing}>
  <header className="dashboard-masthead"><h2>Dashboard</h2><div className="dashboard-toolbar">
   {regions.length>0&&<label className="dashboard-filter"><span>Region</span><select value={region} onChange={event=>setRegion(event.target.value)}><option value="">All regions</option>{regions.map(name=><option key={name}>{name}</option>)}</select></label>}
   {canEdit&&<button type="button" className="dashboard-edit" aria-pressed={editing} onClick={()=>setEditing(!editing)}>
    {editing?<Check size={15} aria-hidden="true"/>:<SlidersHorizontal size={15} aria-hidden="true"/>}{editing?'Done editing':'Edit dashboard'}
   </button>}
  </div></header>
  {!cards.length&&!editing&&<p className="dashboard-empty">Ask a question about the Spark’s data, then choose Add to dashboard on a calculation result.</p>}
  <div className="dashboard-experiment-grid">{cards.map((card,index)=>{
   const key=regionColumn(card);
   const rows=region&&key?card.calculation.rows.filter(row=>row[key]===region):card.calculation.rows;
   const title=card.title??calculationTitle(card.calculation);
   const [category,metric]=card.calculation.recipe.columns;
   const format=card.display??preferredCalculationDisplay(card.calculation);
   const spotlight=format!=='table'&&calculationDisplays(card.calculation).includes(format)&&rows.length
    ? rows.reduce((best,row)=>Number(row[metric.key])>Number(best[metric.key])?row:best)
    : null;
   const tied=spotlight&&rows.filter(row=>row[metric.key]===spotlight[metric.key]).length>1;
   return <article key={card.id} className={[card.wide&&'dashboard-card-wide',dragTarget===card.id&&'dashboard-card-drop'].filter(Boolean).join(' ')}
    onDragOver={event=>{if(editing&&event.dataTransfer.types.includes('application/x-sparks-card')){event.preventDefault();event.dataTransfer.dropEffect='move';setDragTarget(card.id)}}}
    onDragLeave={event=>{if(!(event.relatedTarget instanceof Node)||!event.currentTarget.contains(event.relatedTarget))setDragTarget(previous=>previous===card.id?null:previous)}}
    onDrop={event=>{if(!editing)return;event.preventDefault();setDragTarget(null);move(event.dataTransfer.getData('application/x-sparks-card'),index)}}><div className="dashboard-card-heading"><h3><button type="button" className="dashboard-card-title" onClick={()=>onSelectCard(card)} title="Ask about this card">{title}</button></h3></div>
    {editing&&<div className="dashboard-card-actions">
     {cards.length>1&&<button type="button" className="dashboard-drag-handle" draggable aria-label={'Reorder '+calculationTitle(card.calculation)} title="Drag to reorder or use arrow keys"
      onDragStart={event=>{event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('application/x-sparks-card',card.id)}}
      onDragEnd={()=>setDragTarget(null)}
      onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();move(card.id,index+(['ArrowLeft','ArrowUp'].includes(event.key)?-1:1))}}>
      <GripVertical size={16} aria-hidden="true"/>
     </button>}
     <Menu.Root><Menu.Trigger asChild><button type="button" className="dashboard-size-trigger" aria-label={'Size for '+calculationTitle(card.calculation)} title="Card size"><Scaling size={15} aria-hidden="true"/><ChevronDown size={11} aria-hidden="true"/></button></Menu.Trigger>
      <Menu.Portal><Menu.Content className="studio-command-menu" aria-label="Card size" sideOffset={5}>
       <Menu.RadioGroup value={card.wide?'wide':'standard'} onValueChange={size=>onChange(cards.map(item=>item.id===card.id?{...item,wide:size==='wide'}:item))}>
        {['Standard','Wide'].map(size=><Menu.RadioItem key={size} value={size.toLowerCase()}>{size}<Menu.ItemIndicator><Check size={14}/></Menu.ItemIndicator></Menu.RadioItem>)}
       </Menu.RadioGroup>
      </Menu.Content></Menu.Portal></Menu.Root>
     <label>Display <select aria-label={'Display for '+calculationTitle(card.calculation)}
      value={card.display??preferredCalculationDisplay(card.calculation)}
      onChange={event=>{const display=event.target.value as CalculationDisplay;onChange(cards.map(item=>item.id===card.id?{...item,display}:item))}}>
      {calculationDisplays(card.calculation).map(display=><option key={display} value={display}>{displayNames[display]}</option>)}
     </select></label>
    </div>}
    {spotlight&&<div className="dashboard-spotlight">
     <span>{rows.length===1?'Value':tied?'Highest value':'Highest · '+String(spotlight[category.key])}</span>
     <strong>{Number(spotlight[metric.key]).toLocaleString('en-GB',{maximumFractionDigits:6})}</strong>
    </div>}
    <div className="dashboard-card-plot"><InlineCalculation calculation={card.calculation} rows={rows} showTitle={false} display={card.display} chartHeight={188} seriesColor="var(--dashboard-series)"/></div>
    <footer className="dashboard-card-footer">
     {key&&<span className="dashboard-card-scope">{region||'All regions'}</span>}
     <CalculationResult api={api} calculation={card.calculation} canSave={false} busy={false} saved onSave={()=>{}} error=""
      sourceProps={{dashboardCardId:card.id,artefact,chat:'',published:false,reply:{calculation:card.calculation},onReviewDataset}}/>
    </footer>
   </article>;
  })}{editing&&<button type="button" className="dashboard-new-card" onClick={onNew}><Plus size={19} aria-hidden="true"/> New card from Ask</button>}</div>
 </section>;
}
function App(){
 const [dashboard,setDashboard]=useState<{scope:string;cards:DashboardResult[];promotedIds:string[]}>({scope:'',cards:[],promotedIds:[]});
 const [tabContent,setTabContent]=useState<{artefact:string;files:boolean;datasets:boolean}|null>(null);
 const [inspectFlow,setInspectFlow]=useState<{id:string;step:string}|null>(null);
 const [preparationOpen,setPreparationOpen]=useState(false),[preparationTraces,setPreparationTraces]=useState<any[]>([]),[sourceFile,setSourceFile]=useState('App.tsx');

 const [connectionsOpen,setConnectionsOpen]=useState(new URLSearchParams(location.search).has('connections'));const [adminOpen,setAdminOpen]=useState(false),[adminSection,setAdminSection]=useState('users');const [skillsOpen,setSkillsOpen]=useState(false);const [reviewOpen,setReviewOpen]=useState(false),[previewError,setPreviewError]=useState<string|null>(null);
 const [uploading,setUploading]=useState<Set<string>>(()=>new Set());
 const [publishing,setPublishing]=useState(false);
 const [identityInfo,setIdentityInfo]=useState<any>(null);
 const explicitTarget=useRef(workspaceTarget(location.search));
 const [blockingRead,setBlockingRead]=useState<string|null>(null);
 const previewReads=usePreviewReads();
 const [loadedBinding,setLoadedBinding]=useState<string>();
 const [frameRefreshing,setFrameRefreshing]=useState(false);const workspaceRequest=useRef(0);const [previewExpanded,setPreviewExpanded]=useState(false);const [libraryOpen,setLibraryOpen]=useState(false);const [floatingRaised,setChatRaised]=useState(false);
 const [pinPreference,setPinPreference]=useState<{key:string;value:boolean}|null>(null);
 const [accountOpen,setAccountOpen]=useState(false);
 const railRef=useRef<HTMLElement>(null);
 useEffect(()=>{
  if(!libraryOpen)return;
  const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!railRef.current?.contains(e.target))setLibraryOpen(false)};
  document.addEventListener('pointerdown',outside,true);return()=>document.removeEventListener('pointerdown',outside,true);
 },[libraryOpen]);
 const [leftDock,setLeftDock]=useState(()=>{try{return localStorage.getItem('sparks.chatPlacement')==='left'}catch{return false}});
 const [chatOnly,setChatOnly]=useState(false);
 const chatRaised=chatOnly||leftDock||floatingRaised;
 const focusCollapsedChat=useRef(false);
 function collapseChat(){if(chatOnly){setChatOnly(false);return}focusCollapsedChat.current=true;setChatRaised(false)}

 function setChatLayout(layout:string){
  const dockedLeft=layout==='left';
  setLeftDock(dockedLeft);
  setChatOnly(layout==='full');
  if(layout==='collapsed')focusCollapsedChat.current=true;
  setChatRaised(layout==='expanded'||layout==='full');
  try{localStorage.setItem('sparks.chatPlacement',dockedLeft?'left':'floating')}catch{/* Placement still applies to this session. */}
 }
 const chatLayout=chatOnly?'full':leftDock?'left':floatingRaised?'expanded':'collapsed';
 const chatLayoutOptions=<Menu.RadioGroup value={chatLayout} onValueChange={setChatLayout}>
  {Object.entries({collapsed:'Minimized',expanded:'Expanded',full:'Full-height',left:'Dock left'}).map(([value,label])=><Menu.RadioItem key={value} value={value}>{label}<Menu.ItemIndicator><Check size={14}/></Menu.ItemIndicator></Menu.RadioItem>)}
 </Menu.RadioGroup>;

 const [stepContext,setStepContext]=useState<{title:string;reference:string}|null>(null);const [frameEpoch,setFrameEpoch]=useState(0);const [state,setState]=useState<any>(null),[selected,setSelected]=useState(()=>{const id=new URLSearchParams(location.search).get('artefact');return id&&/^(dashboard|calculator|table|technology|timeline|knowledge|exp-[a-f0-9-]{36})$/.test(id)?id:'dashboard'}),[workspace,setWorkspace]=useState<any>(null),[frame,setFrame]=useState<any>(null),[prompt,setPrompt]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[contentView,setContentView]=useState<'preview'|'source'|'database'|'history'|'outline'|'dataset'|'files'>('preview');
 const [datasetHost,setDatasetHost]=useState<HTMLDivElement|null>(null);
 const [chartSources,setChartSources]=useState<{binding:string;names:string[];title:string;exact:boolean}|null>(null);
 const [evidenceReturn,setEvidenceReturn]=useState<{scope:string;preparation:boolean;resume:()=>void}|null>(null);
 const [chartPane,setChartPane]=useState<HTMLDivElement|null>(null);
 const frameDatasetNames=useRef(new Set<string>());
 const [reviewDataset,setReviewDataset]=useState<string|null>(null);
 const [inspectAnalysis,setInspectAnalysis]=useState<string|null>(null),[editAnalysis,setEditAnalysis]=useState<string|null>(null);
 const datasetOpen=contentView==='dataset';
 const filesOpen=contentView==='files';
 const filePaneOpen=datasetOpen||filesOpen;
 const outlineOpen=contentView==='outline';const sourceOpen=contentView==='source',historyOpen=contentView==='history',databaseOpen=contentView==='database';const [sharing,setSharing]=useState(false),[publicationAccess,setPublicationAccess]=useState(false),[recordNotice,setRecordNotice]=useState(false);const recordClock=useRef<any>(null);
 const [creating,setCreating]=useState(false),[managing,setManaging]=useState<any>(null);
 const [live,setLive]=useState<any>(null);const messagesPanel=useRef<HTMLDivElement>(null),followChat=useRef(true);
 const iframe=useRef<HTMLIFrameElement>(null),currentFrame=useRef<any>(null),previousBinding=useRef<string|undefined>(undefined),activePort=useRef<MessagePort|null>(null),epoch=useRef(0);const active=workspace?.turns?.find((t:any)=>t.status==='running');
 const nativeDocumentReady=!!workspace?.head&&['workbook','presentation'].includes(workspace.kind);
 useEffect(()=>{
  if(!nativeDocumentReady)return;
  const narrow=window.matchMedia('(max-width:740px)');
  const preferDocument=()=>setPreviewExpanded(narrow.matches);
  if(narrow.matches)preferDocument();
  narrow.addEventListener('change',preferDocument);
  return ()=>{narrow.removeEventListener('change',preferDocument);setPreviewExpanded(false)};
 },[selected,nativeDocumentReady]);
 const chatSelection=useRef({scope:'',id:'original'});
 const chatScope=JSON.stringify([selected,state?.user?.id]);
 const questionDraft=useRef({key:'',text:''});
 const switchingMode=useRef(false);
 const lastModeThread=useRef(new Map<string,string>());
 const threadKey=JSON.stringify([chatScope,workspace?.thread?.id]);
 function selectedChat(){
  if(chatSelection.current.scope===chatScope)return chatSelection.current.id;
  const url=new URL(location.href);
  return url.searchParams.get('artefact')===selected?url.searchParams.get('chat')??'original':'original';
 }
 async function switchChat(id:string,discardConfirmed=false){
  if(!discardConfirmed&&(prompt.trim()||(questionDraft.current.key===threadKey&&questionDraft.current.text.trim()))&&!await confirmAction({title:'Discard the unsent message?',message:'Switching chats will clear the current draft message.',action:'Switch chats'}))return;
  questionDraft.current={key:'',text:''};
  const url=new URL(location.href);url.searchParams.set('chat',id);history.replaceState(null,'',url);chatSelection.current={scope:chatScope,id};setPreviewExpanded(false);setChatRaised(true);setStepContext(null);setPrompt('');setLive(null);setError('');workspaceRequest.current++;await refresh();
 }
 const workspaceReads=useRef(new Map<string,Promise<any>>());
 async function refresh(initial=false){if(!initial&&state?.artefacts?.length===0){setWorkspace(null);return}const generation=epoch.current;let request:number|undefined;try{const s=initial?await api('/api/state'):null;if(generation!==epoch.current)return;if(s){setState(s);if(!s.artefacts.length){setWorkspace(null);setFrame(null);setError('');return}if(selected==='knowledge'&&s.legacyStarter){setSelected(s.legacyStarter);return}const owned=s.artefacts.filter((a:any)=>a.owner===s.user.id).sort((a:any,b:any)=>(b.created??'').localeCompare(a.created??''))[0];if(owned&&!new URLSearchParams(location.search).has('artefact')){setSelected(owned.id);return}if(explicitTarget.current!==selected&&!s.artefacts.some((a:any)=>a.id===selected)&&s.artefacts.length){setSelected(s.artefacts[0].id);return}}if(initial&&!state)return;
 const chatId=selectedChat(),key=generation+'/'+selected+'/'+chatId;let read=workspaceReads.current.get(key);
 if(!read){read=api('/api/workspace?artefact='+selected+'&chat='+encodeURIComponent(chatId)).finally(()=>workspaceReads.current.delete(key));workspaceReads.current.set(key,read)}
 request=++workspaceRequest.current;
 const current=()=>generation===epoch.current&&request===workspaceRequest.current&&chatId===selectedChat();
 let w;
 try{w=await read}
 catch(error){
  if(chatId==='original'||(error as {status?:number}).status!==404||!(error instanceof Error)||error.message!=='Chat unavailable')throw error;
  if(!current())return;
  w=await api('/api/workspace?artefact='+encodeURIComponent(selected)+'&chat=original');
  if(!current())return;
  const url=new URL(location.href);
  if(url.searchParams.get('artefact')===selected){url.searchParams.delete('chat');history.replaceState(null,'',url)}
  chatSelection.current={scope:chatScope,id:'original'};
  setError('');
  setWorkspace(w);
  return;
 }
 if(!current())return;
 setWorkspace(w);}catch(e){if(generation===epoch.current&&(request===undefined||request===workspaceRequest.current)&&(!initial||identityInfo?.mode==='oidc')){setError(String(e));if([401,403].includes((e as any).status)){activePort.current?.close();activePort.current=null;currentFrame.current=null;setFrame(null);setWorkspace(null);if((e as any).status===401)setState(null)}}}}
 async function login(user:string){epoch.current++;activePort.current?.close();activePort.current=null;currentFrame.current=null;setFrame(null);setWorkspace(null);setBusy(true);setError('');try{await api('/api/login',{user});const next=await api('/api/state');const id=explicitTarget.current===selected||next.artefacts.some((a:any)=>a.id===selected)?selected:next.artefacts[0]?.id;setState(next);if(id!==selected)setSelected(id);else setWorkspace(await api('/api/workspace?artefact='+id));}catch(e){setError(String(e))}finally{setBusy(false)}}
 useEffect(()=>{if(state?.isAdmin&&new URLSearchParams(location.search).has('authentication'))setAdminOpen(true)},[state?.isAdmin]);
 useEffect(()=>{void api('/api/auth').then(a=>{setIdentityInfo(a);void refresh(true)})},[]);
 useEffect(()=>{if(!state)return;const url=new URL(location.href);if(url.searchParams.get('artefact')!==selected)url.searchParams.delete('chat');if(state.artefacts.length)url.searchParams.set('artefact',selected);else if(!explicitTarget.current)url.searchParams.delete('artefact');history.replaceState(null,'',url);setPrompt('');setError('');setLibraryOpen(false);setEvidenceReturn(null);setChatOnly(false);setChatRaised(false);setStepContext(null);setChartSources(null);setContentView('preview');setSharing(false);setPublicationAccess(false);setRecordNotice(false);setPreparationOpen(false);setInspectFlow(null);setPreparationTraces([]);setSourceFile('App.tsx');epoch.current++;setFrame(null);currentFrame.current=null;setWorkspace(null);void refresh();},[selected,state?.user?.id]);
 const followingBuild=useRef<{spark:string;user:string;turn:string}|null>(null);
 useEffect(()=>{
  const previous=followingBuild.current;
  if(previous&&(previous.spark!==selected||previous.user!==state?.user?.id)){followingBuild.current=null;return}
  if(!workspace?.permissions?.edit||workspace.kind!=='web')return;
  if(previous&&workspace.head&&workspace.turns.some((turn:any)=>turn.status==='succeeded'&&turn.revision===workspace.head&&(turn.id===previous.turn||turn.base==null))){
   followingBuild.current=null;setContentView('preview');return;
  }
  if(workspace.head||!active||active.kind!=='authoring'||previous?.turn===active.id)return;
  const preparing=active.events?.some((event:any)=>event.type==='activity'&&datasetSetupTools.has(event.text));
  if(preparing){followingBuild.current={spark:selected,user:state.user.id,turn:active.id};setContentView('dataset')}
 },[workspace,active,selected,state?.user?.id]);
 useEffect(()=>{if(!state)return;const timer=setInterval(()=>void refresh(),1200);return()=>clearInterval(timer);},[selected,state?.user?.id]);
 useEffect(()=>{
  setLive(null);if(!active?.id||active.kind==='manual'||!state?.user?.id)return;const generation=epoch.current;const stream=new EventSource('/api/turn-events?artefact='+encodeURIComponent(selected)+'&turn='+encodeURIComponent(active.id));
  stream.addEventListener('progress',event=>{if(generation!==epoch.current)return;try{const data=JSON.parse((event as MessageEvent).data);setLive(data);if(!['running','queued'].includes(data.status)){stream.close();void refresh()}}catch{}});
  stream.addEventListener('unavailable',()=>{stream.close();if(generation===epoch.current){setLive(null);void refresh()}});
  return()=>stream.close();
 },[active?.id,selected,state?.user?.id]);
 useEffect(()=>{if(followChat.current&&messagesPanel.current)messagesPanel.current.scrollTop=messagesPanel.current.scrollHeight},[workspace?.chat?.length,live?.progress?.sequence,active?.progress?.sequence,active?.id]);
 useEffect(()=>{if(!state||!workspace?.head||['presentation','workbook'].includes(workspace?.kind)||sourceOpen||historyOpen||databaseOpen||filePaneOpen){setFrameRefreshing(false);return;}setFrameRefreshing(true);let disposed=false;const previous=previousBinding.current;const generation=epoch.current;api('/api/frame',{artefact:selected,previous,calculationLinks:!!workspace.permissions?.source}).then(f=>{if(!disposed&&generation===epoch.current){currentFrame.current={...f,dataVersion:workspace.dataVersion,datasetVersion:workspace.uploadedDatasetVersion};previousBinding.current=f.binding;setFrame(f);setFrameRefreshing(false);setRecordNotice(false);setPreviewError(null);}}).catch(e=>{if(!disposed){setFrameRefreshing(false);setError(String(e))}});return()=>{disposed=true;activePort.current?.close();activePort.current=null;currentFrame.current=null;};},[workspace?.head,workspace?.kind,selected,state?.user?.id,sourceOpen,historyOpen,databaseOpen,filePaneOpen,frameEpoch,workspace?.dataVersion,workspace?.uploadedDatasetVersion]);
 useEffect(()=>{
  const handler=(event:MessageEvent)=>{
   const association=currentFrame.current;
   if(!association||event.source!==iframe.current?.contentWindow||event.origin!=='null'||event.data?.binding!==association.binding)return;
   if(event.data.channel==='spark-open-calculation'){
    const {id,step}=event.data;
    if(chartReviewAllowed.current&&typeof id==='string'&&typeof step==='string'&&Object.hasOwn(association.links??{},id)&&Object.hasOwn(association.links[id],step)){
     setInspectAnalysis(null);setInspectFlow({id,step});setPreparationOpen(true);
    }
    return;
   }
   if(event.data.channel==='spark-open-chart-sources'){
    const known=frameDatasetNames.current,declared=event.data.names;
    if(!chartReviewAllowed.current||!known.size)return;
    const exact=Array.isArray(declared)&&declared.length>0&&declared.every((name:unknown)=>typeof name==='string'&&known.has(name));
    setChartSources({binding:association.binding,names:exact?[...new Set<string>(declared)]:[...known],title:String(event.data.title??'').slice(0,200),exact});
    return;
   }
   if(event.data.channel!=='builder-ready-v1'||event.ports.length!==1)return;sendPreviewAppearance(iframe.current);
   activePort.current?.close();const port=event.ports[0];activePort.current=port;let inflight=0;const seen=new Set<number>();
   const queriedDatasets=frameDatasetNames.current=new Set<string>();
   port.postMessage({channel:"builder-chart-review-capability",allowed:chartReviewAllowed.current});
   if(chartReviewAllowed.current&&Object.keys(association.links??{}).length)iframe.current?.contentWindow?.postMessage({channel:'spark-calculation-links',binding:association.binding,links:association.links},'*');
   port.onmessage=async event=>{
    if(currentFrame.current?.binding!==association.binding||activePort.current!==port)return;
    const m=event.data;if(m?.channel==='builder-data-loading'&&typeof m.visible==='boolean'){setBlockingRead(m.visible?association.binding:null);return}
    if(m?.channel==='builder-flow-review'){
     if(chartReviewAllowed.current&&[m.id,m.step].every(v=>typeof v==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,59}$/.test(v))){
      setInspectAnalysis(null);setInspectFlow({id:m.id,step:m.step});setPreparationOpen(true);
     }
     return;
    }
    if(m?.channel==='builder-chart-review'){
     if(chartReviewAllowed.current&&queriedDatasets.has(m.name)){setReviewDataset(m.name);setContentView('dataset')}
     return;
    }
    if(m?.channel==='builder-preparation-v1'){const t=m.trace;if(t&&typeof t.id==='string'&&Array.isArray(t.inputs)&&t.inputs.length<=12&&Array.isArray(t.steps)&&t.steps.length<=16&&JSON.stringify(t).length<=190000)setPreparationTraces(previous=>[{...t,revision:association.revision,dataVersion:association.dataVersion,datasetVersion:association.datasetVersion},...previous.filter(v=>v.id!==t.id&&v.revision===association.revision)].slice(0,12));return;}if(m?.channel==='builder-preview-error-v1'&&typeof m.message==='string'){setPreviewError(m.message.slice(0,1000));return}if(!m||m.channel!=='builder-sdk-v1'||!Number.isSafeInteger(m.id)||m.id<1||!['query','save','scenarios','record','analytics'].includes(m.operation)||JSON.stringify(m).length>200000||seen.has(m.id)||seen.size>=10000||inflight>=8)return;
    seen.add(m.id);inflight++;const finishRead=m.operation==='query'?previewReads.start(association.binding):null;let response:any;
    try{response={result:await api('/api/bridge',{binding:association.binding,operation:m.operation,payload:m.payload})};}catch(e){response={error:e instanceof Error?e.message:String(e)}}finally{inflight--;finishRead?.();}
    if(currentFrame.current?.binding!==association.binding||activePort.current!==port)return;
    if(response.result&&m.operation==='query'&&m.payload?.dataset==='uploaded-file'&&typeof m.payload.name==='string'){
     if(!queriedDatasets.size&&chartReviewAllowed.current)iframe.current?.contentWindow?.postMessage({channel:'spark-chart-sources-ready',binding:association.binding},'*');
     queriedDatasets.add(m.payload.name);
    }
    port.postMessage({channel:'builder-response-v1',id:m.id,...response});
   };
  };
  window.addEventListener('message',handler);return()=>{window.removeEventListener('message',handler);activePort.current?.close();};
 },[]);
 async function submit(event?:React.FormEvent,seed=false,textOverride?:string,intent?:'edit'|'review'|'review-interactive',dataDecision?:string){event?.preventDefault();if(uploading.has(selected))return;const text=textOverride??(stepContext&&prompt.trim()?prompt+'\n\nSelected calculation step: '+stepContext.reference:prompt);if(!seed&&!text.trim())return;setChatRaised(true);if(!seed&&text.length>(state?.authoringLimits?.maxPromptCharacters??200000)){setError('Message too long. Split it into smaller messages; your draft has been kept.');return;}setBusy(true);setError('');try{await api('/api/turn',{artefact:selected,chatId:workspace?.thread?.id??'original',prompt:seed?'Load the deterministic '+selected+' fixture example':text,mode:seed?'seed':'pi',requestId:crypto.randomUUID(),...(intent?{intent}:{}),...(dataDecision?{dataDecision}:{})});if(textOverride===undefined){setPrompt('');setStepContext(null)}await refresh();}catch(e){setError(String(e))}finally{setBusy(false)}}
 async function decideSearchData(proposal:any,action:'approve'|'decline'){
  setBusy(true);setError('');try{await api('/api/data-acquisition',{artefact:selected,proposalId:proposal.id,digest:proposal.digest,expectedVersion:workspace.dataAcquisition.version,action,scales:proposal.scales??{}});await refresh();await submit(undefined,false,action==='approve'?'Use the provisional data.':'Keep looking for original sources.',undefined,proposal.id);}catch(e){setError(String(e))}finally{setBusy(false)}
 }
 async function startReview(interactive:boolean){setReviewOpen(false);await submit(undefined,false,interactive?'Test the controls and interactions in this Spark. Report findings without changing it.':'Review this Spark’s design and layout. Report findings without changing it.',interactive?'review-interactive':'review')}

 useEffect(()=>{const s=workspace?.recordState;if(!s||!state)return;const context=selected+':'+state.user.id,previous=recordClock.current;recordClock.current={context,clock:s.clock};if(previous?.context===context&&previous.clock!==s.clock){setRecordNotice(true);activePort.current?.postMessage({channel:'builder-records-changed-v1',types:s.types.map((t:any)=>t.type)})}},[workspace?.recordState?.clock,selected,state?.user?.id]);
 async function sharingApplied(){await refresh();setFrameEpoch(n=>n+1);setRecordNotice(false)}
 async function catalogueChanged(){const next=await api('/api/state');setState(next);if(!next.artefacts.some((a:any)=>a.id===selected)){setSelected(next.artefacts[0]?.id??'dashboard');setFrame(null);setWorkspace(null)}else await refresh();}
 async function createExperiment(value:any){const created=await api('/api/experiments',value);const next=await api('/api/state');epoch.current++;setWorkspace(null);setFrame(null);currentFrame.current=null;setState(next);const nextUrl=new URL(location.href);nextUrl.searchParams.set('artefact',created.id);nextUrl.searchParams.delete('chat');history.replaceState(null,'',nextUrl);setSelected(created.id);setCreating(false);setPreviewExpanded(false);}
 async function visual(kind:string){setError('');try{await api('/api/visual',{artefact:selected,kind});await refresh();}catch(e){setError(String(e))}}
 async function resumeBuild(id:string,reply?:string){setBusy(true);setError('');try{await api('/api/turn/resume',{id,requestId:crypto.randomUUID(),...(reply?{reply}:{})});await refresh()}catch(e){setError(String(e))}finally{setBusy(false)}}
 async function stop(){try{await api('/api/stop',{id:active.id});await refresh()}catch(e){setError(String(e))}}
 const canAuthor=!!state?.user?.editor&&!!workspace?.permissions?.edit;
 const isDashboard=workspace?.kind==='dashboard';
 const dashboardScope=isDashboard&&state?.user?.id?state.user.id+'/'+selected:'';
 const showDashboard=isDashboard&&contentView==='preview';
 useEffect(()=>{if(isDashboard)setChatRaised(true)},[isDashboard,selected]);
 const dashboardVersion=useRef(0);
 const dashboardUpdate=useRef(Promise.resolve());
 const dashboardQuery='/api/dashboard-layout?'+new URLSearchParams({artefact:selected});
 async function loadDashboard(signal?:AbortSignal){
  const generation=epoch.current;
  const result=await api(dashboardQuery,undefined,signal);
  if(signal?.aborted||epoch.current!==generation)return;
  dashboardVersion.current=result.version;
  setDashboard({scope:dashboardScope,cards:result.cards,promotedIds:result.promotedIds});
 }
 function saveDashboardLayout(cards:DashboardResult[]){
  const refs=cards.map(({id,wide,display})=>({id,wide,display}));
  const generation=epoch.current;
  setDashboard(previous=>({...previous,cards}));
  dashboardUpdate.current=dashboardUpdate.current.then(async()=>{
   if(epoch.current!==generation)return;
   try{
    const result=await api('/api/dashboard-layout',{artefact:selected,action:'layout',expectedVersion:dashboardVersion.current,cards:refs});
    if(epoch.current===generation)dashboardVersion.current=result.version;
   }catch(error){
    if(epoch.current===generation){setError(String(error));await loadDashboard().catch(()=>{})}
   }
  });
 }
 useEffect(()=>{
  if(!dashboardScope)return;
  const controller=new AbortController();
  void loadDashboard(controller.signal).catch(error=>{if(!controller.signal.aborted)setError(String(error))});
  return ()=>controller.abort();
 },[dashboardScope,isDashboard?workspace?.turns?.findLast((turn:any)=>turn.status==='succeeded')?.id:undefined]);

 const tracker=useReviewTracker(selected,workspace?.head,workspace?.uploadedDatasetVersion,canAuthor&&workspace?.permissions?.source&&workspace?.kind==='web',api,state?.user?.id);
 const [sourceSection,setSourceSection]=useState('');
 const codeSections=tracker.items.filter(i=>i.file===sourceFile&&(i.kind==='step'||i.kind==='source'||i.kind==='helper'));
 const inspectedSection=codeSections.find(i=>i.key===sourceSection);
 const inspectedSource=sourceFile==='App.tsx'?workspace?.source:workspace?.modules?.[sourceFile];
 const excerptParts=inspectedSection?[inspectedSection,...(inspectedSection.references??[])]:[];
 const sourceExcerpt=inspectedSection&&inspectedSource?excerptParts.map(part=>inspectedSource.slice(part.start,part.end)).join('\n\n'):inspectedSource;
 const fileReads=tracker.items.flatMap(item=>(item.reads??[]).filter(r=>r.file===sourceFile).map(r=>({...r,item})));
 let excerptOffset=0;
 const displayedReads=inspectedSection?excerptParts.flatMap(part=>{
  const start=part.start??0,end=part.end??0,offset=excerptOffset-start;
  excerptOffset+=end-start+2;
  return fileReads.filter(r=>r.start>=start&&r.end<=end).map(r=>({...r,start:r.start+offset,end:r.end+offset}));
 }):fileReads;


 const chartReviewAllowed=useRef(false);chartReviewAllowed.current=canAuthor;
 const maxPromptCharacters=state?.authoringLimits?.maxPromptCharacters??200000,promptTooLong=prompt.length>maxPromptCharacters;
 const recentSparks=useRecentSparks(state?.user?.id,state?.artefacts??[],selected);
 const selectedArtefact=state?.artefacts?.find((a:any)=>a.id===selected),connected=(selectedArtefact?.sourceArtefact??selected)==='knowledge',isNew=!!selectedArtefact?.sourceArtefact,canSeed=!!selectedArtefact&&!connected&&!isNew;
 const isWorkbook=workspace?.kind==='workbook'||selectedArtefact?.kind==='workbook';
 const isPresentation=isWorkbook||workspace?.kind==='presentation'||selectedArtefact?.kind==='presentation';
 const buildingPreview=active?.kind==='authoring'&&workspace?.kind==='web';
 const progressDetail=buildingPreview?buildCaption(workspace.dataAcquisition,active.events?.at(-1)?.type==='build'):'';
 const entries=(workspace?.chat??[]).map((m:any)=>m.role==='assistant'?presentMessage(m,workspace?.turns?.find((t:any)=>t.id===m.turnId||m.id===t.id+':assistant'),workspace?.head):m),latest=workspace?.turns?.at(-1),activity=active?.events?.at(-1);const latestExplained=entries.some((m:any)=>m.turnId===latest?.id&&(m.corrected||m.updatedSinceFailure));
 const pausedBuildId=(latest?.status==='paused'||latest?.status==='interrupted'&&latest.buildPlan)&&!latest.resumedBy?latest.id:undefined;
 useEffect(()=>{if(pausedBuildId)setChatRaised(true)},[pausedBuildId]);
 const timeline=chatTimeline<any,any>(entries,workspace?.turns??[],workspace?.sharedExample?.messages??[]);
 if(identityInfo?.mode==='oidc'&&!state)return <main className="signin"><Brand/><h1>Make your next Spark.</h1><p>Sign in with your {identityInfo.providerLabel??'configured'} account.</p><a href={workspaceLogin(identityInfo.loginUrl,location.search)}>Sign in with {identityInfo.providerLabel??'your provider'}</a>{error&&<p role="alert">{error}</p>}</main>;
 if(state&&explicitTarget.current===selected&&!selectedArtefact)return <main className="signin"><Brand/><h1>Spark unavailable</h1><p>This Spark is not available to your account. It may be private, removed, or shared through a published link.</p><p>Signed in as {state.user.label}. Ask the owner to grant you access and send the published viewer link.</p>{selected.startsWith('exp-')&&<p><a href={'/?spark='+selected}>Open published view</a></p>}<a href="/">Open Studio</a></main>;
 async function openChatMode(type:'edit'|'discuss',context?:{title:string;reference:string}){
  if(switchingMode.current||!workspace||(type==='edit'&&!canAuthor))return;
  const generation=epoch.current;
  switchingMode.current=true;
  try{
   if(workspace.thread?.type!==type){
    if((prompt.trim()||(questionDraft.current.key===threadKey&&questionDraft.current.text.trim()))&&!await confirmAction({title:'Discard the unsent message?',message:'Switching chats will clear the current draft message.',action:'Switch chats'}))return;
    const candidates=workspace.threads.filter((t:{type:string})=>t.type===type);
    const recent=lastModeThread.current.get(chatScope+type);
    const target=candidates.find((t:{id:string})=>t.id===recent)??candidates.at(-1)??await api('/api/chats',{artefact:selected,type,title:type==='edit'?'Edit Spark':'Ask about this Spark'});
    if(epoch.current!==generation)return;
    lastModeThread.current.set(chatScope+workspace.thread.type,workspace.thread.id);
    await switchChat(target.id,true);
   }
   if(epoch.current!==generation)return;
   setPreviewExpanded(false);setChatRaised(true);
   if(context)setStepContext(context);
   requestAnimationFrame(()=>document.querySelector<HTMLTextAreaElement>('.chat-raised > .chat .composer-area textarea:not(:disabled)')?.focus({preventScroll:true}));
  }catch(e){if(epoch.current===generation){setChatRaised(true);setError(String(e))}}
  finally{switchingMode.current=false}
 }
 const docked=(workspace?.kind==='web'||isDashboard)&&(canAuthor||workspace.thread?.type==='discuss');
 const pinKey='sparks.library.pin.'+(state?.user?.id??'');
 let pinned=false;try{pinned=pinPreference?.key===pinKey?pinPreference.value:localStorage.getItem(pinKey)==='true'}catch{pinned=pinPreference?.value??false}
 function togglePin(){setPinPreference({key:pinKey,value:!pinned});try{localStorage.setItem(pinKey,String(!pinned))}catch{}setLibraryOpen(!pinned)}
 async function chooseSpark(id:string){if(id!==selected&&!await confirmNativeNavigation())return;setLibraryOpen(false);setSelected(id)}
 const sourceDrawer=canAuthor&&chartSources?.binding===frame?.binding&&chartSources&&contentView==='preview'?chartSources:null;
 function inspectEvidence(name:string,resume?:()=>void){
  const fromPreparation=preparationOpen;
  setEvidenceReturn({scope:threadKey,preparation:fromPreparation,resume:()=>{setChartSources(null);setContentView(contentView);setPreparationOpen(fromPreparation);resume?.()}});
  setPreparationOpen(false);setChartSources(null);setContentView('dataset');
  setReviewDataset(name);
 }
 function openReviewItem(item:typeof tracker.items[number]){
  tracker.setFocusKey(item.key);
 setReviewOpen(false);
 setPreparationOpen(false);
 if(item.kind==='dataset'){setChartSources(null);setContentView('dataset');setReviewDataset(item.title)}
 if(item.kind==='step'){setInspectAnalysis(null);setInspectFlow({id:item.preparation!,step:item.step!});setPreparationOpen(true)}
 if(item.kind==='source'||item.kind==='helper'){setSourceFile(item.file!);setSourceSection(item.key);setContentView('source')}
 if(item.kind==='python'){setInspectFlow(null);setInspectAnalysis(item.analysis!);setPreparationOpen(true)}
 }
 return <ReviewContext.Provider value={{...tracker,openItem:openReviewItem}}>{adminOpen&&<AdminWorkspace initialSection={adminSection} onClose={()=>{setAdminOpen(false);requestAnimationFrame(()=>railRef.current?.querySelector<HTMLButtonElement>('[aria-label="Admin"]')?.focus());const url=new URL(location.href);url.searchParams.delete('authentication');url.searchParams.delete('authenticationError');history.replaceState(null,'',url);void refresh(true);setFrameEpoch(n=>n+1)}} onAccessChanged={()=>location.reload()}/>}<div className="studio" hidden={adminOpen} inert={adminOpen}>

{connectionsOpen&&<ConnectionsDialog onConfigure={state?.isAdmin?()=>{setConnectionsOpen(false);setAdminSection('connectors');setAdminOpen(true)}:undefined} onClose={()=>{setConnectionsOpen(false);const u=new URL(location.href);u.searchParams.delete('connections');u.searchParams.delete('connectionError');history.replaceState(null,'',u);void refresh(true)}}/>}{reviewOpen&&workspace?.kind!=='web'&&<LegacyReviewDialog onClose={()=>setReviewOpen(false)} onStart={v=>void startReview(v)}/>}{reviewOpen&&workspace?.kind==='web'&&<ReviewDialog onClose={()=>setReviewOpen(false)} onOpen={openReviewItem}/>}{skillsOpen&&<SkillsDialog onClose={()=>setSkillsOpen(false)}/>} {publishing&&<PublicationDialog initialSection={publicationAccess?'access':'publish'} onShareData={!isPresentation&&workspace?.recordState?.canManage&&workspace?.head?()=>{setPublicationAccess(true);setPublishing(false);setSharing(true)}:undefined} artefact={selected} onClose={()=>{setPublishing(false);setPublicationAccess(false)}}/>}{managing&&<ExperimentDetails key={managing.id} experiment={managing} sources={state?.experimentSources??[]} webSearch={{...state?.webSearch,mcpConnectors:state?.mcpConnectors??[]}} onClose={()=>setManaging(null)} onChanged={catalogueChanged} api={api}/>} {sharing&&<CollaborationSettings dashboard={isDashboard} artefact={selected} onClose={()=>{setSharing(false);if(publicationAccess)setPublishing(true)}} onApplied={sharingApplied}/>} {creating&&<NewExperiment sources={state?.experimentSources??[]} webSearch={{...state?.webSearch,mcpConnectors:state?.mcpConnectors??[]}} onClose={()=>setCreating(false)} onCreate={createExperiment}/>}<nav ref={railRef} className={'spark-rail library-rail'+(pinned?' pinned':'')} aria-label="Workspace navigation" onPointerEnter={e=>{if(e.pointerType==='mouse')setLibraryOpen(true)}} onPointerLeave={e=>{if(!e.currentTarget.contains(document.activeElement))setLibraryOpen(false)}} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setLibraryOpen(false)}} onFocus={()=>setLibraryOpen(true)} onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.querySelector<HTMLButtonElement>('.rail-brand')?.focus();setLibraryOpen(false)}}}>
 <div className="rail-surface" data-revealed={libraryOpen||accountOpen}><div className="library-heading"><button aria-label="Open Spark library" className="rail-brand" onClick={()=>setLibraryOpen(true)}><SparkMark/><span>Spark library</span></button><button className="library-pin" aria-label={pinned?'Unpin library':'Pin library'} aria-pressed={pinned} onClick={togglePin}><Pin size={16}/></button></div>
 {state?.user?.editor&&<button className="rail-create" aria-label="New Spark" onClick={()=>setCreating(true)}><Plus/><span>New Spark</span></button>}
 <RecentSparkButtons items={recentSparks} selected={selected} onSelect={chooseSpark}/>
 <div className="full-library"><ExperimentList items={state?.artefacts??[]} deleted={state?.deletedArtefacts??[]} selected={selected} onSelect={chooseSpark} onManage={setManaging} api={api} onChanged={catalogueChanged}/></div><div className="rail-settings"><button aria-label="Skills" onClick={()=>setSkillsOpen(true)}><BookOpen/><span>Skills</span></button><button aria-label="Connections" onClick={()=>setConnectionsOpen(true)}><Plug/><span>Connections</span></button>{state?.isAdmin&&<button aria-label="Admin" onClick={()=>{setAdminSection('users');setAdminOpen(true)}}><Settings2/><span>Admin</span></button>}</div><div className="rail-profile">
 <Menu.Root open={accountOpen} onOpenChange={setAccountOpen}>
  <Menu.Trigger asChild><button type="button" aria-label="Account menu" className="rail-profile-trigger"><i aria-hidden="true"><UserRound size={16}/></i><span>{state?.user?.label||'Account'}</span><ChevronsUpDown aria-hidden="true"/></button></Menu.Trigger>
  <Menu.Portal><Menu.Content className="studio-command-menu rail-profile-menu" side="top" align="start" sideOffset={6} collisionPadding={8} aria-label="Account">
   {identityInfo?.mode==='oidc'?<><Menu.Label>Signed in as {state?.user?.label}</Menu.Label>{identityInfo.legacySourceLogin&&<Menu.Item asChild><a href="/auth/login">Reconnect CC Brain</a></Menu.Item>}<Menu.Item onSelect={()=>void api('/api/logout',{}).then(()=>location.reload())}>Sign out</Menu.Item></>:<><Menu.Label>Development identity</Menu.Label><Menu.RadioGroup value={state?.user?.id??''} onValueChange={value=>void login(value)}>
    {Object.entries({full:'Full access · editor',restricted:'Technology only · viewer'}).map(([value,label])=><Menu.RadioItem key={value} value={value} disabled={busy}>{label}<Menu.ItemIndicator><Check size={14}/></Menu.ItemIndicator></Menu.RadioItem>)}
   </Menu.RadioGroup></>}<AppearancePicker menu/>
  </Menu.Content></Menu.Portal>
 </Menu.Root></div></div></nav><div className="body"><div className={'panels'+(previewExpanded?' preview-expanded':'')+(docked?' web-workbench '+(leftDock?'left-dock':'floating-chat'):'')+(chatRaised?' chat-raised':'')+(docked&&chatOnly?' chat-only':'')}><section className="chat" onClickCapture={e=>{if(docked&&!leftDock&&!chatRaised&&e.target instanceof HTMLTextAreaElement&&e.target.closest('.composer-area'))setChatRaised(true)}} onFocusCapture={e=>{if(docked&&!leftDock&&e.target instanceof HTMLTextAreaElement&&e.currentTarget.contains(e.target)&&e.target.closest('.composer-area'))setChatRaised(true)}} onKeyDown={e=>{if(docked&&(!leftDock||chatOnly)&&chatRaised&&e.key==='Escape'&&e.target instanceof HTMLTextAreaElement&&e.currentTarget.contains(e.target)&&e.target.closest('.composer-area')){e.preventDefault();collapseChat()}}} onSubmitCapture={()=>setChatRaised(true)}>{docked&&!leftDock&&!chatRaised&&<Menu.Root><Menu.Trigger asChild><button type="button" className="compact-chat-mark" ref={button=>{if(button&&focusCollapsedChat.current){focusCollapsedChat.current=false;button.focus({preventScroll:true})}}} aria-label="Choose chat mode" title="Choose chat mode"><SparkMark/><ChevronDown size={10}/></button></Menu.Trigger><Menu.Portal><Menu.Content className="studio-command-menu" side="top" align="start" sideOffset={8} aria-label="Chat mode">{(['discuss','edit'] as const).filter(type=>type!=='edit'||canAuthor).map(type=><Menu.Item key={type} onSelect={()=>void openChatMode(type)}>{type==='edit'?'Edit':'Ask'}{workspace?.thread?.type===type&&<Check size={13} aria-label="Current mode"/>}</Menu.Item>)}<Menu.Separator className="chat-layout-separator"/>{chatLayoutOptions}</Menu.Content></Menu.Portal></Menu.Root>}{docked&&stepContext&&<div className="step-context"><span>{stepContext.title}</span><button aria-label="Remove calculation context" onClick={()=>setStepContext(null)}>×</button></div>}{docked&&<div className="dock-heading"><strong>{workspace?.thread?.type==='discuss'?'Discuss this Spark':'Edit this Spark'}</strong>
 {active&&<small>Working…</small>}
 <Menu.Root><Menu.Trigger asChild><button type="button" className="dock-placement chat-layout-trigger" aria-label="Chat options" title="Chat options"><PanelTop size={15} aria-hidden="true"/><ChevronDown size={11} aria-hidden="true"/></button></Menu.Trigger>
 <Menu.Portal><Menu.Content className="studio-command-menu" side="top" align="end" sideOffset={6} aria-label="Chat options">{isDashboard&&<><Menu.Item onSelect={()=>void openChatMode('discuss')}>Ask</Menu.Item>{canAuthor&&<Menu.Item onSelect={()=>void openChatMode('edit')}>Edit</Menu.Item>}<Menu.Separator className="chat-layout-separator"/></>}{chatLayoutOptions}</Menu.Content></Menu.Portal></Menu.Root></div>}<div className="panel-head conversation-toolbar"><div className="workspace-identity"><h1 title={selectedArtefact?.title}>{selectedArtefact?.title??'Sparks'}</h1>{selectedArtefact?.canManage&&<button className="edit-experiment" aria-label="Spark settings" title="Spark settings" onClick={()=>setManaging(selectedArtefact)}>✎</button>}{selectedArtefact?.tags?.length>0&&<span className="workspace-tags" title={selectedArtefact.tags.join(', ')}>{selectedArtefact.tags.join(' · ')}</span>}</div><span className="private">{workspace?.sharedExample?.messages?.length?'◉ New replies are private':'◉ Only you'}</span></div>{canAuthor&&<ArtefactFilePanel chatDrop={isDashboard||workspace?.thread?.type!=='discuss'} onInspectPreparation={Object.values(workspace?.modules??{}).some(code=>typeof code==='string'&&code.includes('definePreparation'))?()=>{setInspectAnalysis(null);setPreparationOpen(true)}:undefined} coverageState={workspace?.dataAcquisition} inventoryVersion={JSON.stringify([workspace?.uploadedDatasetVersion,workspace?.dataAcquisition?.originals?.at(-1)?.fileId])} onContent={setTabContent} sourceNames={sourceDrawer?.names} key={selected+(sourceDrawer?':chart':'')} artefact={selected} api={api} disabled={!!active} pane={sourceDrawer?chartPane:datasetHost} paneMode={filesOpen?'files':'dataset'} onInspectAnalysis={name=>{setInspectAnalysis(name);setPreparationOpen(true)}} editAnalysis={editAnalysis} onEditOpened={()=>setEditAnalysis(null)} reviewName={reviewDataset} onReviewOpened={()=>setReviewDataset(null)} onFiles={()=>setContentView('files')} onBusy={value=>setUploading(current=>{const next=new Set(current);if(value)next.add(selected);else next.delete(selected);return next})}/>}{workspace&&!previewExpanded&&(!docked||chatRaised)&&<ChatPicker key={chatScope} artefact={selected} current={workspace.thread?.id??'original'} threads={workspace.threads??[]} canEdit={canAuthor} canShareOriginal={!!selectedArtefact?.canManage} api={api} onSelect={(id,deleted)=>void switchChat(id,deleted)}/>}
 {workspace?.thread?.type==='discuss'?<Discussion promotedIds={dashboard.scope===dashboardScope?dashboard.promotedIds:[]} onAddToDashboard={canAuthor&&dashboardScope&&dashboard.scope===dashboardScope?async messageId=>{
 const generation=epoch.current;
 await dashboardUpdate.current;
 await api('/api/dashboard-layout',{artefact:selected,action:'promote',messageId,chatId:workspace.thread.id});
 if(epoch.current!==generation)return;
 await loadDashboard();
 setContentView('preview');
 }:undefined} initialDraft={questionDraft.current.key===threadKey?questionDraft.current.text:''} onDraft={text=>{questionDraft.current={key:threadKey,text}}} stepReference={stepContext?.reference} clearReference={()=>setStepContext(null)} key={chatScope+workspace.thread.id} artefact={selected} chat={workspace.thread.id} api={api} onReviewDataset={canAuthor&&workspace.permissions.source?inspectEvidence:undefined}/>:<><div className="messages" ref={messagesPanel} onScroll={()=>{if(messagesPanel.current)followChat.current=messagesPanel.current.scrollHeight-messagesPanel.current.scrollTop-messagesPanel.current.clientHeight<80}}>{workspace?.thread?.type==='edit'&&canAuthor&&<Discussion historyOnly key={threadKey} artefact={selected} chat={workspace.thread.id} api={api} onReviewDataset={workspace.permissions.source?inspectEvidence:undefined}/>}{new URLSearchParams(location.search).has('identityVerified')&&<p role="status">Your sign-in for the proposed provider is verified. Your active sign-in has not changed.</p>}{new URLSearchParams(location.search).get('authenticationError')&&<p role="alert">{new URLSearchParams(location.search).get('authenticationError')}</p>}{identityInfo?.mode==='oidc'&&selected==='knowledge'&&!selectedArtefact?.owner&&<p className="source-change-notice">Choose <button type="button" onClick={()=>setCreating(true)}>New Spark</button> to create a named Spark you can edit and share.</p>}{workspace?.dataSources?.change?.revision&&workspace.dataSources.change.revision===workspace.head&&<p className="source-change-notice" role="status">{workspace.dataSources.change.kind==='web-search'?'Web search settings updated.':'Data sources changed. Existing queries may need updating—ask Pi to adapt this Spark.'}</p>}{workspace?.sharedExample?.messages?.length>0&&<SharedExperimentChat key={selected+':'+workspace.sharedExample.id} example={workspace.sharedExample} renderVisual={visual=><Visual visual={visual} shared/>}/>}{!state?<div className="welcome"><div className="welcome-mark" aria-hidden="true"><SparkMark/></div><h2>A small idea.<br/>A working Spark.</h2><p>Select a development test user in the sidebar to start the fixture-backed spike.</p></div>:timeline.length===0&&workspace?.sharedExample?.messages?.length>0?<p className="private-chat-start">Your private conversation starts here.</p>:timeline.length===0?<div className="welcome"><div className="welcome-mark" aria-hidden="true"><SparkMark/></div><h2>Explore. Build.<br/>Make it yours.</h2><p>{!state.artefacts.length?'Create a Spark to start from your brief or choose the connectors you want to use.':isPresentation?'Describe your presentation, paste content, or connect sources for Pi to research.':connected?isNew?'Tell Pi what you want to explore. It can search CC Brain and help choose the right information.':'Ask Pi to build a view of the connected source documents.':isNew?selectedArtefact?.sourceArtefact==='none'?'Describe your tool or paste a brief. No data source is connected.':'Describe the view or tool you want to build from this collection.':'Ask Pi to create an analytical app, or load a deterministic example to inspect the runtime.'}</p><button type="button" className="welcome-connect" disabled={busy||!!active} hidden={!state?.user?.editor} onClick={()=>selectedArtefact?.canManage?setManaging(selectedArtefact):setCreating(true)}>Data connectors</button><div className="suggestion">{isPresentation?'Try: Create a six-slide presentation introducing our new approach.':connected?isNew?'Try: Find the relevant project emails and documents, then help me build a timeline.':'Try: Show the connected Example project documents with readable source text.':selectedArtefact?.sourceArtefact==='none'?'Try: Turn this brief into an interactive checklist.':(selectedArtefact?.sourceArtefact??selected)==='timeline'?'Try: Show a project timeline with source messages and a playbook.':'Try: Build a dashboard comparing company revenues in FY2025, with a sector filter.'}</div></div>:timeline.map(item=>{
  if(item.kind==='turn'){
   const t=item.turn;
   if(t.status==='running')return <React.Fragment key={t.id}><WebBuildPlan plan={live?.id===t.id&&live.buildPlan?live.buildPlan:t.buildPlan} running/><ActivityPanel running started={t.started} status={t.status} progress={live?.id===t.id&&(live.progress?.sequence??0)>=(t.progress?.sequence??0)?live.progress:t.progress} phase={live?.phase??activity?.text} usage={t.usage}/></React.Fragment>;
   return <TurnOutcome key={t.id} turn={t} onResume={canAuthor?resumeBuild:undefined} resumeDisabled={busy||!!active}/>;
  }
  const m=item.message;
  return <article className={'message '+m.role} key={m.id}><div className="message-role">{m.role==='user'?'YOU':'SPARKS'}<span>{m.revision?m.revision.slice(0,7):''}</span></div>{m.role==='user'?<p>{m.text}</p>:<><WebBuildPlan plan={m.buildPlan}/>{(m.turnUsage||m.activity&&(m.activity.messages?.length>0||m.activity.steps?.length>0))&&<ActivityPanel progress={m.activity} earlierAttempt={m.updatedSinceFailure} status={m.outcome==='failed'?'failed':undefined} durationMs={m.durationMs} usage={m.turnUsage}/>}<div className="final-answer">{m.corrected&&<small className="response-clarification">Clarification</small>}{m.outcome==='edit'&&<p className="applied-notice">Applied automatically to the preview</p>}{m.outcome==='data'&&<p className="applied-notice">Selected information updated</p>}{m.outcome==='review'&&<p className="reply-notice">Review only · preview unchanged</p>}{m.outcome==='answer'&&<p className="reply-notice">Reply only · preview unchanged</p>}<MarkdownMessage text={m.text} foldContext={!m.outcome||m.legacy}/>{m.outcome==='review'&&m.review?.issues?.length>0&&canAuthor&&<button disabled={!!active||busy} onClick={()=>void submit(undefined,false,'Fix these findings from the Spark review (check the current source first):\n'+m.review.issues.map((x:string)=>'- '+x).join('\n'),'edit')}>Apply fixes</button>}</div></>}{m.visual&&<Visual visual={m.visual}/>}</article>;
 })}{error&&<p className="error" role="alert">{error}</p>}</div><div className="composer-area"><div className="quick-actions" hidden={!selectedArtefact||connected||selectedArtefact?.sourceArtefact==='none'||((selectedArtefact?.sourceArtefact??selected)==='timeline')}><button disabled={!state||!!active} onClick={()=>void visual('bar')}>↗ Private chart</button><button disabled={!state||!!active} onClick={()=>void visual('table')}>▤ Private table</button></div><div className="composer-editor"><AcquisitionPanel state={workspace?.dataAcquisition} disabled={busy||!!active} onDecision={(proposal,action)=>void decideSearchData(proposal,action)}/><form id="chat-composer" onSubmit={e=>void submit(e)}><textarea aria-label="Message" placeholder={canAuthor?'Describe what you want to build or change…':'Use the private chart/table actions to explore permitted data.'} value={prompt} onChange={e=>setPrompt(e.target.value)} disabled={!canAuthor||!!active||uploading.has(selected)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void submit()}}}/></form><div className="composer-bottom">{canAuthor&&<ModelPicker key={selected+state.user.id} artefact={selected} disabled={!!active||busy}/>}{active&&active.kind!=='manual'?<button type="button" className="send stop" onClick={()=>void stop()}>Stop</button>:<button type="submit" form="chat-composer" aria-label="Send message" className="send" disabled={!canAuthor||!!active||busy||!prompt.trim()||promptTooLong}>↑</button>}</div></div><small>Enter to send · Shift + Enter for a new line{prompt.length>12000&&<span className={promptTooLong?'prompt-limit exceeded':'prompt-limit'}>{prompt.length.toLocaleString()} / {maxPromptCharacters.toLocaleString()} characters</span>}</small>{promptTooLong&&<p role="alert" className="composer-limit-error">Message exceeds the {maxPromptCharacters.toLocaleString()} character limit. Split it into smaller messages; your draft is kept.</p>}</div></>}</section><section className="preview">{workspace?.provisionalData?.length>0&&<button type="button" className="provisional-workspace-badge" onClick={()=>setContentView('dataset')}>Provisional search data · Review</button>}<WorkspaceToolbar chatAction={workspace&&(previewExpanded||(docked&&!chatRaised))&&<ChatPicker toolbar key={chatScope} artefact={selected} current={workspace.thread?.id??'original'} threads={workspace.threads??[]} canEdit={canAuthor} canShareOriginal={!!selectedArtefact?.canManage} api={api} onSelect={(id,deleted)=>void switchChat(id,deleted)}/>} reviewTotal={tracker.items.length} outstanding={tracker.items.filter(i=>i.status!=='approved').length} hasFiles={tabContent?.artefact===selected&&tabContent.files} hasDatasets={!!workspace?.dataAcquisition?.plan||(tabContent?.artefact===selected&&tabContent.datasets)} view={sourceDrawer?'dataset':contentView} canAuthor={canAuthor} sourceAllowed={!!workspace?.permissions?.source} canManage={!!selectedArtefact?.canManage} head={!!workspace?.head} kind={workspace?.kind??'web'} busy={!!active||busy} logicOpen={preparationOpen} expanded={previewExpanded} title={selectedArtefact?.title??''} status={<>{!isPresentation&&workspace?.dataPolicy&&<details className="preview-data-menu" key={selected}><summary>Data · {dataFreshnessLabel(workspace.dataPolicy)}</summary><div className="preview-data-popover"><DataPolicyControl policy={workspace.dataPolicy} disabled={!workspace?.permissions?.edit||!!active} onUpdate={async settings=>{const generation=epoch.current;await api('/api/source-data-settings',{artefact:selected,...settings});if(generation===epoch.current)await refresh(true)}}/></div></details>}{!workspace?.recordState?.canManage&&workspace?.recordState?.types?.length>0&&<details className="preview-data-menu"><summary>Saved data</summary><div className="preview-data-popover">{workspace.recordState.types.map((t:any)=><p key={t.type}><strong>{t.type.replace(/[_-]/g,' ')}</strong><br/>{t.scope==='shared'?t.canWrite?'Shared · editable':'Shared · read only':'Personal'}</p>)}</div></details>}</>} recordNotice={recordNotice} canShareData={!isPresentation&&!!workspace?.recordState?.canManage&&(isDashboard||!!workspace?.head)} onView={async view=>{if(view!==contentView&&!await confirmNativeNavigation())return;setEvidenceReturn(null);setChartSources(null);setPreparationOpen(false);setInspectFlow(null);setContentView(view)}} onLogic={()=>{setInspectAnalysis(null);setPreparationOpen(true)}} onReview={()=>setReviewOpen(true)} onPublish={()=>setPublishing(true)} onShareData={()=>setSharing(true)} onExpand={()=>setPreviewExpanded(v=>!v)} onRefresh={()=>setFrameEpoch(n=>n+1)} onSettings={()=>setManaging(selectedArtefact)}/> {evidenceReturn?.scope===threadKey&&(sourceDrawer||datasetOpen)&&<button className="evidence-return" onClick={()=>{evidenceReturn.resume();setEvidenceReturn(null)}}>← Back to calculation</button>} {sourceDrawer&&!preparationOpen&&<ChartSourceDrawer title={sourceDrawer.title} exact={sourceDrawer.exact} setPane={setChartPane} onClose={()=>{setChartSources(null);setEvidenceReturn(null)}}/>}
 {(workspace?.kind==='web'||isDashboard)&&canAuthor&&filePaneOpen&&!preparationOpen&&<nav className="source-switch studio-segments" aria-label="Source views">{(['dataset','files'] as const).map(v=><button key={v} aria-pressed={contentView===v} onClick={()=>setContentView(v)}>{v==='dataset'?'Datasets':'Files'}</button>)}</nav>}
 {(preparationOpen||(evidenceReturn?.scope===threadKey&&evidenceReturn.preparation))&&workspace?.permissions?.source&&<div className="preparation-frame" hidden={!preparationOpen}><PreparationReview onAskStep={docked?(title,reference)=>void openChatMode('discuss',{title,reference}):undefined} key={selected+workspace.head} artefact={selected} revision={workspace.head} traces={preparationTraces.filter(t=>t.dataVersion===workspace?.dataVersion&&t.datasetVersion===workspace?.uploadedDatasetVersion)} api={api} initialFlow={inspectFlow} initialAnalysis={inspectAnalysis} onEditAnalysis={name=>{setPreparationOpen(false);setInspectFlow(null);setEditAnalysis(name);setContentView('dataset')}} onOpenDataset={name=>inspectEvidence(name)} onClose={()=>{setInspectFlow(null);setPreparationOpen(false)}}/></div>}<div hidden={preparationOpen||!!sourceDrawer} className={'preview-canvas'+(databaseOpen?' database-canvas':'')}>{!showDashboard&&(frameRefreshing||frame&&(loadedBinding!==frame.binding||previewReads.binding===frame.binding||blockingRead===frame.binding))&&contentView==='preview'&&!previewError&&<PreviewProgress key={'loading-'+(frame?.binding??'opening')} delayed reading={!!frame&&blockingRead===frame.binding} compact={!!frame&&loadedBinding===frame.binding&&blockingRead!==frame.binding}/>}{!showDashboard&&previewError&&contentView==='preview'&&<div role="alert" className="preview-runtime-error"><strong>The preview encountered an error.</strong><p>{previewError}</p>{canAuthor&&<button disabled={!!active||busy} onClick={()=>void submit(undefined,false,'Fix this runtime error in the current preview: '+previewError,'edit')}>Fix preview</button>}</div>}{filePaneOpen&&canAuthor?<div className="dataset-pane-host" ref={setDatasetHost}/>:outlineOpen&&isPresentation?<DocumentOutline key={selected} artefact={selected} canEdit={canAuthor} onSaved={()=>void refresh()} onRequest={message=>{if(active||busy)setPrompt(message);else void submit(undefined,false,message,'edit')}}/>:databaseOpen?<div className="database-pane" role="region" aria-label="Spark database"><DatabaseInspector key={selected+state?.user?.id} artefact={selected} onReviewDataset={name=>{setReviewDataset(name);setContentView('dataset')}}/></div>:historyOpen&&workspace?.permissions?.source?<History key={selected+state.user.id+workspace.head} artefact={selected} head={workspace.head} kind={workspace.kind} canEdit={!!workspace.permissions.edit} busy={!!active} onActivate={()=>{setContentView('preview');void refresh()}}/>:sourceOpen&&workspace?.permissions?.source?<div className="web-source"><div className="source-review-toolbar"><select aria-label="Source file" value={sourceFile} onChange={e=>{setSourceFile(e.target.value);setSourceSection('')}}>{['App.tsx',...Object.keys(workspace?.modules??{})].map(path=><option key={path}>{path}</option>)}</select>{!!codeSections.length&&<select aria-label="Code section" value={inspectedSection?.key??''} onChange={e=>setSourceSection(e.target.value)}><option value="">Whole file</option>{codeSections.map(i=><option key={i.key} value={i.key}>{i.title} · {i.status==='approved'?'Signed off':i.status==='changes'?'Changes requested':'Needs review'}</option>)}</select>}{inspectedSection&&<ReviewControl itemKey={inspectedSection.key} revision={workspace.head}/>}{inspectedSection?.description&&<small>{inspectedSection.description}</small>}</div>{(!inspectedSection&&codeSections.length>0)||displayedReads.length>0?<WholeFileReview key={sourceFile+sourceSection} source={sourceExcerpt??''} file={sourceFile} revision={workspace.head} sections={inspectedSection?[]:codeSections} reads={displayedReads} onOpenDataset={name=>{setReviewDataset(name);setContentView('dataset')}}/>:<pre key={sourceFile+sourceSection} className="source" tabIndex={0} aria-label={sourceFile+' source code'}>{sourceExcerpt}</pre>}</div>:isWorkbook?<WorkbookPreview key={selected+frameEpoch} artefact={selected} revision={workspace?.head??null} project={workspace?.project} canEdit={canAuthor} busy={!!active||busy} onSaved={()=>void refresh()}/>:isPresentation?<PresentationPreview key={selected+frameEpoch} artefact={selected} revision={workspace?.head??null} project={workspace?.project} canEdit={canAuthor} busy={!!active||busy} onImported={()=>void refresh()}/>:showDashboard?<DashboardExperiment key={dashboardScope} artefact={selected} canEdit={canAuthor&&!!dashboardScope&&dashboard.scope===dashboardScope} cards={dashboard.scope===dashboardScope?dashboard.cards:[]} onReviewDataset={canAuthor?inspectEvidence:undefined}
 onNew={()=>{setStepContext(null);void openChatMode('discuss')}} onSelectCard={card=>{
  const title=card.title??calculationTitle(card.calculation);
  const {intent,columns,inputs}=card.calculation.recipe;
  void openChatMode('discuss',{title:'Card · '+title,reference:'Dashboard card: '+title+'. Calculation: '+intent+' Columns: '+columns.map(column=>column.key).join(', ')+'. Inputs: '+inputs.map(input=>input.query?.name??input.name).join(', ')+'.'});
 }} onChange={saveDashboardLayout}/>:frame?<iframe onLoad={()=>setLoadedBinding(frame.binding)} data-revision={frame.revision} ref={iframe} title="Spark preview" key={frame.binding} src={frame.url} sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer"/>:buildingPreview&&!frameRefreshing?<PreviewProgress building detail={progressDetail}/>:frameRefreshing?null:<div className="empty-preview"><div className="empty-grid">◫</div><h2>Your Spark starts here</h2><p>Describe what you’d like to explore.<br/>Your working Spark will appear here.</p><button className="primary" hidden={!canSeed} disabled={!state?.user?.editor||busy||!!active} onClick={()=>void submit(undefined,true)}>Load fixture example <span>↗</span></button><small>{connected?'Ask for a view of your connected documents.':isNew?'Describe your idea in the conversation.':'Deterministic example · no model call'}</small></div>}</div><footer>{buildingPreview?(frame||contentView!=='preview'?<PreviewProgress compact building detail={progressDetail}/>:null):<><span className="status-dot"/>{active?active.kind==='manual'?'Saving document…':active.kind==='review'?'Reviewing Spark…':'Updating preview…':latest?.status==='failed'&&!latestExplained?latest.kind==='manual'?'Last save failed · draft retained':latest.kind==='review'?'Review could not finish · preview unchanged':'Last build failed · working preview preserved':(frame||workspace?.project?.files?.length)?'Preview ready':'Ready to create'}</>}</footer></section></div></div></div></ReviewContext.Provider>;
}
const publishedId=new URLSearchParams(location.search).get('spark'), originalChatId=originalChatTarget(location.search);createRoot(document.getElementById('root')!).render(originalChatId?<SharedOriginalChatView artefact={originalChatId} api={api} signIn={url=>workspaceLogin(url,location.search)}/>:publishedId&&/^exp-[a-f0-9-]{36}$/.test(publishedId)?<PublishedViewer artefact={publishedId}/>:<App/>);

function ChartSourceDrawer({title,exact,setPane,onClose}:{title:string;exact:boolean;setPane:(el:HTMLDivElement|null)=>void;onClose:()=>void}){
 return <section className="source-workspace" aria-label="Data sources">
  <header><div><h2>{exact?'Data sources':'Datasets read by this dashboard'}</h2><small>{title}</small></div><button onClick={onClose} aria-label="Close data sources">Close</button></header>
  <div ref={setPane} className="chart-source-host"/>
 </section>;
}
