export type PreparationStep={id:string;title:string;inputs:string[];run:(values:Record<string,any>)=>any};
export function definePreparation<T=any>(definition:{id:string;inputs:string[];steps:PreparationStep[];output:string}):(inputs:Record<string,unknown>)=>T;
export function observePreparations(listener:(trace:any,input:Record<string,unknown>)=>void):()=>void;
export function validPreparationName(value:unknown):boolean;
