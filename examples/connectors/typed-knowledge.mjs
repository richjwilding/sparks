// Invented retrieval API. Install only against a service implementing these semantics.
export async function register(host){
 if(host.contractVersion!==1)throw Error('Unsupported extension host');
 const id='example-typed-knowledge';
 return {contractVersion:1,id,version:'1',connectors:[{id,configure({settings}){
  if(!settings)return null;
  const origin=new URL(settings.origin);
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw Error('Knowledge service requires an approved HTTPS origin');
  return {
   id,label:'Typed knowledge service',version:'1',transport:'typed-http',endpoint:origin.href,
   authorizationEndpoint:new URL('/oauth/authorize',origin).href,tokenEndpoint:new URL('/oauth/token',origin).href,
   scopes:['knowledge:read'],resourceSelection:'none',
   dataBinding:{
    version:1,
    operations:[{name:'read_measurements',inputSchema:{type:'object',required:['resource'],additionalProperties:false,properties:{resource:{type:'string'},cursor:{type:'string'}}},
     rowSchema:{type:'object',required:['id','value','unit'],additionalProperties:false,properties:{id:{type:'string'},value:{type:'number'},unit:{type:'string'}}}}],
    discover:context=>context.json('/typed/resources'),
    read:(context,args)=>context.json('/typed/read',{method:'POST',body:args}),
    async verifyRetainedAccess(context,dependencies){
     const result=await context.json('/typed/readable',{method:'POST',body:{dependencies}});
     return result.allowed===true;
    }
   }
  };
 }}]};
}
