import {Fault} from './data.mjs';

const nonempty=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const reading=entry=>Number.isFinite(entry.value)&&entry.quality!=='unresolved';
const period=entry=>entry.periodLabel??entry.period;

function comparisonPoint(groups,series,selectedPeriod){
 const points=groups.find(group=>group.label===series)?.entries.filter(entry=>period(entry)===selectedPeriod&&reading(entry));
 return points?.length===1?points[0]:null;
}

export function formatComparisonValue(value,{unit,currency,sourceUnit}){
 if(!Number.isFinite(value))return null;
 const compact=unit==='currency';
 const symbol=unit?.startsWith('currency')?sourceUnit?.match(/[$€£¥]/)?.[0]:'';
 const number=new Intl.NumberFormat('en-GB',{maximumFractionDigits:2,...(compact?{notation:'compact'}:{})}).format(value);
 if(currency)return new Intl.NumberFormat('en-GB',{style:'currency',currency,maximumFractionDigits:2,
  ...(compact?{notation:'compact'}:{})}).format(value);
 return (symbol??'')+number+(unit==='percent'?'%':'');
}

export function comparisonReading(groups,{series,period:selectedPeriod,denominator}){
 const point=comparisonPoint(groups,series,selectedPeriod);
 const divisor=denominator?comparisonPoint(groups,denominator,selectedPeriod):null;
 if(!point||denominator&&(!divisor?.value||denominator===series))return null;
 const unit=point.measurement?.unit??'number',currency=point.measurement?.currency??null;
 if(divisor&&(unit!==(divisor.measurement?.unit??'number')||currency!==(divisor.measurement?.currency??null)||
     ['percent','index-points'].includes(unit)))return null;
 const value=divisor?100*point.value/divisor.value:point.value;
 const outputUnit=divisor?'percent':unit,outputCurrency=divisor?null:currency;
 const display=formatComparisonValue(value,{unit:outputUnit,currency:outputCurrency,sourceUnit:point.measurement?.sourceUnit});
 return {id:point.id,series,period:selectedPeriod,value,display,unit:outputUnit,currency:outputCurrency,source:point.source,
  measurement:divisor?{unit:'percent',currency:null,scale:1,sourceUnit:'%'}:point.measurement,
  ...(!divisor&&point.sourceValue!==undefined?{sourceValue:point.sourceValue}:{}),
  ...(divisor?{denominatorSource:divisor.source}:{})};
}

export function isPdfComparison(prompt,files){
 return files.length>=2&&/\b(compar(?:e|es|ing|ison)|side[ -]by[ -]side|versus|vs\.?)\b/i.test(prompt);
}

export function reviewablePdfTable(dataset){
 if(dataset?.kind!=='chart'||dataset.flagged)return false;
 if(dataset.textRegion)return true;
 const recipe=dataset.recipe;
 return dataset.reviewSource===true&&recipe?.method==='pdf-text'&&Number.isInteger(recipe.page)&&recipe.page>0&&
  !!recipe.fileHash&&Array.isArray(recipe.sourceRows)&&recipe.sourceRows.length>0&&recipe.sourceRows.every(row=>Number.isInteger(row)&&row>0);
}

