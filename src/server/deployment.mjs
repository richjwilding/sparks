// Public browser origins are explicit configuration, never inferred from proxy headers.
export function deployment(env=process.env){
 const port=Number(env.PORT??4310),framePort=Number(env.FRAME_PORT??4311);if(![port,framePort].every(n=>Number.isInteger(n)&&n>0&&n<65536)||port===framePort)throw Error('Distinct valid Studio/preview ports required');
 const origin=env.STUDIO_ORIGIN??`http://127.0.0.1:${port}`,previewBase=env.PREVIEW_ORIGIN??`http://localhost:${framePort}`;
 const parse=value=>{const u=new URL(value);if(u.origin!==value||u.username||u.password||!['http:','https:'].includes(u.protocol))throw Error('Configure an exact HTTP(S) origin without a path');return u};const studio=parse(origin),preview=parse(previewBase);
 const local=u=>['127.0.0.1','localhost'].includes(u.hostname);if((!local(studio)||!local(preview))&&(studio.protocol!=='https:'||preview.protocol!=='https:'))throw Error('Deployed Studio and preview origins require HTTPS');
 if(studio.host===preview.host||studio.hostname.endsWith('.'+preview.hostname))throw Error('Preview hostname space must be separate from Studio');
 const frameOrigin=id=>{if(!/^(?:[a-z][a-z0-9-]{0,62})$/.test(id))throw Error('Invalid Spark hostname');return `${preview.protocol}//${id}.${preview.host}`};
 const frameArtefact=host=>{const suffix='.'+preview.host;if(typeof host!=='string'||!host.endsWith(suffix))return null;const id=host.slice(0,-suffix.length);return /^[a-z][a-z0-9-]{0,62}$/.test(id)?id:null};
 return {port,framePort,origin,studioHost:studio.host,previewBase,frameOrigin,frameArtefact,frameCsp:`${preview.protocol}//*.${preview.host}`,bindHost:env.BIND_HOST??'127.0.0.1',internalOrigin:`http://127.0.0.1:${port}`,deployed:!local(studio)};
}
export function containerEngine(env=process.env){const engine=env.CONTAINER_ENGINE??'podman';if(!['docker','podman'].includes(engine))throw Error('CONTAINER_ENGINE must be docker or podman');return {engine,image:env.WORKER_IMAGE??'localhost/builder-worker:phase0',host:engine==='docker'?'host.docker.internal':'host.containers.internal',egress:engine==='docker'?'bridge':'podman',userArgs:engine==='podman'?['--userns=keep-id']:[]}}

// Internal coordinator routing is operator configuration, never browser input.
export function piRelayRouting(toolUrl,env=process.env){
 const {host,egress}=containerEngine(env);let origin=new URL(toolUrl).origin;
 if(env.PI_RELAY_ORIGIN){const u=new URL(env.PI_RELAY_ORIGIN);if(u.origin!==env.PI_RELAY_ORIGIN||u.protocol!=='http:'||u.username||u.password||!u.port)throw Error('PI_RELAY_ORIGIN must be an exact internal HTTP origin with a port');origin=u.origin}
 else origin=origin.replace('127.0.0.1',host);
 const network=env.WORKER_EGRESS_NETWORK??egress;if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(network))throw Error('Invalid worker relay network');
 return {origin,network};
}
