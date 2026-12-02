import {CONTENT_BLUEPRINT_VERSION} from './content-blueprints.mjs';
import {WORKBOOK_SYSTEM_PROMPT,WORKBOOK_GUIDANCE_VERSION} from './workbook-guidance.mjs';
import {authoringTurnBudget,authoringThinkingLevel} from './authoring-reasoning.mjs';
import {containerEngine,piRelayRouting} from './deployment.mjs';
import {Rpc} from './rpc.mjs';
import {rmSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {runProcess} from './compiler.mjs';
import {selectedModel,modelOutputLimit} from './model-gateway.mjs';
import {FIXTURE_REVISION} from './data.mjs';
export const authoringSessionSignature=model=>JSON.stringify(['platform-model-v3',model.provider,model.id,model.api,authoringTurnBudget(model),modelOutputLimit(model),authoringThinkingLevel(model),model.authoringSettings?.reasoningEffort]);
import {PRESENTATION_SYSTEM_PROMPT,PRESENTATION_GUIDANCE_VERSION} from './presentation-guidance.mjs';
import {PI_SYSTEM_PROMPT,AGENT_GUIDANCE_VERSION,WEB_DATA_GUIDANCE} from './agent-guidance.mjs';
// OpenRouter documents top-level output_config.effort. Do not rely on
// Anthropic's beta per-message effort markers crossing a compatibility route.
export function workerModelDescriptor(model){return {id:model.id,name:model.name,api:model.api,reasoning:model.reasoning,input:model.input,contextWindow:model.contextWindow,maxTokens:modelOutputLimit(model),cost:model.cost,...(model.thinkingLevelMap?{thinkingLevelMap:model.thinkingLevelMap}:{}),compat:{...model.compat,...(model.provider==='openrouter'&&model.api==='anthropic-messages'?{supportsMidConvoEffort:false}:{}),supportsStore:false,supportsDeveloperRole:true,maxTokensField:'max_tokens',supportsReasoningEffort:false}}}
const fileTools='acquire_data,discover_file_downloads,import_artefact_file,python_analysis,read_artefact_files,suggest_file_dataset,configure_file_dataset,find_pdf_candidates,select_pdf_table,read_pdf_chart_table,compose_uploaded_dataset,extend_uploaded_dataset';
const verifiedExtensions=new Set();
export function piExtensionFingerprint(){return createHash('sha256').update(readFileSync(new URL('../worker/pi-extension.ts',import.meta.url))).update(readFileSync(new URL('../worker/acquisition-tools.mjs',import.meta.url))).digest('hex')}
export async function verifyPiWorkerExtension({engine,image,run=runProcess}){
 const expected=piExtensionFingerprint(),key=engine+':'+image+':'+expected;
 const immutable=/^(?:sha256:[a-f0-9]{64}|.+@sha256:[a-f0-9]{64})$/.test(image);
 if(immutable&&verifiedExtensions.has(key))return;
 const script="const fs=require('fs'),crypto=require('crypto');process.stdout.write(crypto.createHash('sha256').update(fs.readFileSync('/opt/builder/src/worker/pi-extension.ts')).update(fs.readFileSync('/opt/builder/src/worker/acquisition-tools.mjs')).digest('hex'))";
 const result=await run(engine,['run','--rm','--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--memory=128m','--pids-limit=16','--entrypoint=node',image,'-e',script],undefined,{timeout:15000});
 if(result.code!==0||result.stdout.trim()!==expected)throw Error('PI worker tool extension does not match this app. Rebuild and pin the matching worker image before authoring.');
 if(immutable)verifiedExtensions.add(key);
}
export const DASHBOARD_AUTHORING_PROMPT='You edit a Dashboard Spark. Its only output is the built-in grid. Use discover_data, query_data, source and extraction tools, and python_analysis just as for Web apps. For public web research, follow this workflow when Exa is enabled. ' + WEB_DATA_GUIDANCE + ' Read read_source for the dashboard card specification. update_artefact accepts only the documented JSON layout in source. Never generate App.tsx, copy observations into a layout, invent charted values, or claim a card was added before a checked update. Only change cards when the user asks. Answer questions or explain unavailable data without rewriting the layout.';
export const authoringToolNames=kind=>fileTools+','+(kind==='workbook'?'read_source,read_workbook_research,workbook_guidance,discover_data,inspect_datasets,search_sources,select_sources,query_data,inspect_workbook,create_workbook,edit_workbook':kind==='presentation'?'read_content_blueprint,inspect_document_plan,edit_document_plan,review_document_plan,read_skill,read_source,read_presentation_research,read_sdk_guidance,discover_data,inspect_datasets,search_sources,select_sources,query_data,inspect_presentation,create_presentation,create_template_presentation,begin_presentation,append_presentation_elements,set_presentation_notes,finish_presentation,edit_presentation,presentation_recovery':(kind==='web'?'web_build_plan,':'')+'collect_candidate_fields,plan_file_extraction,prepare_report_comparison,read_skill,read_source,read_sdk_guidance,discover_data,inspect_datasets,search_sources,select_sources,set_live_query,set_data_mode,query_data,analyse_data,update_artefact');
export class PiPool {
 constructor(toolUrl){this.toolUrl=toolUrl;this.sessions=new Map();}
 async create(user,artefact,token,chosenModel,kind='web',chatId){
  const {engine,image,userArgs}=containerEngine(),routing=piRelayRouting(this.toolUrl);const model=chosenModel??await selectedModel();
  await verifyPiWorkerExtension({engine,image});
  const signature=authoringSessionSignature(model)+':'+authoringToolNames(kind)+':'+kind+(kind==='presentation'?':'+PRESENTATION_GUIDANCE_VERSION+'-'+CONTENT_BLUEPRINT_VERSION:kind==='workbook'?':'+WORKBOOK_GUIDANCE_VERSION:''),key=`${user}:${artefact}`;const existing=this.sessions.get(key);if(existing&&!existing.rpc.failure&&existing.signature===signature&&(existing.chatId??'original')===(chatId??'original'))return existing;if(existing){existing.rpc.close();await this.cleanup(existing);this.sessions.delete(key);}
  const dir=resolve(process.env.STATE_DIR??'.phase0','pi',user,artefact,...(chatId&&chatId!=='original'?['chats',chatId]:[]),FIXTURE_REVISION+'-'+AGENT_GUIDANCE_VERSION+(kind==='presentation'?'-'+PRESENTATION_GUIDANCE_VERSION+'-'+CONTENT_BLUEPRINT_VERSION:kind==='workbook'?'-'+WORKBOOK_GUIDANCE_VERSION:''));mkdirSync(`${dir}/work`,{recursive:true});mkdirSync(`${dir}/config`,{recursive:true});
  const name=`builder-pi-${randomUUID()}`,network=name+'-net',relay=name+'-relay';
  const run=async args=>{const r=await runProcess(engine,args,undefined,{timeout:30000});if(r.code!==0)throw Error(`${engine} Pi setup failed: ${r.stderr.slice(-800)}`);return r;};
  await run(['network','create','--internal',network]);
  try{
   await run(['run','-d','--name',relay,'--network',network,'--network-alias','gateway','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--memory=192m','--pids-limit=32','--entrypoint=node','-e',`BUILDER_HOST_URL=${routing.origin}`,'-e',`BUILDER_TOOL_TOKEN=${token}`,'-e',`BUILDER_MODEL_TIMEOUT_MS=${authoringTurnBudget(model)}`,image,'src/worker/model-proxy.mjs']);
   await run(['network','connect',routing.network,relay]);
   const descriptor=workerModelDescriptor(model);
   writeFileSync(`${dir}/config/models.json`,JSON.stringify({providers:{'platform-model':{api:model.api,baseUrl:'http://gateway:8080/model',apiKey:'scoped-through-platform',models:[descriptor]}}}));
   const thinking=authoringThinkingLevel(model);
   const settings={defaultProvider:'platform-model',defaultModel:model.id,defaultThinkingLevel:thinking,retry:{enabled:false},compaction:{enabled:true}};writeFileSync(`${dir}/config/settings.json`,JSON.stringify(settings));

   const args=['run','--rm','--name',name,'-i','--network',network,'--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--memory=768m','--cpus=1','--pids-limit=64','--tmpfs=/tmp:rw,nosuid,size=64m',...userArgs,'--user',`${process.getuid()}:${process.getgid()}`,'-v',`${dir}:/session:rw`,'-e','PI_CODING_AGENT_DIR=/session/config','-e','HOME=/tmp','-e','BUILDER_TOOL_URL=http://gateway:8080/tools','-e',`BUILDER_TOOL_TOKEN=${token}`,'--workdir','/session/work','--entrypoint=pi',image,'--mode','rpc','--offline','--no-extensions','--no-skills','--no-context-files','--no-prompt-templates','--no-themes','--no-mcp','--no-builtin-tools','--tools',authoringToolNames(kind),'--extension','/opt/builder/src/worker/pi-extension.ts','--session-dir','/session/history','--continue','--model',`platform-model/${model.id}`,'--thinking',thinking,'--system-prompt',kind==='workbook'?WORKBOOK_SYSTEM_PROMPT:kind==='presentation'?PRESENTATION_SYSTEM_PROMPT:kind==='dashboard'?DASHBOARD_AUTHORING_PROMPT:PI_SYSTEM_PROMPT];
   const rpc=new Rpc(engine,args);
   const session={rpc,chatId,signature,key,token,name,network,relay,modelId:model.id,model:`${model.provider}/${model.id}`};this.sessions.set(key,session);return session;
  }catch(e){await this.cleanup({name,network,relay});throw e;}
 }
 async purgeChat(user,spark,id){
  if(!/^[a-f0-9-]{36}$/.test(id)||[user,spark].some(part=>!part||part==='.'||part==='..'||part.includes('/')))throw Error('Invalid chat history location');
  const key=user+':'+spark,session=this.sessions.get(key);
  if(session?.chatId===id){this.sessions.delete(key);session.rpc.close();await this.cleanup(session)}
  rmSync(resolve(process.env.STATE_DIR??'.phase0','pi',user,spark,'chats',id),{recursive:true,force:true});
 }
 async cleanup(s){const {engine}=containerEngine();for(const args of [['rm','-f',s.name,s.relay],['network','rm',s.network]]){try{await runProcess(engine,args,undefined,{timeout:10000})}catch{}}}
 close(){for(const s of this.sessions.values()){s.rpc.close();void this.cleanup(s)}}
}
