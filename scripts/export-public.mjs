// Clean-tree source export only. Never copies Git history, ignored files or runtime state.
import {readFile,writeFile,mkdir,copyFile,lstat,readdir} from 'node:fs/promises';
import {resolve,relative,dirname,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=process.cwd(),scope=JSON.parse(await readFile('distribution/file-scope.json','utf8'));
const publicFiles=scope.public??[],privateFiles=scope.private??[],excluded=scope.nonDistributable??[];
if(scope.format!==1)throw Error('Unknown distribution inventory');
const all=[...publicFiles,...privateFiles,...excluded],seen=new Set();
for(const path of all){if(typeof path!=='string'||!path||path.includes('\\')||path.split('/').some(p=>p==='..'||p==='.'||!p)||seen.has(path))throw Error('Unsafe or duplicate inventory path');seen.add(path)}
// .gitignore is copied explicitly, but no other dot-path may enter the public set.
const allowedDot=new Set(['.gitignore','.dockerignore','.containerignore','.gitattributes']);
for(const p of publicFiles)if(p.split('/').some(s=>s.startsWith('.'))&&!allowedDot.has(p))throw Error('Dot-path is not public');
const forbidden=p=>p.startsWith('private/')||p.startsWith('.local/')||p.startsWith('.phase0/')||p.split('/').includes('.git')||/\.(pptx|xlsx|docx|pdf)$/i.test(p);
if(publicFiles.some(forbidden))throw Error('Private/runtime/native reference path in public inventory');
let sourceFiles;
try{sourceFiles=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).split('\0').filter(Boolean)}catch{
 const ignore=new Set(['node_modules','dist','.git','.local','.phase0','test-results','playwright-report']);
 const walk=async(dir='')=>{const out=[];for(const e of await readdir(join(root,dir),{withFileTypes:true})){if(ignore.has(e.name))continue;const path=dir?dir+'/'+e.name:e.name;if(e.isDirectory())out.push(...await walk(path));else out.push(path)}return out};sourceFiles=await walk();
}
const existing=[];for(const path of sourceFiles){try{await lstat(path);existing.push(path)}catch(e){if(e.code!=='ENOENT')throw e}}
const missing=existing.filter(p=>!seen.has(p)&&p!=='PUBLIC_EXPORT.json');if(missing.length)throw Error('Unclassified files; review distribution inventory: '+missing.join(', '));
for(const path of publicFiles){const s=await lstat(path);if(!s.isFile()||s.isSymbolicLink())throw Error('Public entries must be regular files');for(let parent=dirname(path);parent!=='.';parent=dirname(parent))if((await lstat(parent)).isSymbolicLink())throw Error('Symlinked source directory is not exportable')}
if(process.argv.includes('--check')){console.log(JSON.stringify({publicFiles:publicFiles.length,privateFiles:privateFiles.length,nonDistributable:excluded.length,checked:true}));process.exit(0)}
const output=process.argv[2];if(!output||output.startsWith('--'))throw Error('Usage: node scripts/export-public.mjs EMPTY-NEW-DIRECTORY | --check');
const dest=resolve(output);if(!relative(root,dest).startsWith('..'))throw Error('Export must be outside this checkout');
await mkdir(dest,{mode:0o700});
for(const path of publicFiles){await mkdir(dirname(join(dest,path)),{recursive:true});await copyFile(path,join(dest,path))}
// A public distribution does not carry private path inventories or mixed-repo metadata.
await writeFile(join(dest,'distribution/file-scope.json'),JSON.stringify({format:1,public:publicFiles,private:[],nonDistributable:[]},null,2)+'\n');
for(const file of ['package.json','package-lock.json']){const value=JSON.parse(await readFile(join(dest,file),'utf8'));if(file==='package.json')value.license='Apache-2.0';else value.packages[''].license='Apache-2.0';await writeFile(join(dest,file),JSON.stringify(value,null,2)+'\n')}
const files=[];for(const path of publicFiles){const bytes=await readFile(join(dest,path));files.push({path,sha256:createHash('sha256').update(bytes).digest('hex')})}
await writeFile(join(dest,'PUBLIC_EXPORT.json'),JSON.stringify({format:1,historyIncluded:false,privatePackagesIncluded:false,files},null,2)+'\n');
console.log(JSON.stringify({exported:files.length,historyIncluded:false,destination:dest}));
