// Operator-controlled configuration only. Never accept module paths from an API/model.
import {readFileSync,statSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
export function extensionConfiguration(file=process.env.SPARKS_EXTENSIONS_CONFIG??'.local/extensions.json'){
 if(file==='none')return {extensions:[],contentPacks:[]};
 let value;
 try{if(statSync(file).mode&0o077)throw Error('Extension configuration must be owner-only');value=JSON.parse(readFileSync(file,'utf8'))}catch(e){if(e.code==='ENOENT'&&!process.env.SPARKS_EXTENSIONS_CONFIG&&file==='.local/extensions.json')return {extensions:[],contentPacks:[]};throw e}
 if(value.format!==1||Object.keys(value).some(k=>!['format','extensions','contentPacks'].includes(k))||!Array.isArray(value.extensions??[])||!Array.isArray(value.contentPacks??[]))throw Error('Invalid extension configuration');
 const root=dirname(resolve(file)),ids=new Set();
 const path=v=>{if(typeof v!=='string'||!v||v.includes('\0'))throw Error('Invalid installed extension path');return resolve(root,v)};
 const extensions=(value.extensions??[]).map(e=>{if(!e||Object.keys(e).some(k=>!['id','entrypoint'].includes(k))||typeof e.id!=='string'||!/^[a-z][a-z0-9-]{0,63}$/.test(e.id)||ids.has(e.id))throw Error('Invalid or duplicate extension');ids.add(e.id);return {id:e.id,entrypoint:path(e.entrypoint)}});
 const contentPacks=(value.contentPacks??[]).map(p=>{if(!p||Object.keys(p).some(k=>!['root','skills','blueprints'].includes(k)))throw Error('Invalid content pack');return {root:path(p.root),skills:path(p.skills),blueprints:path(p.blueprints)}});
 return {extensions,contentPacks};
}
export const installedContentPacks=extensionConfiguration().contentPacks;
