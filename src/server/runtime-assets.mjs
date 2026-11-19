// Persist immutable web runtimes across application-image upgrades.
import {readFile,readdir,mkdir,writeFile,access} from 'node:fs/promises';
import {resolve,join} from 'node:path';import {createHash} from 'node:crypto';
const hashId=id=>/^[a-f0-9]{24}$/.test(id);
export async function archiveRuntimes({source='dist/runtime',archive=process.env.RUNTIME_ARCHIVE_DIR}={}){
 if(!archive)return;await mkdir(archive,{recursive:true});
 for(const e of await readdir(source,{withFileTypes:true})){
  if(!e.isDirectory()||!hashId(e.name))continue;
  const js=await readFile(join(source,e.name,'platform.js')),css=await readFile(join(source,e.name,'runtime.css'));
  if(createHash('sha256').update(js).update(css).digest('hex').slice(0,24)!==e.name)throw Error('Runtime hash mismatch');
  const path=join(archive,e.name);await mkdir(path,{recursive:true});
  for(const [name,bytes]of [['platform.js',js],['runtime.css',css]])try{await writeFile(join(path,name),bytes,{flag:'wx'})}catch(error){if(error.code!=='EEXIST')throw error;if(!(await readFile(join(path,name))).equals(bytes))throw Error('Immutable runtime archive conflict')}
 }
}
export async function runtimeAssetPath(id,file,{source='dist/runtime',archive=process.env.RUNTIME_ARCHIVE_DIR}={}){
 if(!hashId(id)||!['platform.js','runtime.css'].includes(file))throw Error('Invalid runtime asset');
 const current=resolve(source,id,file);try{await access(current);return current}catch(e){if(e.code!=='ENOENT'||!archive)throw e}
 return resolve(archive,id,file);
}
