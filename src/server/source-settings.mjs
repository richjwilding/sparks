import {Fault} from './data.mjs';import {EXA_SEARCH_TYPES} from '../shared/search-types.mjs';
export function exaSettings(value){
 if(value===undefined)return {enabled:false,searchTypes:['auto']};
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['enabled','searchTypes','defaultType'].includes(k))||typeof value.enabled!=='boolean'||!Array.isArray(value.searchTypes)||value.searchTypes.length>EXA_SEARCH_TYPES.length||value.searchTypes.some(t=>!EXA_SEARCH_TYPES.some(x=>x.id===t))||new Set(value.searchTypes).size!==value.searchTypes.length||(value.enabled&&!value.searchTypes.length))throw new Fault(400,'Choose whether Exa is enabled and at least one permitted search type');
 if(value.defaultType!==undefined&&(!value.searchTypes.includes(value.defaultType)||typeof value.defaultType!=='string'))throw new Fault(400,'Choose an enabled Exa default search mode');
 return {enabled:value.enabled,searchTypes:EXA_SEARCH_TYPES.filter(t=>value.searchTypes.includes(t.id)).map(t=>t.id),...(value.defaultType!==undefined?{defaultType:value.defaultType}:{})};
}
export const sourceDescription=a=>({primary:a.sourceArtefact??a.id,mcpSources:a.mcpSources??[],mcpTenants:a.mcpTenants??{},exa:exaSettings(a.exa),version:a.dataVersion??0,...(a.sourceArtefact==='knowledge'?{freshness:{mode:a.dataMode??'live',snapshot:a.snapshot??null,webSearch:'live'}}:{}),change:a.sourceChange??null});
