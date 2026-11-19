import {Fault} from './data.mjs';
export async function readScenarios(store,user,artefact,input={}){
 await store.authorize(user,artefact,'view');
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>k!=='name'))throw new Fault(400,'Unsupported scenario read field');
 const {name}=input;
 if(name!==undefined&&(typeof name!=='string'||name.length<1||name.length>80))throw new Fault(400,'Invalid scenario name');
 const saved=name===undefined?await store.scenarios(user,artefact):await store.scenario(user,artefact,name);
 const project=s=>({name:s.name,value:s.value,version:s.version,scope:'personal'});
 const result=name===undefined?saved.map(project):saved?project(saved):null;
 if((Array.isArray(result)&&result.length>1000)||Buffer.byteLength(JSON.stringify(result))>2*1024*1024)throw new Fault(413,'Saved scenario result exceeds the pilot read limit; load a scenario by name');
 await store.authorize(user,artefact,'view');
 return result;
}
