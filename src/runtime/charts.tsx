import React from 'react';
export const chartTheme={primary:chartSeriesColors[0],secondary:chartSeriesColors[1],negative:'#b85c51',grid:'#e3e8e3',text:'#33423b',series:[...chartSeriesColors]};
export function formatMetric(value:number,unit:string){
 if(unit==='GBP')return new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP',notation:Math.abs(value)>=1e6?'compact':'standard',maximumFractionDigits:2}).format(value);
 if(unit==='employees')return new Intl.NumberFormat('en-GB',{maximumFractionDigits:0}).format(value)+' employees';
 return new Intl.NumberFormat('en-GB',{maximumFractionDigits:2}).format(value)+(unit==='percent-points'?'%':unit?' '+unit:'');
}
/** Give responsive charts an explicit measurable height, even in narrow grid/flex previews. */
export function ChartFrame({label,height=400,children}:{label:string;height?:number;children:React.ReactNode}){
 return <div role="img" aria-label={label} style={{width:'100%',minWidth:0,height,color:'inherit',fontSize:12}}>{children}</div>;
}
import {SparkChart as Chart,chartSeriesColors,type SparkChartProps} from '../charts/spark-chart';
import {chartDatasetNames,readChartDataset,reviewChartDataset,getFlowReview,subscribeFlowReview} from './chart-datasets';
export function SparkChart(props:SparkChartProps){
 return <Chart {...props} sourceDatasets={chartDatasetNames(props.data,props.sourceDatasets)} readSource={readChartDataset} reviewSource={reviewChartDataset}/>;
}
export type {SparkChartProps} from '../charts/spark-chart';

export function ExplainCalculation({preparation,step,label}:{preparation:string;step:string;label:string}){
 const open=React.useSyncExternalStore(subscribeFlowReview,getFlowReview);
 return open?<button data-calculation-link="true" type="button" onClick={()=>open(preparation,step)}>{label}</button>:null;
}
