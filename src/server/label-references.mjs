// Source IDs are authoritative backend keys, not text for a model to reproduce.
// References are local to one stateless model request and never escape into saved results.
export function labelReferences(rows,schema,batch){
 const originals=new Map(),records=rows.map((row,i)=>{const id=`b${batch}r${i+1}`;originals.set(id,row.id);return {...row,id}}),refs=[...originals.keys()];
 const outputSchema={...schema,properties:{...schema.properties,labels:{...schema.properties.labels,items:{...schema.properties.labels.items,properties:{...schema.properties.labels.items.properties,recordId:{...schema.properties.labels.items.properties.recordId,enum:refs}}}}}};
 const restore=output=>{
  const labels=output?.labels;
  if(!Array.isArray(labels)||labels.length!==rows.length||new Set(labels.map(l=>l.recordId)).size!==rows.length)throw Error('The classifier must return each batch reference exactly once');
  if(labels.some(l=>!originals.has(l.recordId)))throw Error('The classifier returned an unknown batch reference');
  return {...output,labels:labels.map(l=>({...l,recordId:originals.get(l.recordId)}))};
 };
 return {records,outputSchema,restore};
}
