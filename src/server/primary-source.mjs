// One optional compatibility source. Only trusted installed code can configure it.
import {Fault} from './data.mjs';
let installed=null;
export function configurePrimarySource(value){
 if(value){const required=['captureSnapshot','validateSnapshot','snapshotPage','tableSnapshotPage','verifyStoredSnapshot','dataModeInfo','modeInfo','authorityContext','validateQueries','tableQuery','sourceQuery','sourceQueryKey'];if(value.apiVersion!==2||typeof value.connectorId!=='string'||!value.connectorId||typeof value.retention?.identity?.capability!=='string'||typeof value.retention?.identity?.format!=='string'||required.some(k=>typeof value.retention?.[k]!=='function')||typeof value.guidance!=='function'||typeof value.compilerDeclarations!=='string'||Buffer.byteLength(value.compilerDeclarations)>131072)throw Error('Installed primary source requires the matching v2 package contract')}
 installed=value??null;
}
export function primarySource(){return installed}
export function sourceFeature(name){const f=installed?.retention?.[name];if(typeof f!=='function')throw new Fault(503,'The source integration required by this saved data is not installed');return f}
export function sourceGuidance(topic){return installed?.guidance?.(topic)??''}
export function sourceDeclarations(){return installed?.compilerDeclarations??''}
