import {createHash} from 'node:crypto';
const forbidden=new Set(['__proto__','prototype','constructor']);
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
export const canonical=value=>JSON.stringify(value,(_key,v)=>plain(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
export const schemaHash=schema=>createHash('sha256').update(canonical(schema)).digest('hex');
function fail(message){throw Error('Record schema: '+message)}
function schemaCheck(s,depth=0){
 if(!plain(s)||depth>6)fail('invalid schema or nesting exceeds 6');
 const keys={object:['type','properties','required','additionalProperties'],array:['type','items','maxItems'],string:['type','maxLength','enum'],number:['type','minimum','maximum'],integer:['type','minimum','maximum'],boolean:['type']}[s.type];
 if(!keys||Object.keys(s).some(k=>!keys.includes(k)))fail('unsupported type or schema keyword');
 if(s.type==='object'){
  if(!plain(s.properties)||Object.keys(s.properties).length>100||s.additionalProperties!==false||!Array.isArray(s.required)||new Set(s.required).size!==s.required.length||s.required.some(k=>typeof k!=='string'||!Object.hasOwn(s.properties,k)))fail('objects require declared properties, required fields and additionalProperties:false');
  for(const [key,value]of Object.entries(s.properties)){if(forbidden.has(key)||key.length>100)fail('invalid field name');schemaCheck(value,depth+1)}
 }else if(s.type==='array'){if(!Number.isInteger(s.maxItems)||s.maxItems<0||s.maxItems>1000)fail('arrays require maxItems between 0 and 1000');schemaCheck(s.items,depth+1)}
 else if(s.type==='string'){
  if(!Number.isInteger(s.maxLength)||s.maxLength<1||s.maxLength>10000)fail('strings require maxLength between 1 and 10000');
  if(s.enum!==undefined&&(!Array.isArray(s.enum)||s.enum.length>100||s.enum.some(v=>typeof v!=='string'||v.length>s.maxLength)))fail('invalid string enum');
 }else if(['number','integer'].includes(s.type)){for(const key of ['minimum','maximum'])if(s[key]!==undefined&&!Number.isFinite(s[key]))fail('invalid numeric bound');if(s.minimum!==undefined&&s.maximum!==undefined&&s.minimum>s.maximum)fail('invalid numeric range')}
}
export function validateDefinitions(input={}){
 if(!plain(input)||Object.keys(input).length>8||Buffer.byteLength(JSON.stringify(input))>16384)fail('at most eight record types and 16 KB of definitions');
 for(const [name,def]of Object.entries(input)){
  if(!/^[a-z][a-z0-9_-]{0,63}$/.test(name)||forbidden.has(name)||!plain(def)||Object.keys(def).some(k=>!['version','schema'].includes(k))||!Number.isSafeInteger(def.version)||def.version<1)fail('invalid type name or schema version');
  schemaCheck(def.schema);if(def.schema.type!=='object')fail('record roots must be objects');
 }
 return JSON.parse(canonical(input));
}
export function validateAnalysisOutputSchema(schema){
 try{return validateDefinitions({analysis:{version:1,schema}}).analysis.schema}
 catch(error){throw Error(error.message.replace(/^Record schema:/,'Analysis output schema:'))}
}
export function validateValue(schema,value,path='value',depth=0){
 if(depth>7)throw Error('Record nesting exceeds limit');
 const bad=()=>{throw Error('Invalid record field: '+path)};
 if(schema.type==='object'){
  if(!plain(value)||Object.keys(value).some(k=>!Object.hasOwn(schema.properties,k))||schema.required.some(k=>!Object.hasOwn(value,k)))bad();
  for(const [k,v]of Object.entries(value))validateValue(schema.properties[k],v,path+'.'+k,depth+1);
 }else if(schema.type==='array'){if(!Array.isArray(value)||value.length>schema.maxItems)bad();value.forEach((v,i)=>validateValue(schema.items,v,path+'['+i+']',depth+1))}
 else if(schema.type==='string'){if(typeof value!=='string'||value.length>schema.maxLength||(schema.enum&&!schema.enum.includes(value)))bad()}
 else if(schema.type==='boolean'){if(typeof value!=='boolean')bad()}
 else if(typeof value!=='number'||!Number.isFinite(value)||(schema.type==='integer'&&!Number.isSafeInteger(value))||(schema.minimum!==undefined&&value<schema.minimum)||(schema.maximum!==undefined&&value>schema.maximum))bad();
}
// Exact-version compatibility for the initial pilot. No implicit migrations.
export function checkCompatibility(definitions,records){
 for(const record of records){const def=definitions[record.type];if(!def||def.version!==record.schemaVersion||schemaHash(def.schema)!==record.schemaHash)throw Error('Saved record schema is incompatible for type "'+record.type+'". Keep its existing declaration or provide an explicit backend migration.');}
}
