import {FileImports,userFileUrls,webFileUrl} from './file-imports.mjs';
import {decideChartLabels} from './decisions.mjs';
import {ArtefactFiles,localFileObjects,UPLOAD_MAX,chartRows,pdfTableContext,preferredPdfTableRegion} from './artefact-files.mjs';
import {configuredFileScanner} from './file-scanner.mjs';
import {FileSecurity,bootstrapDevelopmentAdmin} from './file-security.mjs';
import {runtimeAssetPath} from './runtime-assets.mjs';
import {loadExtensions} from './extensions.mjs';
import {DocumentCoherence} from './document-coherence.mjs';
import {DocumentPlans,listBlueprints,fingerprint as planFingerprint} from './document-plans.mjs';
import {readBlueprint,BlueprintUse} from './content-blueprints.mjs';
import {chartRuntime} from './chart-runtime.mjs';
import {Workbooks} from './workbooks.mjs';
import {workbookGuidance} from './workbook-guidance.mjs';
import {STARTERS} from '../workbooks/recipes.mjs';
import {adminAudit} from './admin-audit.mjs';
import {adminInspection,databaseInspection} from './inspection.mjs';
import {PresentationDataAccess,PresentationResearch} from './presentation-data.mjs';
import {PresentationRecovery,PresentationDecision} from './presentation-recovery.mjs';
import {editorState,manualEdit} from './presentation-editor.mjs';
import {Presentations,presentationSkills,presentationCatalog} from './presentations.mjs';
import {publicProject,LocalNativeObjects} from './native-files.mjs';
import {createHash} from 'node:crypto';
import {ConnectorRunner} from './connectors/http-mcp-runner.mjs';
import {remoteCatalog,inventoryKey} from './connectors/remote-catalog.mjs';
import {McpRunner} from './connectors/mcp-runner.mjs';
import {OAuthBroker} from './connectors/oauth-broker.mjs';
import {ConnectorRegistry} from './connectors/registry.mjs';
import {xeroProvider,connectorCatalog} from './connectors/providers/xero.mjs';
import {PlatformAdmin,adminConfiguration} from './platform-admin.mjs';
import {publicTurn,sourceBuildBudget} from './build-checkpoint.mjs';
import {terminalToolGuard,terminalFailureMessage,toolErrorPayload} from './terminal-tools.mjs';
import {ServiceKeyProfile} from './connectors/service-key.mjs';
import {exaCatalog,migrateExaPolicy,validateExaSelection} from './connectors/providers/exa.mjs';
import {ExaGateway} from './connectors/exa.mjs';
import {EXA_SEARCH_TYPES} from '../shared/search-types.mjs';
import {sourceDescription} from './source-settings.mjs';
import {authoringTurnBudget,AUTHORING_LIMITS,reasoningOptions,authoringReasoningPolicy} from './authoring-reasoning.mjs';
import {workspaceMember} from './membership.mjs';
import {serialTools} from './serial-tools.mjs';
import {deployment,containerEngine} from './deployment.mjs';
import {SDK_OVERVIEW,sdkGuidance} from './sdk-reference.mjs';
import {runtimeBroker} from './runtime-broker.mjs';
import {reviewIntent} from './review-intent.mjs';
import {reviewAsset} from './review-assets.mjs';
import {renderLiveReview} from './live-review.mjs';
import {critiquePreview,planReviewActions} from './preview-critic.mjs';
import {AuthoringModels} from './authoring-models.mjs';
import {MAX_PROMPT_CHARACTERS,TURN_BODY_BYTES,validateTurnInput,checkPromptContext} from './turn-input.mjs';
import {skills} from './skills.mjs';
import {Publications} from './publications.mjs';
import {PublishedChat} from './published-chat.mjs';
import {FrameAssociations} from './frame-associations.mjs';
import {authoringPage} from './authoring-page.mjs';
import {PreparationReview} from './preparation-review.mjs';
import {updateWebProject,webModules,projectSource} from './web-project.mjs';
import {manageExperiment} from './experiment-management.mjs';
import http from 'node:http';
import {EventEmitter} from 'node:events';
import {failureMessage} from '../client/failure-message.mjs';
import {identityConfiguration} from './identity.mjs';
import {OidcIdentity,validIdentitySession} from './oidc-identity.mjs';
import {UnconnectedSourceGateway} from './connectors/unconnected.mjs';
import {identityRequests} from './identity-epoch.mjs';
import {IdentityAdministration,activeIdentityConfiguration} from './identity-administration.mjs';
import {assertOidcActivation} from './oidc-settings.mjs';
import {captureSnapshot,modeInfo} from './data-modes.mjs';
import {UploadedData} from './uploaded-data.mjs';
import {PythonAnalysis} from './python-analysis.mjs';
import {RetainedDataService} from './retained-data.mjs';
import {connectedSourcePolicy} from './source-data-policy.mjs';
import {ExperimentGateway,availableSources,pendingDataMode} from './experiments.mjs';
import {sharedExperiment} from './shared-experiments.mjs';
import {VisibleProgress} from './visible-progress.mjs';
import {openTurnStream} from './turn-stream.mjs';
import {readFile, mkdir} from 'node:fs/promises';
import {randomBytes, randomUUID} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DataGateway,Fault,users} from './data.mjs';
import {collaborationSettings,configureCollaboration,personalRecordPreview,copyPersonalRecord,managedRecordInfo,authoringRecordPolicies} from './collaboration.mjs';
import {recordRequest} from './records.mjs';
import {readScenarios} from './scenarios.mjs';
import {sourceHistory,historicalSource,sourceExport,renameHistoricalRevision,prepareActivation,activateHistoricalRevision} from './history.mjs';
import {openStorage} from './storage/open.mjs';
import {seeds,EMPTY_SOURCE} from './seeds.mjs';
import {compileCandidate,embeddedUploadedObservations,literalUploadedDatasetNames,uploadedDatasetDiagnostics,comparisonSourceStrings,hasStaticComparisonFigures,literalUploadedQueries} from './compiler.mjs';
import {isPdfComparison,reportComparison,comparisonBindings} from './report-comparison.mjs';
import {PiPool} from './pi.mjs';
import {AGENT_GUIDANCE_VERSION,PI_SYSTEM_PROMPT} from './agent-guidance.mjs';
import {Analytics} from './analytics.mjs';
import {analyseWithModel} from './model-gateway.mjs';
import {proxyModel,selectedModel,modelRequestByteLimit,modelOutputLimit} from './model-gateway.mjs';
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'../..');process.chdir(ROOT);
const exa=new ExaGateway(process.env.EXA_FIXTURE==='1'?{keyProvider:async()=>{if(!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Exa fixture requires disposable state');return process.env.EXA_FAILURE_FIXTURE==='1'?null:'fixture-only-key'},fetcher:async(_url,options)=>{const q=JSON.parse(options.body);return Response.json({requestId:'fixture-exa',resolvedSearchType:q.type,results:[{id:'fixture-page',url:'https://example.com/research',title:'Synthetic web search result',highlights:['Invented evidence for '+q.query]}]})}}:{});
const deploy=deployment(),{port,framePort,origin}=deploy;
const extensions=await loadExtensions(),knowledgeExtension=extensions.knowledge;
const ConnectedGateway=knowledgeExtension?.Gateway,BrainDiscovery=knowledgeExtension?.Discovery,BrainCapabilityBinding=knowledgeExtension?.Binding,Identity=knowledgeExtension?.LegacyIdentity;
const storage=await openStorage(),sessions=storage.sessions,adminConfig=await adminConfiguration(),operatorIdentityConfig=await identityConfiguration({legacyConfiguration:knowledgeExtension?.legacyConfiguration});let identityConfig=await activeIdentityConfiguration(storage.store,operatorIdentityConfig,adminConfig);const publications=new Publications(storage.store,{allowMember:p=>workspaceMember(identityConfig,p)}),store=publications.store;if(identityConfig&&!identityConfig.testOnly&&store.kind!=='postgres')throw Error('Connected identity requires PostgreSQL');let identity=identityConfig?new (identityConfig.adapter==='oidc'?OidcIdentity:Identity)(identityConfig,store,sessions,origin):null,brainIdentity=identity&&identityConfig.adapter!=='oidc'?identity:null;const gateway=new ExperimentGateway(brainIdentity?new ConnectedGateway(randomBytes(32),brainIdentity,store):identity?new UnconnectedSourceGateway():new DataGateway(randomBytes(32)),store,randomBytes(32),{exa});
if((deploy.deployed||!['127.0.0.1','::1'].includes(deploy.bindHost))&&(!identity||identityConfig.testOnly))throw Error('Deployed Studio requires a real configured sign-in provider');
const connectorRuntime=process.env.CONNECTOR_FIXTURE==='1'?await(async()=>{if(!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Connector fixture requires disposable state');return(await import('../../tests/fixtures/connector-provider.mjs')).connectorFixture(origin,xeroProvider)})():{provider:xeroProvider,runner:new McpRunner({container:!!process.env.CONTAINER_ENGINE})};
const mcpRunner=new ConnectorRunner(connectorRuntime.runner),installedProviders=[];
for(const definition of extensions.connectors){const provider=await definition.configure({settings:adminConfig.connectorExtensions?.[definition.id]??adminConfig[definition.settingsKey],operatorIdentityConfig});if(!provider)continue;if(provider.id!==definition.id||['exa','xero'].includes(provider.id)||provider.transport!=='http'||!Array.isArray(provider.readTools))throw Error('Installed connectors must declare a unique approved HTTP MCP profile');installedProviders.push(provider)}
const sourceBrain=installedProviders.find(p=>p.id===knowledgeExtension?.connectorId),xeroCatalog=await connectorCatalog(mcpRunner,connectorRuntime.provider);
const installedCatalogs=await Promise.all(installedProviders.map(async p=>remoteCatalog(p,(await store.recordRead('operation','',inventoryKey(p.id)))?.tools??[])));
adminConfig.connectors=[...(adminConfig.connectors??[]).filter(d=>!['exa','xero',...installedProviders.map(p=>p.id)].includes(d.id)),xeroCatalog,exaCatalog,...installedCatalogs];const administration=new PlatformAdmin(store,adminConfig,p=>workspaceMember(identityConfig,p));await assertOidcActivation(store,identityConfig,adminConfig);await administration.bootstrap();
const connectorProviders=new Map([['xero',connectorRuntime.provider],...installedProviders.map(p=>[p.id,p])]),vaultKey=adminConfig.vaultKey??(identityConfig?createHash('sha256').update('sparks-connector-vault-v1:'+identityConfig.encryptionKey).digest('hex'):randomBytes(32).toString('hex'));
let connectorRegistry;const oauthBroker=new OAuthBroker({store,key:vaultKey,origin,providers:connectorProviders,...(connectorRuntime.fetcher?{fetcher:(input,options)=>installedProviders.some(p=>new URL(input).origin===new URL(p.endpoint).origin)?fetch(input,options):connectorRuntime.fetcher(input,options)}:{}),access:(u,id)=>connectorRegistry.access(u,id)});const exaService=new ServiceKeyProfile({id:'exa',vault:oauthBroker,store,fallbackKeyProvider:exa.keyProvider});connectorRegistry=new ConnectorRegistry({admin:administration,broker:oauthBroker,runner:mcpRunner,providers:connectorProviders,store,services:new Map([['exa',exaService]])});administration.connections={status:(user,id)=>id==='exa'?exaService.status():oauthBroker.status(user,id),application:id=>id==='exa'?exaService.application():oauthBroker.application(id),ready:async id=>id==='exa'||(await oauthBroker.application(id)).configured};await migrateExaPolicy(administration);exa.keyProvider=()=>exaService.key();exa.authorizer=async(user,type)=>{await connectorRegistry.access(user,'exa',type);return key=>exaService.authorize(connectorRegistry,user,type,key)};exa.policyStatus=async user=>{try{const grant=await connectorRegistry.access(user,'exa'),state=await administration.state(),allowedTypes=state.version===grant.version?EXA_SEARCH_TYPES.filter(t=>state.connectors.exa.tools.includes(t.id)).map(t=>t.id):[];return{available:allowedTypes.length>0,allowedTypes}}catch(e){if(e.status!==403)throw e;return{available:false,allowedTypes:[]}}};gateway.connectors=connectorRegistry;publications.connectorQueries=(a,c)=>connectorRegistry.data.plans(a,c);const retainedData=new RetainedDataService({store,gateway,connectors:connectorRegistry});const registeredBrain=sourceBrain?new BrainCapabilityBinding(connectorRegistry,knowledgeExtension.bindingConfiguration({operatorIdentityConfig,settings:adminConfig.connectorExtensions?.[sourceBrain.id]??adminConfig.ccBrain})):null;let brainRegistryManaged=!!registeredBrain&&!!(await administration.state()).connectors['cc-brain'];if(registeredBrain&&(identityConfig?.adapter==='oidc'||brainRegistryManaged))gateway.base=new ConnectedGateway(randomBytes(32),registeredBrain,store,{client:registeredBrain.client});

const analytics=await new Analytics({store,gateway,...(process.env.FAST_RELEVANCE_FIXTURE==='1'?{decision:await (async()=>{if(!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??'')||process.env.ANALYTICS_FIXTURE!=='1')throw Error('Decision double requires disposable analytics-test state');return (await import('../../tests/fixtures/relevance-model.mjs')).relevanceDecision})()}:{}),model:process.env.ANALYTICS_FIXTURE==='1'?await (async()=>{if(!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Analytics double requires disposable test state');return (await import('../../tests/fixtures/analytics-model.mjs')).analyticsModel})():analyseWithModel,cache:storage.cache}).init();
if(process.env.PUBLICATION_FIXTURE==='1'&&!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Publication model double requires disposable test state');
const viewerChat=new PublishedChat({publications,gateway,model:process.env.CHAT_STREAM_FIXTURE==='1'||process.env.PUBLICATION_FIXTURE==='1'?async({input})=>({output:'Private answer for '+input.question+' · '+input.coverage.records+' records'}):analyseWithModel});
const initialDataIdentity=registeredBrain&&(identityConfig?.adapter==='oidc'||brainRegistryManaged)?registeredBrain:brainIdentity;let discovery=initialDataIdentity?new BrainDiscovery(randomBytes(32),initialDataIdentity,store,gateway.base.client):null;
const collaborationOptions={allowMember:p=>workspaceMember(identityConfig,p)};
// A configured document worker also serves native development with local file storage.
const fileScanner=await configuredFileScanner();
await bootstrapDevelopmentAdmin(administration,{user:process.env.DEVELOPMENT_ADMIN_USER,identity:identityConfig,storage:store.kind,host:deploy.bindHost,deployed:deploy.deployed});
const fileSecurity=await new FileSecurity({store,admin:administration,scanner:fileScanner}).init();
const artefactFiles=new ArtefactFiles(store,storage.objects??localFileObjects((process.env.STATE_DIR??'.phase0')+'/uploaded-objects'),
 {isolated:!!storage.objects||!!process.env.DOCUMENT_WORKER_IMAGE,scanner:fileScanner});
const fileImports=new FileImports({store,files:artefactFiles,connectors:connectorRegistry});
artefactFiles.sourceAccess=(user,id,source)=>fileImports.verify(user,id,source);
gateway.files=artefactFiles;
retainedData.uploads=new UploadedData(artefactFiles);
const pythonAnalysis=new PythonAnalysis({store,files:artefactFiles,gateway,analytics,explainer:analytics.model,checkModel:process.env.ANALYTICS_FIXTURE==='1'?undefined:async(user,id,pinned)=>{const preference=pinned?{modelId:pinned.id,settings:pinned.settings}:await store.recordRead('authoring-model',user,id)??{modelId:null};return authoringModels.configured(preference.modelId,preference.settings)}});
const preparationReview=new PreparationReview({store,model:analytics.model,analyses:pythonAnalysis,resolveModel:(user,id)=>pythonAnalysis.checkModel?.(user,id)});
artefactFiles.analyses=pythonAnalysis;
const chartReaders=new Set();
const frames=new FrameAssociations({store,checkAccess:scopeForCheck,framePort,frameOrigin:deploy.frameOrigin,runRelease:(u,a,id,fn)=>publications.run(u,a,id,fn)}),controllers=new Map(),toolContexts=new Map(),processing=new Set(),eventQueues=new Map();
const authentication=new IdentityAdministration({store,admin:administration,operatorConfig:operatorIdentityConfig,adminConfig,origin,sessions,idle:async()=>{for(const a of await store.artefactList())if(await store.experimentBusy(a.id))return false;return !analytics.running.size&&!viewerChat.running.size}});
let identityEpoch=identityConfig?.deploymentEpoch??0,identitySync;
async function syncAuthentication(){
 await connectorRegistry.reloadInventories();if(identitySync)return identitySync;
 identitySync=(async()=>{const state=await authentication.state(),managed=brainRegistryManaged||!!registeredBrain&&!!(await administration.state()).connectors['cc-brain'];if(state.epoch===identityEpoch&&managed===brainRegistryManaged)return;
  const changed=state.epoch!==identityEpoch,next=changed?await activeIdentityConfiguration(store,operatorIdentityConfig,adminConfig):identityConfig;
  if(deploy.deployed&&(!next||next.testOnly))throw new Fault(503,'Invalid deployed identity activation');if(changed)await assertOidcActivation(store,next,adminConfig);
  const previousClient=gateway.base.client;identityConfig=next;if(changed)identity=next?new (next.adapter==='oidc'?OidcIdentity:Identity)(next,store,sessions,origin):null;brainRegistryManaged=managed;brainIdentity=identity&&next.adapter!=='oidc'?identity:null;
  const dataIdentity=registeredBrain&&(next?.adapter==='oidc'||brainRegistryManaged)?registeredBrain:brainIdentity;gateway.base=dataIdentity?new ConnectedGateway(randomBytes(32),dataIdentity,store,{...(dataIdentity===registeredBrain?{client:registeredBrain.client}:{})}):identity?new UnconnectedSourceGateway():new DataGateway(randomBytes(32));discovery=dataIdentity?new BrainDiscovery(randomBytes(32),dataIdentity,store,gateway.base.client):null;identityEpoch=state.epoch;if(previousClient!==gateway.base.client)await previousClient?.close?.();
 })().finally(()=>{identitySync=null});return identitySync;
}

const turnBus=new EventEmitter();turnBus.setMaxListeners(128);const streamCounts=new Map(),streamStops=new Set();
const authoringModels=new AuthoringModels({defaultModel:process.env.MODEL_CATALOG_FIXTURE==='1'?async()=>{if(!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Model fixture requires disposable state');return {provider:'openrouter',baseUrl:'https://openrouter.ai/api/v1',api:'openai-completions',id:'anthropic/fixture',reasoning:false,input:['text'],contextWindow:200000,maxTokens:65536}}:selectedModel,...(process.env.MODEL_CATALOG_FIXTURE==='1'?{fetcher:async()=>{if(!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Model fixture requires disposable state');return Response.json({data:['anthropic/fixture','openai/fixture','deepseek/fixture','z-ai/glm-fixture','qwen/fixture','google/blocked'].map(id=>({id,name:id,context_length:200000,architecture:{input_modalities:['text','image'],output_modalities:['text']},supported_parameters:['tools',...(id==='qwen/fixture'?['reasoning']:[])],...(id==='qwen/fixture'?{reasoning:{mandatory:true,default_enabled:true,default_effort:'xhigh',supported_efforts:['xhigh','low','minimal']}}:{}),top_provider:{max_completion_tokens:65536},pricing:{prompt:'0.000001',completion:'0.000002'}}))})}}:{})});
const presentationData=new PresentationDataAccess({store,gateway,objects:storage.objects??new LocalNativeObjects(process.env.STATE_DIR??'.phase0')});
const workbooks=new Workbooks({store,objects:storage.objects,dataAccess:presentationData});
const presentations=new Presentations({store,objects:storage.objects,dataAccess:presentationData});
const documentPlans=new DocumentPlans(presentations);
if(process.env.DOCUMENT_PLAN_FIXTURE==='1'&&!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Document-plan fixture requires disposable test state');
const documentCoherence=new DocumentCoherence(documentPlans,{model:process.env.DOCUMENT_PLAN_FIXTURE==='1'?async({input})=>({output:{findings:input.outline.length>1?[{title:'A related section may need updating',reason:'The updated argument may affect the conclusion.',suggestion:'Review the conclusion against the current argument.',sections:[input.outline[0].id,input.outline.at(-1).id],quotes:[input.outline[0].title,input.outline.at(-1).title],certainty:'possible'}]:[]},model:{id:'synthetic-review'}}):analyseWithModel});
presentations.onCommitted=(user,id)=>documentCoherence.schedule(user,id);
documentPlans.onSaved=presentations.onCommitted;
const pool=new PiPool(`${deploy.internalOrigin}/internal/pi-tool`);
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data))};
const readBody=async(req,maxBytes=200000)=>{const chunks=[];let bytes=0;for await(const chunk of req){bytes+=chunk.length;if(bytes>maxBytes)throw new Fault(413,'Request too large');chunks.push(chunk);}try{return JSON.parse(bytes?Buffer.concat(chunks,bytes).toString():'{}')}catch{throw new Fault(400,'Invalid JSON')}};
async function auth(req){const sid=/(?:^|;\s*)builder_session=([a-f0-9]+)/.exec(req.headers.cookie??'')?.[1];const s=await sessions.get(sid);if(!s||s.expires<Date.now()||(identity&&(!s.oidc||!validIdentitySession(identityConfig,s)||(s.identityEpoch??0)!==identityEpoch)))throw new Fault(401,identity?'Sign in to continue':'Select a development test user');if(identity){const p=await store.principal(s.user);if(!workspaceMember(identityConfig,p))throw new Fault(403,'Workspace access is no longer available')}return s;}
function mutation(req){if(req.headers.origin!==origin)throw new Fault(403,'Untrusted request origin');if(req.headers['content-type']!=='application/json')throw new Fault(415,'JSON required');}
async function editor(s){if(!(await store.principal(s.user)).editor)throw new Fault(403,'Source edit permission required');}
const runtimeCall=runtimeBroker({frames,publications,scopeForCheck,store,gateway,analytics});
async function asset(res,path,type,extra={}){const data=await readFile(path);res.writeHead(200,{'Content-Type':type,'X-Content-Type-Options':'nosniff',...extra});res.end(data);}
function event(turn,value){const entry={...value,at:Date.now()};turn.events.push(entry);if(turn.events.length>200)turn.events.shift();const pending=(eventQueues.get(turn.id)??Promise.resolve()).then(()=>store.appendEvent(turn,entry)).then(()=>turnBus.emit(turn.id));pending.catch(()=>{});eventQueues.set(turn.id,pending);return pending;}
async function processTurn(turn,mode){
 const controller=new AbortController(),blueprintUse=new BlueprintUse();controllers.set(turn.id,controller);
 let initialDataVersion=turn.checkpoint?.dataVersion??0;
 if(turn.checkpoint?.dataSelection)turn.dataSelection=structuredClone(turn.checkpoint.dataSelection);
 const sparkKind=(await store.artefact(turn.artefact))?.kind??'web';
 const webImportUrls=new Set([...(turn.checkpoint?.webImportUrls??[]),...userFileUrls(turn.checkpoint?.originalPrompt??turn.prompt),...(await store.messages(turn.user,turn.artefact)).filter(message=>message.role==='user').flatMap(message=>userFileUrls(message.text))].slice(0,100));
 const uploadedSourceFiles=new Set(turn.checkpoint?.uploadedSourceFiles??[]);
 const pdfReviewFiles=new Set(turn.checkpoint?.pdfReviewFiles??[]);
 let pdfFiles=[],comparisonRequired=false;
 let comparisonPlan=turn.checkpoint?.comparisonPlan??null;
 const pdfCandidates=new Map();
 const prepareComparison=async input=>{
  const {files,datasets}=await artefactFiles.list(turn.user,turn.artefact);
  return reportComparison({files:files.filter(file=>file.format==='pdf'),datasets,
   query:query=>artefactFiles.query(turn.user,turn.artefact,query)},input);
 };
 const checkUploadedSources=async source=>{
  const names=literalUploadedDatasetNames(source);
  if(!names.length&&!uploadedSourceFiles.size&&!pdfReviewFiles.size)return [];
  const priorNames=literalUploadedDatasetNames((await store.revision(turn.base))?.source??'');
  const inventory=await artefactFiles.list(turn.user,turn.artefact);
  const comparisonFiles=comparisonPlan&&new Set(comparisonPlan.sourceIds);
  const sourceFiles=comparisonFiles?new Set([...uploadedSourceFiles].filter(id=>!comparisonFiles.has(id)&&!pdfFiles.some(file=>file.id===id))):uploadedSourceFiles;
  const reviewFiles=comparisonFiles?new Set():pdfReviewFiles;
  const diagnostics=uploadedDatasetDiagnostics(names,priorNames,sourceFiles,inventory,reviewFiles);
  if(comparisonPlan){
   diagnostics.push(...comparisonBindings(comparisonPlan,inventory.datasets,literalUploadedQueries(source),comparisonSourceStrings(source)));
   if(hasStaticComparisonFigures(source))diagnostics.push('Render currency amounts, percentages and basis-point changes from verified query results instead of static dashboard text.');
  }
  if(embeddedUploadedObservations(source))diagnostics.push('Embedded observation rows found. Derive displayed metrics from saved dataset query results, including summary cards and fallback states. Keep source values out of App.tsx.');
  return diagnostics;
 };
 let nativeProject=turn.checkpoint?.project??null;
 let candidate=nativeProject?{source:JSON.stringify({format:'spark-native-project-v1',pending:true}),build:{kind:sparkKind,project:nativeProject,code:'',map:'',recordSchemas:{},versions:{office:nativeProject.toolchain}}}:null,editingSource=turn.checkpoint?.source??null,editingModules=turn.checkpoint?.modules??webModules(await store.revision(turn.base)),attempts=0,stagedModules=false,lastRejection=null,documentPlanRejection=null,sourcePause=null,modelPause=null,repairDiagnostics=turn.checkpoint?.repairDiagnostics??[];const sourceBudget=sourceBuildBudget();const progress=new VisibleProgress(async snapshot=>{await store.updateProgress(turn,snapshot);turnBus.emit(turn.id)});
 const research=['presentation','workbook'].includes(sparkKind)?new PresentationResearch(presentationData,turn,{onCapture:async id=>{
  turn.checkpoint={...(turn.checkpoint??{version:1,originalPrompt:turn.prompt,source:editingSource,modules:editingModules,dataSelection:turn.dataSelection??null,dataVersion:initialDataVersion}),presentationSources:id};await store.saveBuildCheckpoint(turn,turn.checkpoint);
 }}):null;
 const recovery=sparkKind==='presentation'?new PresentationRecovery(presentations,turn,{lineage:()=>research.lineage(),onCheckpoint:async id=>{
  turn.checkpoint={version:1,webImportUrls:[...webImportUrls],originalPrompt:turn.checkpoint?.originalPrompt??turn.prompt,source:editingSource,modules:editingModules,dataSelection:turn.dataSelection??null,dataVersion:initialDataVersion,presentationDraft:id,...(research?.entries?.length?{presentationSources:research.id}:{}),...(nativeProject?{project:nativeProject}:{}),...(turn.checkpoint?.presentationReply?{presentationReply:turn.checkpoint.presentationReply}:{})};
  await store.saveBuildCheckpoint(turn,turn.checkpoint);
 }}):null;
 const checkpointNative=async()=>{if(sparkKind!=='presentation')return;turn.checkpoint={...(turn.checkpoint??{}),version:1,originalPrompt:turn.checkpoint?.originalPrompt??turn.prompt,source:candidate?.source,project:nativeProject,dataVersion:initialDataVersion,dataSelection:turn.dataSelection??null,...(research?.entries?.length?{presentationSources:research.id}:{})};await store.saveBuildCheckpoint(turn,turn.checkpoint)};
 const context={turn,controller,model:turn.model,onModelBudget:error=>{modelPause=error},onModelRequest:metadata=>{progress.status('Waiting for the model response');return event(turn,{type:'model-request',...metadata})},invoke:async(operation,payload)=>fileImports.withScope(async()=>{
  if(controller.signal.aborted||(await store.getTurn(turn.id))?.status!=='running')throw new Fault(409,'Turn cancelled');
  await store.authorize(turn.user,turn.artefact,['update','search','select','live-query','data-mode'].includes(operation)?'edit':operation==='source'?'source':'view');
  if(operation==='import-artefact-file'){const result=await fileImports.import(turn.user,turn.artefact,payload,{signal:controller.signal,allowedWebUrls:webImportUrls});pdfFiles=(await artefactFiles.list(turn.user,turn.artefact)).files.filter(file=>file.format==='pdf');comparisonRequired=isPdfComparison(turn.checkpoint?.originalPrompt??turn.prompt,pdfFiles);event(turn,{type:'activity',text:'Attached file '+result.name});return {...result,fileId:result.id,datasetSaved:false}}
  if(operation==='read-artefact-files'){
   const result=await artefactFiles.raw(turn.user,turn.artefact,payload);
   if(sparkKind==='web'&&(result.rows?.length||result.text))uploadedSourceFiles.add(result.file.id);
   return research&&result.file&&(result.rows||result.matches||result.text!==undefined)
    ?research.capture({dataset:'uploaded-file',fileId:payload.fileId},{...result,provenance:{file:result.file}}):result;
  }
  if(operation==='collect-pdf-fields'){
   const result=await artefactFiles.collectPdfFields(turn.user,turn.artefact,payload);
   await store.recordTransaction(turn.artefact,turn.user,async c=>{
    await store.recordWrite('operation','','candidate-fields:'+turn.artefact,
     {...result,capturedAt:new Date().toISOString(),brief:turn.prompt},c);
   });
   return result;
  }
  if(operation==='extraction-plan')return artefactFiles.extractionPlan(turn.user,turn.artefact,payload);
  if(operation==='prepare-report-comparison'){
   if(sparkKind!=='web')throw new Fault(400,'This planning tool is for web Sparks');
   const extraction=await artefactFiles.extractionPlan(turn.user,turn.artefact);
   if(payload.measures){
    if(!extraction)return {ok:false,diagnostics:['Start a durable plan with plan_file_extraction before verifying a comparison.']};
    const missing=extraction.fields.filter(field=>!payload.measures.some(measure=>measure.fieldId===field.id||measure.label===field.label));
    if(missing.length)return {ok:false,diagnostics:['Resolve every planned field using its fieldId, or explicitly revise the plan. Planned fields: '+JSON.stringify(extraction.fields)]};
    for(const measure of payload.measures){
     const field=extraction.fields.find(field=>field.id===measure.fieldId||field.label===measure.label);
     if(!field)return {ok:false,diagnostics:['Choose fieldId from the plan for '+measure.label]};
     measure.fieldId=field.id;
     for(const cell of measure.cells.filter(cell=>cell.gap)){
      const coverage=extraction.coverage.find(item=>item.fieldId===field.id&&item.fileId===cell.fileId);
      if(!coverage||!['unavailable','incompatible'].includes(coverage.status))
       return {ok:false,diagnostics:['Resolve coverage for '+field.label+' in '+cell.fileId+' using plan_file_extraction. Search and inspect candidates before recording a gap.']};
     }
    }
   }
   const result=await prepareComparison(payload);
   if(result.ok){
    result.dataset=await artefactFiles.saveComparison(turn.user,turn.artefact,{name:extraction?.target,plan:result.plan});
    turn.uploadedDataChanged=true;
    comparisonPlan={...result.plan,combinedDataset:result.dataset.name};
    result.plan=comparisonPlan;
    await event(turn,{type:'comparison-verified',measures:comparisonPlan.measures.map(({label,period,shared})=>({label,period,shared}))});
   }
   return result;
  }
  if(operation==='find-pdf-candidates'){
   const result=await artefactFiles.findPdfCandidates(turn.user,turn.artefact,payload,{assess:true});
   for(const candidate of result.candidates){
    if(candidate.kind!=='table'||!candidate.captureRegion||pdfCandidates.size>=256)continue;
    candidate.candidateId='table-'+randomBytes(12).toString('hex');
    pdfCandidates.set(candidate.candidateId,{fileId:payload.fileId,page:candidate.page,region:candidate.captureRegion,...(payload.fieldId?{fieldId:payload.fieldId}:{})});
   }
   await artefactFiles.extractionEvidence(turn.user,turn.artefact,{fieldId:payload.fieldId,fileId:payload.fileId,
    search:{query:payload.query,at:new Date().toISOString(),readable:result.candidates.some(candidate=>candidate.assessment?.status==='readable'),
     candidates:result.candidates.slice(0,12).map(candidate=>({page:candidate.page,candidateId:candidate.candidateId,kind:candidate.kind,region:candidate.captureRegion??candidate.region,assessment:candidate.assessment}))}});
   return result;
  }
  if(operation==='select-pdf-table'){
   if(payload.candidateId!==undefined){
    let candidate=pdfCandidates.get(payload.candidateId);
    if(!candidate){
     const plan=await artefactFiles.extractionPlan(turn.user,turn.artefact);
     for(const cell of plan?.coverage??[])for(const search of cell.searches)
      for(const saved of search.candidates??[])if(saved.candidateId===payload.candidateId)
       candidate={fileId:cell.fileId,fieldId:cell.fieldId,page:saved.page,region:saved.region};
    }
    if(!candidate)throw new Fault(409,'Candidate unavailable in this turn. Search again or use the reported page and captureRegion.');
    if((payload.fileId!==undefined&&payload.fileId!==candidate.fileId)||(payload.page!==undefined&&payload.page!==candidate.page)||
       payload.region!==undefined||payload.headerRow!==undefined)throw new Fault(400,'Use the candidateId by itself as the PDF selection');
    payload={...payload,...candidate};
   }
   if(sparkKind==='web'&&typeof payload.fileId==='string')pdfReviewFiles.add(payload.fileId);
   let result;
   if(payload.save&&payload.region){
    const inventory=await artefactFiles.list(turn.user,turn.artefact);
    const retained=inventory.datasets.find(dataset=>dataset.kind==='chart'&&!dataset.flagged&&dataset.fileId===payload.fileId&&
     dataset.spec.section===payload.page&&JSON.stringify(dataset.textRegion)===JSON.stringify(payload.region));
    if(retained){
     const page=await artefactFiles.query(turn.user,turn.artefact,{dataset:'uploaded-file',name:retained.name,shape:'series',limit:1});
     if((page.provenance.periodUnit??null)===(payload.periodUnit??null))
      result={datasetSaved:true,reused:true,datasets:[{name:retained.name,version:retained.version}],
       guidance:'This exact table is already saved. Reuse its returned dataset name and choose the required series.'};
    }
   }
   try{
    result??=await artefactFiles.selectPdfTable(turn.user,turn.artefact,payload);
   }catch(error){
    if([400,422].includes(error.status))await artefactFiles.extractionEvidence(turn.user,turn.artefact,{
     fieldId:payload.fieldId,fileId:payload.fileId,capture:{page:payload.page,region:payload.region,saved:false,readable:false,
      assessment:{status:'rejected',reason:error.message}}});
    throw error;
   }
   if(sparkKind==='web'&&(payload.region||payload.headerRow!==undefined))uploadedSourceFiles.add(payload.fileId);
   if(result.datasetSaved)turn.uploadedDataChanged=true;
   await artefactFiles.extractionEvidence(turn.user,turn.artefact,{fieldId:payload.fieldId,fileId:payload.fileId,
    capture:{page:payload.page,region:payload.region,readable:result.assessment?.status==='readable',
     saved:!!result.datasetSaved,datasets:result.datasets??[],assessment:result.assessment}});
   return result;
  }
  if(operation==='read-pdf-chart-table'){
   const result=await artefactFiles.stageChart(turn.user,turn.artefact,payload);
   if(sparkKind==='web')uploadedSourceFiles.add(payload.fileId);
   if(result.datasetSaved)turn.uploadedDataChanged=true;
   return result;
  }
  if(operation==='extend-uploaded-dataset'){
   const result=await artefactFiles.extendCombined(turn.user,turn.artefact,payload);
   if(result.status==='saved')turn.uploadedDataChanged=true;
   return result;
  }
  if(operation==='compose-uploaded-dataset'){
   const result=await artefactFiles.compose(turn.user,turn.artefact,payload);
   turn.uploadedDataChanged=true;return result;
  }
  if(operation==='python-analysis'){const result=await pythonAnalysis.invoke(turn.user,turn.artefact,payload,{intent:turn.checkpoint?.originalPrompt??turn.prompt,waitForRun:true,signal:controllers.get(turn.id)?.signal});if(payload.action==='get'&&result.status==='completed')turn.uploadedDataChanged=true;return result;}
  if(operation==='suggest-file-dataset')return artefactFiles.suggestDataset(turn.user,turn.artefact,payload);
  if(operation==='configure-file-dataset'){
   const result=await artefactFiles.configure(turn.user,turn.artefact,payload);
   if(sparkKind==='web')uploadedSourceFiles.add(payload.fileId);
   if(!payload.preview)turn.uploadedDataChanged=true;
   return {...result,datasetSaved:!payload.preview,...(payload.preview?{guidance:'Preview only. Verify the typed values, then call configure_file_dataset with preview:false to save before building.'}:{})};
  }
  if(sparkKind==='workbook'){
   if(operation==='source')return {kind:'workbook',baseRevision:turn.base,project:publicProject(nativeProject??await workbooks.current(turn.user,turn.artefact,turn.base)),starters:STARTERS.filter(s=>s.id!=='forecast'),dataSources:sourceDescription(await store.artefact(turn.artefact)),research:await research.inspect(),guidance:'Use inspect_workbook for bounded ranges and workbook_guidance for optional recipe instructions. Native workbooks capture source data; browser formulas recalculate locally. Edits use targeted tools, not App.tsx.'};
   if(operation==='workbook-guidance')return workbookGuidance(payload);
   if(operation==='presentation-research')return research.inspect(payload);
   if(operation==='workbook-inspect')return workbooks.inspect(turn.user,turn.artefact,turn.base,payload,nativeProject);
   if(['workbook-create','workbook-edit'].includes(operation)){
    if(++attempts>24)throw new Fault(429,'Workbook update budget reached; resume to continue prepared work');
    let update;try{update=await workbooks.build(turn.user,turn.artefact,turn.base,{...payload,operation:operation==='workbook-create'?'create':'edit'},{project:nativeProject,research:await research.lineage()});}catch(e){lastRejection=e;throw e}
    candidate=update.candidate;nativeProject=candidate.build.project;lastRejection=null;await checkpointNative();
    turn.checkpoint={version:1,webImportUrls:[...webImportUrls],originalPrompt:turn.checkpoint?.originalPrompt??turn.prompt,source:candidate.source,project:nativeProject,dataVersion:initialDataVersion,dataSelection:turn.dataSelection??null,...(research?.entries?.length?{presentationSources:research.id}:{})};await store.saveBuildCheckpoint(turn,turn.checkpoint);
    await event(turn,{type:'build',kind:'workbook'});return update.result;
   }
   if(!['schema','datasets','search','query','select'].includes(operation))throw new Fault(400,'This tool is not available for a Spreadsheet Spark');
  }
  if(sparkKind==='presentation'){
   if(operation==='document-blueprint')return blueprintUse.read(payload);
   if(operation==='document-plan-review')return documentCoherence.start(turn.user,turn.artefact,{planId:payload?.planId});
   if(operation==='document-plan-inspect'){const plan=await documentPlans.read(turn.user,turn.artefact,{project:nativeProject??await presentations.current(turn.user,turn.artefact,turn.base),planId:payload?.planId});turn.planReadVersion=plan?.version??0;if(documentPlanRejection?.status===409)documentPlanRejection=null;return {plan,blueprints:listBlueprints()}}
   if(operation==='document-plan-edit'){
    const input={...payload};delete input.__manual;if(input.requestId)input.requestId=planFingerprint([turn.id,payload.__manual?'manual':'pi',input.requestId,...(payload.__manual?[]:[input.expectedVersion])]);let update;try{if(!payload?.__manual)blueprintUse.check(input);update=await documentPlans.edit(turn.user,turn.artefact,turn.base,input,{project:nativeProject,research:await research.lineage()})}catch(e){documentPlanRejection=e;throw e}documentPlanRejection=null;candidate=update.candidate;nativeProject=candidate.build.project;if(!payload?.__manual)turn.planReadVersion=update.result.plan.version;
    turn.checkpoint={...(turn.checkpoint??{}),version:1,originalPrompt:turn.checkpoint?.originalPrompt??turn.prompt,source:candidate.source,project:nativeProject,dataVersion:initialDataVersion,dataSelection:turn.dataSelection??null,...(research?.entries?.length?{presentationSources:research.id}:{})};await store.saveBuildCheckpoint(turn,turn.checkpoint);await event(turn,{type:'document-plan',version:update.result.plan.version});return {ok:true,plan:update.result.plan,appliesWhenTurnSucceeds:true};
   }
   if(operation.startsWith('presentation-')&&!['presentation-research','presentation-inspect'].includes(operation)){
    const plan=await documentPlans.read(turn.user,turn.artefact,{project:nativeProject??await presentations.current(turn.user,turn.artefact,turn.base)});if(plan&&turn.planReadVersion!==plan.version)throw new Fault(409,'The blueprint/narrative changed. Read inspect_document_plan before continuing native edits. Preserve the user’s latest direction.');
   }

   if(operation==='skill')return presentationSkills.read(payload);
   if(operation==='source'){if(nativeProject)await documentPlans.assertProject(turn.user,turn.artefact,nativeProject);if(nativeProject)for(const file of nativeProject.files)await presentations.assertFile(turn.user,turn.artefact,file);return {kind:'presentation',baseRevision:turn.base,project:publicProject(nativeProject??await presentations.current(turn.user,turn.artefact,turn.base)),prepared:recovery?.ref?await recovery.summary():null,research:await research.inspect(),contentBlueprints:listBlueprints(),catalog:presentationCatalog(),skills:presentationSkills.catalog(),dataSources:sourceDescription(await store.artefact(turn.artefact)),inputMode:'brief-and-connected-data',guidance:'The native PPTX is authoritative. Use discover_data, inspect_datasets, search_sources and query_data for permitted evidence. Slides capture values at creation/update time, not live browser queries. Keep source dates, units and coverage; refresh explicitly through chat.'};}
   if(operation==='presentation-research')return research.inspect(payload);
   if(operation==='presentation-inspect')return presentations.inspect(turn.user,turn.artefact,turn.base,payload?.fileId,nativeProject,{images:turn.model?.input?.includes('image')&&payload?.includePreview===true,signal:controller.signal,slideId:payload?.slideId,objectIds:payload?.objectIds,offset:payload?.offset,limit:payload?.limit});
   if(operation==='presentation-recovery'){
    if(['repair','retry'].includes(payload?.action)&&++attempts>6) return recovery.decision();
    const update=await recovery.invoke(payload,{project:nativeProject,signal:controller.signal});
    if(update?.candidate){candidate=update.candidate;nativeProject=candidate.build.project;lastRejection=null;await checkpointNative();await event(turn,{type:'build',kind:'presentation'});return update.result}
    progress.status('Adjusting the layout so the text fits');return update;
   }
   if(['presentation-begin','presentation-append','presentation-notes','presentation-finish'].includes(operation)){
    await store.authorize(turn.user,turn.artefact,'edit');
    if(operation==='presentation-finish'&&++attempts>6)throw new Fault(429,'Presentation check budget reached; prepared work is retained');
    const action=({'presentation-begin':'begin','presentation-append':'append','presentation-notes':'notes','presentation-finish':'finish'})[operation];
    let update;try{update=await recovery.assemble(action,payload,{project:nativeProject,signal:controller.signal});}catch(e){if(operation==='presentation-finish')lastRejection=e;throw e}
    if(update?.candidate){candidate=update.candidate;nativeProject=candidate.build.project;lastRejection=null;await checkpointNative();await event(turn,{type:'build',kind:'presentation'});return update.result}
    if(update?.status==='needs_repair')progress.status('Adjusting the layout so the text fits');return update;
   }
   if(['presentation-create','presentation-template-create','presentation-edit'].includes(operation)){
    if(++attempts>6){if(recovery?.ref)return recovery.decision();throw new Fault(429,'Presentation check budget reached; stop this request')}
    await store.authorize(turn.user,turn.artefact,'edit');
    let update;try{update=await recovery.build({...payload,operation:operation==='presentation-edit'?'edit':'create'},{project:nativeProject,signal:controller.signal});}catch(e){lastRejection=e;throw e}
    if(!update?.candidate){progress.status('Adjusting the layout so the text fits');return update}
    if(controller.signal.aborted||(await store.getTurn(turn.id))?.status!=='running')throw new Fault(409,'Presentation request cancelled');
    candidate=update.candidate;nativeProject=candidate.build.project;lastRejection=null;await checkpointNative();event(turn,{type:'build',kind:'presentation'});return update.result;
   }
   if(!['schema','datasets','search','query','select','sdk-guidance'].includes(operation))throw new Fault(400,'This tool is not available for a Presentation Spark');
  }
  if(operation==='sdk-guidance'){const loaded=sdkGuidance(payload);event(turn,{type:'sdk-guidance-loaded',topic:loaded.topic,version:loaded.version??null});return loaded;}
  if(operation==='skill'){const loaded=skills.read(payload);event(turn,{type:'skill-loaded',name:loaded.name,version:loaded.version,resource:loaded.resource});return loaded}
  if(operation==='source'){
   const source=editingSource??(await store.revision(turn.base))?.source??EMPTY_SOURCE;
   const uploadedDataWarning=literalUploadedDatasetNames(source).length&&embeddedUploadedObservations(source)
    ?'The current source embeds reported values. These are not verified dataset results. For an upload dashboard request, replace them with values read from saved datasets before reporting completion.':undefined;
   const extractionPlan=await artefactFiles.extractionPlan(turn.user,turn.artefact);
   const {files:uploadedFiles}=await artefactFiles.list(turn.user,turn.artefact);
   const project=await pythonAnalysis.inspect(turn.user,turn.artefact);
   const analysisProject={format:project.format,version:project.version,files:project.files.map(({path,version})=>({path,version})),recipes:project.recipes.map(({name,version,path})=>({name,version,path}))};
   const comparison=comparisonPlan??(comparisonRequired?{required:true,files:pdfFiles.map(({id,name})=>({id,name})),next:'Start or inspect plan_file_extraction, then use prepare_report_comparison to inspect saved extracts and validate matching measures before update_artefact.'}:undefined);
   return {source,files:editingModules,analysisProject,uploadedFiles,uploadedFileGuidance:uploadedFiles.length?'These files are already uploaded. Inspect them with read_artefact_files before asking for another upload. Extract requested spreadsheet data using suggest_file_dataset and configure_file_dataset; use select_pdf_table for PDFs.':undefined,uploadedDataWarning,comparison,extractionPlan,chartGuidance:extractionPlan?'For comparison graphs preserve the mapped measures for every subject, the same chart type and common periods. Use separate labelled panels for distinct currencies. Read data guidance before editing graphs.':undefined,pending:editingSource!==null,baseRevision:turn.base,recordPolicies:await authoringRecordPolicies(store,turn.user,turn.artefact,turn.base),artefact:{id:turn.artefact,title:(await store.artefact(turn.artefact)).title},dataSources:sourceDescription(await store.artefact(turn.artefact)),sdk:SDK_OVERVIEW,latestReview:(await store.messages(turn.user,turn.artefact)).findLast(m=>m.outcome==='review')?.review??null};;
  }
  if(operation==='datasets'){const result=await gateway.inspectDataset(turn.user,turn.artefact,payload,controller.signal);return research?research.capture({dataset:'ccbrain-metadata',...(payload?.name?{name:payload.name}:{})},{...result,guidance:'Use the named typed dataset to research this native document. Capture the relevant values in its saved contents with source/as-of notes; do not build runtime React queries.'}):result}
  if(operation==='schema')return gateway.schema(turn.user,turn.artefact,turn.dataSelection?.documents,turn.dataSelection?.queries);
  if(operation==='analytics'&&turn.dataSelection&&payload?.request?.inputs?.query)throw new Fault(409,'Analyse newly selected sources through the runtime SDK after this request completes');
  if(operation==='analytics')return analytics.invoke(turn.user,turn.artefact,payload);
  if(operation==='query'){const result=await gateway.query(turn.user,turn.artefact,payload,turn.dataSelection?.documents,turn.dataSelection?.queries,{live:!!turn.dataSelection,signal:controller.signal});if(payload.dataset==='exa')for(const row of result.rows??[]){if(webImportUrls.size>=100)break;try{webImportUrls.add(webFileUrl(row.url).href)}catch{}}return research?research.capture(payload,result):authoringPage(result,payload)}
  if(['search','select','live-query','data-mode'].includes(operation)){
   const a=await store.artefact(turn.artefact);if(!discovery||a?.sourceArtefact!=='knowledge'||a.owner!==turn.user)throw new Fault(403,'Source discovery requires your own CC Brain Spark');
   if(operation==='search'){if((turn.searches=(turn.searches??0)+1)>12)throw new Fault(429,'Search limit reached for this request');const result=await discovery.search(turn.user,payload);return research?research.capture({dataset:'ccbrain',search:payload},result,{search:true}):result}
   if(operation==='live-query'||operation==='data-mode'){
    if(!payload||payload.expectedVersion!==(a.dataVersion??0))throw new Fault(409,'Discover the current data settings before changing them');
    const current=turn.dataSelection??{documents:a.documents??[],queries:a.queries??[],expectedVersion:payload.expectedVersion};
    if(operation==='live-query'){if(Object.keys(payload).some(k=>!['queries','expectedVersion'].includes(k)))throw new Fault(400,'Invalid live query');turn.dataSelection={...current,documents:[],queries:await discovery.queries(turn.user,payload.queries)};}
    else {if(Object.keys(payload).some(k=>!['mode','expectedVersion'].includes(k))||!['live','snapshot'].includes(payload.mode))throw new Fault(400,'Choose Live or Snapshot');turn.dataSelection=pendingDataMode(a,turn.dataSelection,payload.mode,payload.expectedVersion);}
    return {pending:!!turn.dataSelection,...modeInfo({...a,...turn.dataSelection}),appliesWhenTurnSucceeds:!!turn.dataSelection};
   }
   if(!payload||Object.keys(payload).some(k=>!['selections','expectedVersion','mode'].includes(k))||payload.expectedVersion!==(a.dataVersion??0))throw new Fault(409,'Discover the current selection before selecting information');
   if(payload.mode!==undefined&&!['add','replace'].includes(payload.mode))throw new Fault(400,'Invalid selection mode');
   const found=await discovery.selection(turn.user,payload.selections),documents=payload.mode==='add'?[...new Map([...(turn.dataSelection?.documents??a.documents??[]),...found].map(d=>[JSON.stringify([d.source,d.id]),d])).values()]:found;
   const selection={documents,queries:payload.mode==='add'?(turn.dataSelection?.queries??a.queries??[]):[],expectedVersion:payload.expectedVersion,...(turn.dataSelection?.dataMode?{dataMode:turn.dataSelection.dataMode}:{})};if(documents.length>20)throw new Fault(400,'Select at most 20 documents');turn.dataSelection=selection;
   return {selectedCount:turn.dataSelection.documents.length,appliesWhenTurnSucceeds:true,guidance:'Query the selected documents now. The runtime will use this selection after this request succeeds.'};
  }
  if(operation==='update'){
   if(Object.hasOwn(payload??{},'patches'))try{await store.authorize(turn.user,turn.artefact,'source')}catch(e){candidate=null;lastRejection=e;throw e}
   if(sourcePause){
    controller.abort(sourcePause);
    throw sourcePause;
   }
   if(comparisonRequired&&!comparisonPlan){
    const {datasets}=await artefactFiles.list(turn.user,turn.artefact);
    const names=datasets.filter(dataset=>dataset.textRegion&&!dataset.flagged).map(dataset=>dataset.name);
    const next=names.length?'Call prepare_report_comparison({datasets:'+JSON.stringify(names.slice(0,12))+'}) to get exact series and reported periods.':'Use find_pdf_candidates and select_pdf_table to save the missing source datasets.';
    const diagnostics=['A verified report comparison is required before editing. '+next+' Submit the measures, a common reported period per measure (e.g. "2025"), and exact series or explicit gaps.'];
    lastRejection=new Error(diagnostics[0]);
    await event(turn,{type:'diagnostics',diagnostics});
    return {ok:false,blockedBy:'comparison-data',diagnostics,previewChanged:false};
   }
   if(!sourceBudget.begin()){
    sourcePause=Object.assign(new Fault(429,'This build reached its source edit safety limit. Pending work is saved for resume.'),{code:'BUILD_SOURCE_PAUSED'});
    throw sourcePause;
   }
   try{const next=updateWebProject({source:editingSource??(await store.revision(turn.base))?.source??EMPTY_SOURCE,modules:editingModules},payload,{newProject:!turn.base});editingSource=next.source;editingModules=next.modules;if(next.stageOnly){candidate=null;stagedModules=true;turn.checkpoint={version:1,webImportUrls:[...webImportUrls],originalPrompt:turn.checkpoint?.originalPrompt??turn.prompt,source:editingSource,modules:editingModules,dataSelection:turn.dataSelection??null,dataVersion:initialDataVersion};await store.saveBuildCheckpoint(turn,turn.checkpoint);return {ok:true,stageOnly:true,previewChanged:false,requiresCheckedUpdate:true,guidance:'Module source is retained in the editing buffer. Submit App.tsx with a checked update before finishing; nothing has been committed.'}}payload={source:editingSource}}catch(e){
    candidate=null;lastRejection=e;repairDiagnostics=[e.message];
    event(turn,{type:'diagnostics',diagnostics:repairDiagnostics});
    if(sourceBudget.checked(false)){
     sourcePause=Object.assign(new Fault(429,'Several consecutive source edits failed. Pending work is saved for resume.'),{code:'BUILD_SOURCE_PAUSED'});
     throw sourcePause;
    }
    throw e;
   }
   attempts++;
   const a=await store.artefact(turn.artefact),policy=a.sourceArtefact==='knowledge'?connectedSourcePolicy(projectSource(payload.source,editingModules)):{ok:true};
   const uploadDiagnostics=await checkUploadedSources(projectSource(payload.source,editingModules));
   if(uploadDiagnostics.length){
    candidate=null;repairDiagnostics=uploadDiagnostics;lastRejection=new Error(repairDiagnostics.join('\n'));
    event(turn,{type:'diagnostics',diagnostics:repairDiagnostics});
    return {ok:false,blockedBy:'uploaded-data',diagnostics:repairDiagnostics,previewChanged:false,remainingRepairs:sourceBudget.remainingRepairs};
   }
   event(turn,{type:'activity',text:`Validating candidate ${attempts}`});
   const diagnostics=policy.ok?[]:policy.diagnostics;
   const build=diagnostics.length?{ok:false,diagnostics}:await compileCandidate(payload.source,{signal:controller.signal,modules:editingModules});
   if(build.ok){try{await store.checkRecordSchemas(turn.artefact,build.recordSchemas??{})}catch(e){build.ok=false;build.diagnostics=[e.message]}}
   const exhausted=sourceBudget.checked(build.ok);
   progress.checkResult(build.ok);
   if(build.ok){
    candidate={source:payload.source,build};stagedModules=false;lastRejection=null;repairDiagnostics=[];
    event(turn,{type:'build',timings:build.timings,executor:build.executor});
   }else{
    candidate=null;repairDiagnostics=build.diagnostics;lastRejection=new Error(repairDiagnostics.join('\n'));
    event(turn,{type:'diagnostics',diagnostics:repairDiagnostics});
    if(exhausted)sourcePause=Object.assign(new Fault(429,'Several consecutive edits failed validation. Pending work is saved for resume.'),{code:'BUILD_SOURCE_PAUSED'});
   }
   return build.ok?{ok:true,timings:build.timings,reviewRequired:false,appliesWhenTurnSucceeds:true,previewChanged:false,userApprovalRequired:false,remainingRepairs:sourceBudget.remainingRepairs}
    :{ok:false,diagnostics:repairDiagnostics,previewChanged:false,remainingRepairs:sourceBudget.remainingRepairs,...(sourcePause?{resumeRequired:true}:{})};

  }
  throw new Fault(400,'Unknown agent tool');
 })};
 let layoutDecision=null;const rawInvoke=context.invoke;context.invoke=async(...args)=>{try{return await rawInvoke(...args)}catch(e){if(e instanceof PresentationDecision){layoutDecision=e;controller.abort(e);throw e}throw e}};
 const guardedTools=terminalToolGuard(context.invoke,error=>{progress.block(error);void event(turn,{type:'terminal-tool-error',code:error.code,text:error.message,retryable:false});controller.abort(error)});
 context.invoke=serialTools(async(operation,payload)=>{const result=await guardedTools(operation,payload);progress.toolResult(operation,result);return result});
 try{
  if(recovery?.ref){const restored=await recovery.restore();if(restored){nativeProject=restored;candidate={source:JSON.stringify({format:'spark-native-project-v1',pending:true}),build:{kind:'presentation',project:restored,code:'',map:'',recordSchemas:{},versions:{office:restored.toolchain}}}}}
  let buildModel=turn.model;
  if(mode==='pi'&&sparkKind==='web'){
   pdfFiles=(await artefactFiles.list(turn.user,turn.artefact)).files.filter(file=>file.format==='pdf');
   comparisonRequired=isPdfComparison(turn.checkpoint?.originalPrompt??turn.prompt,pdfFiles);
  }
  if(pdfFiles.length){
   context.modelRequestLimit=48;
   if(buildModel&&!buildModel.authoringSettings?.timeoutSeconds&&authoringTurnBudget(buildModel)<420000)
    buildModel={...buildModel,authoringSettings:{...buildModel.authoringSettings,timeoutSeconds:420}};
  }
  if(!turn.checkpoint)initialDataVersion=(await store.artefact(turn.artefact))?.dataVersion??0;
  if(turn.resumeOf){
   const parent=await store.getTurn(turn.resumeOf);progress.restore(parent?.progress);
   if(comparisonPlan){
    const result=await prepareComparison(comparisonPlan);
    comparisonPlan=result.ok?result.plan:null;
    if(!result.ok){
     repairDiagnostics=[...result.diagnostics,...repairDiagnostics];
     await event(turn,{type:'comparison-needs-review',diagnostics:result.diagnostics});
    }
   }
   if(sparkKind==='web'&&editingSource!==null){
    if(repairDiagnostics.length)lastRejection=Object.assign(new Error(repairDiagnostics.join('\n')),{code:'BUILD_SOURCE_PAUSED'});
    else await context.invoke('update',{source:editingSource});
   }
  }
  if(mode==='seed'){
   if(!seeds[turn.artefact])throw new Fault(400,'This connected Spark requires a Pi request');
   event(turn,{type:'activity',text:'Deterministic fixture example (not model generation)'});
   await context.invoke('update',{source:seeds[turn.artefact]});
  }else{
   let session=pool.sessions.get(`${turn.user}:${turn.artefact}`);if(session&&turn.model&&session.modelId!==turn.model.id)session=null;
   const token=session&&!session.rpc.failure?session.token:randomBytes(32).toString('hex');
   toolContexts.set(token,context);
   session=await pool.create(turn.user,turn.artefact,token,buildModel,sparkKind);
   const state=await session.rpc.command('get_state');
   event(turn,{type:'agent-guidance',version:AGENT_GUIDANCE_VERSION});
   event(turn,{type:'pi-isolation',executor:containerEngine().engine,upstreamModel:session.model});
   event(turn,{type:'model',model:state?.model?`${state.model.provider}/${state.model.id}`:'configured Pi default'});
   const runPrompt=message=>session.rpc.prompt(message,{timeout:Math.max(1000,authoringTurnBudget(buildModel??{})-(Date.now()-turn.started)),signal:controller.signal,onEvent:e=>{
    progress.accept(e);
    if(e.type==='tool_execution_start')event(turn,{type:'activity',text:e.toolName});
    if(e.type==='message_end'&&e.message?.role==='assistant'&&e.message?.stopReason==='error'){lastRejection=new Error(e.message.errorMessage??'Model request failed');event(turn,{type:'provider-error',text:lastRejection.message})}
    if(e.type==='message_end'&&e.message?.role==='assistant'&&e.message?.stopReason==='length'){progress.status('The response ran out of room. Preparing a complete update');lastRejection=new Error('Model output token limit reached before a complete source update was produced');event(turn,{type:'output-limit',text:lastRejection.message})}
   }});
   const continuation=sparkKind==='workbook'?`Continue the paused workbook. Original request: ${turn.checkpoint?.originalPrompt}. Read read_source and inspect_workbook to see retained pending files. Continue only missing edits; do not recreate completed sheets.`:sparkKind==='presentation'?`Continue the paused presentation without restarting completed preparation. Original request: ${turn.checkpoint?.originalPrompt}. User layout direction: ${recovery?.state?.userDirection??'continue the saved work'}. Use read_source.prepared. If status is assembling, continue only missing batches/notes with append_presentation_elements/set_presentation_notes, then finish_presentation; accepted batches are retained. Otherwise use presentation_recovery to inspect and patch/retry the durable draft. Do not recreate a rejected deck from memory. Active base revision ${turn.base??'none'}.`:`Continue the paused request without restarting completed research. Original request: ${turn.checkpoint?.originalPrompt}. The pending source and data selection have been restored; use read_source to inspect that pending source (not the unchanged preview). Continue from the session history, correct any incomplete work, and finish the update. For uploaded data, verify saved dataset bindings before updating. Saved diagnostics: ${JSON.stringify(repairDiagnostics)}. Active base revision ${turn.base??'none'}.`;
   const comparisonWorkflow=comparisonRequired?' This request requires prepare_report_comparison before update_artefact. First use collect_candidate_fields across all reports with two or three concepts from the brief. Assess the returned inventories together for common measures and relevant single-source fields, considering definition, units, period and reporting scope. Then start plan_file_extraction with the selected fields, target dataset name and source subjects. Use fieldId on searches and captures to record coverage. Resolve every planned field. Record unavailable or incompatible with a reason only after searching and inspecting candidates. A missing extract does not establish absence. Reuse available saved table extracts. For missing counterparts, search one exact metric phrase at a time, e.g. search net sales and turnover in separate calls. Preview and save table candidate IDs using lower-case dataset names. Inspect exact series and periods with prepare_report_comparison({datasets:[...]}) and validate the checklist before writing any source. Use one exact shared period instead of a range. When the brief leaves the year open, use the most recent shared period. The successful tool saves a combined dataset. Read its returned dataset name with useQuery({dataset:"uploaded-file",name:"report_comparison",limit:100}) to build the comparison table. Each row includes measure, period, subject, display, value, unit, currency and basis. Read display after checking its type. Individual verified cell queries remain available. Use a simple side-by-side table first. Leave supporting extracts with unverified units or scope in Datasets.':'';
   await runPrompt(turn.resumeOf?continuation+comparisonWorkflow:`Active base revision ${turn.base??'none'}. Re-read current source; prior session context may be stale.${comparisonWorkflow} Request: ${turn.prompt}`);
   if(sourcePause)throw sourcePause;
   if(modelPause&&!candidate)throw modelPause;
   if(layoutDecision)throw layoutDecision;
   if(lastRejection&&['presentation','workbook'].includes(sparkKind)&&!recovery?.unresolved)throw lastRejection;
   for(let repairs=0;recovery?.unresolved&&repairs<2;repairs++){
    if(recovery.state.status==='needs_decision'||recovery.state.repairs>=recovery.state.repairLimit)await recovery.decision();
    if(authoringTurnBudget(turn.model??{})-(Date.now()-turn.started)<15000){const e=new Error('Prepared slides saved; layout repair paused at the time limit');e.code='BUILD_TIMEOUT';throw e}
    if(recovery.state.status==='assembling'){await runPrompt('The presentation is partially prepared, not complete. Read read_source.prepared and continue only the missing element batches/notes, then call finish_presentation with the latest version. Do not resubmit accepted content or claim the preview changed.');continue;}
    await runPrompt('The presentation has no accepted result yet. The prepared work is saved. Read read_source.prepared: prepared with buildError requires correcting that named build error (retry unchanged only for a transient error); prepared without an error can retry the interrupted attempt; needs_repair requires patching the reported layout region. Use presentation_recovery with the latest expectedVersion. Preserve all facts and unaffected slides. Request a decision if a material tradeoff is needed. Do not claim success or recreate the whole deck.');
    if(layoutDecision)throw layoutDecision;
   }
   if(recovery?.state?.status==='assembling'){const e=Error('Your prepared slides are saved. Resume to finish the remaining content.');e.code='BUILD_TIMEOUT';throw e}
   if(recovery?.unresolved)await recovery.decision();
   if(guardedTools.failure)throw guardedTools.failure;
   toolContexts.delete(token);
   const stats=await session.rpc.command('get_session_stats');event(turn,{type:'usage',stats});
  }
  if(turn.dataSelection){const a=await store.artefact(turn.artefact);if((turn.dataSelection.dataMode??a.dataMode??'live')==='snapshot')turn.dataSelection.snapshot=await captureSnapshot(gateway,store,turn.user,turn.artefact,turn.dataSelection,controller.signal);}
  await progress.complete();await eventQueues.get(turn.id);if((await store.getTurn(turn.id))?.status!=='running')return;
  if(stagedModules&&!candidate&&!lastRejection)throw Object.assign(new Fault(409,'Data logic is saved as pending work. Resume to finish and check the interface before it can be shown.'),{code:'BUILD_SOURCE_PAUSED'});
  if(!candidate&&!lastRejection&&!documentPlanRejection&&attempts===0&&progress.result().text.trim()){
   turn.outcome=turn.dataSelection||turn.uploadedDataChanged?'data':'answer';turn.durationMs=Date.now()-turn.started;
   await store.authorize(turn.user,turn.artefact,'view');const finished=await store.finishTurn(turn,'succeeded');
   if(finished?.status==='succeeded')await store.message(turn.user,turn.artefact,{id:turn.id+':assistant',role:'assistant',...progress.result(),outcome:turn.outcome,turnId:turn.id,revision:turn.base,durationMs:turn.durationMs});return;
  }
  if(layoutDecision)throw layoutDecision;
  if(recovery?.unresolved)await recovery.decision();
  if(documentPlanRejection)throw documentPlanRejection;
  if(lastRejection&&['presentation','workbook'].includes(sparkKind))throw lastRejection;
  if(!candidate)throw lastRejection??new Error('No valid source candidate produced. Inspect diagnostics or Pi configuration.');
  if(sparkKind==='web'){
   const diagnostics=await checkUploadedSources(projectSource(candidate.source,editingModules));
   if(diagnostics.length)throw new Error(diagnostics.join('\n'));
  }
  if(sparkKind==='presentation')await documentPlans.assertProject(turn.user,turn.artefact,candidate.build.project);
  if(['presentation','workbook'].includes(sparkKind))for(const file of candidate.build.project.files)await (sparkKind==='workbook'?workbooks:presentations).assertFile(turn.user,turn.artefact,file);
  const revision=await store.commit(turn.artefact,turn.base,candidate.source,candidate.build,turn.id,{dataSelection:turn.dataSelection,user:turn.user});
  await event(turn,{type:'preview-ready',revision:revision.id,timeToCheckedBuildMs:(turn.events.find(e=>e.type==='build')?.at??Date.now())-turn.started,timeToPreviewReadyMs:Date.now()-turn.started});
  if(sparkKind==='presentation')await documentCoherence.schedule(turn.user,turn.artefact);
  turn.revision=revision.id;turn.durationMs=Date.now()-turn.started;await store.finishTurn(turn,'succeeded');
  await store.message(turn.user,turn.artefact,{id:turn.id+':assistant',role:'assistant',...progress.result(),text:progress.result().text||(mode==='seed'?'Validated fixture example ready. This example is deterministic; use Pi mode for model generation.':'Your changes are now visible in the preview.'),turnId:turn.id,outcome:'edit',revision:revision.id,durationMs:turn.durationMs,timings:candidate.build.timings});
 }catch(e){
  e=guardedTools.failure??layoutDecision??sourcePause??modelPause??e;if(guardedTools.failure)turn.failure={code:e.code,retryable:false,requiresSetup:true};
  if((['BUILD_TIMEOUT','PRESENTATION_DECISION','BUILD_SOURCE_PAUSED','BUILD_MODEL_REQUEST_PAUSED'].includes(e.code))&&!guardedTools.failure){
   controller.abort();await context.invoke.drain();progress.pause();await progress.flush();await eventQueues.get(turn.id)?.catch(()=>{});
   turn.checkpoint={version:1,webImportUrls:[...webImportUrls],originalPrompt:turn.checkpoint?.originalPrompt??turn.prompt,source:editingSource,modules:editingModules,dataSelection:turn.dataSelection??null,dataVersion:initialDataVersion,...(repairDiagnostics.length?{repairDiagnostics}:{}),...(e.code==='BUILD_SOURCE_PAUSED'?{sourceRepairPaused:true}:{}),...(e.code==='BUILD_MODEL_REQUEST_PAUSED'?{modelRequestPaused:true}:{}),...(nativeProject?{project:nativeProject}:{}),...(recovery?.ref?{presentationDraft:recovery.ref}:{}),...(research?.entries?.length?{presentationSources:research.id}:{}),...(e.code==='PRESENTATION_DECISION'?{presentationDecision:e.decision}:{}),...(turn.checkpoint?.presentationReply?{presentationReply:turn.checkpoint.presentationReply}:{})};turn.resumable=true;
   if(uploadedSourceFiles.size)turn.checkpoint.uploadedSourceFiles=[...uploadedSourceFiles];
   if(pdfReviewFiles.size)turn.checkpoint.pdfReviewFiles=[...pdfReviewFiles];
   if(comparisonPlan)turn.checkpoint.comparisonPlan=comparisonPlan;
   if(e.code==='PRESENTATION_DECISION'){progress.status('Your layout choice is needed');await progress.flush()}await store.finishTurn(turn,'paused',e.message);const key=`${turn.user}:${turn.artefact}`,pausedSession=pool.sessions.get(key);if(pausedSession?.rpc.failure&&pausedSession.name){pool.sessions.delete(key);await pool.cleanup(pausedSession)}return;
  }
  if(attempts>0&&!guardedTools.failure)progress.applicationFailed();
  await progress.flush().catch(()=>{});await eventQueues.get(turn.id)?.catch(()=>{});
  try{const current=await store.getTurn(turn.id);if(current?.status==='running'){await store.finishTurn(turn,'failed',e.message);await store.message(turn.user,turn.artefact,{id:turn.id+':assistant',role:'assistant',text:guardedTools.failure?terminalFailureMessage(e):failureMessage(e.message),outcome:'failed',activity:progress.result().activity,turnId:turn.id,revision:turn.base})}}catch{console.error('Unable to persist turn outcome; reconcile from durable state after recovery')}
 }finally{controller.abort();progress.dispose();turnBus.emit(turn.id);eventQueues.delete(turn.id);controllers.delete(turn.id);for(const [k,v]of toolContexts)if(v.turn.id===turn.id)toolContexts.delete(k);}

}
async function processPresentationImport(turn,input){
 const controller=new AbortController();controllers.set(turn.id,controller);
 try{await event(turn,{type:'activity',text:'Checking the uploaded presentation'});const update=await presentations.build(turn.user,turn.artefact,turn.base,{operation:'import',...input},{signal:controller.signal});if(controller.signal.aborted||(await store.getTurn(turn.id))?.status!=='running')return;const revision=await store.commit(turn.artefact,turn.base,update.candidate.source,update.candidate.build,turn.id);await store.message(turn.user,turn.artefact,{id:turn.id+':assistant',role:'assistant',text:'Your presentation is saved and ready to preview.',turnId:turn.id,outcome:'edit',revision:revision.id});}
 catch(e){if((await store.getTurn(turn.id))?.status==='running'){await store.finishTurn(turn,'failed',e.message);await store.message(turn.user,turn.artefact,{id:turn.id+':assistant',role:'assistant',text:'The presentation was not imported: '+e.message,turnId:turn.id,outcome:'failed',revision:turn.base})}}
 finally{controllers.delete(turn.id);turnBus.emit(turn.id);eventQueues.delete(turn.id)}
}
async function processReview(turn,session,{interactive}){
 const controller=new AbortController();controllers.set(turn.id,controller);let association;
 const progress=new VisibleProgress(async snapshot=>{await store.updateProgress(turn,snapshot);turnBus.emit(turn.id)});
 try{
  await store.authorize(turn.user,turn.artefact,'source');association=await frames.issue(session,turn.artefact);
  if(association.revision!==turn.base)throw new Fault(409,'The Spark changed before review; request a new review.');
  const authorize=async()=>{if(controller.signal.aborted||(await store.getTurn(turn.id))?.status!=='running')throw new Fault(409,'Review cancelled');await store.authorize(turn.user,turn.artefact,'source');await frames.resolve(session,association.binding)};
  await event(turn,{type:'review-started',revision:turn.base,interactive});
  progress.accept({type:'tool_execution_start',toolName:'inspect_preview',toolCallId:'review'});
  const rendered=await renderLiveReview({frame:{...association,url:`${association.origin}/preview/${association.binding}/index.html?parent=${encodeURIComponent(origin)}`},origin,signal:controller.signal,authorize,
   invoke:(op,payload)=>runtimeCall(session,association.binding,op,payload,{readOnly:true}),
   loadAsset:url=>reviewAsset(url,framePort,controller.signal),
   ...(interactive?{plan:report=>planReviewActions({request:turn.prompt,requirements:[],render:{reports:[report],images:[],errors:[],blockedWrites:[],note:'Plan only non-persistent controls in the normal live preview.'},model:turn.model,signal:controller.signal})}:{})});
  await authorize();const result=await critiquePreview({request:turn.prompt,requirements:[],render:rendered,model:turn.model,signal:controller.signal});await authorize();
  const limitations=[...result.observations,...rendered.actionErrors.map(e=>'A control could not be inspected at '+e.width+'px: '+e.action.name),...(rendered.blockedWrites.length?['Saving or starting analysis was blocked; those interactions were not verified.']:[]),'Reviewed a separate view of the saved revision. Unsaved state in your open preview was not copied.'];
  const review={revision:turn.base,interactive,issues:[...new Set([...result.issues,...rendered.errors])].slice(0,8),observations:[...new Set(limitations)].slice(0,12),visual:result.visual,model:result.model,widths:rendered.reports.map(r=>r.width),blockedActions:rendered.blockedWrites};
  const text=(review.issues.length?'I found these issues:\n\n'+review.issues.map(x=>'- '+x).join('\n'):'No clear issues found in the views inspected.')+(review.observations.length?'\n\nReview scope and limitations:\n\n'+review.observations.map(x=>'- '+x).join('\n'):'');
  await event(turn,{type:'review-completed',revision:turn.base,issues:review.issues.length,widths:review.widths});progress.accept({type:'tool_execution_end',toolName:'inspect_preview',toolCallId:'review',isError:false});await progress.complete();await eventQueues.get(turn.id);
  if((await store.getTurn(turn.id))?.status!=='running')return;turn.outcome='review';const finished=await store.finishTurn(turn,'succeeded');if(finished?.status==='succeeded')await store.message(turn.user,turn.artefact,{id:turn.id+':assistant',role:'assistant',text,outcome:'review',review,turnId:turn.id,revision:turn.base,durationMs:Date.now()-turn.started});
 }catch(e){await progress.flush().catch(()=>{});if((await store.getTurn(turn.id))?.status==='running'){await store.finishTurn(turn,'failed',e.message);await store.message(turn.user,turn.artefact,{id:turn.id+':assistant',role:'assistant',text:'The review could not finish: '+e.message+'. Your Spark was not changed.',outcome:'review',turnId:turn.id,revision:turn.base})}}
 finally{controller.abort();progress.dispose();if(association)await frames.revoke(session,association.binding).catch(()=>{});controllers.delete(turn.id);turnBus.emit(turn.id);eventQueues.delete(turn.id)}
}

async function processActivation(turn,revision){
 const controller=new AbortController();controllers.set(turn.id,controller);
 try{
  const checkedCompiler=async(source,options)=>{const a=await store.artefact(turn.artefact),policy=a?.sourceArtefact==='knowledge'?connectedSourcePolicy(projectSource(source,options?.modules)):{ok:true};return policy.ok?compileCandidate(source,options):policy};
  const nativeKind=(await store.artefact(turn.artefact))?.kind;const native=['presentation','workbook'].includes(nativeKind);
  const activated=native?await (nativeKind==='workbook'?workbooks:presentations).restore(turn,revision,{signal:controller.signal}):await activateHistoricalRevision(store,turn,revision,checkedCompiler,{signal:controller.signal,onActivity:text=>event(turn,{type:'activity',text})});
  await eventQueues.get(turn.id);turn.revision=activated.id;await store.finishTurn(turn,'succeeded');
  await store.message(turn.user,turn.artefact,{id:turn.id+':assistant',role:'assistant',text:native?'The earlier document is active. Later versions remain in history.':`Historical revision ${revision.slice(0,9)} activated as a new validated draft. Saved scenarios and settings are unchanged.`,revision:activated.id});
 }catch(e){try{if((await store.getTurn(turn.id))?.status==='running'){await store.finishTurn(turn,'failed',e.message);await store.message(turn.user,turn.artefact,{id:turn.id+':assistant',role:'assistant',text:'Activation did not replace your preview: '+e.message,revision:turn.base})}}catch{console.error('Unable to persist activation outcome; reconcile from durable state after recovery')}}
 finally{turnBus.emit(turn.id);eventQueues.delete(turn.id);controllers.delete(turn.id)}
}
const server=http.createServer((req,res)=>fileImports.withScope(()=>identityRequests.run({epoch:identityEpoch},async()=>{
 try{
  if(req.headers.host!==deploy.studioHost&&!req.url.startsWith('/internal/pi-'))throw new Fault(403,'Invalid workspace host');
  const url=new URL(req.url,origin),path=url.pathname;await syncAuthentication();identityRequests.getStore().epoch=identityEpoch;
  const routedSource=[...connectorProviders].find(([,p])=>p.callbackPath===path&&p.statePrefix&&url.searchParams.get('state')?.startsWith(p.statePrefix));const connectorCallback=/^\/oauth\/connectors\/([-a-z0-9]+)\/callback$/.exec(path)??(routedSource?[path,routedSource[0]]:null);
  if(connectorCallback&&req.method==='GET'){const session=await auth(req);try{await oauthBroker.callback(session.user,session.id,connectorCallback[1],Object.fromEntries(url.searchParams));await administration.recordAudit(session.user,connectorCallback[1],'source-connected');res.writeHead(303,{Location:'/?connections=1','Cache-Control':'no-store','Referrer-Policy':'no-referrer'});return res.end()}catch(e){res.writeHead(303,{Location:'/?connections=1&connectionError='+encodeURIComponent(e.status?e.message:'Source sign-in failed; try again'),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});return res.end()}}
  if(path==='/api/auth'&&req.method==='GET')return json(res,200,{mode:identity?'oidc':'fixture',loginUrl:identity?'/auth/login':null,providerLabel:identityConfig?.adapter==='oidc'?identityConfig.label:'Google',legacySourceLogin:!!brainIdentity});
  if(path==='/auth/provider-test'&&req.method==='GET'){try{const session=await auth(req);return await authentication.startTest(session.user,session,res,url.searchParams.get('returnTo')??undefined)}catch(e){if(e.status!==401)throw e;res.writeHead(303,{Location:'/auth/login?returnTo='+encodeURIComponent('/auth/provider-test'),'Cache-Control':'no-store'});return res.end()}}
  if(path==='/oauth/provider-test/callback'&&req.method==='GET'){const session=await auth(req);try{return await authentication.finishTest(session.user,session,req,res,url)}catch(e){res.writeHead(303,{Location:'/?authentication=1&authenticationError='+encodeURIComponent(e instanceof Fault?e.message:'Provider verification failed; try again'),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});return res.end()}}
  if(identity&&path==='/auth/login'&&req.method==='GET')return await identity.start(res,url.searchParams.get('returnTo')??undefined);
  if(identity&&path===(identityConfig.callbackPath??'/oauth/callback')&&req.method==='GET'&&(url.searchParams.has('code')||url.searchParams.has('error'))){try{return await identity.callback(req,res,url)}catch(e){const explanation=e instanceof Fault?e.message:'Sign-in is temporarily unavailable. Please try again.';const safe=explanation.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));res.writeHead(e.status??503,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'"});return res.end('<!doctype html><title>Sign-in needs attention</title><main><h1>Sign-in could not be completed</h1><p>'+safe+'</p><a href="/auth/login">Start sign-in again</a></main>')}}
  if(path==='/api/logout'&&req.method==='POST'){mutation(req);const session=await auth(req);await sessions.delete(session.id);if(identity)await identity.disconnect(session.user);res.setHeader('Set-Cookie','builder_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');return json(res,200,{ok:true})}
  if(path==='/health'){await store.health?.();return json(res,200,{ok:true,executor:process.env.BUILD_EXECUTOR??containerEngine().engine,phase:'foundation',storage:store.kind,fileScanner:fileScanner?await fileScanner.status():{enabled:false},cacheAvailable:storage.cache?await storage.cache.ping():null,piIsolation:containerEngine().engine+', internal per-session network and mediated model/tool relay'});}
  if(path==='/internal/pi-tool'||path==='/internal/pi-model'){
   if(req.method!=='POST')throw new Fault(405,'POST required');
   const token=(req.headers.authorization??'').replace(/^Bearer /,'');const context=toolContexts.get(token);if(!context)throw new Fault(403,'Inactive tool authority');
   const input=await readBody(req,path==='/internal/pi-model'?modelRequestByteLimit(context.model??await selectedModel()):200000);if(path==='/internal/pi-model'){await proxyModel(input,res,context,req.headers);return;}return json(res,200,await context.invoke(input.operation,input.payload??{}));
  }
  if(path==='/api/login'&&req.method==='POST'){
   mutation(req);if(identity)throw new Fault(403,'Development identities are disabled in sign-in mode');const {user}=await readBody(req);if(!Object.hasOwn(users,user))throw new Fault(400,'Unknown development user');
   const old=/(?:^|;\s*)builder_session=([a-f0-9]+)/.exec(req.headers.cookie??'')?.[1];if(old){await sessions.delete(old);}
   const session=await sessions.create(user);res.setHeader('Set-Cookie',`builder_session=${session.id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800`);return json(res,200,{user:await store.principal(user)});
  }
  if(path.startsWith('/api/')){
   const session=await auth(req),user=session.user;await store.principal(user);if(req.method!=='GET')mutation(req);
   if(path==='/api/preparation-review'&&req.method==='POST'){const {artefact,action,id}=await readBody(req,2000);return json(res,200,action==='explain'?await preparationReview.explain(user,artefact,id):await preparationReview.inspect(user,artefact))}
   if(path==='/api/python-analysis'&&req.method==='POST'){const {artefact,...input}=await readBody(req,160000);return json(res,200,await pythonAnalysis.invoke(user,artefact,input))}
   if(path==='/api/artefact-files/import'&&req.method==='POST'){await editor(session);const {artefact,...input}=await readBody(req,8000);return json(res,200,await fileImports.import(user,artefact,input))}
   if(path==='/api/artefact-files'&&req.method==='GET')return json(res,200,await artefactFiles.list(user,url.searchParams.get('artefact'),{includeDrafts:true}));
   if(path==='/api/artefact-files'&&req.method==='POST'){
    await editor(session);
    const input=await readBody(req,Math.ceil(UPLOAD_MAX/3)*4+4096);
    return json(res,200,await artefactFiles.upload(user,input?.artefact,input));
   }
   if(path==='/api/artefact-files/remove'&&req.method==='POST'){
    const input=await readBody(req);
    return json(res,200,await artefactFiles.removeFile(user,input?.artefact,input));
   }
   if(path==='/api/file-chart-page'&&req.method==='POST'){
    const input=await readBody(req);
    return json(res,200,await artefactFiles.pdfImage(user,input.artefact,{fileId:input.fileId,page:input.page}));
   }
   if(path==='/api/file-chart-draft'&&req.method==='GET')
    return json(res,200,{draft:await artefactFiles.chartDraft(user,url.searchParams.get('artefact'),url.searchParams.get('file'))});
   if(path==='/api/file-pdf-candidates'&&req.method==='POST'){
    const input=await readBody(req);
    return json(res,200,await artefactFiles.findPdfCandidates(user,input.artefact,input));
   }
   if(path==='/api/file-pdf-regions'&&req.method==='POST'){
    const {artefact,fileId,page,imagesOnly=false}=await readBody(req);
    if(typeof imagesOnly!=='boolean')throw new Fault(400,'Choose a valid PDF detection pass');
    const layout=await artefactFiles.selectPdfTable(user,artefact,{fileId,page,geometry:true,wholeRegions:true,limit:1});
    const tables=layout.periodHeaderRows.filter(item=>item.region).map(({region,row,followingRows})=>{
     const capture=preferredPdfTableRegion(region,layout.regions);
     return {page,...pdfTableContext(capture,layout.contextRows),kind:'table',signal:capture===region?'period-header':'column-grid',row,
      labels:followingRows.map(entry=>entry.label).filter(Boolean)};
    });
    const candidates=[...(imagesOnly?[]:tables),...layout.regions.flatMap(({region,signal,imageOnly,labels,text})=>{
     if(!!imageOnly!==imagesOnly)return [];
     const table=['table-rules','aligned-columns','column-grid'].includes(signal);
     const [x,y,w,h]=region;
     const duplicate=table&&tables.some(({captureRegion:[left,top,width,height]})=>
      Math.max(0,Math.min(x+w,left+width)-Math.max(x,left))*
      Math.max(0,Math.min(y+h,top+height)-Math.max(y,top))>=w*h*0.85);
     return duplicate?[]:[{page,...(table?pdfTableContext(region,layout.contextRows):{region}),signal,labels,text,kind:signal==='text-block'?'text-block':table?'table':'figure'}];
    })];
    return json(res,200,{candidates});
   }
   if(path==='/api/file-pdf-capture'&&req.method==='POST'){
    const {artefact,fileId,page,region}=await readBody(req);
    if(!region)throw new Fault(400,'Choose a candidate region');
    return json(res,200,await artefactFiles.selectPdfTable(user,artefact,{fileId,page,region}));
   }
   if(path==='/api/file-chart-layout'&&req.method==='POST'){
    const input=await readBody(req);
    return json(res,200,await artefactFiles.pdfLayout(user,input?.artefact,input));
   }
   if(path==='/api/file-chart-text-region'&&req.method==='POST'){
    const input=await readBody(req);
    return json(res,200,await artefactFiles.pdfTextRegion(user,input?.artefact,input));
   }
   if(path==='/api/file-chart-text'&&req.method==='POST'){
    const input=await readBody(req);
    return json(res,200,await artefactFiles.pdfTable(user,input.artefact,input));
   }
   if(path==='/api/file-chart-labels'&&req.method==='POST'){
    const input=await readBody(req);
    const cancel=new AbortController();
    const onClose=()=>cancel.abort();
    res.once('close',onClose);
    try{return json(res,200,await artefactFiles.chartLabelSuggestions(user,input?.artefact,input,decideChartLabels,cancel.signal))}
    finally{res.off('close',onClose)}
   }
   if(path==='/api/file-chart-vision'&&req.method==='POST'){
    const input=await readBody(req);
    if(!Array.isArray(input.region))throw new Fault(400,'Select a chart crop first');
    const cached=await artefactFiles.visionCache(user,input.artefact,input);
    if(cached)return json(res,200,cached);
    if(chartReaders.has(user)||chartReaders.size>=2)throw new Fault(429,'A chart vision request is already running');
    chartReaders.add(user);
    try{
     const {png}=await artefactFiles.pdfImage(user,input.artefact,input);
     const result=await analyseWithModel({instructions:'Read only this chart image. Identify the legend series, category or period labels and plotted values. Values read visually are estimates. Use null when a point is unreadable or obscured. Do not guess or treat axis ticks as data. Return at most 150 points and preserve the displayed units. Return JSON.',input:null,image:png,signal:AbortSignal.timeout(45000),
      outputSchema:{type:'object',properties:{rows:{type:'array',items:{type:'object',properties:{series:{type:'string'},category:{type:'string'},value:{type:['number','null']}},required:['series','category','value'],additionalProperties:false}}},required:['rows'],additionalProperties:false}});
     await scopeForCheck(user,input.artefact);
     await store.authorize(user,input.artefact,'edit');
     return json(res,200,await artefactFiles.visionCache(user,input.artefact,input,{rows:chartRows(result.output?.rows),model:result.model}));
    }finally{chartReaders.delete(user)}
   }
   if(path==='/api/file-chart-save'&&req.method==='POST'){
    const input=await readBody(req);
    return json(res,200,await (Array.isArray(input.datasets)?artefactFiles.saveCharts(user,input.artefact,input):artefactFiles.saveChart(user,input.artefact,input)));
   }
   if(path==='/api/artefact-file-read'&&req.method==='POST'){
    const {artefact,...input}=await readBody(req);
    return json(res,200,await artefactFiles.raw(user,artefact,input,{maxRows:100}));
   }
   if(path==='/api/file-datasets/suggest'&&req.method==='POST'){
    const input=await readBody(req);return json(res,200,await artefactFiles.suggestRecipe(user,input.artefact,input));
   }
   if(path==='/api/file-extraction-plan'&&req.method==='POST'){
    const {artefact,...input}=await readBody(req);return json(res,200,await artefactFiles.extractionPlan(user,artefact,input));
   }
   if(path==='/api/file-datasets/save-comparison'&&req.method==='POST'){
    const input=await readBody(req);
    const inventory=await artefactFiles.list(user,input.artefact);
    const result=await reportComparison({...inventory,query:query=>artefactFiles.query(user,input.artefact,query)},input.plan);
    if(!result.ok)throw new Fault(422,result.diagnostics.join(' '));
    return json(res,200,await artefactFiles.saveComparison(user,input.artefact,{name:input.name,plan:result.plan}));
   }
   if(path==='/api/file-datasets/compose'&&req.method==='POST'){
    const input=await readBody(req);return json(res,200,await artefactFiles.compose(user,input.artefact,input));
   }
   if(path==='/api/file-datasets/review-combined'&&req.method==='POST'){
    const input=await readBody(req);return json(res,200,await artefactFiles.reviewCombined(user,input.artefact,input));
   }
   if(path==='/api/file-datasets/remove'&&req.method==='POST'){
    const input=await readBody(req);
    return json(res,200,await artefactFiles.remove(user,input?.artefact,input));
   }
   if(path==='/api/file-datasets/flag'&&req.method==='POST'){
    const input=await readBody(req);
    return json(res,200,await artefactFiles.flagDataset(user,input?.artefact,input));
   }
   if(path==='/api/file-datasets'&&req.method==='POST'){
    const input=await readBody(req);
    return json(res,200,await artefactFiles.configure(user,input?.artefact,input));
   }
   if(path==='/api/admin/authentication'&&req.method==='GET')return json(res,200,await authentication.view(user,session));
   if(path==='/api/admin/authentication'&&req.method==='POST'){const result=await authentication.mutate(user,session,await readBody(req));await syncAuthentication();return json(res,200,result)}
   if(path==='/api/admin/connector-inventory'&&req.method==='POST'){const input=await readBody(req);if(!input||Object.keys(input).some(k=>k!=='connectorId'))throw new Fault(400,'Connector required');return json(res,200,await connectorRegistry.reviewInventory(user,input.connectorId))}
   if(path==='/api/admin/connector-key'&&req.method==='POST'){await administration.require(user);if(identity&&!adminConfig.vaultKey)throw new Fault(503,'Configure the durable connector vault key before saving credentials');const input=await readBody(req);if(!input||input.connectorId!=='exa'||Object.keys(input).some(k=>!['connectorId','apiKey','expectedVersion'].includes(k)))throw new Fault(400,'Invalid service-key settings');const result=await exaService.configure(input,c=>administration.require(user,c));await administration.recordAudit(user,'exa','service-credentials');return json(res,200,result)}
   if(path==='/api/admin/oauth'&&req.method==='POST'){await administration.require(user);if(identity&&!adminConfig.vaultKey)throw new Fault(503,'The operator must configure the durable connector vault key before saving credentials');const input=await readBody(req);if(!input||Object.keys(input).some(k=>!['connectorId','clientId','clientSecret','expectedVersion'].includes(k)))throw new Fault(400,'Invalid OAuth application settings');const result=await oauthBroker.configure(input.connectorId,input,c=>administration.require(user,c));await administration.recordAudit(user,input.connectorId,'oauth-application');return json(res,200,result)}
   if(path==='/api/connectors'&&req.method==='GET')return json(res,200,{connectors:await connectorRegistry.list(user)});
   if(path==='/api/connectors'&&req.method==='POST'){const b=await readBody(req);if(!b||Object.keys(b).some(k=>!['action','connectorId','tenantId'].includes(k)))throw new Fault(400,'Invalid connector request');const id=b.connectorId;if(connectorRegistry.services.has(id))throw new Fault(400,'This connector uses an administrator-managed service key; no personal connection is required');if(b.action==='disconnect'){const r=await oauthBroker.disconnect(user,id);await administration.recordAudit(user,id,'source-disconnected');return json(res,200,r)}await connectorRegistry.access(user,id);if(b.action==='start')return json(res,200,await oauthBroker.start(user,session.id,id));if(b.action==='tenants')return json(res,200,{tenants:await oauthBroker.tenants(user,id),allowedTenantIds:(await connectorRegistry.access(user,id)).tenantIds});if(b.action==='select'){const r=await oauthBroker.selectTenant(user,id,b.tenantId);await administration.recordAudit(user,id,'source-organisation');return json(res,200,r)}throw new Fault(400,'Unknown connector action')}
   if(path==='/api/admin/audit'&&req.method==='GET')return json(res,200,await adminAudit(store,administration,user,Object.fromEntries(url.searchParams)));
   if(['/api/admin/sparks','/api/admin/artefacts'].includes(path)&&req.method==='GET')return json(res,200,await adminInspection(store,administration,user,Object.fromEntries(url.searchParams)));
   if(path==='/api/database'&&req.method==='GET'){const input=Object.fromEntries(url.searchParams),inspect=async()=>{await scopeForCheck(user,input.artefact);const result=await databaseInspection(store,user,input,artefactFiles);if(await administration.isAdmin(user))await administration.recordAudit(user,input.artefact,'inspect-database');return json(res,200,result)};return input.published==='1'?await publications.run(user,input.artefact,null,inspect):await inspect();}
   if(path==='/api/file-security'&&req.method==='GET')return json(res,200,await fileSecurity.view(user));
   if(path==='/api/admin/file-security'&&req.method==='GET')return json(res,200,await fileSecurity.view(user,{admin:true}));
   if(path==='/api/admin/file-security'&&req.method==='POST')return json(res,200,await fileSecurity.update(user,await readBody(req)));
   if(path==='/api/admin'&&req.method==='GET')return json(res,200,await administration.view(user));
   if(path==='/api/admin'&&req.method==='POST'){const input=await readBody(req),result=await administration.update(user,input);if(input.action==='user'&&input.disabled){for(const [id,controller]of controllers){const t=await store.getTurn(id);if(t?.user===input.userId)controller.abort()}for(const j of await store.analysisJobs(input.userId))analytics.running.get(j.id)?.abort();for(const [key,controller]of viewerChat.running)if(key.startsWith(input.userId+':'))controller.abort()}return json(res,200,result)}
   if(path==='/api/authoring-model'&&req.method==='GET'){const a=url.searchParams.get('artefact'),preference=await authoringModels.preference(store,user,a),catalog=url.searchParams.get('catalog')==='1'?await authoringModels.catalog():{},defaultModel=await authoringModels.defaultInfo();try{const model=await authoringModels.resolve(preference.modelId),effective=await authoringModels.configured(preference.modelId,preference.settings);return json(res,200,{preference,...catalog,defaultModel,buildSettings:{limits:AUTHORING_LIMITS,reasoningOptions:reasoningOptions(model),reasoningRequired:!!model.reasoningConfig?.mandatory,timeoutSeconds:authoringTurnBudget(effective)/1000,maxOutputTokens:modelOutputLimit(effective),reasoningEffort:authoringReasoningPolicy(effective).effort??null}})}catch(e){if(![400,409].includes(e.status))throw e;return json(res,200,{preference,...catalog,defaultModel,buildSettings:null,warning:e.message})}}
   if(path==='/api/authoring-model'&&req.method==='POST'){const {artefact,...input}=await readBody(req);return json(res,200,await authoringModels.save(store,user,artefact,input))}
   if(path==='/api/workbook-asset'&&req.method==='GET'){
    const result=await workbooks.asset(user,url.searchParams.get('artefact'),url.searchParams.get('revision'),url.searchParams.get('file'),url.searchParams.get('asset'));
    if(result.snapshot)return json(res,200,result);res.writeHead(200,{'Content-Type':result.type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(result.name)}`});return res.end(result.bytes);
   }
   if(path==='/api/workbook-save'&&req.method==='POST'){await editor(session);return json(res,200,await workbooks.save(user,await readBody(req,9*1024*1024)))}
   if(path==='/api/workbook-import'&&req.method==='POST'){
    await editor(session);const body=await readBody(req,12*1024*1024);await workbooks.check(user,body.artefact,true);
    if(typeof body.bytes!=='string'||body.bytes.length>12*1024*1024)throw new Fault(413,'Choose an XLSX up to 8 MB');const bytes=Buffer.from(body.bytes,'base64');
    const {turn,duplicate}=await store.turn(user,body.artefact,'Import workbook',body.requestId,{kind:'import',expectedBase:body.expectedHead,inputHash:createHash('sha256').update(bytes).digest('hex')});if(duplicate)return json(res,200,{revision:turn.revision,status:turn.status});
    try{const {candidate}=await workbooks.build(user,body.artefact,turn.base,{operation:'import',name:body.name,bytes});const revision=await store.commit(body.artefact,turn.base,candidate.source,candidate.build,turn.id);return json(res,200,{revision:revision.id})}catch(e){await store.finishTurn(turn,'failed',e.message);throw e}
   }
   if(path==='/api/presentation-asset'&&req.method==='GET'){
    const result=await presentations.asset(user,url.searchParams.get('artefact'),url.searchParams.get('revision'),url.searchParams.get('file'),url.searchParams.get('asset'));
    res.writeHead(200,{'Content-Type':result.type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",...(url.searchParams.get('asset')==='download'?{'Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(result.name)}`}:{})});return res.end(result.bytes);
   }

   if(path==='/api/document-coherence'&&req.method==='GET')return json(res,200,await documentCoherence.read(user,url.searchParams.get('artefact'),url.searchParams.get('planId')));
   if(path==='/api/document-coherence'&&req.method==='POST'){await editor(session);const b=await readBody(req,10000);if(b.action==='review')return json(res,202,await documentCoherence.start(user,b.artefact,{planId:b.planId}));if(b.action==='dismiss')return json(res,200,await documentCoherence.dismiss(user,b.artefact,b.planId,b.findingId));if(b.action==='cancel')return json(res,200,await documentCoherence.cancel(user,b.artefact,b.planId));throw new Fault(400,'Unknown coherence action')}
   if(path==='/api/content-blueprints'&&req.method==='GET')return json(res,200,url.searchParams.get('id')?readBlueprint(url.searchParams.get('id'),{sectionId:url.searchParams.get('sectionId')??undefined}):{blueprints:listBlueprints()});
   if(path==='/api/document-plan'&&req.method==='GET'){
    const id=url.searchParams.get('artefact'),requested=url.searchParams.get('revision');await presentations.check(user,id);
    if(requested){const revision=await historicalSource(store,user,id,requested);return json(res,200,{plan:await documentPlans.read(user,id,{project:revision.project}),revision:requested,project:publicProject(revision.project),prepared:false,blueprints:listBlueprints()})}
    const head=await store.head(id),turns=await store.turns(user,id),pending=turns.findLast(t=>['running','paused'].includes(t.status)&&t.base===head&&t.checkpoint?.project?.contentPlans?.length);
    const project=pending?.checkpoint?.project??await presentations.current(user,id,head);return json(res,200,{plan:await documentPlans.read(user,id,{project}),project:publicProject(project),revision:head,turnId:pending?.id??null,prepared:!!pending,paused:pending?.status==='paused',blueprints:listBlueprints()});
   }
   if(path==='/api/document-plan'&&req.method==='POST'){
    await editor(session);const body=await readBody(req,120000);await presentations.authorCheck(user,body.artefact);
    const context=[...toolContexts.values()].find(c=>c.turn.user===user&&c.turn.artefact===body.artefact&&c.turn.status==='running');
    if(context){if(body.turnId&&body.turnId!==context.turn.id)throw new Fault(409,'The active build changed; reload the outline');const result=await context.invoke('document-plan-edit',{expectedVersion:body.expectedVersion,planId:body.planId,blueprintId:body.blueprintId,actions:body.actions,requestId:body.requestId,__manual:true});return json(res,200,{...result,prepared:true,turnId:context.turn.id})}
    return json(res,200,await documentPlans.manual(user,body));
   }
   if(path==='/api/presentation-editor'&&req.method==='GET'){await editor(session);return json(res,200,await editorState(presentations,user,url.searchParams.get('artefact'),url.searchParams.get('revision'),url.searchParams.get('file')))}
   if(path==='/api/presentation-edit'&&req.method==='POST'){await editor(session);return json(res,200,await manualEdit(presentations,user,await readBody(req,120000)))}
   if(path==='/api/presentation-import'&&req.method==='POST'){
    await editor(session);const body=await readBody(req,23*1024*1024);if(!body||Object.keys(body).some(k=>!['artefact','name','bytes','requestId','expectedHead'].includes(k))||typeof body.name!=='string'||body.name.length>100||typeof body.bytes!=='string'||body.bytes.length>22*1024*1024||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(body.bytes))throw new Fault(400,'Invalid PowerPoint upload');
    await presentations.authorCheck(user,body.artefact);const bytes=Buffer.from(body.bytes,'base64');if(bytes.length>16*1024*1024)throw new Fault(413,'PowerPoint uploads support up to 16 MB');
    const {turn,duplicate}=await store.turn(user,body.artefact,'Import presentation '+body.name,body.requestId,{expectedBase:body.expectedHead,kind:'import',inputHash:createHash('sha256').update(bytes).digest('hex')});
    if(!duplicate){const task=processPresentationImport(turn,{name:body.name,bytes});processing.add(task);task.finally(()=>processing.delete(task))}return json(res,202,{id:turn.id,status:turn.status});
   }
   if(path==='/api/skills'&&req.method==='GET'){const name=url.searchParams.get('name');return json(res,200,name?skills.read({name,...(url.searchParams.has('resource')?{resource:url.searchParams.get('resource')}:{})}):{skills:skills.catalog()})}
   if(path==='/api/state'&&req.method==='GET'){const legacyRecovery=identity?await store.recordRead('operation',user,'legacy-starter:knowledge'):null,recovered=legacyRecovery?await store.artefact(legacyRecovery.id):null,legacyStarter=recovered?.owner===user&&!recovered.deletedAt?legacyRecovery:null;const heads=await store.heads(),visible=[],deleted=[];for(const a of (await store.artefactList()).filter(a=>!a.hidden)){try{if(a.id==='knowledge'&&legacyRecovery)continue;if(a.deletedAt&&a.owner===user){await store.authorize(user,a.sourceArtefact);deleted.push({...a,canManage:true});continue}await store.authorize(user,a.id);visible.push({...a,canManage:a.owner===user,head:heads[a.id]??null})}catch(e){if(e.status!==403)throw e}}return json(res,200,{legacyStarter:legacyStarter?.id??null,isAdmin:await administration.isAdmin(user),mcpConnectors:await connectorRegistry.list(user),user:await store.principal(user),artefacts:visible,deletedArtefacts:deleted,executor:process.env.BUILD_EXECUTOR??containerEngine().engine,piModel:process.env.PI_MODEL??'Configured Pi default',storage:store.kind,identityMode:identity?'oidc':'fixture',authoringLimits:{maxPromptCharacters:MAX_PROMPT_CHARACTERS},experimentSources:await availableSources(store,user,{connected:!!discovery}),webSearch:{searchTypes:EXA_SEARCH_TYPES,...await exa.status(user)},phase:1})}
   if(path==='/api/publication'&&req.method==='GET')return json(res,200,await publications.status(user,url.searchParams.get('artefact')));
   if(path==='/api/publication'&&req.method==='POST'){const {artefact,...input}=await readBody(req);return json(res,200,await publications.update(user,artefact,input))}
   if(path==='/api/publication/access'&&req.method==='POST'){const {artefact,...input}=await readBody(req);return json(res,200,await publications.share(user,artefact,input))}
   if(path==='/api/published'&&req.method==='GET'){const a=url.searchParams.get('artefact');return await publications.run(user,a,null,async()=>{const descriptor=await store.artefact(a),p=await publications.pointer(a);await scopeForCheck(user,a);return json(res,200,{title:descriptor.title,head:await store.head(a),releaseId:p.releaseId,version:p.version,user:await store.principal(user),recordClock:(await store.recordRead('record-clock','',a))?.version??0,recordTypes:Object.keys(await store.recordDefinitions(a,await store.head(a))),...(url.searchParams.get('meta')==='1'?{}:{chat:await viewerChat.messages(user,a),request:await (async()=>{const jobs=(await store.viewerRequests(user)).filter(j=>j.artefact===a).sort((x,y)=>y.createdMs-x.createdMs);return jobs[0]?viewerChat.public(jobs[0]):null})()})})})}
   if(path==='/api/published/chat'){const body=req.method==='GET'?Object.fromEntries(url.searchParams):await readBody(req),a=body.artefact;return await publications.run(user,a,null,async()=>json(res,200,req.method==='GET'?await viewerChat.get(user,a,body.id):body.action==='stop'?await viewerChat.stop(user,a,body.id):await viewerChat.start(user,a,{text:body.text,requestId:body.requestId})))}
   if(path==='/api/source-data-settings'&&req.method==='POST'){const {artefact,...input}=await readBody(req);return json(res,200,await retainedData.update(user,artefact,input));}
   if(path==='/api/mcp-data-mode'&&req.method==='POST'){const body=await readBody(req);if(!body||Object.keys(body).some(k=>!['artefact','mode','sharing','expectedVersion','refresh'].includes(k)))throw new Fault(400,'Invalid connector data settings');const {artefact,...settings}=body;return json(res,200,await retainedData.updateLegacy(user,artefact,'connectors',settings));}
   if(path==='/api/data-mode'&&req.method==='POST'){
    const body=await readBody(req);if(!body||Object.keys(body).some(k=>!['artefact','mode','expectedVersion'].includes(k))||!['live','snapshot'].includes(body.mode))throw new Fault(400,'Choose Live or Snapshot');
    return json(res,200,await retainedData.updateLegacy(user,body.artefact,'primary',body));
   }
   if(path==='/api/experiments'&&req.method==='POST'){
    await editor(session);const body=await readBody(req);
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['title','sourceArtefact','requestId','exa','mcpSources','mcpTenants','kind'].includes(k)))throw new Fault(400,'Invalid Spark');
    if(body.sourceArtefact==='knowledge'){if(!discovery)throw new Fault(403,'Connected data requires sign-in');body.documents=[]}
    await connectorRegistry.validateBindings(user,body.mcpSources,body.mcpTenants);await validateExaSelection(connectorRegistry,user,body.exa);return json(res,201,await store.createExperiment(user,body));
   }
   if(path==='/api/experiments/manage'&&req.method==='POST'){const body=await readBody(req);if(!body||typeof body.artefact!=='string')throw new Fault(400,'Spark required');const {artefact,...input}=body;if(input.sourceSettings?.exa)await validateExaSelection(connectorRegistry,user,input.sourceSettings.exa);if(input.sourceSettings?.mcpSources)await connectorRegistry.validateBindings(user,input.sourceSettings.mcpSources,input.sourceSettings.mcpTenants,(await store.artefact(artefact))?.mcpTenants??{});return json(res,200,await manageExperiment(store,user,artefact,input,{connected:!!discovery}))}
   if(path==='/api/analytics'&&req.method==='POST'){const body=await readBody(req);if(!body||typeof body.artefact!=='string')throw new Fault(400,'Spark required');const {artefact,...input}=body;return json(res,200,await analytics.invoke(user,artefact,input))}
   const artefact=url.searchParams.get('artefact');
   if(path==='/api/collaboration'&&req.method==='GET')return json(res,200,await collaborationSettings(store,user,artefact,collaborationOptions));
   if(path==='/api/collaboration/preview'&&req.method==='GET')return json(res,200,await personalRecordPreview(store,user,artefact,url.searchParams.get('type')));
   if(path==='/api/collaboration'&&req.method==='POST'){const body=await readBody(req);if(!body||typeof body.artefact!=='string')throw new Fault(400,'Spark required');const {artefact:id,...input}=body;await configureCollaboration(store,user,id,input,collaborationOptions);return json(res,200,await collaborationSettings(store,user,id,collaborationOptions))}
   if(path==='/api/collaboration/copy'&&req.method==='POST'){const body=await readBody(req);if(!body||typeof body.artefact!=='string')throw new Fault(400,'Spark required');const {artefact:id,...input}=body;return json(res,200,await copyPersonalRecord(store,user,id,input))}
   if(path==='/api/turn-events'&&req.method==='GET'){
    const count=streamCounts.get(user)??0;if(count>=8)throw new Fault(429,'Too many live progress connections');streamCounts.set(user,count+1);let stop;
    try{stop=await openTurnStream({res,store,sessions,session:session.id,user,artefact,id:url.searchParams.get('turn'),bus:turnBus,onClose:()=>{streamCounts.set(user,Math.max(0,(streamCounts.get(user)??1)-1));streamStops.delete(stop)}});if(!res.writableEnded)streamStops.add(stop)}catch(e){streamCounts.set(user,Math.max(0,(streamCounts.get(user)??1)-1));throw e}return;
   }

   if(['/api/history','/api/source','/api/source-export'].includes(path)&&req.method==='GET'){
    await scopeForCheck(user,artefact);
    if(path==='/api/history')return json(res,200,await sourceHistory(store,user,artefact,{before:url.searchParams.get('before')??undefined,limit:url.searchParams.has('limit')?Number(url.searchParams.get('limit')):20}));
    const id=url.searchParams.get('revision')??undefined;
    if(path==='/api/source'){const r=await historicalSource(store,user,artefact,id);if(r.kind==='presentation')await documentPlans.assertProject(user,artefact,r.project);if(['presentation','workbook'].includes(r.kind))for(const file of r.project.files)await (r.kind==='workbook'?workbooks:presentations).assertFile(user,artefact,file);return json(res,200,{id:r.id,base:r.base,created:r.created,source:r.source,kind:r.kind??'web',project:r.project?.format==='spark-web-project-v1'?r.project:publicProject(r.project)});}
    const exported=await sourceExport(store,user,artefact,id);
    res.setHeader('Content-Disposition',`attachment; filename="${artefact}-${exported.revision.id}.source.json"`);
    return json(res,200,exported);
   }
   if(path==='/api/history/rename'&&req.method==='POST'){
    const body=await readBody(req);await scopeForCheck(user,body.artefact);return json(res,200,await renameHistoricalRevision(store,user,body.artefact,body));
   }
   if(path==='/api/history/activate'&&req.method==='POST'){
    const body=await readBody(req);await scopeForCheck(user,body.artefact);const {turn,duplicate}=await prepareActivation(store,user,body.artefact,body);
    if(!duplicate){const task=processActivation(turn,body.revision);processing.add(task);task.finally(()=>processing.delete(task));}
    return json(res,202,{id:turn.id,status:turn.status});
   }
   if(path==='/api/workspace'&&req.method==='GET'){
    await scopeForCheck(user,artefact);const head=await store.head(artefact);let sourceAllowed=true,editAllowed=true;try{await store.authorize(user,artefact,'edit')}catch(e){if(e.status===403)editAllowed=false;else throw e}try{await store.authorize(user,artefact,'source')}catch(e){if(e.status===403)sourceAllowed=false;else throw e}const shared=await sharedExperiment(store,user,artefact),sharedIds=new Set(shared?.messages.map(m=>m.id)??[]),chat=(await store.messages(user,artefact)).filter(m=>!sharedIds.has(m.id));await store.authorize(user,artefact,'view');const artefactInfo=await store.artefact(artefact);if(identity&&artefact==='knowledge'&&!artefactInfo.owner)editAllowed=false;const currentRevision=sourceAllowed?await store.revision(head):null,collaboration=await store.collaboration(artefact),recordClock=(await store.recordRead('record-clock','',artefact))?.version??0,recordTypes=[];
    if(head)for(const type of Object.keys(await store.recordDefinitions(artefact,head)))recordTypes.push(await managedRecordInfo(store,user,artefact,head,{type}));
    await store.authorize(user,artefact);return json(res,200,{head,kind:artefactInfo.kind??'web',project:['presentation','workbook'].includes(artefactInfo.kind)?publicProject(await (artefactInfo.kind==='workbook'?workbooks:presentations).current(user,artefact,head)):null,dataSources:sourceDescription(artefactInfo),recordState:{canManage:artefactInfo.owner===user,version:collaboration.version,clock:recordClock,types:recordTypes},dataVersion:(await store.artefact(artefact)).dataVersion??0,uploadedDatasetVersion:artefact==='none'?0:await artefactFiles.version(user,artefact),dataPolicy:await retainedData.info(user,artefact,{unmanaged:!!(sourceAllowed&&currentRevision&&artefactInfo.sourceArtefact==='knowledge'&&!connectedSourcePolicy(currentRevision.source).ok)}),permissions:{source:sourceAllowed,edit:editAllowed},sharedExample:shared,chat,turns:(await store.turns(user,artefact)).map(publicTurn),source:sourceAllowed?currentRevision?.source??EMPTY_SOURCE:undefined,modules:sourceAllowed?webModules(currentRevision):undefined,saves:await store.saves(user,artefact)});
   }
   if(path==='/api/frame'&&req.method==='POST'){
    const body=await readBody(req);if(['presentation','workbook'].includes((await store.artefact(body.artefact))?.kind))throw new Fault(400,'Native documents use their document preview');const f=body.published===true?await publications.run(user,body.artefact,null,()=>frames.issue(session,body.artefact,body.previous)):await frames.issue(session,body.artefact,body.previous);return json(res,200,{binding:f.binding,origin:f.origin,revision:f.revision,expires:f.expires,url:`${f.origin}/preview/${f.binding}/index.html?parent=${encodeURIComponent(origin)}`});
   }
   if(path==='/api/bridge'&&req.method==='POST'){
    const body=await readBody(req);return json(res,200,await runtimeCall(session,body.binding,body.operation,body.payload));
   }
   if(path==='/api/query'&&req.method==='POST'){const body=await readBody(req);await scopeForCheck(user,body.artefact);return json(res,200,await gateway.query(user,body.artefact,body.query));}
   if(path==='/api/record'&&req.method==='POST'){const body=await readBody(req);await scopeForCheck(user,body.artefact);return json(res,200,await gateway.get(user,body.artefact,body.id,body.dataset));}
   if(path==='/api/turn'&&req.method==='POST'){
    await editor(session);const body=validateTurnInput(await readBody(req,TURN_BODY_BYTES));const nativeTurn=['presentation','workbook'].includes((await store.artefact(body.artefact))?.kind);const review=nativeTurn?null:reviewIntent(body.prompt,body.intent);if(review&&!await store.head(body.artefact))throw new Fault(409,'Build a Spark before reviewing it');await scopeForCheck(user,body.artefact);if(identity&&body.artefact==='knowledge'&&!(await store.artefact(body.artefact)).owner)throw new Fault(409,'Use New Spark to create a named Spark before editing this starter');
    let modelSelection;if(body.mode==='pi'||review){const preference=await authoringModels.preference(store,user,body.artefact);const scripted=(process.env.CHAT_STREAM_FIXTURE==='1'||process.env.PRESENTATION_FIXTURE==='1'||process.env.WORKBOOK_FIXTURE==='1')&&/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??'');const model=scripted?(preference.modelId?await authoringModels.resolve(preference.modelId):{provider:'fixture',id:'scripted',contextWindow:200000,maxTokens:65536,input:['text']}):await authoringModels.configured(preference.modelId,preference.settings);if(scripted)model.authoringSettings=preference.settings;if(!scripted)checkPromptContext(body.prompt,PI_SYSTEM_PROMPT,model,modelOutputLimit(model));modelSelection={version:preference.version,model};}
    await store.authorize(user,body.artefact,'edit');const {turn,duplicate}=await store.turn(user,body.artefact,body.prompt,body.requestId,{modelSelection,kind:review?'review':'authoring'});if(!duplicate){const task=review?processReview(turn,session,review):processTurn(turn,body.mode);processing.add(task);task.finally(()=>processing.delete(task));}return json(res,202,{id:turn.id,status:turn.status});
   }
   if(path==='/api/turn/resume'&&req.method==='POST'){
    await editor(session);const body=await readBody(req);if(typeof body?.id!=='string'||body.reply!==undefined&&(typeof body.reply!=='string'||!body.reply.trim()||body.reply.length>1000))throw new Fault(400,'Paused build and a bounded reply are required');const parent=await store.getTurn(body.id);if(!parent||parent.user!==user)throw new Fault(404,'Paused build unavailable');await scopeForCheck(user,parent.artefact);await store.authorize(user,parent.artefact,'edit');
    if(parent.checkpoint?.presentationDecision&&!body.reply)throw new Fault(400,'Choose how to change the layout before continuing');
    if(!parent.checkpoint||parent.kind!=='authoring')throw new Fault(409,'This request has no resumable build checkpoint');
    const preference=await authoringModels.preference(store,user,parent.artefact),scripted=(process.env.CHAT_STREAM_FIXTURE==='1'||process.env.PRESENTATION_FIXTURE==='1'||process.env.WORKBOOK_FIXTURE==='1')&&/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''),model=scripted?{provider:'fixture',id:'scripted',contextWindow:200000,maxTokens:65536,input:['text']}:await authoringModels.configured(preference.modelId,preference.settings);if(scripted)model.authoringSettings=preference.settings;if(!scripted)checkPromptContext(parent.checkpoint.originalPrompt,PI_SYSTEM_PROMPT,model,modelOutputLimit(model));
    const {turn,duplicate}=await store.turn(user,parent.artefact,body.reply?'Continue the prepared slides: '+body.reply:'Resume the paused build',body.requestId,{resumeOf:parent.id,expectedBase:parent.base,modelSelection:{version:preference.version,model}});if(!duplicate){if(body.reply){turn.checkpoint.presentationReply=body.reply;delete turn.checkpoint.presentationDecision;await store.saveBuildCheckpoint(turn,turn.checkpoint)}const task=processTurn(turn,'pi');processing.add(task);task.finally(()=>processing.delete(task))}return json(res,202,{id:turn.id,status:turn.status});
   }
   if(path==='/api/stop'&&req.method==='POST'){
    const body=await readBody(req),turn=await store.cancel(user,body.id);controllers.get(turn.id)?.abort();return json(res,200,{status:turn.status});
   }
   if(path==='/api/visual'&&req.method==='POST'){
    const body=await readBody(req);await scopeForCheck(user,body.artefact);if(!['bar','table'].includes(body.kind))throw new Fault(400,'Unsupported trusted visual');
    const result=await gateway.query(user,body.artefact,{metric:'revenue',period:'FY2025'});
    await store.message(user,body.artefact,{role:'assistant',text:'FY2025 revenue · private fixture-backed analytical view',revision:await store.head(body.artefact),visual:{kind:body.kind,rows:result.rows.map(r=>({label:r.entity,value:r.value})),provenance:result.provenance,totalRows:result.totalRows}});return json(res,200,{ok:true});
   }
   throw new Fault(404,'Unknown API');
  }
  if(req.method!=='GET')throw new Fault(405,'GET required');
  if(['/presentation-renderer-notices.txt','/chart-library-notices.txt'].includes(path))return asset(res,resolve('dist',path.slice(1)),'text/plain; charset=utf-8',{'X-Content-Type-Options':'nosniff'});
  if(/^\/presentation-fonts\/(PlusJakartaSans|JetBrainsMono)-(Regular|Bold)\.ttf$/.test(path))return asset(res,resolve('dist','.'+path),'font/ttf',{'Cache-Control':'no-store'});
  if(['/workbook-viewer.html','/workbook-viewer.js','/workbook-viewer.css'].includes(path)){
   const policy=`default-src 'none'; script-src ${origin}; style-src ${origin} 'unsafe-inline'; font-src data: blob:; img-src data: blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; frame-ancestors ${origin}; sandbox allow-scripts`;
   return asset(res,resolve('dist',path.slice(1)),path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html',{'Content-Security-Policy':policy,'Cache-Control':'no-store'});
  }
  if(path==='/presentation-viewer.html'||path==='/presentation-viewer.js'){
   const policy=`default-src 'none'; script-src ${origin}; style-src ${origin} 'unsafe-inline'; font-src blob: data:; img-src blob: data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; frame-ancestors ${origin}; sandbox allow-scripts`;
   return asset(res,resolve('dist',path.slice(1)),path.endsWith('.js')?'text/javascript':'text/html',{'Content-Security-Policy':policy,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  }
  const assets={'/':'index.html','/workspace.js':'workspace.js','/style.css':'style.css'};if(!Object.hasOwn(assets,path))throw new Fault(404,'Not found');
  const csp=`default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-src 'self' ${deploy.frameCsp}; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`;
  return await asset(res,resolve('dist',assets[path]),path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html',{'Content-Security-Policy':csp,'Cache-Control':'no-store'});
 }catch(e){if(!res.headersSent)json(res,e.status??500,{...toolErrorPayload(e),error:e.status?e.message:'Service error: '+e.message});else res.end();}
})));
async function scopeForCheck(user,id){await syncAuthentication();if(identity&&!workspaceMember(identityConfig,await store.principal(user)))throw new Fault(403,'Workspace access is no longer available');await store.authorize(user,id);if(identity&&id==='knowledge'&&!(await store.artefact(id))?.owner)throw new Fault(403,'This legacy source starter is not a shared Spark. Create a Spark to use CC Brain.');return gateway.schema(user,id);}
const frameServer=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,`http://${req.headers.host}`);
  if(req.method!=='GET')throw new Fault(405,'GET required');
  const host=req.headers.host;const hostArtefact=deploy.frameArtefact(host);if(!hostArtefact||!await store.artefact(hostArtefact))throw new Fault(403,'Invalid Spark host');
  const runtimeMatch=/^\/runtime\/([a-f0-9]{24})\/(platform.js|runtime.css)$/.exec(url.pathname);
  if(runtimeMatch&&store.kind==='postgres'){const data=await store.runtimeAsset(runtimeMatch[1],runtimeMatch[2]);res.writeHead(200,{'Content-Type':runtimeMatch[2].endsWith('.js')?'text/javascript':'text/css','Cache-Control':'public, max-age=31536000, immutable','Access-Control-Allow-Origin':'*'});return res.end(data)}
  if(runtimeMatch)return await asset(res,await runtimeAssetPath(runtimeMatch[1],runtimeMatch[2]),runtimeMatch[2].endsWith('.js')?'text/javascript':'text/css',{'Cache-Control':'public, max-age=31536000, immutable','Access-Control-Allow-Origin':'*'});
  const match=/^\/preview\/([a-f0-9]{64})\/(index.html|app.js|entry.js|app.css)$/.exec(url.pathname);if(!match)throw new Fault(404,'Not found');
  const b=await frames.forAsset(match[1],hostArtefact,id=>sessions.get(id));return await publications.binding(b,async()=>{
  await scopeForCheck(b.user,b.artefact);const revision=await store.revision(b.revision);if(!revision)throw new Fault(404,'Revision unavailable');
  const runtime=await chartRuntime(revision);
  res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  if(match[2]==='app.css'){res.writeHead(200,{'Content-Type':'text/css'});return res.end(revision.css??'')}
  if(match[2]==='app.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(revision.code.replaceAll('/runtime/platform.js',`/runtime/${runtime.id}/platform.js`));}
  if(match[2]==='entry.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(`import {mount} from '/runtime/${runtime.id}/platform.js';import App from './app.js';mount(App);`);}
  res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'none'; img-src 'none'; font-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'; frame-ancestors ${origin}`);
  res.writeHead(200,{'Content-Type':'text/html'});res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/runtime/${runtime.id}/runtime.css">${revision.css?'<link rel="stylesheet" href="./app.css">':''}</head><body><div id="root"></div><script type="module" src="./entry.js"></script></body></html>`);
 });}catch(e){json(res,e.status??500,toolErrorPayload(e));}
});
await mkdir(process.env.STATE_DIR??'.phase0',{recursive:true});
server.listen(port,deploy.bindHost,()=>console.log(`Workspace ${origin} · ${process.env.BUILD_EXECUTOR??containerEngine().engine} compiler · ${identity?'Configured per-user identity':'fixture-only development principals'}`));
frameServer.listen(framePort,deploy.bindHost,()=>console.log(`Isolated frames ${deploy.previewBase} (one hostname per Spark)`));
const cancellationPoll=setInterval(()=>{for(const [id,controller]of controllers)store.getTurn(id).then(t=>{if(t?.status!=='running')controller.abort()}).catch(()=>{})},2000);cancellationPoll.unref();
let stopping=false;
async function shutdown(){if(stopping)return;stopping=true;clearInterval(cancellationPoll);for(const stop of streamStops)stop();server.close();frameServer.close();for(const c of controllers.values())c.abort();analytics.close();await pythonAnalysis.close();await documentCoherence.close();viewerChat.close();pool.close();await Promise.allSettled([...processing]);server.closeAllConnections();frameServer.closeAllConnections();await gateway.base.client?.close?.();await mcpRunner.close();await storage.close();}
process.on('SIGINT',()=>shutdown().catch(()=>process.exitCode=1));process.on('SIGTERM',()=>shutdown().catch(()=>process.exitCode=1));
