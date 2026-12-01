import React,{useMemo,useState} from 'react';
import {motionLite} from '@tanstack/charts/motion/lite';
import {Chart as MotionChart} from '@tanstack/charts/react/core';
import {Chart} from '@tanstack/charts/react';
import {defineChart,lineY,barY,barX,areaY,dot,group} from '@tanstack/charts';
import {pie,polar,radialArc} from '@tanstack/charts/polar';
import {tooltip} from '@tanstack/charts/tooltip';
import {scaleLinear} from '@tanstack/charts/scales/linear';
import {scaleBand} from '@tanstack/charts/scales/band';
import {scalePoint} from '@tanstack/charts/scales/point';
import {scaleOrdinal} from '@tanstack/charts/scales/ordinal';
import {ChartSource,type SourceReader} from './chart-source';
export type SparkChartProps={sourceDatasets?:string[];label:string;type:'bar'|'line'|'area'|'pie'|'donut'|'scatter'|'composed';orientation?:'vertical'|'horizontal';data:Record<string,unknown>[];category:string;series:{key:string;name?:string;color?:string;type?:'bar'|'line'|'area'}[];stacked?:boolean;showLegend?:boolean;height?:number;unit?:string};
export const chartSeriesColors=['#006c45','#397ca8','#be8540','#8975aa','#b85c51'];
const colors=chartSeriesColors;
const motionPreference=typeof window !== 'undefined' && typeof window.matchMedia === 'function'
 ? window.matchMedia('(prefers-reduced-motion: no-preference)') : undefined;
