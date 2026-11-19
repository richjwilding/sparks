// Deterministic model transport double, available only in disposable browser-test state.
export async function analyticsModel({input,instructions,outputSchema,signal}){
 const text=JSON.stringify(input);if(text.includes('fail-model'))throw Error('Configured model request failed (double)');
 await new Promise((resolve,reject)=>{const timer=setTimeout(resolve,text.includes('slow-draft')?800:30);signal.addEventListener('abort',()=>{clearTimeout(timer);reject(Error('Analysis cancelled'))},{once:true})});
 if(outputSchema?.properties?.categories)return {output:{categories:[{id:'contract',name:'Contracting',definition:'Contract and agreement matters',keywords:['contract','agreement']}]},model:{provider:'double',id:'test'},usage:{input_tokens:10,output_tokens:10}};
 if(outputSchema?.properties?.labels&&process.env.RELEVANCE_TIMELINE_FIXTURE==='1'){
  const encoded=instructions.split('using this pinned taxonomy: ')[1]?.split('. Cardinality: ')[0];const taxonomy=encoded?JSON.parse(encoded):null;
  if(taxonomy?.categories.some(c=>c.id==='in-scope'))return {output:{labels:input.records.map(r=>{const n=Number(/collection-(\d+)/.exec(r.text)?.[1]??0),uncertain=n%3===2;return {recordId:r.id,categoryIds:uncertain?[]:[n%3===0?'in-scope':'out-of-scope'],status:uncertain?'needs-review':'proposed',evidence:r.text.slice(0,16),reason:uncertain?'Fixture: ambiguous work reference':n%3===0?'Fixture: this work':'Fixture: a different project'}})},model:{provider:'double',id:'test'},usage:null};
 }
 if(outputSchema?.properties?.labels)return {output:{labels:(Array.isArray(input)?input:input.records).map(r=>({recordId:r.id,categoryIds:[],status:'needs-review',evidence:''}))},model:{provider:'double',id:'test'},usage:null};
 return {output:'Analysis of '+JSON.stringify(input.inline??input.rows),model:{provider:'double',id:'test'},usage:{input_tokens:10,output_tokens:10}};
}
