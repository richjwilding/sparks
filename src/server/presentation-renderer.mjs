import {browserEnvironment} from './preview-review.mjs';
import {readFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {Fault} from './data.mjs';
let running=0;
// Explicit model visual review only. Normal builds never launch a browser or Office.
export async function renderPresentationImages(bytes,indexes,{signal}={}){
 if(running)throw new Fault(429,'A visual review is running; try again shortly');
 if(bytes.length>16*1024*1024||indexes.length>3||indexes.some(i=>!Number.isInteger(i)||i<0||i>=30))throw new Fault(400,'Invalid presentation review');
 running++;let browser;const abort=()=>{void browser?.close()};
 try{
  if(signal?.aborted)throw new Fault(409,'Visual review cancelled');
  const [html,script,css]=await Promise.all(['presentation-viewer.html','presentation-viewer.js','style.css'].map(f=>readFile('dist/'+f)));
  const fonts=await Promise.all(['PlusJakartaSans','JetBrainsMono'].flatMap(f=>['Regular','Bold'].map(async w=>({family:f==='PlusJakartaSans'?'Plus Jakarta Sans':'JetBrains Mono',source:[...await readFile('src/worker/office/resources/fonts/'+f+'-'+w+'.ttf')],descriptors:{weight:w==='Bold'?'700':'400'}}))));
  browser=await chromium.launch({headless:true,chromiumSandbox:true,env:browserEnvironment()});signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)throw new Fault(409,'Visual review cancelled');
  const page=await browser.newPage({viewport:{width:1200,height:675},deviceScaleFactor:1});page.setDefaultTimeout(15000);
  await page.route('**/*',async route=>{
   const url=route.request().url();const path=new URL(url).pathname;
   if(!url.startsWith('https://presentation.invalid/'))return route.abort();
   if(path==='/')return route.fulfill({contentType:'text/html',body:'<iframe sandbox="allow-scripts" style="position:fixed;inset:0;width:100%;height:100%;border:0" src="/presentation-viewer.html"></iframe><script>window.addEventListener("message",e=>{if(e.source===document.querySelector("iframe").contentWindow&&e.data.ready)window.ready=true})</script>'});
   const item={'/presentation-viewer.html':[html,'text/html'],'/presentation-viewer.js':[script,'text/javascript'],'/style.css':[css,'text/css']}[path];
   return item?route.fulfill({body:item[0],contentType:item[1],headers:{'Content-Security-Policy':"default-src 'none'; script-src https://presentation.invalid; style-src https://presentation.invalid 'unsafe-inline'; img-src blob: data:; font-src blob: data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"}}):route.abort();
  });
  await page.goto('https://presentation.invalid/');await page.waitForFunction(()=>window.ready===true);
  const images=[];for(const index of indexes){
   const frame=page.frames().find(f=>f.url().endsWith('/presentation-viewer.html'));await frame.evaluate(()=>delete document.documentElement.dataset.rendered);
   await page.evaluate(({bytes,fonts,index})=>document.querySelector('iframe').contentWindow.postMessage({type:'sparks-presentation-load',bytes:new Uint8Array(bytes).buffer,fonts:fonts.map(f=>({...f,source:new Uint8Array(f.source).buffer})),key:'capture',capture:true,page:index},'*'),{bytes:[...bytes],fonts,index});
   await frame.waitForFunction(()=>document.documentElement.dataset.rendered==='true');
   const image=await frame.locator('[data-capture-slide]').screenshot({type:'png',timeout:15000});images.push({data:image.toString('base64'),mimeType:'image/png'});
  }
  return images;
 }finally{signal?.removeEventListener('abort',abort);try{await browser?.close()}finally{running--;}}
}