function subscribeMotion(update:()=>void){
 motionPreference?.addEventListener?.('change',update);
 return ()=>motionPreference?.removeEventListener?.('change',update);
}
const motionAllowed=()=>motionPreference?.matches === true;
const staticMotion=()=>false;
const chartMotion=motionLite({duration:220,easing:'ease-out',resize:false});
export function SparkChart({sourceDatasets=[],readSource,reviewSource,label,type,data,category,series,stacked=false,showLegend=true,showTitle=true,showSource=true,theme,height=300,unit='',orientation='vertical'}:SparkChartProps&{readSource?:SourceReader;reviewSource?:(name:string)=>void;showTitle?:boolean;showSource?:boolean;theme?:{foreground:string;background:string;grid:string}}){
 const animate=React.useSyncExternalStore(subscribeMotion,motionAllowed,staticMotion);
 const [hidden,setHidden]=useState<string[]>([]),visible=series.filter(s=>!hidden.includes(s.key));
 const isPolar=type==='pie'||type==='donut';
 const slicesBySeries=isPolar&&data.length===1&&series.length>1;
 const hasNegativeSlice=isPolar&&(slicesBySeries?visible:visible.slice(0,1)).some(s=>data.some(d=>Number(d[s.key])<0));
 const format=(v:number)=>new Intl.NumberFormat('en-GB',{maximumFractionDigits:2,...(['GBP','USD','EUR'].includes(unit)?{style:'currency' as const,currency:unit}:{})}).format(v)+(unit==='%'?'%':'');
 const definition=useMemo(()=>{
  const rows:Record<string,any>[]=data.map((d,i)=>({label:String(d[category]??i+1),index:i,...Object.fromEntries(series.map(s=>[s.key,typeof d[s.key]==='number'&&Number.isFinite(d[s.key])?d[s.key]:null]))}));
  const names=visible.map(s=>s.name??s.key),palette=visible.map(s=>s.color??colors[series.indexOf(s)%colors.length]);
  const flat=rows.flatMap(d=>visible.map(s=>({label:d.label,series:s.name??s.key,value:d[s.key]})));
  const values=flat.map(d=>Number(d.value??0)),totals=rows.flatMap(d=>[visible.reduce((n,s)=>n+Math.max(0,Number(d[s.key]??0)),0),visible.reduce((n,s)=>n+Math.min(0,Number(d[s.key]??0)),0)]),range=stacked?totals:values,min=Math.min(0,...range),max=Math.max(0,...range),span=max-min||1;
  const base:any={margin:{left:58,right:16,top:16,bottom:38},theme:{foreground:'#53665c',background:'#fff',grid:'#e5eae7',...theme,palette},color:{scale:scaleOrdinal().domain(names).range(palette)},focus:'group-x',maxFocusDistance:Infinity,tooltip:{use:tooltip,motion:false,formatGroup:(points:any[])=>String(points[0]?.datum?.label??points[0]?.xValue??'')+'\n'+[...new Set(points.map(p=>p.datum))].map(d=>(d.series??d.label)+': '+format(Number(d.value))).join('\n')}};
  if(isPolar){
   const first=visible[0];
   const parts=slicesBySeries
    ?visible.map((s,i)=>({key:s.key,label:s.name??s.key,value:rows[0][s.key],color:palette[i]}))
    :first?rows.filter(row=>typeof row[first.key]==='number'&&row[first.key]>=0)
      .map((row,i)=>({key:row.label,label:row.label,value:row[first.key],color:colors[i%colors.length]})):[];
   const slices=parts.filter(part=>typeof part.value==='number'&&Number.isFinite(part.value)&&part.value>0);
   return defineChart({...base,margin:{left:4,right:4,top:4,bottom:4},marks:[polar({marks:[radialArc(pie(slices,{value:'value'}),{key:'key',color:'key',innerRadius:type==='donut'?({radius}:any)=>radius*.55:0})],scales:{angle:null,radius:null},inset:4})],scales:{x:null,y:null},guides:false,focus:undefined,color:{scale:scaleOrdinal().domain(slices.map(d=>d.key)).range(slices.map(d=>d.color))},tooltip:{use:tooltip,motion:false,format:(p:any)=>p.datum?.label+': '+format(Number(p.datum?.value))}});
  }
  if(type==='scatter')return defineChart({...base,focus:undefined,tooltip:{use:tooltip,motion:false,format:(p:any)=>String(p.datum?.[category]??p.xValue)+': '+format(Number(p.yValue))},marks:visible.map((s,i)=>dot(data.filter(d=>typeof d[category]==='number'&&typeof d[s.key]==='number'),{id:s.key,x:d=>Number(d[category]),y:d=>Number(d[s.key]),fill:palette[i],r:4})),scales:{x:{scale:scaleLinear().domain([0,Math.max(1,...data.map(d=>Number(d[category])||0))*1.1])},y:{scale:scaleLinear().domain([min,max+span*.08]),grid:true}}});
  if(type==='composed')return defineChart({...base,marks:visible.flatMap((s,i)=>{const values=rows.map(d=>({label:d.label,value:d[s.key],series:s.name??s.key}));if(s.type==='area')return [areaY(values,{id:s.key,x:'label',y:'value',y1:0,fill:palette[i],fillOpacity:.17,stroke:'none'}),lineY(values,{id:s.key+'-edge',x:'label',y:'value',stroke:palette[i],strokeWidth:2})];return [s.type==='bar'?barY(values,{id:s.key,x:'label',y:'value',radius:{end:4},fill:palette[i]}):lineY(values,{id:s.key,x:'label',y:'value',stroke:palette[i],points:true})]}),scales:{x:{scale:scaleBand().domain(rows.map(d=>d.label)).padding(.2)},y:{scale:scaleLinear().domain([min,max+span*.08]),grid:true}}});
  if(type==='bar'&&orientation==='horizontal')return defineChart({...base,focus:'group-y',margin:{left:85,right:16,top:16,bottom:38},marks:[barX(flat,{id:'values',y:'label',x:'value',z:'series',color:'series',...(!stacked?{layout:group({padding:.15})}:{}),inset:1,radius:{end:4}})],scales:{y:{scale:scaleBand().domain(rows.map(d=>d.label)).padding(.2),axis:{ticks:{format:(v:any)=>String(v).length>12?String(v).slice(0,11)+'…':String(v)}}},x:{scale:scaleLinear().domain([min<0?min-span*.05:0,max+span*.08]),grid:true,axis:{ticks:{format:(v:any)=>format(Number(v))}}}}});
  const mark=type==='bar'?barY(flat,{id:'values',x:'label',y:'value',z:'series',color:'series',...(!stacked?{layout:group({padding:.15})}:{}),inset:1,radius:{end:4}}):type==='area'?areaY(flat,{id:'values',x:'label',y:'value',z:'series',color:'series',...(!stacked?{y1:0}:{}),fillOpacity:.17,stroke:'none'}):lineY(flat,{id:'values',x:'label',y:'value',z:'series',color:'series',strokeWidth:2.5,points:rows.length<=8});
  const marks=[mark];
  if(type==='area'&&!stacked)marks.push(lineY(flat,{id:'value-edge',x:'label',y:'value',z:'series',color:'series',strokeWidth:2}));
  return defineChart({...base,marks,scales:{x:{scale:(type==='bar'?scaleBand():scalePoint()).domain(rows.map(d=>d.label)).padding(.2),axis:{ticks:{format:(v:any)=>String(v).length>14?String(v).slice(0,13)+'…':String(v)}}},y:{scale:scaleLinear().domain([min<0?min-span*.05:0,max+span*.08]),grid:true,axis:{ticks:{format:(v:any)=>format(Number(v))}}}}});
 },[data,category,series,type,stacked,unit,hidden,orientation,theme]);
 const plotProps={definition:definition as any,height,initialWidth:400,ariaLabel:label};
 return <figure style={{margin:0,minWidth:0}} aria-label={label}>
  {showTitle&&<figcaption style={{fontWeight:650,letterSpacing:'-.015em',marginBottom:8}}>{label}</figcaption>}
  {animate?<MotionChart {...plotProps} renderer={chartMotion}/>:<Chart {...plotProps}/>}
  {showLegend&&(!isPolar||slicesBySeries)&&<div aria-label="Chart series" style={{display:'flex',gap:'2px 12px',flexWrap:'wrap'}}>
   {series.map((s,i)=><button key={s.key} type="button" aria-pressed={!hidden.includes(s.key)}
    onClick={()=>setHidden(h=>h.includes(s.key)?h.filter(k=>k!==s.key):[...h,s.key])}
    style={{display:'inline-flex',alignItems:'center',gap:6,minHeight:28,padding:'2px 4px',background:'transparent',border:0,color:'inherit',fontSize:12,textDecoration:hidden.includes(s.key)?'line-through':undefined}}>
    <span aria-hidden="true" style={{width:8,height:8,borderRadius:'50%',background:s.color??colors[i%colors.length],opacity:hidden.includes(s.key)?.4:1}}/>
    {s.name??s.key}
   </button>)}
  </div>}
  {hasNegativeSlice&&<p role="note">Negative values are omitted. Use a bar chart to compare signed values.</p>}{showSource&&<ChartSource label={label} names={sourceDatasets} read={readSource} review={reviewSource} data={data} columns={[{key:category},...series.map(s=>({key:s.key,title:s.name}))]}/>}</figure>;
}
