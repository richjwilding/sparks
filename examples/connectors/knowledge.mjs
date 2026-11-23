// Invented knowledge-service registration. Tool names/shapes are examples only.
// Providers retain their own reviewed MCP contracts; no tool translation occurs.
export async function register(host){
 if(host.contractVersion!==1)throw Error('Unsupported extension host');
 return {contractVersion:1,id:'example-knowledge',version:'1',connectors:[{
  id:'example-knowledge',
  configure({settings}){
   if(!settings)return null;
   const origin=new URL(settings.origin);
   if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw Error('Knowledge service requires an approved HTTPS origin');
   return {id:'example-knowledge',label:'Knowledge service',version:'1',transport:'http',endpoint:origin.origin+'/mcp',authorizationEndpoint:origin.origin+'/oauth/authorize',tokenEndpoint:origin.origin+'/oauth/token',scopes:['knowledge:read'],resourceSelection:'none',snapshotSupport:false,
    chatQuery:({text,limit})=>({tool:'search_items',arguments:{text:text.slice(0,300),pageSize:limit}}),
    readTools:['search_items','list_items','get_item','list_datasets','describe_dataset','query_dataset','list_events'],
    credentials:(accessToken,_resource,context)=>({accessToken,connectionKey:context.user+':'+context.generation})};
  }
 }]};
}
