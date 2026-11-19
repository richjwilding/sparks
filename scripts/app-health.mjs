// A health probe must preserve exact Host checks, even behind a TLS tunnel.
import http from 'node:http';import {readFile} from 'node:fs/promises';
try{
 const {env}=JSON.parse(await readFile(process.env.PILOT_CONFIG??'.local/pilot.json','utf8'));
 const port=Number(env.PORT??4310),host=new URL(env.STUDIO_ORIGIN??`http://127.0.0.1:${port}`).host;
 await new Promise((resolve,reject)=>{const r=http.get({hostname:'127.0.0.1',port,path:'/health',headers:{host},timeout:8000},res=>{res.resume();res.on('end',()=>res.statusCode===200?resolve():reject(Error('Not ready')))});r.on('error',reject);r.on('timeout',()=>r.destroy(Error('Health timeout')))});
}catch{process.exitCode=1}