export async function reportComparison({files,datasets,query},plan){
 const extracts=datasets.filter(item=>reviewablePdfTable(item)&&files.some(file=>file.id===item.fileId));
 const cache=new Map();
 const load=async dataset=>{
  if(!cache.has(dataset.name)){
   const rows=[];
   let offset=0;
   do{
    const page=await query({dataset:'uploaded-file',name:dataset.name,shape:'series',offset,limit:100});
    if(page.provenance.recipeVersion!==dataset.version)throw new Fault(409,'Dataset changed during comparison planning. Read its current series again.');
    rows.push(...page.rows);
    offset=page.nextOffset;
   }while(offset!==null);
   cache.set(dataset.name,rows);
  }
  return cache.get(dataset.name);
 };
 if(!plan?.measures){
  const selected=plan?.datasets;
  if(selected!==undefined&&(!Array.isArray(selected)||selected.length>12||selected.some(name=>!extracts.some(d=>d.name===name))))
   throw new Fault(400,'Choose up to twelve saved PDF table dataset names from this Spark');
  return {files,extracts:await Promise.all(extracts.slice(0,100).map(async dataset=>({
   name:dataset.name,fileId:dataset.fileId,page:dataset.spec.section,version:dataset.version,
   ...(selected?.includes(dataset.name)?{series:(await load(dataset)).map(({label,entries})=>({
    label,reportedAs:entries.find(reading)?.sourceLabel,sourceHeading:entries.find(reading)?.sourceHeading,
    periods:entries.filter(reading).map(period),
    entries:entries.filter(reading).slice(-8).map(entry=>({period:period(entry),value:entry.value,
     ...(entry.measurement?{unit:entry.measurement.unit,currency:entry.measurement.currency}:{})}))
   }))}:{})
  })))};
 }
 const {sourceIds,measures}=plan;
 if(!Array.isArray(sourceIds)||sourceIds.length<2||sourceIds.length>20||new Set(sourceIds).size!==sourceIds.length||
    sourceIds.some(id=>!files.some(file=>file.id===id))||!Array.isArray(measures)||!measures.length||measures.length>12)
  throw new Fault(400,'Choose the reports in scope and up to twelve measures from the user’s brief');
 if(files.length===2&&sourceIds.length!==files.length)throw new Fault(400,'Include both uploaded reports in the comparison');
 const diagnostics=[],verified=[];
 for(const measure of measures){
  if(!nonempty(measure?.label,160)||!nonempty(measure.period,60)||!Array.isArray(measure.cells)||
     measure.cells.length!==sourceIds.length||new Set(measure.cells.map(cell=>cell?.fileId)).size!==sourceIds.length||
     measure.cells.some(cell=>!sourceIds.includes(cell?.fileId)||!nonempty(cell.basis,280))){
   diagnostics.push('Give each measure a shared period and one cell per report, with scope, reporting basis or a gap reason.');
   continue;
  }
  const cells=[];
  for(const cell of measure.cells){
   const fail=message=>diagnostics.push(measure.label+' · '+files.find(file=>file.id===cell.fileId).name+' · '+message);
   if(cell.gap===true&&!cell.dataset&&!cell.series&&!cell.denominator){
    cells.push({fileId:cell.fileId,basis:cell.basis,gap:true});
    continue;
   }
   const dataset=extracts.find(item=>item.name===cell.dataset&&item.fileId===cell.fileId);
   if(!dataset||!nonempty(cell.series,240)||(cell.denominator!==undefined&&!nonempty(cell.denominator,240))){
    fail('Choose an exact series from a saved PDF table for this report, or describe the gap.');continue;
   }
   const groups=await load(dataset);
   const point=comparisonPoint(groups,cell.series,measure.period);
   const denominator=cell.denominator?comparisonPoint(groups,cell.denominator,measure.period):null;
   if(!point||cell.denominator&&(!denominator||!denominator.value||cell.denominator===cell.series)){
    const label=point&&cell.denominator?cell.denominator:cell.series;
    const group=groups.find(item=>item.label===label);
    const examples=group?[...new Set(group.entries.filter(reading).map(period))].slice(-8):groups.map(item=>item.label).slice(0,8);
    fail('The exact series and period must resolve to one numeric reading per component. '+(examples.length?
      (group?'Periods for '+label+': ':'Series in '+dataset.name+': ')+examples.map(item=>JSON.stringify(item)).join(', ')+'.':''));
    continue;
   }
   const binding={dataset:'uploaded-file',name:dataset.name,shape:'comparison',series:cell.series,period:measure.period,
    ...(cell.denominator?{denominator:cell.denominator}:{})};
   const value=comparisonReading(groups,binding);
   if(!value){fail('A ratio needs compatible numerator and denominator units in the same period.');continue}
   cells.push({fileId:cell.fileId,basis:cell.basis,dataset:dataset.name,version:dataset.version,series:cell.series,
    ...(cell.denominator?{denominator:cell.denominator}:{}),unit:value.unit,currency:value.currency,query:binding});
  }
  const sourced=cells.filter(cell=>!cell.gap);
  if(new Set(sourced.map(cell=>cell.unit)).size>1)diagnostics.push(measure.label+' · Use comparable units for this measure or leave the incompatible reading as a gap.');
  if(cells.length===sourceIds.length&&!sourced.length)diagnostics.push(measure.label+' · Omit measures with no verified reading.');
  verified.push({...(measure.fieldId?{fieldId:measure.fieldId}:{}),label:measure.label,period:measure.period,cells,shared:sourced.length>1});
 }
 if(!verified.some(measure=>measure.shared))diagnostics.push('Verify at least one shared measure across reports before building. If no like-for-like measure can be verified, explain the gap instead.');
 if(new Set(verified.map(measure=>JSON.stringify([measure.label.trim().toLowerCase(),measure.period]))).size!==verified.length)
  diagnostics.push('Use a unique measure label and period for each checklist entry.');
 if(diagnostics.length){
  const complete=verified.filter(measure=>measure.shared&&measure.cells.length===sourceIds.length&&
   new Set(measure.cells.filter(cell=>!cell.gap).map(cell=>cell.unit)).size===1);
  return {ok:false,diagnostics,...(complete.length?{verifiedMeasures:complete.map(({label,period})=>({label,period})),
   next:'Keep the verified measures. Remove the incompatible measures or leave explicitly unavailable cells. Verify this smaller plan before editing.'}:{})};
 }
 const seriesLabels=[...new Set([...cache.values()].flatMap(groups=>groups.map(group=>group.label)))];
 return {ok:true,plan:{sourceIds,measures:verified,seriesLabels}};
}

