// Transport double, never used outside disposable browser-test state.
export async function relevanceDecision({records,description,signal}){
 await new Promise((resolve,reject)=>{const timer=setTimeout(resolve,description.includes('slow-draft')?600:250);signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(Error('Cancelled'))},{once:true})});
 return {decisions:records.map(r=>{const n=Number(/collection-(\d+)/.exec(r.id)?.[1]??0),decision=n%3===0?'include':n%3===1?'exclude':'uncertain';return {recordId:r.id,decision,probabilities:{include:decision==='include'?.94:.03,exclude:decision==='exclude'?.94:.03,uncertain:decision==='uncertain'?.94:.03}}}),telemetry:{requestId:'decision-double',durationMs:250,inputBytes:1000,costUsd:0.00001,usage:{input_tokens:100,output_tokens:20}},model:{provider:'double',id:'jev'}};
}
