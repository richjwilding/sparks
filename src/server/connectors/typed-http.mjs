import Ajv from 'ajv';
import {Fault} from '../data.mjs';
import {boundedJson} from '../identity.mjs';
import {schemaHash} from '../../worker/record-schemas.mjs';
import {remoteCatalog} from './remote-catalog.mjs';

const ajv=new Ajv({strict:false});
const namePattern=/^[a-z][a-z0-9_-]{0,63}$/;

export function typedHttpProvider(provider){
 const binding=provider.dataBinding;
 if(typeof provider.version!=='string'||!provider.version||provider.version.length>100||binding?.version!==1||provider.resourceSelection!=='none'||!Array.isArray(binding.operations)||!binding.operations.length||binding.operations.length>100||typeof binding.discover!=='function'||typeof binding.read!=='function')throw Error('Invalid typed HTTP data binding');
 const endpoint=new URL(provider.endpoint);
 if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password)throw Error('Typed data bindings require an approved HTTPS origin');
 const operations=new Map();
 for(const operation of binding.operations){
  const {name,inputSchema,rowSchema}=operation;
  if(typeof name!=='string'||!namePattern.test(name)||operations.has(name)||!inputSchema||!rowSchema||Buffer.byteLength(JSON.stringify(operation))>64000)throw Error('Invalid typed data operation');
  operations.set(name,{input:ajv.compile(inputSchema),row:ajv.compile(rowSchema),rowSchema});
 }
 if(provider.snapshotAccessScope!==undefined)throw Error('Typed data bindings use record-level verification');
 const canRetain=typeof binding.verifyRetainedAccess==='function';
 return {...provider,readTools:[...operations.keys()],snapshotSupport:canRetain,queryVersion:'typed-http:'+provider.version,operations};
}

export function typedCatalog(provider){
 const catalog=remoteCatalog(provider,provider.dataBinding.operations);
 // Output schemas and adapter changes also require a fresh policy review.
 return {...catalog,tools:catalog.tools.map(tool=>({...tool,schemaHash:schemaHash({input:tool.inputSchema,row:provider.operations.get(tool.name).rowSchema,version:provider.version})}))};
}

export function typedContext(provider,token,fetcher,signal,operation){
 const origin=new URL(provider.endpoint).origin;
 const deadline=AbortSignal.timeout(45000);
 const requestSignal=signal?AbortSignal.any([signal,deadline]):deadline;
 return Object.freeze({signal:requestSignal,operation,async json(path,options={}){
  if(requestSignal.aborted)throw new Fault(409,'Typed source request cancelled or timed out');
  const endpoint=new URL(path,provider.endpoint);
  if(endpoint.origin!==origin||endpoint.username||endpoint.password)throw new Fault(403,'Source credentials must stay on the approved origin');
  const method=options.method??'GET';
  if(!['GET','POST'].includes(method))throw new Fault(400,'Unsupported source read method');
  const body=options.body===undefined?undefined:JSON.stringify(options.body);
  if(body!==undefined&&(method!=='POST'||Buffer.byteLength(body)>256000))throw new Fault(400,'Invalid source request body');
  const response=await fetcher(endpoint,{method,headers:{Authorization:'Bearer '+token.accessToken,Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'})},body,signal:requestSignal,redirect:'error'});
  if(!response.ok){await response.body?.cancel();throw new Fault([401,403,404,429].includes(response.status)?response.status:502,'Typed source rejected the request')}
  return boundedJson(response);
 }});
}

export function typedPage(provider,q,value){
 const schema=provider.operations.get(q.tool);
 if(!value||!Array.isArray(value.rows)||value.rows.length>1000||value.rows.some(r=>!r||typeof r.id!=='string'||!r.id||r.id.length>2000||!schema.row(r))||new Set(value.rows.map(r=>r.id)).size!==value.rows.length||typeof value.complete!=='boolean'||value.nextCursor!==null&&(typeof value.nextCursor!=='string'||!value.nextCursor||value.nextCursor.length>4096)||value.complete&&value.nextCursor!==null||value.totalRows!==null&&(!Number.isSafeInteger(value.totalRows)||value.totalRows<value.rows.length)||typeof value.coverage!=='string'||!value.coverage.trim()||value.coverage.length>2000)throw new Fault(502,'Typed source returned an invalid page');
 const dependencies=value.dependencies;
 if(dependencies!==undefined&&(!Array.isArray(dependencies)||dependencies.length>1000||dependencies.some(d=>!d||Object.keys(d).some(k=>k!=='resource'&&k!=='id')||typeof d.resource!=='string'||!d.resource||d.resource.length>256||typeof d.id!=='string'||!d.id||d.id.length>2000)))throw new Fault(502,'Typed source returned invalid access dependencies');
 const result={rows:value.rows,schema:schema.rowSchema,totalRows:value.totalRows,nextCursor:value.nextCursor,complete:value.complete,provenance:{connector:q.connector,tool:q.tool,adapterVersion:provider.version,observedAt:new Date().toISOString(),dataMode:'live',coverage:value.coverage}};
 if(Buffer.byteLength(JSON.stringify(result))>2000000)throw new Fault(413,'Typed source page exceeds 2 MB');
 return {result,dependencies};
}