export function comparisonBindings(plan,datasets,queries,sourceStrings){
 const queryNames=queries.map(query=>query.name);
 const combined=plan.combinedDataset&&datasets.find(dataset=>dataset.name===plan.combinedDataset&&dataset.comparison);
 const readsCombined=!!combined&&queryNames.includes(combined.name);
 const diagnostics=[];
 const cells=plan.measures.flatMap(measure=>measure.cells.filter(cell=>!cell.gap));
 const chosenDatasets=new Set(cells.map(cell=>cell.dataset));
 const selectedSeries=new Set(cells.flatMap(cell=>[cell.series,cell.denominator]));
 const extras=datasets.filter(dataset=>dataset.kind==='chart'&&plan.sourceIds.includes(dataset.fileId)&&
  queryNames.includes(dataset.name)&&!chosenDatasets.has(dataset.name));
 if(extras.length)diagnostics.push('Keep supporting extracts in Datasets until their readings are verified for the dashboard. Remove these queries or verify their series with prepare_report_comparison: '+extras.map(dataset=>dataset.name).join(', ')+'.');
 const rawQueries=queries.filter(query=>chosenDatasets.has(query.name)&&!['comparison','series'].includes(query.shape));
 if(rawQueries.length)diagnostics.push('Use verified comparison queries or full series queries for these datasets instead of paged raw rows: '+rawQueries.map(query=>query.name).join(', ')+'.');
 const extraSeries=(plan.seriesLabels??[]).filter(label=>!selectedSeries.has(label)&&sourceStrings.has(label));
 if(extraSeries.length)diagnostics.push('Use only verified series in the comparison. Remove these selectors or add verified readings or explicit gaps in prepare_report_comparison: '+extraSeries.map(label=>JSON.stringify(label)).join(', ')+'.');
 for(const measure of plan.measures)for(const cell of measure.cells){
  if(cell.gap)continue;
  if(!datasets.some(dataset=>dataset.name===cell.dataset&&dataset.version===cell.version&&!dataset.flagged))
   diagnostics.push('Revalidate the comparison plan after the saved dataset changed: '+cell.dataset);
  else if(!readsCombined&&cell.query&&!queries.some(query=>['name','shape','series','period','denominator'].every(key=>query[key]===cell.query[key])))
   diagnostics.push('Read '+measure.label+' with useQuery('+JSON.stringify(cell.query)+') and display data.rows[0]?.display.');

 }
 return [...new Set(diagnostics)];
}
