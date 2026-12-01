import {readFile} from 'node:fs/promises';
// Historical sources without an engine stamp used the Recharts contract.
export async function chartRuntime(revision){return revision.runtime??JSON.parse(await readFile('dist/runtime/'+(revision.toolchain?.chartEngine==='tanstack-v1'?'manifest.json':'legacy-manifest.json'),'utf8'))}

// Preview-owned controls share typography even when a saved chart has inline button styles.
export const reviewControlCss=`
:is([data-source-link], [data-chart-datasets], [data-calculation-link]){
 display:inline-flex!important;align-items:center;width:auto!important;min-height:24px;
 padding:2px 0!important;border:0!important;background:transparent!important;box-shadow:none!important;
 font:inherit!important;font-size:.75rem!important;font-weight:400!important;line-height:1.4!important;
 color:inherit!important;opacity:.7;text-decoration:none!important;cursor:pointer;
}
:is([data-source-link], [data-chart-datasets], [data-calculation-link]):is(:hover,:focus-visible){
 opacity:1;text-decoration:underline!important;text-underline-offset:3px;
}
figure [data-calculation-link]{margin-inline-start:.85rem}
figure > details:has(> summary[data-source-link]){display:inline-block}
section > [data-calculation-link]{grid-column:1 / -1;justify-self:start;align-self:start}
`;

// Installed by the preview entry point so saved revisions keep their original runtime.
// The editor enables these controls after its first successful bound dataset query.
export function installChartSourceLinks(){
 const origin=new URLSearchParams(location.search).get('parent');
 const binding=location.pathname.split('/')[2];
 function enable(event){
  if(event.source!==parent||event.origin!==origin||event.data?.channel!=='spark-chart-sources-ready'||event.data.binding!==binding)return;
  window.removeEventListener('message',enable);
  const selector='figure[aria-label] > button, figure[aria-label] > details > summary';
  function update(root){
   const controls=root.matches?.(selector)?[root]:root.querySelectorAll(selector);
   for(const control of controls){
    const text=control.textContent.trim();
    if(control.dataset.sourceLink&&text==='View data sources')continue;
    if(!control.hasAttribute('data-chart-datasets')&&!/^(Chart values|View plotted values|View source · .+|View \d+ data sources)$/.test(text))continue;
    control.dataset.sourceLink='true';
    if(text.startsWith('View source · '))control.dataset.legacySource=text.slice(14);
    control.textContent='View data sources';
   }
  }
  // Native HTML tables have no chart component to supply the dataset control.
  const tableLinks=new Map();
  function updateTables(){
   for(const [table,button] of tableLinks)if(!table.isConnected){button.remove();tableLinks.delete(table)}
   for(const table of document.querySelectorAll('table')){
    if(table.closest('figure,dialog,[role="presentation"],[role="none"]')||!table.querySelector('th'))continue;
    let button=tableLinks.get(table);
    if(!button){
     button=document.createElement('button');button.type='button';
     button.dataset.sourceLink='true';button.textContent='View data sources';tableLinks.set(table,button);
    }
    if(table.nextElementSibling!==button)table.after(button);
   }
  }
  update(document);updateTables();
  new MutationObserver(records=>{
   for(const record of records){
    const target=record.target.nodeType===1?record.target:record.target.parentElement;
    if(target?.matches(selector))update(target);
    for(const node of record.addedNodes)if(node.nodeType===1)update(node);
   }
   updateTables();
  }).observe(document.body,{subtree:true,childList:true,characterData:true});
  document.addEventListener('click',e=>{
   const control=e.target.closest?.('[data-source-link]');
   if(!control||!e.isTrusted)return;
   e.preventDefault();e.stopImmediatePropagation();
   const table=control.previousElementSibling?.matches('table')&&tableLinks.get(control.previousElementSibling)===control?control.previousElementSibling:null;
   let names=[];try{names=JSON.parse((table?table.dataset.sourceDatasets:control.dataset.chartDatasets)||'[]')}catch{}
   if(!names.length&&control.dataset.legacySource)names=[control.dataset.legacySource];
   parent.postMessage({channel:'spark-open-chart-sources',binding,names,title:table?(table.caption?.textContent||table.getAttribute('aria-label')||table.parentElement?.querySelector('h1,h2,h3,h4,h5,h6')?.textContent):control.closest('figure')?.getAttribute('aria-label')},origin);
  },true);
 }
 window.addEventListener('message',enable);
}

