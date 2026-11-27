import React,{useEffect,useState} from 'react';

const tasks={build:'Build and editing chat',chat:'Discussion chat',explanation:'Explanations and calculation checks',extraction:'Document extraction',analysis:'General analysis'};
const providers={openrouter:'OpenRouter',fireworks:'Fireworks',openai:'OpenAI',anthropic:'Anthropic'};
const policies={allowModels:'Allowed model IDs',denyModels:'Blocked model IDs',allowVendors:'Allowed vendors',denyVendors:'Blocked vendors'};
type Provider=keyof typeof providers;
type Model={provider:Provider;id:string;vendor?:string;vision?:boolean;tools?:boolean;contextWindow?:number;maxTokens?:number};
type Saved={version:number;models:Model[];assignments:Record<string,string[]>;policy:Record<string,string[]>;keyProviders:string[]};
const ref=(m:Model)=>m.provider+':'+m.id;
async function request(body?:object,path='/api/admin/models'){
 const response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);
 const data=await response.json();
 if(!response.ok)throw Error(data.error??'Unable to load model settings');
 return data;
}
export function ModelSettingsPanel(){
 const [tab,setTab]=useState('providers'),[provider,setProvider]=useState<Provider>('openrouter');
 const [saved,setSaved]=useState<Saved>(),[models,setModels]=useState<Model[]>([]),[assign,setAssign]=useState<Record<string,string[]>>({}),[keys,setKeys]=useState<Record<string,string>>({}),[policy,setPolicy]=useState<Record<string,string>>({});
 const [catalog,setCatalog]=useState<Partial<Record<Provider,Model[]>>>({}),[filter,setFilter]=useState(''),[manual,setManual]=useState('');
 const [message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 function load(data:Saved){setSaved(data);setModels(data.models);setAssign(data.assignments);setKeys({});setPolicy(Object.fromEntries(Object.entries(data.policy).map(([k,v])=>[k,v.join(', ')])))}
 useEffect(()=>{let active=true;request().then(v=>{if(active)load(v)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[]);
 async function lookup(){
  setBusy(true);setError('');setMessage('');
  try{const rows:Model[]=await request({provider,apiKey:keys[provider]},'/api/admin/models/catalog');
   const updated=rows.map(row=>({...row,provider}));
   setCatalog(old=>({...old,[provider]:updated}));
   const metadata=new Map(updated.map(m=>[ref(m),m]));
   setModels(old=>old.map(m=>metadata.has(ref(m))?{...m,...metadata.get(ref(m))}:m));
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 async function save(){
  setBusy(true);setError('');setMessage('');
  try{load(await request({expectedVersion:saved?.version,models,assignments:assign,policy:Object.fromEntries(Object.entries(policy).map(([k,v])=>[k,v.split(/[,\n]/).map(s=>s.trim()).filter(Boolean)])),keys:Object.fromEntries(Object.entries(keys).filter(([,key])=>key))}));window.dispatchEvent(new Event('sparks:model-settings'));setMessage('Settings saved.')}
  catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 const available=[...new Map([...models.filter(m=>m.provider===provider),...(catalog[provider]??[])].map(m=>[ref(m),m])).values()].filter(m=>m.id.toLowerCase().includes(filter.trim().toLowerCase()));
 function select(m:Model,enabled:boolean){
  if(!enabled&&Object.values(assign).some(list=>list.includes(ref(m)))){setError('This model is assigned to a task. Change its assignment before removing it.');return}
  setError('');setMessage('');setModels(old=>enabled?[...old.filter(item=>ref(item)!==ref(m)),m]:old.filter(item=>ref(item)!==ref(m)));
 }
 return <section className="model-settings"><nav aria-label="Model settings sections" className="admin-tabs">{[['providers','Providers and models'],['tasks','Task assignments']].map(([id,label])=><button key={id} aria-pressed={tab===id} onClick={()=>{setTab(id);setMessage('')}}>{label}</button>)}</nav>
 {error&&<p role="alert">{error}</p>}{!saved?<p>Loading model settings…</p>:<><fieldset disabled={busy} className="model-panel">
 {tab==='providers'?<>
 <label>Provider<select value={provider} onChange={e=>{setProvider(e.target.value as Provider);setFilter('');setManual('');setError('')}}>{Object.entries(providers).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
 <label>{providers[provider]} API key<input type="password" autoComplete="new-password" placeholder={saved.keyProviders.includes(provider)?'Saved · enter to replace':'Enter API key'} value={keys[provider]??''} onChange={e=>setKeys({...keys,[provider]:e.target.value})}/></label>
 <div className="model-library-heading"><h4>Available models</h4><button onClick={()=>void lookup()}>{catalog[provider]?'Refresh model list':'Load provider models'}</button></div>
 <input type="search" aria-label="Filter models" placeholder="Filter by model ID" value={filter} onChange={e=>setFilter(e.target.value)}/>
 <div className="model-library">{available.map(m=><label key={ref(m)}><input type="checkbox" checked={models.some(s=>ref(s)===ref(m))} onChange={e=>select(m,e.target.checked)}/><span>{m.id}</span><small>{[m.vision?'Images':'',m.tools?'Tools':'',m.contextWindow?m.contextWindow.toLocaleString()+' context':''].filter(Boolean).join(' · ')||'Capabilities unreported'}</small></label>)}{!available.length&&<p>{filter?'No matching models.':catalog[provider]?'No models returned.':'Load the provider list to select models.'}</p>}</div>
 <details><summary>Add by model ID</summary><label>Model ID<input value={manual} onChange={e=>setManual(e.target.value)}/></label><button disabled={!manual.trim()} onClick={()=>{const id=manual.trim();select(catalog[provider]?.find(m=>m.id===id)??{provider,id},true);setManual('')}}>Add model</button></details>
 <details><summary>Model and vendor policy</summary><p>Enter exact IDs separated by commas. Blocked entries take precedence.</p>{Object.entries(policies).map(([k,label])=><label key={k}>{label}<input value={policy[k]??''} onChange={e=>setPolicy({...policy,[k]:e.target.value})}/></label>)}</details>
 </>:models.length===0?<p>Select models in Providers and models first.</p>:Object.entries(tasks).map(([task,label])=>{
 const multi=task==='build'||task==='chat',choices=assign[task]??[],eligible=models.filter(m=>task!=='build'||m.tools!==false);
 return <section key={task} className="model-task"><h4>{label}</h4>{multi&&<div className="model-library">{eligible.map(m=><label key={ref(m)}><input type="checkbox" checked={choices.includes(ref(m))} onChange={e=>setAssign({...assign,[task]:e.target.checked?[...choices,ref(m)]:choices.filter(k=>k!==ref(m))})}/>{m.id}<small>{providers[m.provider]}</small></label>)}</div>}
 <label>{multi?'Default model':'Model'}<select value={choices[0]??''} onChange={e=>setAssign({...assign,[task]:[e.target.value,...(multi?choices.filter(k=>k!==e.target.value):[])]})}><option value="" disabled>Choose a model</option>{eligible.filter(m=>!multi||choices.includes(ref(m))).map(m=><option key={ref(m)} value={ref(m)}>{m.id} · {providers[m.provider]}</option>)}</select></label></section>})}
 </fieldset><footer><button disabled={busy} onClick={()=>void save()}>{busy?'Working…':'Save settings'}</button>{message&&<span role="status">{message}</span>}</footer></>}</section>
}
