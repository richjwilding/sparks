import {Fault} from './data.mjs';
import {preparationDefinitions} from '../worker/preparation-contract.mjs';
import {sourceUpdate} from './source-update.mjs';
export const WEB_PROJECT_FORMAT='spark-web-project-v1';
export function webModules(revision){return revision?.project?.format===WEB_PROJECT_FORMAT?revision.project.modules:{};}
export function validateWebModules(modules={}){
 if(!modules||typeof modules!=='object'||Array.isArray(modules)||Object.keys(modules).length>12)throw new Fault(400,'Supply up to 12 data/*.ts modules');
 for(const [path,source]of Object.entries(modules))if(!/^data\/[a-zA-Z][a-zA-Z0-9_-]*\.ts$/.test(path)||typeof source!=='string'||!source.trim()||Buffer.byteLength(source)>100000)throw new Fault(400,'Data modules need a safe data/name.ts path and at most 100 KB of TypeScript');
 if(Buffer.byteLength(JSON.stringify(modules))>200000)throw new Fault(413,'Data modules exceed 200 KB');
 return {...modules};
}
export function updateWebProject(current,input,{newProject=false}={}){
 if(!input||Object.keys(input).some(k=>!['source','patches','files','check'].includes(k))||input.check!==undefined&&typeof input.check!=='boolean')throw new Fault(400,'Supply source/patches and optional data module files');
 const {files,check,...edit}=input;
 if(check===false&&(files===undefined||Object.keys(edit).length))throw new Fault(400,'check:false stages only data module files; submit UI source with a checked update');
 const modules={...current.modules};
 if(files!==undefined){if(!files||typeof files!=='object'||Array.isArray(files))throw new Fault(400,'files maps data module paths to source or null to delete');for(const [path,value]of Object.entries(files)){validateWebModules({[path]:value===null?'// removed':value});if(value===null)delete modules[path];else modules[path]=value}}
 const checkedModules=validateWebModules(modules);
 const stageOnly=check===false||(newProject&&files!==undefined&&!Object.keys(edit).length&&check!==true);
 if(stageOnly){
  const {diagnostics}=preparationDefinitions(checkedModules);
  if(diagnostics.length)throw new Fault(400,diagnostics.join('\n'));
 }
 return {source:Object.keys(edit).length?sourceUpdate(current.source,edit):current.source,modules:checkedModules,stageOnly};
}
export const projectSource=(source,modules={})=>[source,...Object.entries(modules).map(([path,code])=>'\n// File: '+path+'\n'+code)].join('\n');
