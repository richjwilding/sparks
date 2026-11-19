import React from 'react';
export const chartTheme={primary:'#416da8',secondary:'#648772',negative:'#b85c51',grid:'#e3e8e3',text:'#33423b',series:['#416da8','#648772','#b58a48','#8975aa','#b85c51']};
export function formatMetric(value:number,unit:string){
 if(unit==='GBP')return new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP',notation:Math.abs(value)>=1e6?'compact':'standard',maximumFractionDigits:2}).format(value);
 if(unit==='employees')return new Intl.NumberFormat('en-GB',{maximumFractionDigits:0}).format(value)+' employees';
 return new Intl.NumberFormat('en-GB',{maximumFractionDigits:2}).format(value)+(unit==='percent-points'?'%':unit?' '+unit:'');
}
/** Give responsive charts an explicit measurable height, even in narrow grid/flex previews. */
export function ChartFrame({label,height=400,children}:{label:string;height?:number;children:React.ReactNode}){
 return <div role="img" aria-label={label} style={{width:'100%',minWidth:0,height,color:'inherit',fontSize:12}}>{children}</div>;
}
export {SparkChart} from '../charts/spark-chart';
export type {SparkChartProps} from '../charts/spark-chart';
