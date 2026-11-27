export function publisher(model){
 return (model.provider==='openrouter'?model.id.split('/')[0]:model.vendor||model.provider).toLowerCase();
}
export function permits(policy,model){
 const id=model.id.toLowerCase(),vendors=[model.provider,publisher(model)];
 return !policy.denyModels.includes(id)&&!vendors.some(v=>policy.denyVendors.includes(v))
  &&(!policy.allowModels.length||policy.allowModels.includes(id))
  &&(!policy.allowVendors.length||vendors.some(v=>policy.allowVendors.includes(v)));
}
export function requiresReasoning(task){
 return ['build','chat','explanation','extraction'].includes(task);
}
