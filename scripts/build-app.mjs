// Stage only public runtime inputs. No private source, state, credentials or .git.
import {mkdtemp,mkdir,copyFile,rm,readFile,writeFile,lstat} from 'node:fs/promises';
import {dirname,join} from 'node:path';import {tmpdir} from 'node:os';import {spawn} from 'node:child_process';
import {containerEngine} from '../src/server/deployment.mjs';
const {engine}=containerEngine(),dir=await mkdtemp(join(tmpdir(),'sparks-app-image-'));
try{
 const scope=JSON.parse(await readFile('distribution/file-scope.json'));
 const selected=scope.public.filter(p=>p.startsWith('src/')||p.startsWith('skills/')||['package.json','package-lock.json','LICENSE','LICENSE-SCOPE.md','NOTICE','scripts/build.mjs','scripts/workbook-sandbox-build.mjs','scripts/start-pilot.mjs','scripts/app-health.mjs','infra/storage/001-foundation.sql'].includes(p));
 for(const p of selected){const s=await lstat(p);if(!s.isFile()||s.isSymbolicLink())throw Error('Invalid public image input');for(let parent=dirname(p);parent!=='.';parent=dirname(parent))if((await lstat(parent)).isSymbolicLink())throw Error('Symlinked public image directory');await mkdir(dirname(join(dir,p)),{recursive:true});await copyFile(p,join(dir,p))}
 await copyFile('infra/app/Containerfile',join(dir,'Containerfile'));
 for(const file of ['package.json','package-lock.json']){const p=join(dir,file),value=JSON.parse(await readFile(p));if(file==='package.json')value.license='Apache-2.0';else value.packages[''].license='Apache-2.0';await writeFile(p,JSON.stringify(value,null,2)+'\n')}
 await mkdir(join(dir,'distribution'));await writeFile(join(dir,'distribution/file-scope.json'),JSON.stringify({format:1,public:selected,private:[],nonDistributable:[]}));
 await writeFile(join(dir,'image-inputs.json'),JSON.stringify(selected));
 await new Promise((resolve,reject)=>{const p=spawn(engine,['build','-f',join(dir,'Containerfile'),'-t',process.env.APP_IMAGE??'localhost/sparks-app:1',dir],{stdio:'inherit'});p.on('error',reject);p.on('exit',code=>code===0?resolve():reject(Error('Application image build failed')))});
}finally{await rm(dir,{recursive:true,force:true})}
