// Shared by runtime reads and static source checks; never silently truncate a page.
export const UPLOADED_QUERY_MAX_ROWS=100;
export function uploadedQueryError(input,{partial=false}={}){
 if(!input||typeof input!=='object'||Array.isArray(input))return 'An uploaded dataset query must be an object.';
 const comparison=input.shape==='comparison',keys=comparison?['dataset','name','shape','series','period','denominator']:['dataset','name','offset','limit','shape'];
 const unknown=Object.keys(input).filter(key=>!keys.includes(key));
 if(unknown.length)return 'Uploaded dataset queries do not support '+unknown.join(', ')+'. Use '+(comparison?'name, shape, series, period and optional denominator.':'name, optional shape, offset and limit; follow nextOffset for more rows.');
 if(typeof input.name!=='string'&&!(partial&&'name'in input&&input.name===undefined))return 'An uploaded dataset query needs a dataset name.';
 if(input.shape!==undefined&&!['series','comparison'].includes(input.shape))return 'Uploaded dataset shape must be series or comparison when specified.';
 if(comparison)for(const key of ['series','period','denominator']){
  if(key==='denominator'&&input[key]===undefined||partial&&key in input&&input[key]===undefined)continue;
  if(typeof input[key]!=='string'||!input[key].length||input[key].length>240)return 'Uploaded comparison '+key+' must be a nonempty label of at most 240 characters.';
 }
 if(!Number.isSafeInteger(input.offset??0)||(input.offset??0)<0||(input.offset??0)>10000)return 'Uploaded dataset offset must be a whole number from 0 to 10000. Use the returned nextOffset.';
 if(!Number.isSafeInteger(input.limit??25)||(input.limit??25)<1||(input.limit??25)>UPLOADED_QUERY_MAX_ROWS)return 'Uploaded dataset limit must be a whole number from 1 to 100. Use nextOffset to read additional pages; do not raise limit.';
 return null;
}
