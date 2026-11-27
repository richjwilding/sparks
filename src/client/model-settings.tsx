import React,{useEffect,useState} from 'react';

const tasks={build:'PI builds and editing',chat:'Discussion chat',explanation:'Explanations and calculation checks',extraction:'Document extraction and chart reading',analysis:'General analysis'};
const providers={openrouter:'OpenRouter',fireworks:'Fireworks',openai:'OpenAI',anthropic:'Anthropic'};
const examples={openrouter:'anthropic/claude-sonnet-4.5',fireworks:'accounts/fireworks/models/kimi-k2-instruct',openai:'gpt-4.1',anthropic:'claude-sonnet-4-5'};
const policies={allowModels:'Allowed model IDs',denyModels:'Blocked model IDs',allowVendors:'Allowed vendors',denyVendors:'Blocked vendors'};
type Provider=keyof typeof providers;
type Route={provider:Provider;id:string;vendor:string;vision:boolean;contextWindow:number;maxTokens:number};
const initial:Route={provider:'openrouter',id:'',vendor:'',vision:false,contextWindow:32768,maxTokens:8192};
type CatalogItem={id:string;vision?:boolean;contextWindow?:number;maxTokens?:number};
type Saved={version:number;routes:Record<string,Route>;policy:Record<string,string[]>;keyProviders:string[]};
export function ModelSettingsPanel(){
 const [saved,setSaved]=useState<Saved>(),[routes,setRoutes]=useState<Record<string,Route>>({}),[keys,setKeys]=useState<Record<string,string>>({}),[policy,setPolicy]=useState<Record<string,string>>({});
 const [catalogs,setCatalogs]=useState<Partial<Record<Provider,CatalogItem[]>>>({});
 const [message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 function load(data:Saved){setSaved(data);setRoutes(data.routes);setKeys({});setPolicy(Object.fromEntries(Object.entries(data.policy).map(([k,v])=>[k,v.join(', ')])))}
 async function request(body?:object,path='/api/admin/models'){const response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);const data=await response.json();if(!response.ok)throw Error(data.error??'Unable to load model settings');return data}
 useEffect(()=>{let active=true;request().then(v=>{if(active)load(v)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[]);
 function update(task:string,patch:Partial<Route>){setRoutes(previous=>({...previous,[task]:{...(previous[task]??previous.build??initial),...patch}}));setMessage('')}
 async function lookup(provider:Provider){setBusy(true);setError('');try{const list=await request({provider,apiKey:keys[provider]},'/api/admin/models/catalog');setCatalogs(old=>({...old,[provider]:list}));setMessage(list.length?'Choose a model or enter its ID.':'No models returned. You can enter the model ID.')}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 function select(task:string,provider:Provider,id:string){const match=catalogs[provider]?.find(m=>m.id===id);update(task,{id,...(match?.vision!==undefined?{vision:match.vision}:{}),...(match?.contextWindow?{contextWindow:match.contextWindow}:{}),...(match?.maxTokens?{maxTokens:match.maxTokens}:{})})}
 async function save(){setBusy(true);setError('');setMessage('');try{const data=await request({expectedVersion:saved?.version,routes:Object.fromEntries(Object.keys(tasks).map(k=>[k,routes[k]??routes.build??initial])),policy:Object.fromEntries(Object.entries(policy).map(([k,v])=>[k,v.split(/[,\n]/).map(s=>s.trim()).filter(Boolean)])),keys:Object.fromEntries(Object.entries(keys).filter(([,key])=>key))});load(data);setMessage('Server model settings saved.')}catch(e){setError(String((e as Error).message))}finally{setBusy(false)}}
 return <section className="model-settings"><h3>Server models</h3>{error&&<p role="alert">{error}</p>}{saved?<form onSubmit={e=>{e.preventDefault();void save()}}>
 <p>Choose the model each task uses. Editing chats use the build model. Enter the model ID as your provider lists it.</p>
 {Object.entries(tasks).map(([task,label])=>{const route=routes[task]??routes.build??initial;return <fieldset key={task}><legend>{label}</legend>
 <label>Provider <select value={route.provider} onChange={e=>update(task,{provider:e.target.value as Provider,id:'',vendor:''})}>{Object.entries(providers).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
 <label>Model ID <input list={'models-'+task} required value={route.id} placeholder={examples[route.provider]} onChange={e=>select(task,route.provider,e.target.value)}/><datalist id={'models-'+task}>{catalogs[route.provider]?.map(m=><option key={m.id} value={m.id}/>)}</datalist></label>
 <button type="button" disabled={busy} onClick={()=>void lookup(route.provider)}>Find {providers[route.provider]} models</button>
 {route.provider==='fireworks'&&<label>Model vendor <input required value={route.vendor} placeholder="e.g. moonshotai" onChange={e=>update(task,{vendor:e.target.value})}/></label>}
 <details><summary>Model capabilities</summary><label><input type="checkbox" checked={route.vision} onChange={e=>update(task,{vision:e.target.checked})}/> Accepts images</label>
 <label>Context tokens <input type="number" min={2048} max={4000000} value={route.contextWindow} onChange={e=>update(task,{contextWindow:Number(e.target.value)})}/></label>
 <label>Maximum output tokens <input type="number" min={128} max={route.contextWindow-1} value={route.maxTokens} onChange={e=>update(task,{maxTokens:Number(e.target.value)})}/></label></details></fieldset>})}
 <h4>Provider credentials</h4>{Object.entries(providers).map(([id,name])=><label key={id}>{name} API key <input type="password" autoComplete="new-password" placeholder={saved.keyProviders.includes(id)?'Saved · enter to replace':'API key'} value={keys[id]??''} onChange={e=>setKeys({...keys,[id]:e.target.value})}/></label>)}
 <h4>Model policy</h4><p>Use exact IDs separated by commas. Empty allow lists permit all. Vendor rules match the provider or model publisher. Blocked entries take precedence.</p>
 {Object.entries(policies).map(([id,label])=><label key={id}>{label}<input value={policy[id]??''} onChange={e=>setPolicy({...policy,[id]:e.target.value})}/></label>)}
 <button disabled={busy} type="submit">{busy?'Saving…':'Save model settings'}</button>{message&&<p role="status">{message}</p>}</form>:!error&&<p>Loading model settings…</p>}</section>
}
