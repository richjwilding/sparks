// Upstream defaults to tenants[0]; never allow it to select on the user's behalf.
export function pinTenant(client,selected){
 const update=client.updateTenants.bind(client);
 client.updateTenants=async(...args)=>{
  // Tenant IDs come from /connections; full organisation enrichment requires an unrelated settings scope.
  const tenants=await update(false);
  if(!tenants.some(t=>t.tenantId===selected)){client.tenantId='';throw Error('Selected organisation is no longer authorised')}
  client.tenantId=selected;return tenants;
 };
}
