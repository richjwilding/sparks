import {renderWorkbookCharts} from './workbook-charts';
import {createUniver,LocaleType,mergeLocales} from '@univerjs/presets';
import {UniverSheetsCorePreset} from '@univerjs/preset-sheets-core';
import enUS from '@univerjs/preset-sheets-core/locales/en-US';
import {UniverSheetsConditionalFormattingPreset} from '@univerjs/preset-sheets-conditional-formatting';
import conditionalEn from '@univerjs/preset-sheets-conditional-formatting/locales/en-US';
import {UniverSheetsFilterPreset} from '@univerjs/preset-sheets-filter';
import filterEn from '@univerjs/preset-sheets-filter/locales/en-US';
import {UniverSheetsSortPreset} from '@univerjs/preset-sheets-sort';
import sortEn from '@univerjs/preset-sheets-sort/locales/en-US';
import '@univerjs/preset-sheets-core/lib/index.css';
import '@univerjs/preset-sheets-conditional-formatting/lib/index.css';
import '@univerjs/preset-sheets-filter/lib/index.css';
import '@univerjs/preset-sheets-sort/lib/index.css';
// The editor has an opaque origin and no network access. Only its parent mediates storage.
const status=document.querySelector('#status'),error=document.querySelector('#error');
const {univerAPI}=createUniver({locale:LocaleType.EN_US,locales:{[LocaleType.EN_US]:mergeLocales(enUS,conditionalEn,filterEn,sortEn)},presets:[UniverSheetsCorePreset({container:'app',header:true,toolbar:true,ribbonType:'classic'}),UniverSheetsConditionalFormattingPreset(),UniverSheetsFilterPreset(),UniverSheetsSortPreset()]});
const appearance=window.matchMedia('(prefers-color-scheme: dark)');
univerAPI.toggleDarkMode(appearance.matches);
appearance.addEventListener('change',event=>univerAPI.toggleDarkMode(event.matches));
const charts=document.createElement('aside');charts.id='charts-panel';charts.hidden=true;document.body.append(charts);const toggle=document.createElement('button');toggle.textContent='Charts';toggle.setAttribute('aria-expanded','false');document.querySelector('header').append(toggle);let chartTimer;function showCharts(){if(!workbook||charts.hidden)return;renderWorkbookCharts(charts,{snapshot:workbook.save(),canEdit:canEdit&&!busy,onChange:snapshot=>{workbook.setCustomMetadata(snapshot.custom);changed();showCharts()}})}function refreshCharts(){clearTimeout(chartTimer);chartTimer=setTimeout(showCharts,250)}toggle.onclick=()=>{charts.hidden=!charts.hidden;document.body.classList.toggle('with-charts',!charts.hidden);toggle.setAttribute('aria-expanded',String(!charts.hidden));showCharts()};
const formula=univerAPI.getFormula();let workbook,token,dirty=false,timer,saving=false,serial=0,canEdit=false,busy=false;
formula.calculationResultApplied(refreshCharts);
const send=value=>parent.postMessage({type:'sparks-workbook',token,...value},'*');
function editable(){workbook?.setEditable(canEdit&&!busy);document.querySelector('#save').disabled=!dirty||!canEdit||busy||saving}
function changed(){if(!canEdit||busy)return;dirty=true;serial++;editable();refreshCharts();status.textContent='Unsaved changes';send({action:'dirty',dirty:true});clearTimeout(timer);timer=setTimeout(save,1500)}
async function save(){clearTimeout(timer);if(!dirty||saving||busy||!canEdit)return;saving=true;editable();try{await formula.onCalculationResultApplied();send({action:'save',serial,snapshot:workbook.save(),requestId:crypto.randomUUID()});status.textContent='Saving…'}catch(e){saving=false;editable();error.textContent=e.message}}
document.querySelector('#save').onclick=save;
document.querySelector('#download').onclick=()=>send({action:'download'});
window.addEventListener('message',async e=>{if(e.source!==parent)return;const m=e.data;if(m?.type!=='sparks-workbook-context')return;
 if(m.action==='load'){if(workbook)univerAPI.disposeUnit(workbook.getId());token=m.token;canEdit=m.canEdit;busy=m.busy;dirty=false;saving=false;serial=0;clearTimeout(timer);workbook=univerAPI.createWorkbook(m.snapshot);editable();workbook.onCommandExecuted(c=>{if(c.id.startsWith('sheet.command.')){changed();formula.onCalculationResultApplied().then(refreshCharts)}});formula.executeCalculation();formula.onCalculationResultApplied().then(refreshCharts);if(m.snapshot.custom?.sparksCharts?.charts?.length){charts.hidden=false;document.body.classList.add('with-charts');toggle.setAttribute('aria-expanded','true')}showCharts();status.textContent=canEdit?'Edit cells, formulas and formatting directly':'Read only';send({action:'dirty',dirty:false});send({action:'loaded'})}
 else if(m.token!==token)return;
 else if(m.action==='saved'){saving=false;error.textContent='';if(m.serial===serial){dirty=false;status.textContent='Saved';send({action:'dirty',dirty:false})}else{status.textContent='Saving latest edits…';timer=setTimeout(save,300)}editable()}
 else if(m.action==='error'){saving=false;editable();status.textContent='Edits kept · save needs attention';error.textContent=m.error}
 else if(m.action==='busy'){busy=m.busy;editable();if(!busy&&dirty)timer=setTimeout(save,500)}
});
send({action:'ready'});
