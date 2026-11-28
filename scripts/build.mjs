import {workbookSandboxStorage} from './workbook-sandbox-build.mjs';
import {build,transform} from 'esbuild';
import {SDK_VERSION} from '../src/runtime/version.mjs';
import {createHash} from 'node:crypto';
import {mkdir,copyFile,writeFile,readFile} from 'node:fs/promises';
// Worker extensions are loaded by Pi rather than the browser bundle; parse them here too.
await transform(await readFile('src/worker/pi-extension.ts','utf8'),{loader:'ts',format:'esm'});
await mkdir('dist/runtime',{recursive:true});
await writeFile('dist/chart-library-notices.txt',(await Promise.all(['@tanstack/charts','recharts'].map(async name=>name+'\n'+await readFile('node_modules/'+name+'/LICENSE','utf8')))).join('\n\n'));

await build({entryPoints:['src/runtime/platform.tsx'],outfile:'dist/runtime/platform.js',bundle:true,format:'esm',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},minify:true});
await writeFile('dist/runtime/runtime.css',':root{font:14px/1.5 system-ui,sans-serif;color:#233c34;background:#fafbf9}*{box-sizing:border-box}body{margin:0}button,input,select,textarea{font:inherit}button{cursor:pointer}button:disabled{cursor:default}');
await build({entryPoints:['src/client/main.tsx'],outfile:'dist/workspace.js',bundle:true,format:'esm',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},minify:true});
await copyFile('src/client/style.css','dist/style.css');
await build({entryPoints:['src/client/workbook-frame.mjs'],plugins:[workbookSandboxStorage],outfile:'dist/workbook-viewer.js',bundle:true,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},minify:true,loader:{'.woff2':'dataurl','.woff':'dataurl','.ttf':'dataurl'}});
await writeFile('dist/workbook-viewer.html','<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Spreadsheet editor</title><link rel="stylesheet" href="/workbook-viewer.css"><style>body{margin:0;font:12px Arial;background:white;color:#183c2a}body>header{display:flex;align-items:center;gap:12px;height:42px;padding:0 12px;border-bottom:1px solid #ddd}body>header button{padding:5px 9px;border:1px solid #ccc;border-radius:5px;background:white;color:#183c2a}#status{margin-right:auto}#charts-panel{position:absolute;right:0;top:43px;bottom:0;width:370px;max-width:60vw;overflow:auto;background:#fafcfb;padding:12px;border-left:1px solid #dce4df}#charts-panel[hidden]{display:none}body.with-charts #app{width:calc(100% - min(370px,60vw))}body>header{background:#f6f9f7;gap:6px}body>header button[aria-expanded=true],#save:not(:disabled){background:#193e2b;color:white}body>header button:disabled{opacity:.55}@media(max-width:620px){body.with-charts #app{width:100%}#charts-panel{box-sizing:border-box;max-width:100%;width:100%;z-index:3}#status{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}}#charts-panel input:not([type=checkbox]):not([type=color]),#charts-panel select{display:block;width:100%;padding:6px;margin-top:4px;border:1px solid #cbd6cf;border-radius:4px}#charts-panel button{background:white;border:1px solid #cbd6cf;border-radius:4px;padding:5px 9px;color:#003c28}@media(max-width:900px){body.with-charts #app{width:100%;height:55vh}body.with-charts #charts-panel{position:static;width:100%;max-width:none;height:calc(45vh - 43px);border-left:0;border-top:1px solid #dce4df}}#app{height:calc(100vh - 43px)}#error{position:fixed;bottom:32px;right:12px;padding:10px;background:#fff1ed;max-width:350px;z-index:9999}#error:empty{display:none}</style><header><span id="status" role="status">Loading workbook…</span><button id="save">Save</button><button id="download">Download XLSX</button></header><div id="app"></div><div id="error" role="alert"></div><script src="/workbook-viewer.js"></script></html>');

await build({entryPoints:['src/client/presentation-frame.tsx'],outfile:'dist/presentation-viewer.js',bundle:true,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'\"production\"'},minify:true});
await writeFile('dist/presentation-viewer.html','<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>PowerPoint preview</title><link rel="stylesheet" href="/style.css"><div id="root"></div><script src="/presentation-viewer.js"></script></html>');
await writeFile('dist/presentation-renderer-notices.txt',(await Promise.all([['@aiden0z/pptx-renderer','LICENSE'],['@aiden0z/pptx-renderer','THIRD_PARTY_NOTICES.md'],['@aiden0z/pptx-renderer','licenses/ECMA-text-copyright-notice.txt'],['@aiden0z/pptx-renderer','licenses/mtx-decompressor-MPL-2.0.txt'],['echarts','LICENSE'],['echarts','NOTICE'],['zrender','LICENSE']].map(async ([pkg,file])=>'\n'+pkg+'/'+file+'\n'+await readFile('node_modules/'+pkg+'/'+file,'utf8')))).join('\n'));
await mkdir('dist/presentation-fonts',{recursive:true});
for(const family of ['PlusJakartaSans','JetBrainsMono'])for(const weight of ['Regular','Bold'])await copyFile('src/worker/office/resources/fonts/'+family+'-'+weight+'.ttf','dist/presentation-fonts/'+family+'-'+weight+'.ttf');
const favicon='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="5" fill="%231e1e1e"/><path fill="%2300d967" d="M13 2 5 13h6l-1 9 9-13h-6z"/></svg>'.replaceAll('%23','#'));
await writeFile('dist/index.html','<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sparks</title><meta name="theme-color" content="#ffffff"><link rel="icon" href="'+favicon+'"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script type="module" src="/workspace.js"></script></body></html>');
async function pinRuntime(name){
const platform=await readFile('dist/runtime/platform.js'),css=await readFile('dist/runtime/runtime.css');
const id=createHash('sha256').update(platform).update(css).digest('hex').slice(0,24);
await mkdir(`dist/runtime/${id}`,{recursive:true});await copyFile('dist/runtime/platform.js',`dist/runtime/${id}/platform.js`);await copyFile('dist/runtime/runtime.css',`dist/runtime/${id}/runtime.css`);
const pkg=JSON.parse(await readFile('package.json','utf8'));
await writeFile('dist/runtime/'+name,JSON.stringify({id,sdkVersion:SDK_VERSION,dependencies:pkg.dependencies,lockHash:createHash('sha256').update(await readFile('package-lock.json')).digest('hex')}));
console.log('Built runtime '+id);
}
await pinRuntime('manifest.json');
await build({entryPoints:['src/runtime/legacy-platform.tsx'],outfile:'dist/runtime/platform.js',bundle:true,format:'esm',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},minify:true});
await pinRuntime('legacy-manifest.json');
