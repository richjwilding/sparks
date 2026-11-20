// Stage only hash-pinned runtime helpers/fonts; no upstream downloads or experiment code.
import {mkdtemp,readFile,writeFile,mkdir,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';import {spawn} from 'node:child_process';
import {containerEngine} from '../src/server/deployment.mjs';
const test=process.argv.includes('--test'),{engine}=containerEngine(),image=process.env.DOCUMENT_WORKER_IMAGE??'localhost/sparks-native-worker:'+(test?'test':'1'),dir=await mkdtemp(join(tmpdir(),'sparks-native-image-'));
const hash=b=>createHash('sha256').update(b).digest('hex');
try{
 await copyFile('infra/native-worker/Containerfile',join(dir,'Containerfile'));
 await copyFile('scripts/read-upload.py',join(dir,'read-upload.py'));
 const lock=JSON.parse(await readFile('vendor/hermes-pptx/source.json'));
 for(const e of lock.files){if(!/^(scripts\/pptx_(create|edit|from_template)\.py|LICENSE(-repository)?)$/.test(e.path))throw Error('Unexpected native helper');const data=await readFile('vendor/hermes-pptx/'+e.path);if(hash(data)!==e.sha256||data.length!==e.bytes)throw Error('Pinned helper changed');const path=join(dir,'helpers',e.path);await mkdir(dirname(path),{recursive:true});await writeFile(path,data)}
 await copyFile('vendor/hermes-pptx/source.json',join(dir,'helpers/source.json'));
 const fonts=JSON.parse(await readFile('src/worker/office/resources/fonts/sources.json'));await mkdir(join(dir,'fonts'));
 for(const f of fonts){const bytes=await readFile('src/worker/office/resources/fonts/'+f.file);if(hash(bytes)!==f.sha256)throw Error('Pinned font changed');await writeFile(join(dir,'fonts',f.file),bytes)}
 await new Promise((resolve,reject)=>{const p=spawn(engine,['build','-f',join(dir,'Containerfile'),'--target',test?'test':'runtime','-t',image,dir],{stdio:'inherit'});p.on('error',reject);p.on('exit',code=>code===0?resolve():reject(Error('Native worker build failed')))});
 console.log('Native '+(test?'test':'runtime')+' worker ready: '+image);
}finally{await rm(dir,{recursive:true,force:true})}
