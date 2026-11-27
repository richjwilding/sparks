import {confirmAction,DialogHeader} from './studio-controls';
import {McpSourceOptions} from './connector-settings';
import {isExampleSpark} from './example-sparks.mjs';
import {WebSearchOptions,type WebSearchSettings} from './web-search-options';
import React,{useMemo,useState,useRef,useEffect} from 'react';
export type Experiment={id:string;kind?:string;title:string;owner?:string;tags?:string[];created?:string;sourceArtefact?:string;mcpSources?:string[];mcpTenants?:Record<string,string>;metadataVersion?:number;dataVersion?:number;exa?:WebSearchSettings;canManage?:boolean;deletedAt?:string};
const recentLimit=6;
export function useRecentSparks(user:string|undefined,items:Experiment[],selected:string){
 const [visits,setVisits]=useState<{user:string;ids:string[]}>({user:'',ids:[]});
 const available=items.some(item=>item.id===selected);
 useEffect(()=>{
  if(!user||!available)return;
  const key='sparks.recent.'+user;
  let stored:string[]=[];
  try{
   const raw:unknown=JSON.parse(localStorage.getItem(key)??'[]');
   if(Array.isArray(raw))stored=raw.filter((id):id is string=>typeof id==='string');
  }catch{/* Storage can be unavailable in a private browser. */}
  const ids=[selected,...stored.filter(id=>id!==selected)].slice(0,recentLimit);
  try{localStorage.setItem(key,JSON.stringify(ids))}catch{/* Keep this session usable. */}
  setVisits(previous=>{
   if(stored.length||previous.user!==user)return {user,ids};
   return {user,ids:[selected,...previous.ids.filter(id=>id!==selected)].slice(0,recentLimit)};
  });
 },[user,selected,available]);
 const byId=new Map(items.map(item=>[item.id,item]));
 const recent=(visits.user===user?visits.ids:[]).flatMap(id=>byId.get(id)??[]);
 // Fill a new browser's unused shortcuts with the newest available Sparks.
 const newest=items.filter(item=>item.created&&!recent.includes(item)).sort((a,b)=>b.created!.localeCompare(a.created!));
 return [...recent,...newest].slice(0,recentLimit);
}
export function RecentSparkButtons({items,selected,onSelect}:{items:Experiment[];selected:string;onSelect:(id:string)=>void}){
 return <div className="rail-shortcuts" role="group" aria-label="Recent Sparks">{items.map(item=>{
  const words=item.title.trim().split(/\s+/);
  const initials=(words.length>1?words[0].slice(0,1)+words[1].slice(0,1):words[0].slice(0,2)).toUpperCase();
  return <button key={item.id} title={item.title} aria-label={'Open '+item.title} aria-current={item.id===selected?'page':undefined} onClick={()=>onSelect(item.id)}><b aria-hidden="true">{initials}</b><span>{item.title}</span></button>;
 })}</div>;
}
export function ExperimentList({items,deleted,selected,onSelect,onChanged,onManage,api}:{items:Experiment[];deleted:Experiment[];selected:string;onSelect:(id:string)=>void;onChanged:()=>Promise<void>;onManage:(a:Experiment)=>void;api:(path:string,body:unknown)=>Promise<any>}){
 const [search,setSearch]=useState(''),[sort,setSort]=useState('newest'),[tag,setTag]=useState(''),[trash,setTrash]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const source=trash?deleted:items.map(a=>a.sourceArtefact?a:{...a,title:({technology:'Technology scope',timeline:'Project timeline',knowledge:'CC Brain workspace'} as Record<string,string>)[a.id]??a.title}),allTags=[...new Set(source.flatMap(a=>a.tags??[]))].sort();
 const visible=useMemo(()=>source.filter(a=>(!tag||a.tags?.includes(tag))&&[a.title,...(a.tags??[])].join(' ').toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>sort==='name'?a.title.localeCompare(b.title):sort==='oldest'?(a.created??'').localeCompare(b.created??''):(b.created??'').localeCompare(a.created??'')||a.title.localeCompare(b.title)),[source,search,tag,sort]);
 async function restore(a:Experiment){setBusy(true);setError('');try{await api('/api/experiments/manage',{artefact:a.id,action:'restore',expectedVersion:a.metadataVersion??0,requestId:crypto.randomUUID()});await onChanged()}catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}}
 const renderItem=(a:Experiment)=><div className={'experiment-item '+(selected===a.id&&!trash?'current':'')} key={a.id}>{trash?<div className="experiment-trash-title"><strong>{a.title}</strong><button disabled={busy} onClick={()=>void restore(a)}>Restore</button></div>:<><button className={'nav-item '+(selected===a.id?'selected':'')} onClick={()=>onSelect(a.id)} title={a.title}><span aria-hidden="true">{isExampleSpark(a)?'◫':'◇'}</span><span className="experiment-title">{a.title}{!!a.tags?.length&&<small>{a.tags.join(' · ')}</small>}</span></button>{a.canManage&&<button className="experiment-menu" aria-label={'Manage '+a.title} title="Manage Spark" onClick={()=>onManage(a)}>⋯</button>}</>}</div>;
 return <div className="experiment-browser"><div className="experiment-search"><input aria-label="Search Sparks" placeholder="Search Sparks…" value={search} onChange={e=>setSearch(e.target.value)}/><div className="experiment-filters"><select aria-label="Sort Sparks" value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name A–Z</option></select><select aria-label="Filter by tag" value={tag} onChange={e=>setTag(e.target.value)}><option value="">All tags</option>{allTags.map(t=><option key={t}>{t}</option>)}</select></div><button className="trash-toggle" aria-pressed={trash} onClick={()=>{setTrash(!trash);setTag('')}}>{trash?'← Sparks':`Trash (${deleted.length})`}</button></div><nav className="experiment-scroll" aria-label={trash?'Trashed Sparks':'Sparks'}>{visible.length===0&&<p className="experiment-empty">{search||tag?'No matching Sparks.':trash?'Trash is empty.':'No Sparks yet.'}</p>}{visible.filter(a=>trash||!isExampleSpark(a)).map(renderItem)}{!trash&&visible.some(isExampleSpark)&&<details className="examples-disclosure"><summary>Examples <span>{visible.filter(isExampleSpark).length}</span></summary><div>{visible.filter(isExampleSpark).map(renderItem)}</div></details>}</nav>{error&&<p role="alert">{error}</p>}</div>;
}