// Saved dashboards also get result links when the preparation output maps to a unique visible section.
export function installCalculationLinks(){
 const origin=new URLSearchParams(location.search).get('parent');
 const binding=location.pathname.split('/')[2];
 function enable(event){
  if(event.source!==parent||event.origin!==origin||event.data?.channel!=='spark-calculation-links'||event.data.binding!==binding)return;
  window.removeEventListener('message',enable);
  const candidates=new Map();
  for(const [id,steps] of Object.entries(event.data.links))for(const [step,title] of Object.entries(steps)){
   candidates.set(title,candidates.has(title)?null:{id,step});
  }
  const buttons=new Map();
  function update(){
   const sections=[...document.querySelectorAll('section,figure')];
   for(const [title,target] of candidates){
    if(!target)continue;
    const matches=sections.filter(section=>{
     const heading=section.querySelector('h1,h2,h3,h4,h5,h6');
     return (section.getAttribute('aria-label')??heading?.textContent.trim())===title;
    });
    const previous=buttons.get(title);
    if(matches.length!==1){previous?.remove();continue}
    const section=matches[0];
    const source=section.matches('figure')?section.querySelector(':scope > [data-chart-datasets], :scope > [data-source-link], :scope > details:has(> summary[data-source-link])'):null;
    if(previous?.parentElement===section&&(source?previous.previousElementSibling===source:previous===section.lastElementChild))continue;
    const button=previous??document.createElement('button');
    button.dataset.calculationLink='true';
    button.type='button';button.textContent='Explain calculation';button.setAttribute('aria-label','Explain calculation for '+title);
    button.onclick=e=>{if(e.isTrusted)parent.postMessage({channel:'spark-open-calculation',binding,...target},origin)};
    if(source)source.after(button);else section.append(button);buttons.set(title,button);
   }
  }
  update();new MutationObserver(update).observe(document.body,{childList:true,subtree:true});
 }
 window.addEventListener('message',enable);
}

// Use the embedding scheme on first paint. A bound message also handles browser
// environments that only expose the OS setting to opaque-origin iframes.
export function followPreviewAppearance(){
 const origin=new URLSearchParams(location.search).get('parent');
 const binding=location.pathname.split('/')[2];
 document.documentElement.classList.toggle('dark',window.matchMedia('(prefers-color-scheme: dark)').matches);
 window.addEventListener('message',event=>{
  const data=event.data;
  if(event.source!==parent||event.origin!==origin||data?.channel!=='spark-appearance'||data.binding!==binding||!['dark','light'].includes(data.mode))return;
  document.documentElement.classList.toggle('dark',data.mode==='dark');
  document.documentElement.style.colorScheme=data.mode;
 });
}
// Older dashboards use Tailwind light-palette utilities directly. Map those roles
// without overriding an authored dark variant or changing the saved revision.
const neutralFamilies=['neutral','gray','slate','zinc','stone'];
function neutralUtilities(prefix,shades){
 return neutralFamilies.flatMap(family=>shades.map(shade=>'.'+prefix+'-'+family+'-'+shade)).join(',');
}
export const previewAppearanceCss=`
html.dark {color-scheme:dark;--background:#121a16;--foreground:#e5eee8;--popover:#1b2820;--popover-foreground:#e5eee8;--primary:#a2d7b2;--primary-foreground:#13271a;--secondary:#293a30;--secondary-foreground:#e5eee8;--muted:#25332b;--muted-foreground:#b1c2b7;--accent:#304738;--accent-foreground:#e5eee8;--border:#3b4d41;--input:#536859;--ring:#8fbe9f;background:var(--background);color:var(--foreground)}
 html.dark :where(body,#root,main){background-color:var(--background);color:var(--foreground)}
 html.dark :where(.bg-white,.spark-card):not([class*="dark:bg-"]){background-color:var(--popover)}
 html.dark :where(.text-black,${neutralUtilities('text',[800,900,950])}):not([class*="dark:text-"]){color:var(--foreground)}
 html.dark :where(${neutralUtilities('text',[400,500,600,700])}):not([class*="dark:text-"]){color:var(--muted-foreground)}
 html.dark :where(.text-green-700,.text-emerald-700,.text-green-600,.text-emerald-600):not([class*="dark:text-"]){color:#75dba6}
 html.dark :where(.text-red-600,.text-red-700,.text-rose-600,.text-rose-700):not([class*="dark:text-"]){color:#ff979b}
 html.dark :where(.border, .border-b, .border-t):is([class~="border-[#E0E5E2]" i],${neutralUtilities('border',[100,200,300])}):not([class*="dark:border-"]){border-color:var(--border)}
 html.dark :where(${neutralUtilities('bg',[50,100])}):not([class*="dark:bg-"]){background-color:var(--muted)}
 html.dark :where([class~="hover:bg-[#F5F7F6]" i]:hover):not([class*="dark:hover:bg-"]){background-color:var(--muted)}
 html.dark [class~="bg-[#00D967]" i]:not([class*="dark:text-"]){color:#102819}
 html.dark .ts-chart__marks {filter:brightness(1.6)}
 html.dark figure [aria-label="Chart series"] button {-webkit-text-fill-color:var(--foreground)}
 html.dark figure [aria-label="Chart series"] button:not(:has(span))::before {content:'';display:inline-block;width:.55em;height:.55em;border-radius:50%;background:currentColor;filter:brightness(1.6);margin-inline-end:.4em}
 html.dark figure [aria-label="Chart series"] button>span[aria-hidden=true] {filter:brightness(1.6)}

 html.dark .ts-chart > rect[data-ts-key="background"] {fill:transparent}
 html.dark figure svg text {fill:var(--muted-foreground)}
 html.dark figure svg .ts-chart__grid line {stroke:var(--border)}
`;
