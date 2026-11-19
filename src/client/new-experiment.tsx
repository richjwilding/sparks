import {McpSourceOptions} from './connector-settings';
import {WebSearchOptions,type WebSearchSettings} from './web-search-options';
import React,{useEffect,useRef,useState} from 'react';

export function NewExperiment({sources,webSearch,onClose,onCreate}:{sources:any[];webSearch?:any;onClose:()=>void;onCreate:(value:any)=>Promise<void>}){
 const choices=sources.filter(s=>!s.example);
 const dialog=useRef<HTMLDialogElement>(null),[title,setTitle]=useState(''),[source,setSource]=useState(choices[0]?.id??''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [kind,setKind]=useState('web');
 const [mcpTenants,setMcpTenants]=useState<Record<string,string>>({});const [mcpSources,setMcpSources]=useState<string[]>([]);
 const [exa,setExa]=useState<WebSearchSettings>({enabled:false,searchTypes:['auto']});
 const requestId=useRef(crypto.randomUUID());
 useEffect(()=>{dialog.current?.showModal();return()=>dialog.current?.close()},[]);
 async function submit(e:React.FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');try{await onCreate({title:title.trim(),kind,sourceArtefact:source,exa,mcpSources,mcpTenants,requestId:requestId.current})}catch(e){setError(e instanceof Error?e.message:String(e));setBusy(false)}}
 return <dialog ref={dialog} className="new-experiment" aria-labelledby="new-experiment-title" onCancel={e=>{e.preventDefault();if(!busy)onClose()}}>
  <form onSubmit={e=>void submit(e)}><header className="new-spark-header"><div className="new-experiment-heading"><span className="eyebrow">A NEW START</span><button type="button" aria-label="Close new Spark" disabled={busy} onClick={onClose}>×</button></div>
   <h2 id="new-experiment-title">New Spark</h2><p>Choose a source or No data, then describe what you’d like to build in chat.</p></header><div className="spark-setup-body">
   <div className="spark-basics"><label>Spark name<input autoFocus required maxLength={100} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Project review" disabled={busy}/></label>
   <label>Spark type<select aria-label="Spark type" disabled={busy} value={kind} onChange={e=>setKind(e.target.value)}><option value="web">Web app</option><option value="presentation">Presentation · PowerPoint</option><option value="workbook">Spreadsheet · Excel</option></select></label>
   </div>{kind==='workbook'&&<p>Build an editable workbook through chat, starting from a budget recipe or a blank sheet. Source data is captured; refresh it explicitly through chat.</p>}{kind==='presentation'&&<p>Build editable slides from your brief and permitted source data. Slides capture the data used; refresh them through chat when needed.</p>}<section className="spark-data-connections" aria-label="Data connections"><div className="spark-data-heading"><h3>Data connections</h3><p>Optional. You can change these later.</p></div><div className="source-card primary-source"><label>Data source<select aria-label="Data source" required value={source} onChange={e=>setSource(e.target.value)} disabled={busy}>{choices.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
   <p className="collection-description">{choices.find(s=>s.id===source)?.description}</p>{source==='knowledge'&&<p className="brain-chat-note">Tell Pi what you want to explore. It can search CC Brain and help choose the right information in your conversation.</p>}</div><McpSourceOptions primaryConnector={source==='knowledge'?'cc-brain':undefined} available={webSearch?.mcpConnectors??[]} value={mcpSources} onChange={setMcpSources} bindings={mcpTenants} onBindings={setMcpTenants} disabled={busy}/><WebSearchOptions value={exa} onChange={setExa} disabled={busy} configured={webSearch?.configured} available={webSearch?.available} allowedTypes={webSearch?.allowedTypes}/></section><div className="new-experiment-privacy">Only you can open this Spark for now. Your conversation stays private.</div>
   {error&&<p role="alert" className="error">{error}</p>}
   </div><div className="new-experiment-actions"><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button className="primary" disabled={busy||!title.trim()||!source||(exa.enabled&&!exa.searchTypes.length)}>{busy?'Creating…':'Create Spark'}</button></div>
  </form>
 </dialog>;
}
