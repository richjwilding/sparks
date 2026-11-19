import {randomBytes} from 'node:crypto';
import {browserEnvironment,validatePreviewRequest} from './preview-review.mjs';
const js=v=>JSON.stringify(v).replaceAll('<','\\u003c');
// Loads the existing preview's actual HTTP assets. SDK requests use the same
// runtime broker as Studio, with authority reduced to reads, never substitutes.
export async function renderLiveReview({frame,origin,loadAsset,invoke,authorize,signal,request={},plan}){
 const {actions:requested,checks,widths}=validatePreviewRequest({widths:[1100,220],...request});
 const harness=origin+'/__review/'+randomBytes(24).toString('hex'),frameURL=frame.url,assetOrigin=new URL(frameURL).origin;
 const {chromium}=await import('@playwright/test');let browser;const reports=[],images=[],errors=[],blockedRequests=[],blockedWrites=[],actionErrors=[];let calls=0,inflight=0,lastActivity=Date.now(),actions=requested;
 const stop=()=>void browser?.close(),deadline=setTimeout(stop,45000);deadline.unref();signal?.addEventListener('abort',stop,{once:true});
 try{
  await authorize();browser=await chromium.launch({headless:true,chromiumSandbox:true,timeout:15000,env:browserEnvironment(),args:['--host-resolver-rules=MAP *.localhost 127.0.0.1']});
  const context=await browser.newContext({acceptDownloads:false}),page=await context.newPage();
  await page.exposeBinding('__sparkReviewCall',async({frame:caller},m)=>{
   if(caller!==page.mainFrame()||caller.url()!==harness)throw Error('Only the review host can broker requests');
   if(++calls>128||inflight>=8||JSON.stringify(m??null).length>200000)throw Error('Review request budget exceeded');inflight++;lastActivity=Date.now();
   try{await authorize();return await invoke(m?.operation,m?.payload)}catch(e){if(e.status===403&&String(e.message).startsWith('Review is read only'))blockedWrites.push({operation:m?.operation,action:m?.payload?.action??null});throw e}finally{inflight--;lastActivity=Date.now()}
  });
  await context.route('**/*',async route=>{
   const url=route.request().url();if(url===harness)return route.fulfill({contentType:'text/html',headers:{'content-security-policy':`default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline';frame-src ${assetOrigin};base-uri 'none';form-action 'none'`},body:`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100%}</style><iframe sandbox="allow-scripts allow-forms" src=${js(frameURL)}></iframe><script>const f=document.querySelector('iframe');let connected=false;addEventListener('message',e=>{if(connected||e.source!==f.contentWindow||e.origin!=='null'||e.data?.channel!=='builder-ready-v1'||e.data.binding!==${js(frame.binding)}||e.ports.length!==1)return;connected=true;const p=e.ports[0];p.onmessage=async e=>{const m=e.data;if(m?.channel!=='builder-sdk-v1'||!Number.isSafeInteger(m.id)||m.id<1)return;try{p.postMessage({channel:'builder-response-v1',id:m.id,result:await window.__sparkReviewCall(m)})}catch(e){p.postMessage({channel:'builder-response-v1',id:m.id,error:e.message})}};p.start()});</script>`});
   const u=new URL(url);if(route.request().method()!=='GET'||u.origin!==assetOrigin||!((u.pathname.startsWith('/preview/'+frame.binding+'/')&&/\/(index.html|app.js|entry.js|app.css)$/.test(u.pathname))||/^\/runtime\/[a-f0-9]{24}\/(platform.js|runtime.css)$/.test(u.pathname))){blockedRequests.push(url.slice(0,200));return route.abort()}
   try{await authorize();const asset=await loadAsset(u);return route.fulfill(asset)}catch(e){errors.push(e.message.slice(0,500));return route.abort()}
  });
  page.on('pageerror',e=>errors.push(e.message.slice(0,500)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))});page.on('dialog',d=>void d.dismiss());context.on('page',p=>{if(p!==page)void p.close()});
  const settle=async()=>{const end=Date.now()+8000;do{if(!inflight&&Date.now()-lastActivity>=250)return;await new Promise(r=>setTimeout(r,40))}while(Date.now()<end)};
  for(const [n,width]of widths.entries()){
   await authorize();if(signal?.aborted)throw Error('Review cancelled');await page.setViewportSize({width,height:850});lastActivity=Date.now();await page.goto(harness,{waitUntil:'load',timeout:15000});const f=page.frameLocator('iframe');try{await f.locator('#root').waitFor({state:'attached',timeout:8000})}catch(e){throw Error('Preview did not load: '+errors.join('; ')+' '+e.message.slice(0,300))}await settle();
   const snapshot=async()=>({width,...await f.locator('body').evaluate(e=>({text:e.innerText.slice(0,18000),width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,controls:[...e.querySelectorAll('button,input,select,textarea,[role="checkbox"],[role="tab"]')].slice(0,80).map(c=>({tag:c.tagName,label:c.getAttribute('aria-label')??c.labels?.[0]?.textContent??c.textContent?.slice(0,160),type:c.getAttribute('type'),disabled:c.disabled}))})),accessibility:(await f.locator('body').ariaSnapshot()).slice(0,18000),violations:[]});
   if(n===0&&plan)actions=validatePreviewRequest({actions:await plan(await snapshot()),widths:[width]}).actions;
   const target=x=>x.label?f.getByLabel(x.label,{exact:x.match!=='contains'}):x.role?f.getByRole(x.role,{name:x.name,exact:x.match!=='contains'}):f.getByText(x.text,{exact:x.match!=='contains'});
   for(const [index,a]of actions.entries())try{
    if(a.action==='reload')await page.reload({waitUntil:'load'});else{const t=target(a),options={timeout:3000};if(a.action==='click')await t.click(options);else if(a.action==='view')await t.scrollIntoViewIfNeeded(options);else if(a.action==='fill')await t.fill(a.value??'',options);else if(a.action==='select')await t.selectOption(a.value??'',options);else await t.setChecked(a.value!=='false',options)}
    lastActivity=Date.now();await settle();
   }catch(e){actionErrors.push({width,index,action:a,message:e.message.slice(0,600)});break}
   const results=[];for(const c of checks){let passed=false;try{passed=await target(c).isVisible()}catch{}results.push({id:c.id,passed,width})}
   reports.push({...await snapshot(),checks:results});const shot=await page.screenshot({type:'jpeg',quality:65});if(shot.length>400000)throw Error('Review image exceeds limit');images.push({mimeType:'image/jpeg',data:shot.toString('base64')});
  }
  await authorize();return {reports,images,errors:[...new Set(errors)],blockedRequests,blockedWrites,actionErrors,checks:reports.flatMap(r=>r.checks),note:'Existing saved revision reopened separately with its actual runtime, source assets and normal permission-checked live data broker. No synthetic data or SDK simulation. Unsaved state in the user tab is not copied. Only visited states are evidence. Saves, new analysis, cancellation and backend actions are blocked; autosaving controls may therefore be unavailable. Pending/inaccessible data and unvisited results are review limitations, not proof of missing functionality.'};
 }finally{clearTimeout(deadline);signal?.removeEventListener('abort',stop);await browser?.close()}
}
