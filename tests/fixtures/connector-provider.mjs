import http from 'node:http';
export async function connectorFixture(origin,source){
 const port=Number(new URL(origin).port)+7;const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1:'+port);if(u.pathname!=='/authorize'||u.searchParams.get('code_challenge_method')!=='S256'){res.writeHead(400);return res.end()}const target=new URL(u.searchParams.get('redirect_uri'));if(target.origin!==origin){res.writeHead(400);return res.end()}target.searchParams.set('state',u.searchParams.get('state'));target.searchParams.set('code','fixture-code');res.writeHead(303,{Location:target.href});res.end()});await new Promise(r=>server.listen(port,'127.0.0.1',r));server.unref();
 const provider={...source,version:'fixture-1',authorizationEndpoint:'http://127.0.0.1:'+port+'/authorize',tokenEndpoint:'https://connector-fixture.invalid/token',revocationEndpoint:undefined,tenants:async()=>[{id:'fixture-org',name:'Synthetic company'}]};
 const runner={inventory:async()=>[{name:'list-invoices',description:'Invoices',inputSchema:{type:'object',properties:{page:{type:'number'}},required:['page']}}],call:async(_p,env)=>{if(env.XERO_SELECTED_TENANT!=='fixture-org')throw Error('Wrong fixture organisation');return{content:[{type:'text',text:'Synthetic invoice · USD 1250 · Paid'}]}}};
 const fetcher=async()=>Response.json({access_token:'fixture-only-source-token',refresh_token:'fixture-only-refresh',token_type:'Bearer',expires_in:3600,scope:provider.scopes.join(' ')});
 return{provider,runner,fetcher};
}
