import http from 'node:http';
// Internal HTTP transport of actual frame-service bytes. Preserve the configured
// preview Host (including HTTPS deployments); no login cookie is forwarded.
export function reviewAsset(url,framePort,signal){return new Promise((resolve,reject)=>{
 const request=http.get({hostname:'127.0.0.1',port:framePort,path:url.pathname+url.search,headers:{host:url.host},signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])},response=>{
  const parts=[];let bytes=0;response.on('data',chunk=>{bytes+=chunk.length;if(bytes>8*1024*1024)response.destroy(Error('Preview asset exceeds review limit'));else parts.push(chunk)});response.on('error',reject);response.on('end',()=>{
   const body=Buffer.concat(parts);if(response.statusCode!==200){let error='Read denied';try{error=JSON.parse(body).error??error}catch{}reject(Error('Preview asset unavailable (HTTP '+response.statusCode+'): '+String(error).slice(0,200)));return}
   const headers={};for(const k of ['content-type','content-security-policy','access-control-allow-origin','x-content-type-options','referrer-policy','cache-control'])if(typeof response.headers[k]==='string')headers[k]=response.headers[k];resolve({status:200,body,headers});
  });
 });request.on('error',reject);
})}
