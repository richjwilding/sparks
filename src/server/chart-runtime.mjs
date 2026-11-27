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
