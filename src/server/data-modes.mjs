import {primarySource,sourceFeature} from './primary-source.mjs';
export const captureSnapshot=(...args)=>sourceFeature('captureSnapshot')(...args);
export const validateSnapshot=(...args)=>sourceFeature('validateSnapshot')(...args);
export const snapshotPage=(...args)=>sourceFeature('snapshotPage')(...args);
export const tableSnapshotPage=(...args)=>sourceFeature('tableSnapshotPage')(...args);
export const verifyStoredSnapshot=(...args)=>sourceFeature('verifyStoredSnapshot')(...args);
export const sourceReadContext=(...args)=>sourceFeature('authorityContext')(...args);
export const dataModeInfo=(...args)=>primarySource()?.retention?.dataModeInfo(...args)??null;
export const modeInfo=(...args)=>primarySource()?.retention?.modeInfo(...args)??null;
// Empty primary-source placeholders must not shadow an active connector policy.
export function workspaceDataPolicy(primary,connectorData,{unmanaged=false}={}){
 const hasPrimary=!!primary&&(!!primary.selectedCount||!!primary.queries?.length||!!primary.runtimeQueries?.length||!!primary.snapshot);
 if(connectorData&&!hasPrimary)return{mode:connectorData.mode,connectorOnly:true,connectorData};
 return primary?{...primary,connectorData,unmanaged}:null;
}
