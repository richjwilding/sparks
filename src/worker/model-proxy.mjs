// Trusted, credential-free relay. Only the host gateway holds model credentials.
import http from 'node:http';
import {Readable} from 'node:stream';
const base=process.env.BUILDER_HOST_URL,modelTimeout=Number(process.env.BUILDER_MODEL_TIMEOUT_MS??180000);if(!Number.isInteger(modelTimeout)||modelTimeout<1000||modelTimeout>900000)throw Error('Invalid model relay timeout');
const server=http.createServer(async(req,res)=>{
 try{
  const pathname=new URL(req.url,'http://gateway').pathname;
  if(req.method!=='POST'||!['/tools','/model/chat/completions','/model/responses','/model/v1/messages'].includes(pathname)){res.writeHead(403);res.end('Route denied: '+pathname);return;}
  const limit=pathname==='/tools'?300000:8*1024*1024;
  let body=Buffer.alloc(0);for await(const c of req){if(body.length+c.length>limit){res.writeHead(413);res.end();return;}body=Buffer.concat([body,c]);}
  const upstream=await fetch(base+(pathname==='/tools'?'/internal/pi-tool':'/internal/pi-model'),{method:'POST',headers:{'Content-Type':'application/json',...(req.headers['anthropic-version']?{'anthropic-version':req.headers['anthropic-version']}:{}),...(req.headers['anthropic-beta']?{'anthropic-beta':req.headers['anthropic-beta']}:{}),Authorization:`Bearer ${process.env.BUILDER_TOOL_TOKEN}`},body,signal:AbortSignal.timeout(pathname==='/tools'?120000:modelTimeout)});
  res.writeHead(upstream.status,{'Content-Type':upstream.headers.get('content-type')??'application/json'});
  if(upstream.body)Readable.fromWeb(upstream.body).on('error',()=>res.destroy()).pipe(res);else res.end();
 }catch{if(!res.headersSent)res.writeHead(502);res.end('Gateway unavailable');}
});
server.listen(8080,'0.0.0.0');
