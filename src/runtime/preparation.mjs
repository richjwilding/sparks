// Browser-only, synchronous preparation. Observations stay in the current frame.
const observers=new Set();
export function observePreparations(listener){observers.add(listener);return()=>observers.delete(listener)}
export const validPreparationName=value=>typeof value==='string'&&/^[a-zA-Z][a-zA-Z0-9_]{0,59}$/.test(value)&&!['constructor','prototype','__proto__'].includes(value);
const key=validPreparationName;
function capture(value){
 let budget=0;const scalar=v=>v===null||['string','number','boolean'].includes(typeof v);
 function sample(v,depth=0){if(++budget>1600||depth>4)return '[preview truncated]';if(scalar(v))return typeof v==='string'?v.slice(0,300):v;if(Array.isArray(v))return v.slice(0,5).map(x=>sample(x,depth+1));if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).slice(0,256).map(([k,x])=>[k,sample(x,depth+1)]));return String(v)}
 return {count:Array.isArray(value)?value.length:value&&typeof value==='object'?Object.keys(value).length:1,kind:Array.isArray(value)?'rows':typeof value,columns:Array.isArray(value)?[...new Set(value.slice(0,20).flatMap(row=>row&&typeof row==='object'&&!Array.isArray(row)?Object.keys(row):[]))].slice(0,256):[],sample:sample(value)};
}
function freeze(value,seen=new Set()){
 if(value===null||['string','boolean'].includes(typeof value))return;
 if(typeof value==='number'&&Number.isFinite(value))return;
 if(!value||typeof value!=='object'||seen.has(value)||seen.size>500000||(!Array.isArray(value)&&Object.getPrototypeOf(value)!==Object.prototype))throw Error('Preparation values must be finite JSON data without cycles');
 seen.add(value);for(const child of Object.values(value))freeze(child,seen);seen.delete(value);Object.freeze(value);
}
export function definePreparation(definition){
 if(!key(definition?.id)||!Array.isArray(definition.inputs)||!definition.inputs.length||definition.inputs.length>12||!definition.inputs.every(key)||new Set(definition.inputs).size!==definition.inputs.length||!Array.isArray(definition.steps)||!definition.steps.length||definition.steps.length>16)throw Error('Declare a preparation ID, distinct named inputs and 1–16 steps');
 const known=new Set(definition.inputs);
 for(const step of definition.steps){if(!key(step.id)||known.has(step.id)||typeof step.title!=='string'||!step.title.trim()||step.title.length>100||!Array.isArray(step.inputs)||!step.inputs.length||step.inputs.some(i=>!known.has(i))||typeof step.run!=='function')throw Error('Each preparation step needs a distinct ID, title, prior inputs and synchronous run function');known.add(step.id)}
 if(!definition.steps.some(s=>s.id===definition.output))throw Error('Choose a step as the preparation output');
 return function prepare(input){
  if(!input||Object.keys(input).sort().join('\0')!==[...definition.inputs].sort().join('\0'))throw Error('Supply exactly the declared preparation inputs');
  const values=Object.fromEntries(definition.inputs.map(name=>[name,input[name]]));
  for(const value of Object.values(values))freeze(value);
  const trace={id:definition.id,observedAt:new Date().toISOString(),inputs:Object.entries(values).map(([id,value])=>({id,...capture(value)})),steps:[],output:definition.output,status:'running'};
  try{for(const step of definition.steps){const args=Object.fromEntries(step.inputs.map(name=>[name,values[name]])),started=performance.now();let value;
    try{value=step.run(args);freeze(value)}catch(error){trace.steps.push({id:step.id,title:step.title,inputs:step.inputs,status:'failed',error:String(error.message??error).slice(0,300)});throw error}
    values[step.id]=value;trace.steps.push({id:step.id,title:step.title,inputs:step.inputs,status:'completed',durationMs:Math.round((performance.now()-started)*100)/100,...capture(value)});
   }trace.status='completed';return values[definition.output];
  }finally{if(trace.status!=='completed')trace.status='failed';for(const listener of observers)try{listener(trace,input)}catch{}}
 };
}