export function ExperimentDetails({experiment,sources=[],webSearch,onClose,onChanged,api,renameOnly=false}:{renameOnly?:boolean;experiment:Experiment;sources?:any[];webSearch?:any;onClose:()=>void;onChanged:()=>Promise<void>;api:(path:string,body:unknown)=>Promise<any>}){
 const dialog=useRef<HTMLDialogElement>(null),[title,setTitle]=useState(experiment.title),[tags,setTags]=useState((experiment.tags??[]).join(', ')),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [mcpTenants,setMcpTenants]=useState<Record<string,string>>(experiment.mcpTenants??{});const [mcpSources,setMcpSources]=useState<string[]>(experiment.mcpSources??[]);const [source,setSource]=useState(experiment.sourceArtefact??'none'),[exa,setExa]=useState<WebSearchSettings>(experiment.exa??{enabled:false,searchTypes:['auto']});const sourcesChanged=JSON.stringify(mcpTenants)!==JSON.stringify(experiment.mcpTenants??{})||JSON.stringify(mcpSources)!==JSON.stringify(experiment.mcpSources??[])||source!==experiment.sourceArtefact||JSON.stringify(exa)!==JSON.stringify(experiment.exa??{enabled:false,searchTypes:['auto']});
 useEffect(()=>{dialog.current?.showModal();return()=>dialog.current?.close()},[]);
 async function change(action:string){if(action==='trash'&&!await confirmAction({title:'Move “'+experiment.title+'” to trash?',message:'The Spark, its chat and saved data can be restored from the library.',action:'Move to trash'}))return;setBusy(true);setError('');try{await api('/api/experiments/manage',{artefact:experiment.id,action,expectedVersion:experiment.metadataVersion??0,requestId:crypto.randomUUID(),...(action==='update'?{title,tags:tags.split(',').map(t=>t.trim()).filter(Boolean),...(sourcesChanged?{sourceSettings:{sourceArtefact:source,exa,mcpSources,mcpTenants,expectedDataVersion:experiment.dataVersion??0}}:{})}:{})});await onChanged();onClose()}catch(e){setError(e instanceof Error?e.message:String(e));setBusy(false)}}
 return <dialog ref={dialog} className="experiment-dialog" aria-labelledby="manage-experiment-heading" onCancel={e=>{e.preventDefault();if(!busy)onClose()}}><DialogHeader id="manage-experiment-heading" title={renameOnly?'Edit title and tags':'Spark settings'} disabled={busy} close={onClose}/><form onSubmit={e=>{e.preventDefault();void change('update')}}><label>Title<input autoFocus aria-label="Spark name" maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Tags<input aria-label="Spark tags" placeholder="project, research" value={tags} onChange={e=>setTags(e.target.value)}/></label><p>Separate tags with commas. Tags and names are visible to this Spark’s collaborators.</p>{!renameOnly&&<><label>Data source<select aria-label="Data source" value={source} onChange={e=>setSource(e.target.value)} disabled={busy}>{!sources.some(s=>s.id===source)&&<option value={source}>{source==='knowledge'?'CC Brain':source}</option>}{sources.map(s=><option value={s.id} key={s.id}>{s.label}</option>)}</select></label><McpSourceOptions primaryConnector={source==='knowledge'?'cc-brain':undefined} available={webSearch?.mcpConnectors??[]} value={mcpSources} onChange={setMcpSources} bindings={mcpTenants} onBindings={setMcpTenants} disabled={busy}/><WebSearchOptions value={exa} onChange={setExa} disabled={busy} configured={webSearch?.configured} available={webSearch?.available} allowedTypes={webSearch?.allowedTypes}/>{sourcesChanged&&<p className="source-change-note">Changing sources keeps your files, code, chat and saved data. Changing the primary source clears its old document selection and snapshot pointer. Pi may need to adapt the Spark’s queries. Published versions keep their published source settings until you republish.</p>}</>}{error&&<p role="alert">{error}</p>}<div className="experiment-dialog-actions"><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button className="primary" disabled={busy||!title.trim()||(exa.enabled&&!exa.searchTypes.length)}>Save changes</button></div></form>{!renameOnly&&<div className="experiment-delete"><p>Move to Trash to remove it from the list. Its chat, history and saved data are retained, and you can restore it.</p><button disabled={busy} onClick={()=>void change('trash')}>Move to Trash</button></div>}</dialog>;
}
