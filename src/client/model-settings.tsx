import {permits,publisher,requiresReasoning} from '../shared/model-policy.mjs';
import * as Tabs from '@radix-ui/react-tabs';
import React,{useEffect,useState} from 'react';

const tasks={build:'Build and editing chat',chat:'Discussion chat',analysis:'General analysis',explanation:'Explanations and calculation checks',extraction:'Document extraction'};
const providers={openrouter:'OpenRouter',fireworks:'Fireworks',openai:'OpenAI',anthropic:'Anthropic'};
const policies={allowModels:'Allowed model IDs',denyModels:'Blocked model IDs',allowVendors:'Allowed vendors',denyVendors:'Blocked vendors'};
type Provider=keyof typeof providers;
type Model={provider:Provider;id:string;vendor?:string;vision?:boolean;tools?:boolean;reasoning?:boolean;contextWindow?:number;maxTokens?:number};
type Saved={useHost?:Record<string,boolean>;hostSources:Record<string,string|null>;inheritAnalysis:Record<string,boolean>;version:number;models:Model[];assignments:Record<string,string[]>;policy:Record<string,string[]>;keyProviders:string[];credentialSources:Record<string,string|null>};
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
function modelFamily(m:Model){
 const slug=m.id.split('/').pop()??m.id;
 const family=slug.replace(/^meta-llama/i,'llama').replace(/^deepseek-(?:r1|v[0-9])/i,'deepseek').match(/^[a-z]+/i)?.[0];
 if(!family)return vendorLabel(publisher(m));
 const names:Record<string,string>={glm:'GLM',gpt:'GPT',deepseek:'DeepSeek'};
 return names[family.toLowerCase()]??family[0].toUpperCase()+family.slice(1);
}
function TransferColumn({items,selected,expand,onMove,empty}:{empty?:string;items:Model[];selected?:boolean;expand?:boolean;onMove:(m:Model)=>void}){
 const groups=new Map<string,Model[]>();
 for(const m of items){
  const family=modelFamily(m),group=groups.get(family);
  if(group)group.push(m);else groups.set(family,[m]);
 }
 const title=selected?'Selected models':'Available models';
 return <section className="model-transfer-column" aria-label={title}><h4>{title}<small>{items.length}</small></h4>
 {items.length===0&&<p>{empty??(selected?'No models selected.':'No matching models.')}</p>}
 {[...groups.keys()].sort().map(family=><details key={family} open={expand||groups.size===1||undefined}><summary>{family} <small>{groups.get(family)!.length}</small></summary>
 {groups.get(family)!.map(m=><button type="button" className="model-move" key={ref(m)} onClick={()=>onMove(m)} aria-label={(selected?'Remove ':'Add ')+ref(m)}>
 <span aria-hidden="true">{selected?'←':'→'}</span><span>{m.id}<small>{[providers[m.provider],m.reasoning?'Reasoning':'',m.vision?'Images':'',m.tools?'Tools':''].filter(Boolean).join(' · ')}</small></span></button>)}</details>)}</section>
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
 const [useHost,setUseHost]=useState<Record<string,boolean>>({});
 const [links,setLinks]=useState<Record<string,boolean>>({explanation:true,extraction:true});
 const [reasoningOnly,setReasoningOnly]=useState(true);
 const [rule,setRule]=useState('denyVendors'),[term,setTerm]=useState(''),[vendor,setVendor]=useState('');
 const [message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [loadingCatalog,setLoadingCatalog]=useState(false);
 function load(data:Saved){setSaved(data);setModels(data.models);setAssign(data.assignments);setLinks(data.inheritAnalysis);setKeys({});setUseHost(data.useHost??{});setPolicy(data.policy)}
 useEffect(()=>{let active=true;request().then(v=>{if(active){load(v);void lookup()}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[]);
 async function lookup(){
  setLoadingCatalog(true);setError('');setMessage('');
  try{const rows:Model[]=await request({provider,apiKey:keys[provider],useHost:useHost[provider]},'/api/admin/models/catalog');
   const updated=rows.map(row=>({...row,provider}));
   setCatalog(old=>({...old,[provider]:updated}));
   const metadata=new Map(updated.map(m=>[ref(m),m]));
   setModels(old=>old.map(m=>metadata.has(ref(m))?{...m,...metadata.get(ref(m))}:m));
  }catch(e){setError(/HTTP (401|403)/.test((e as Error).message)?providers[provider]+' rejected this credential. Check the API key and its permission to list models.':(e as Error).message)}finally{setLoadingCatalog(false)}
 }
 async function save(){
  setBusy(true);setError('');setMessage('');
  try{
   const assignments=Object.fromEntries(Object.entries(assign).map(([task,refs])=>[task,refs.filter(id=>!requiresReasoning(task)||models.some(m=>ref(m)===id&&m.reasoning===true))]));
   load(await request({expectedVersion:saved?.version,models,assignments,inheritAnalysis:links,policy,useHost,keys:Object.fromEntries(Object.entries(keys).filter(([,key])=>key))}));window.dispatchEvent(new Event('sparks:model-settings'));setMessage('Settings saved.')}
  catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 const all=[...new Map([...models,...Object.values(catalog).flat()].map(m=>[ref(m),m])).values()];
 const candidates=all.filter(m=>m.provider===provider);
 const permitted=candidates.filter(m=>permits(policy,m)&&(!reasoningOnly||m.reasoning===true));
 const selectedRefs=new Set(models.map(ref));
 const available=permitted.filter(m=>!selectedRefs.has(ref(m))).filter(m=>(!vendor||publisher(m)===vendor)&&m.id.toLowerCase().includes(filter.trim().toLowerCase()));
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
 const staleTasks=Object.keys(tasks).filter(task=>requiresReasoning(task)&&(assign[task]??[]).some(id=>!models.some(m=>ref(m)===id&&m.reasoning===true)));
 const credential=useHost[provider]?saved?.hostSources?.[provider]:saved?.keyProviders.includes(provider)?'saved':saved?.hostSources?.[provider];
 function select(m:Model,enabled:boolean){
  if(enabled&&!permits(policy,m)){setError('This model is blocked by the model policy.');return}
  if(!enabled)setAssign(old=>Object.fromEntries(Object.entries(old).map(([task,ids])=>[task,ids.filter(id=>id!==ref(m))])));
  setError('');setMessage('');setModels(old=>enabled?[...old.filter(item=>ref(item)!==ref(m)),m]:old.filter(item=>ref(item)!==ref(m)));
 }
 return <section className="model-settings"><Tabs.Root value={tab} onValueChange={id=>{setTab(id);setMessage('')}}><Tabs.List aria-label="Model settings sections" className="studio-segments">{[['providers','Providers and models'],['tasks','Task assignments']].map(([id,label])=><Tabs.Trigger value={id} key={id}>{label}</Tabs.Trigger>)}</Tabs.List>
 {error&&<p role="alert">{error}</p>}{staleTasks.length>0&&<p role="status">Assignments without confirmed reasoning support will be removed on save from {staleTasks.map(t=>tasks[t as keyof typeof tasks]).join(', ')}. Refresh the provider catalog to update capabilities or select replacements.</p>}{!saved?<p>Loading model settings…</p>:<><fieldset disabled={busy} className="model-panel">
 <Tabs.Content value="providers">
 <label>Provider<select value={provider} onChange={e=>{setProvider(e.target.value as Provider);setFilter('');setManual('');setVendor('');setError('')}}>{Object.entries(providers).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
 {saved.keyProviders.includes(provider)&&(saved.hostSources[provider]||useHost[provider])&&<label>Credential source<select value={useHost[provider]?'host':'saved'} onChange={e=>{setUseHost({...useHost,[provider]:e.target.value==='host'});if(e.target.value==='host')setKeys({...keys,[provider]:''});setError('');setMessage('')}}><option value="saved">Key saved in Sparks</option><option disabled={!saved.hostSources[provider]} value="host">Server credential</option></select></label>}
 <label>{providers[provider]} API key<input disabled={!!useHost[provider]} type="password" autoComplete="new-password" placeholder={credential?'Enter a replacement key':'Enter API key'} value={keys[provider]??''} onChange={e=>setKeys({...keys,[provider]:e.target.value})}/></label>
 <small>{credential==='saved'?'API key saved in Sparks':credential==='environment'?'Configured on the server · environment key':credential==='pi'?'Configured on the server · Pi credentials':'No credential configured'}</small>
 <details><summary>Model and vendor policy</summary>
 <label>Rule<select value={rule} onChange={e=>{setRule(e.target.value);setTerm('')}}>{Object.entries(policies).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>
 <div className="model-rule-input"><input aria-label="Search models or vendors" list="model-policy-options" placeholder={vendorRules?'Find a vendor…':'Find a model…'} value={term} onChange={e=>setTerm(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();changeRule(rule,term,true)}}}/><datalist id="model-policy-options">{suggestions.map(v=><option key={v} value={v}/>)}</datalist><button disabled={!term.trim()} onClick={()=>changeRule(rule,term,true)}>Add rule</button></div>
 {vendorRules&&<VendorPicks ids={suggestions.filter(v=>!policy[rule].includes(v)&&(v+' '+vendorLabel(v)).toLowerCase().includes(term.trim().toLowerCase()))} label="Vendor quick picks" action={rule==='denyVendors'?'Block ':'Allow '} onPick={id=>changeRule(rule,id,true)}/>}
 {Object.entries(policy).filter(([,ids])=>ids.length>0).map(([k,ids])=><div className="model-chips" key={k}><small>{policies[k as keyof typeof policies]}</small>{ids.map(v=><button aria-label={'Remove '+v+' from '+policies[k as keyof typeof policies]} onClick={()=>changeRule(k,v,false)} key={v}>{v} ×</button>)}</div>)}
 </details>
 <div className="model-library-heading"><h4>Model library</h4><button disabled={loadingCatalog} onClick={()=>void lookup()}>{loadingCatalog?'Loading models…':catalog[provider]?'Refresh model list':'Load provider models'}</button></div>

 <VendorPicks ids={vendorNames(permitted)} label="Filter by vendor" selected={vendor} onPick={id=>{setVendor(vendor===id?'':id);setFilter('')}}/>
 <datalist id="model-options">{permitted.filter(m=>!vendor||publisher(m)===vendor).map(m=><option key={m.id} value={m.id}/>)}</datalist>
 <div className="model-filters"><input type="search" list="model-options" aria-label="Filter models" placeholder="Find a model by name or ID…" onKeyDown={e=>{if(e.key==='Enter'&&available.length===1){e.preventDefault();select(available[0],true);setFilter('')}}} value={filter} onChange={e=>setFilter(e.target.value)}/><label className="model-reasoning-filter"><input type="checkbox" checked={reasoningOnly} onChange={e=>setReasoningOnly(e.target.checked)}/><span>Reasoning models only</span></label></div>
 <div className="model-transfer"><TransferColumn empty={loadingCatalog?'Loading model catalog…':error?'Model lookup failed. Check the error above.':!catalog[provider]?'Load this provider’s catalog.':filter||vendor?'No models match these filters.':'No additional eligible models.'} items={available} expand={!!filter||!!vendor} onMove={m=>select(m,true)}/><TransferColumn items={models} selected onMove={m=>select(m,false)}/></div>
 <details><summary>Add by model ID</summary><label>Model ID<input value={manual} onChange={e=>setManual(e.target.value)}/></label><button disabled={!manual.trim()} onClick={()=>{const id=manual.trim();select(catalog[provider]?.find(m=>m.id===id)??{provider,id},true);setManual('')}}>Add model</button></details>

 </Tabs.Content><Tabs.Content value="tasks">{models.length===0?<p>Select models in Providers and models first.</p>:Object.entries(tasks).map(([task,label])=>{
 const multi=task==='build'||task==='chat',needsReasoning=requiresReasoning(task)||(task==='analysis'&&Object.values(links).some(Boolean));
 const eligible=models.filter(m=>(!needsReasoning||m.reasoning===true)&&(task!=='build'||m.tools!==false));
 const choices=(assign[task]??[]).filter(id=>eligible.some(m=>ref(m)===id));
 const linked=!!links[task],effective=linked?(assign.analysis??[]):choices;
 const current=eligible.find(m=>ref(m)===effective[0]);
 return <details key={task} className="model-task"><summary>{label}<small>{linked?'Uses general analysis':multi?choices.length+' selected':current?.id??'Unassigned'}</small></summary>
 {Object.hasOwn(links,task)&&<label><input type="checkbox" checked={linked} onChange={e=>{setLinks({...links,[task]:e.target.checked});setAssign({...assign,[task]:[...(assign.analysis??[])]})}}/>Use general analysis model</label>}
 {needsReasoning&&<small>{task==='analysis'?'Linked review or extraction tasks require a reasoning model.':'Only models with confirmed reasoning support are eligible.'}</small>}
 {multi&&<><div className="model-chips"><button disabled={choices.length===eligible.length} onClick={()=>setAssign({...assign,[task]:[...choices,...eligible.map(ref).filter(id=>!choices.includes(id))]})}>Pick all</button><button disabled={!choices.length} onClick={()=>setAssign({...assign,[task]:[]})}>Unpick all</button></div><div className="model-library">{eligible.map(m=><label key={ref(m)}><input type="checkbox" checked={choices.includes(ref(m))} onChange={e=>setAssign({...assign,[task]:e.target.checked?[...choices,ref(m)]:choices.filter(k=>k!==ref(m))})}/>{m.id}<small>{providers[m.provider]}</small></label>)}</div></>}
 <label>{multi?'Default model':'Model'}<select disabled={linked} value={current?ref(current):''} onChange={e=>setAssign({...assign,[task]:e.target.value?[e.target.value,...(multi?choices.filter(k=>k!==e.target.value):[])]:[]})}><option value="" disabled={multi}>Unassigned</option>{eligible.filter(m=>!multi||choices.includes(ref(m))).map(m=><option key={ref(m)} value={ref(m)}>{m.id} · {providers[m.provider]}</option>)}</select></label></details>})}
 </Tabs.Content></fieldset><footer>{saved&&(Object.values(keys).some(Boolean)||JSON.stringify([models,assign,policy,links,useHost])!==JSON.stringify([saved.models,saved.assignments,saved.policy,saved.inheritAnalysis,saved.useHost??{}]))&&<small>Unsaved settings</small>}<button disabled={busy} onClick={()=>void save()}>{busy?'Working…':'Save settings'}</button>{message&&<span role="status">{message}</span>}</footer></>}</Tabs.Root></section>
}
