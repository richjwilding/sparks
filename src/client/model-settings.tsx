import {permits,publisher} from '../shared/model-policy.mjs';
import React,{useEffect,useState} from 'react';

const tasks={build:'Build and editing chat',chat:'Discussion chat',explanation:'Explanations and calculation checks',extraction:'Document extraction',analysis:'General analysis'};
const providers={openrouter:'OpenRouter',fireworks:'Fireworks',openai:'OpenAI',anthropic:'Anthropic'};
const policies={allowModels:'Allowed model IDs',denyModels:'Blocked model IDs',allowVendors:'Allowed vendors',denyVendors:'Blocked vendors'};
type Provider=keyof typeof providers;
type Model={provider:Provider;id:string;vendor?:string;vision?:boolean;tools?:boolean;contextWindow?:number;maxTokens?:number};
type Saved={version:number;models:Model[];assignments:Record<string,string[]>;policy:Record<string,string[]>;keyProviders:string[];credentialSources:Record<string,string|null>};
const ref=(m:Model)=>m.provider+':'+m.id;
const featured=['anthropic','openai','google','deepseek','qwen','z-ai'];
const vendorLabels:Record<string,string>={...providers,qwen:'Qwen','z-ai':'Z.ai',google:'Google',deepseek:'DeepSeek'};
const vendorLabel=(id:string)=>vendorLabels[id]??id;
function VendorPicks({ids,label,action='',selected,onPick}:{ids:string[];label:string;action?:string;selected?:string;onPick:(id:string)=>void}){
 const [expanded,setExpanded]=useState(false);
 const sorted=[...featured.filter(v=>ids.includes(v)),...ids.filter(v=>!featured.includes(v)).sort()];
 const shown=expanded?sorted:sorted.slice(0,10);
 return <div className="model-chips" aria-label={label}>{shown.map(id=><button type="button" key={id} aria-pressed={selected===undefined?undefined:selected===id} onClick={()=>onPick(id)}>{action}{vendorLabel(id)}</button>)}
 {sorted.length>10&&<button type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'Show fewer vendors':'Show all '+sorted.length+' vendors'}</button>}</div>
}
async function request(body?:object,path='/api/admin/models'){
 const response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);
 const data=await response.json();
 if(!response.ok)throw Error(data.error??'Unable to load model settings');
 return data;
}
export function ModelSettingsPanel(){
 const [tab,setTab]=useState('providers'),[provider,setProvider]=useState<Provider>('openrouter');
 const [saved,setSaved]=useState<Saved>(),[models,setModels]=useState<Model[]>([]),[assign,setAssign]=useState<Record<string,string[]>>({}),[keys,setKeys]=useState<Record<string,string>>({}),[policy,setPolicy]=useState<Record<string,string[]>>({});
 const [catalog,setCatalog]=useState<Partial<Record<Provider,Model[]>>>({}),[filter,setFilter]=useState(''),[manual,setManual]=useState('');
 const [rule,setRule]=useState('denyVendors'),[term,setTerm]=useState(''),[vendor,setVendor]=useState('');
 const [message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [loadingCatalog,setLoadingCatalog]=useState(false);
 function load(data:Saved){setSaved(data);setModels(data.models);setAssign(data.assignments);setKeys({});setPolicy(data.policy)}
 useEffect(()=>{let active=true;request().then(v=>{if(active){load(v);void lookup()}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[]);
 async function lookup(){
  setLoadingCatalog(true);setError('');setMessage('');
  try{const rows:Model[]=await request({provider,apiKey:keys[provider]},'/api/admin/models/catalog');
   const updated=rows.map(row=>({...row,provider}));
   setCatalog(old=>({...old,[provider]:updated}));
   const metadata=new Map(updated.map(m=>[ref(m),m]));
   setModels(old=>old.map(m=>metadata.has(ref(m))?{...m,...metadata.get(ref(m))}:m));
  }catch(e){setError((e as Error).message)}finally{setLoadingCatalog(false)}
 }
 async function save(){
  setBusy(true);setError('');setMessage('');
  try{load(await request({expectedVersion:saved?.version,models,assignments:assign,policy,keys:Object.fromEntries(Object.entries(keys).filter(([,key])=>key))}));window.dispatchEvent(new Event('sparks:model-settings'));setMessage('Settings saved.')}
  catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 const all=[...new Map([...models,...Object.values(catalog).flat()].map(m=>[ref(m),m])).values()];
 const candidates=all.filter(m=>m.provider===provider);
 const permitted=candidates.filter(m=>permits(policy,m));
 const available=permitted.filter(m=>(!vendor||publisher(m)===vendor)&&m.id.toLowerCase().includes(filter.trim().toLowerCase()));
 const vendorNames=(list:Model[])=>[...new Set(list.map(publisher))].sort();
 const vendorRules=rule.endsWith('Vendors');
 const suggestions=vendorRules?[...new Set([...featured,...Object.keys(providers),...vendorNames(all)])]:[...new Set(all.map(m=>m.id))];
 function changeRule(name:string,value:string,add:boolean){
  const typed=value.trim().toLowerCase();
  const id=name.endsWith('Vendors')?(Object.keys(vendorLabels).find(v=>vendorLabel(v).toLowerCase()===typed)??typed):typed;
  if(!id)return;
  if(!/^[a-z0-9][a-z0-9._:/-]{0,199}$/.test(id)){setError('Enter one vendor or model ID.');return}
  const next={...policy,[name]:add?[...new Set([...policy[name],id])]:policy[name].filter(v=>v!==id)};
  const keep=models.filter(m=>permits(next,m)),refs=new Set(keep.map(ref));
  const assignments=Object.fromEntries(Object.entries(assign).map(([task,ids])=>[task,ids.filter(v=>refs.has(v))]));
  const emptied=Object.keys(tasks).filter(task=>assign[task]?.length&&!assignments[task]?.length);
  setModels(keep);setAssign(assignments);setPolicy(next);setTerm('');setVendor('');setError('');
  setMessage(emptied.length?'No model remains for '+emptied.map(t=>tasks[t as keyof typeof tasks]).join(', ')+'. Choose a replacement in Task assignments to keep using it.':'');
 }
 const credential=saved?.credentialSources?.[provider];
 function select(m:Model,enabled:boolean){
  if(enabled&&!permits(policy,m)){setError('This model is blocked by the model policy.');return}
  if(!enabled&&Object.values(assign).some(list=>list.includes(ref(m)))){setError('This model is assigned to a task. Change its assignment before removing it.');return}
  setError('');setMessage('');setModels(old=>enabled?[...old.filter(item=>ref(item)!==ref(m)),m]:old.filter(item=>ref(item)!==ref(m)));
 }
 return <section className="model-settings"><nav aria-label="Model settings sections" className="admin-tabs">{[['providers','Providers and models'],['tasks','Task assignments']].map(([id,label])=><button key={id} aria-pressed={tab===id} onClick={()=>{setTab(id);setMessage('')}}>{label}</button>)}</nav>
 {error&&<p role="alert">{error}</p>}{!saved?<p>Loading model settings…</p>:<><fieldset disabled={busy} className="model-panel">
 {tab==='providers'?<>
 <label>Provider<select value={provider} onChange={e=>{setProvider(e.target.value as Provider);setFilter('');setManual('');setVendor('');setError('')}}>{Object.entries(providers).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
 <label>{providers[provider]} API key<input type="password" autoComplete="new-password" placeholder={credential?'Enter a replacement key':'Enter API key'} value={keys[provider]??''} onChange={e=>setKeys({...keys,[provider]:e.target.value})}/></label>
 <small>{credential==='saved'?'API key saved in Sparks':credential==='environment'?'Configured on the server · environment key':credential==='pi'?'Configured on the server · Pi credentials':'No credential configured'}</small>
 <details><summary>Model and vendor policy</summary>
 <label>Rule<select value={rule} onChange={e=>{setRule(e.target.value);setTerm('')}}>{Object.entries(policies).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>
 <div className="model-rule-input"><input aria-label="Search models or vendors" list="model-policy-options" placeholder={vendorRules?'Find a vendor…':'Find a model…'} value={term} onChange={e=>setTerm(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();changeRule(rule,term,true)}}}/><datalist id="model-policy-options">{suggestions.map(v=><option key={v} value={v}/>)}</datalist><button disabled={!term.trim()} onClick={()=>changeRule(rule,term,true)}>Add rule</button></div>
 {vendorRules&&<VendorPicks ids={suggestions.filter(v=>!policy[rule].includes(v)&&(v+' '+vendorLabel(v)).toLowerCase().includes(term.trim().toLowerCase()))} label="Vendor quick picks" action={rule==='denyVendors'?'Block ':'Allow '} onPick={id=>changeRule(rule,id,true)}/>}
 {Object.entries(policy).filter(([,ids])=>ids.length>0).map(([k,ids])=><div className="model-chips" key={k}><small>{policies[k as keyof typeof policies]}</small>{ids.map(v=><button aria-label={'Remove '+v+' from '+policies[k as keyof typeof policies]} onClick={()=>changeRule(k,v,false)} key={v}>{v} ×</button>)}</div>)}
 </details>
 <div className="model-library-heading"><h4>Available models</h4><button disabled={loadingCatalog} onClick={()=>void lookup()}>{loadingCatalog?'Loading models…':catalog[provider]?'Refresh model list':'Load provider models'}</button></div>
 <VendorPicks ids={vendorNames(permitted)} label="Filter by vendor" selected={vendor} onPick={id=>{setVendor(vendor===id?'':id);setFilter('')}}/>
 <datalist id="model-options">{permitted.filter(m=>!vendor||publisher(m)===vendor).map(m=><option key={m.id} value={m.id}/>)}</datalist>
 <input type="search" list="model-options" aria-label="Filter models" placeholder="Find a model by name or ID…" onKeyDown={e=>{if(e.key==='Enter'&&available.length===1){e.preventDefault();select(available[0],true);setFilter('')}}} value={filter} onChange={e=>setFilter(e.target.value)}/>
 <div className="model-library">{available.map(m=><label key={ref(m)}><input type="checkbox" checked={models.some(s=>ref(s)===ref(m))} onChange={e=>select(m,e.target.checked)}/><span>{m.id}</span><small>{[m.vision?'Images':'',m.tools?'Tools':'',m.contextWindow?m.contextWindow.toLocaleString()+' context':''].filter(Boolean).join(' · ')||'Capabilities unreported'}</small></label>)}{!available.length&&<p>{filter?'No matching models.':catalog[provider]?'No models returned.':'Load the provider list to select models.'}</p>}</div>
 <details><summary>Add by model ID</summary><label>Model ID<input value={manual} onChange={e=>setManual(e.target.value)}/></label><button disabled={!manual.trim()} onClick={()=>{const id=manual.trim();select(catalog[provider]?.find(m=>m.id===id)??{provider,id},true);setManual('')}}>Add model</button></details>

 </>:models.length===0?<p>Select models in Providers and models first.</p>:Object.entries(tasks).map(([task,label])=>{
 const multi=task==='build'||task==='chat',choices=assign[task]??[],eligible=models.filter(m=>task!=='build'||m.tools!==false);
 return <section key={task} className="model-task"><h4>{label}</h4>{multi&&<div className="model-library">{eligible.map(m=><label key={ref(m)}><input type="checkbox" checked={choices.includes(ref(m))} onChange={e=>setAssign({...assign,[task]:e.target.checked?[...choices,ref(m)]:choices.filter(k=>k!==ref(m))})}/>{m.id}<small>{providers[m.provider]}</small></label>)}</div>}
 <label>{multi?'Default model':'Model'}<select value={choices[0]??''} onChange={e=>setAssign({...assign,[task]:[e.target.value,...(multi?choices.filter(k=>k!==e.target.value):[])]})}><option value="" disabled>Choose a model</option>{eligible.filter(m=>!multi||choices.includes(ref(m))).map(m=><option key={ref(m)} value={ref(m)}>{m.id} · {providers[m.provider]}</option>)}</select></label></section>})}
 </fieldset><footer><button disabled={busy} onClick={()=>void save()}>{busy?'Working…':'Save settings'}</button>{message&&<span role="status">{message}</span>}</footer></>}</section>
}
