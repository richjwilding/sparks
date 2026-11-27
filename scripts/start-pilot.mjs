// Trusted host entrypoint. Secrets never go into worker mounts or public responses.
import {readFile,stat} from 'node:fs/promises';import {resolve,dirname} from 'node:path';
const file=resolve(process.env.PILOT_CONFIG??'.local/pilot.json'),c=JSON.parse(await readFile(file,'utf8'));
const allowed=['SPARKS_DOWNLOAD_USER_AGENTS','FILE_SCANNER_ENDPOINT','FILE_SCANNER_CONFIG','STUDIO_ORIGIN','PREVIEW_ORIGIN','PORT','FRAME_PORT','BIND_HOST','CONTAINER_ENGINE','WORKER_IMAGE','DOCUMENT_WORKER_IMAGE','ANALYSIS_WORKER_IMAGE','PI_MODEL','PI_CODING_AGENT_DIR','IDENTITY_MODE','IDENTITY_CONFIG','STORAGE_BACKEND','STORAGE_CONFIG','STATE_DIR','DOCKER_HOST','DOCKER_CONFIG','EXA_ENV_FILE','ADMIN_CONFIG','SPARKS_EXTENSIONS_CONFIG','PI_RELAY_ORIGIN','WORKER_EGRESS_NETWORK','TUNNEL_BIND_HOST','RUNTIME_ARCHIVE_DIR','MODEL_MAX_OUTPUT_TOKENS'];
if(!c.env||Object.keys(c.env).some(k=>!allowed.includes(k))||Object.values(c.env).some(v=>typeof v!=='string'))throw Error('Invalid pilot environment');
for(const [k,v]of Object.entries(c.env))process.env[k]=v;
if(process.env.IDENTITY_MODE!=='oidc'||process.env.STORAGE_BACKEND!=='postgres')throw Error('Pilot requires configured sign-in and PostgreSQL');
if(c.openRouterKeyFile){const p=resolve(dirname(file),c.openRouterKeyFile),s=await stat(p);if(s.mode&0o077)throw Error('Model key file must be owner-only');process.env.OPENROUTER_API_KEY=(await readFile(p,'utf8')).trim()}
if(process.env.RUNTIME_ARCHIVE_DIR){const {archiveRuntimes}=await import('../src/server/runtime-assets.mjs');await archiveRuntimes()}
await import('../src/server/index.mjs');
if(c.tunnel){const {tunnelProxy}=await import('../src/server/tunnel-proxy.mjs');const proxy=await tunnelProxy(process.env,c.tunnel);for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>proxy.close());console.log('Loopback tunnel ingress ready on '+c.tunnel.studio+' and '+c.tunnel.preview)}
