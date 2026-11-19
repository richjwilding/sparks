// Invented-source example. Installed code is trusted operator code, not a Spark upload.
// This profile uses the shared OAuth/MCP runner, admin tool approval and viewer policy.
export async function register(host){
 if(host.contractVersion!==1)throw Error('Unsupported extension host');
 return {contractVersion:1,id:'example-notes',version:'1',connectors:[{
  id:'example-notes',
  configure({settings}){
   if(!settings)return null;
   const origin=new URL(settings.origin);
   if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw Error('Example notes requires an operator-approved HTTPS origin');
   return {id:'example-notes',label:'Example notes',version:'1',transport:'http',endpoint:origin.origin+'/mcp',authorizationEndpoint:origin.origin+'/authorize',tokenEndpoint:origin.origin+'/token',scopes:['notes:read'],resourceSelection:'none',snapshotSupport:false,readTools:['list_notes','read_note'],credentials:(accessToken,_resource,context)=>({accessToken,connectionKey:context.user+':'+context.generation})};
  }
 }]};
}
