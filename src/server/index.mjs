import {typedHttpProvider,typedCatalog} from './connectors/typed-http.mjs';
import {chatTrash,manageChat,chatList,getChat,newChat,editBucket,defaultChatModes,originalChatSharing,sharedOriginalChat} from './spark-chats.mjs';
import {gatheringOperation} from '../worker/acquisition-tools.mjs';
import {comparisonIntent,sourceChoice,passageAction,coverageStatus,requestsStructuredOutput,decisionGuidance,coveredInputs,coverageBindingDiagnostics,requiresBuiltView,requestsProvisionalReview,startsFileCoverage,downloadRestriction,incompleteAcquisition} from './acquisition-workflow.mjs';
import {DataAcquisition} from './data-acquisition.mjs';
import {SourceDataReview,connectedReadReceipt} from './source-data-review.mjs';
import {FileImports,addSearchFileChoices,userFileUrls,webFileUrl} from './file-imports.mjs';
import {decideChartLabels} from './decisions.mjs';
import {ArtefactFiles,localFileObjects,UPLOAD_MAX,chartRows,pdfTableContext,preferredPdfTableRegion} from './artefact-files.mjs';
import {configuredFileScanner} from './file-scanner.mjs';
import {FileSecurity,bootstrapDevelopmentAdmin} from './file-security.mjs';
import {sourceTrustResult} from './source-trust.mjs';
import {readChartWithModel} from './chart-vision.mjs';
import {runtimeAssetPath} from './runtime-assets.mjs';
import {loadExtensions} from './extensions.mjs';
import {DocumentCoherence} from './document-coherence.mjs';
import {DocumentPlans,listBlueprints,fingerprint as planFingerprint} from './document-plans.mjs';
import {readBlueprint,BlueprintUse} from './content-blueprints.mjs';
import {preparationLabels} from './preparation-labels.mjs';
import {preparationDefinitions} from '../worker/preparation-contract.mjs';
import {followPreviewAppearance,previewAppearanceCss,reviewControlCss,chartRuntime,installCalculationLinks,installChartSourceLinks} from './chart-runtime.mjs';
import {Workbooks} from './workbooks.mjs';
import {workbookGuidance} from './workbook-guidance.mjs';
import {STARTERS} from '../workbooks/recipes.mjs';
import {adminAudit} from './admin-audit.mjs';
import {adminInspection,databaseInspection,connectedEvidenceInspection} from './inspection.mjs';
import {PresentationDataAccess,PresentationResearch} from './presentation-data.mjs';
import {PresentationRecovery,PresentationDecision} from './presentation-recovery.mjs';
import {editorState,manualEdit} from './presentation-editor.mjs';
import {Presentations,presentationSkills,presentationCatalog} from './presentations.mjs';
import {publicProject,LocalNativeObjects,nativeRequestBoundary} from './native-files.mjs';
import {createHash} from 'node:crypto';
import {ConnectorRunner} from './connectors/http-mcp-runner.mjs';
import {remoteCatalog,inventoryKey} from './connectors/remote-catalog.mjs';
import {McpRunner} from './connectors/mcp-runner.mjs';
import {OAuthBroker} from './connectors/oauth-broker.mjs';
import {ConnectorRegistry} from './connectors/registry.mjs';
import {xeroProvider,connectorCatalog} from './connectors/providers/xero.mjs';
import {PlatformAdmin,adminConfiguration,connectorVaultKey} from './platform-admin.mjs';
import {publicTurn,sourceBuildBudget,canAutoContinue,hasStagedWebModules,makeWebBuildPlan,advanceWebBuildPlan,WEB_PLAN_GUIDANCE} from './build-checkpoint.mjs';
import {TerminalToolError,terminalToolGuard,terminalFailureMessage,toolErrorPayload} from './terminal-tools.mjs';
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
import {MAX_PROMPT_CHARACTERS,TURN_BODY_BYTES,validateTurnInput,checkPromptContext,recentAuthoringChat} from './turn-input.mjs';
import {skills} from './skills.mjs';
import {Publications} from './publications.mjs';
import {PublishedChat,discussionDataset} from './published-chat.mjs';
import {FrameAssociations} from './frame-associations.mjs';
import {authoringPage} from './authoring-page.mjs';
import {ReviewTracker} from './review-tracker.mjs';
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
import {compileCandidate,fixedInlineThemeDiagnostics,embeddedUploadedObservations,sourceObservationDiagnostics,inspectUploadedReads,literalUploadedDatasetNames,uploadedDatasetDiagnostics,comparisonSourceStrings,hasStaticComparisonFigures,literalUploadedQueries} from './compiler.mjs';
import {isPdfComparison,reportComparison,comparisonBindings,reviewablePdfTable} from './report-comparison.mjs';
import {PiPool} from './pi.mjs';
import {AGENT_GUIDANCE_VERSION,PI_SYSTEM_PROMPT} from './agent-guidance.mjs';
import {Analytics} from './analytics.mjs';
import {ModelSettings} from './model-settings.mjs';
import {analyseWithModel,chatWithModel,extractWithModel,explainWithModel,useModelSettings,hostCredentialSource,hostProviderKey} from './model-gateway.mjs';
import {addAuthoringUsage,temporaryProviderBudgetPause,proxyModel,selectedModel,modelRequestByteLimit,modelOutputLimit} from './model-gateway.mjs';
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'../..');process.chdir(ROOT);
const exa=new ExaGateway(process.env.EXA_FIXTURE==='1'?{keyProvider:async()=>{if(!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Exa fixture requires disposable state');return process.env.EXA_FAILURE_FIXTURE==='1'?null:'fixture-only-key'},fetcher:async(_url,options)=>{const q=JSON.parse(options.body);return Response.json({requestId:'fixture-exa',resolvedSearchType:q.type,results:[{id:'fixture-page',url:'https://example.com/research',title:'Synthetic web search result',highlights:['Invented evidence for '+q.query]}]})}}:{});
const deploy=deployment(),{port,framePort,origin}=deploy;
const extensions=await loadExtensions(),knowledgeExtension=extensions.knowledge;
const ConnectedGateway=knowledgeExtension?.Gateway,BrainDiscovery=knowledgeExtension?.Discovery,BrainCapabilityBinding=knowledgeExtension?.Binding,Identity=knowledgeExtension?.LegacyIdentity;
const storage=await openStorage(),sessions=storage.sessions,adminConfig=await adminConfiguration(),operatorIdentityConfig=await identityConfiguration({legacyConfiguration:knowledgeExtension?.legacyConfiguration});let identityConfig=await activeIdentityConfiguration(storage.store,operatorIdentityConfig,adminConfig);const publications=new Publications(storage.store,{allowMember:p=>workspaceMember(identityConfig,p)}),store=publications.store;if(identityConfig&&!identityConfig.testOnly&&store.kind!=='postgres')throw Error('Connected identity requires PostgreSQL');let identity=identityConfig?new (identityConfig.adapter==='oidc'?OidcIdentity:Identity)(identityConfig,store,sessions,origin):null,brainIdentity=identity&&identityConfig.adapter!=='oidc'?identity:null;const gateway=new ExperimentGateway(brainIdentity?new ConnectedGateway(randomBytes(32),brainIdentity,store):identity?new UnconnectedSourceGateway():new DataGateway(randomBytes(32)),store,randomBytes(32),{exa});
if((deploy.deployed||!['127.0.0.1','::1'].includes(deploy.bindHost))&&(!identity||identityConfig.testOnly))throw Error('Deployed Studio requires a real configured sign-in provider');
const connectorRuntime=process.env.CONNECTOR_FIXTURE==='1'?await(async()=>{if(!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Connector fixture requires disposable state');return(await import('../../tests/fixtures/connector-provider.mjs')).connectorFixture(origin,xeroProvider)})():{provider:xeroProvider,runner:new McpRunner({container:!!process.env.CONTAINER_ENGINE})};
const mcpRunner=new ConnectorRunner(connectorRuntime.runner),installedProviders=[];
for(const definition of extensions.connectors){const provider=await definition.configure({settings:adminConfig.connectorExtensions?.[definition.id]??adminConfig[definition.settingsKey],operatorIdentityConfig});if(!provider)continue;if(provider.id!==definition.id||['exa','xero'].includes(provider.id)||!['http','typed-http'].includes(provider.transport)||provider.transport==='http'&&!Array.isArray(provider.readTools))throw Error('Installed connectors must declare a unique approved HTTP profile');installedProviders.push(provider.transport==='typed-http'?typedHttpProvider(provider):provider)}
const sourceBrain=installedProviders.find(p=>p.id===knowledgeExtension?.connectorId),xeroCatalog=await connectorCatalog(mcpRunner,connectorRuntime.provider);
const installedCatalogs=await Promise.all(installedProviders.map(async p=>p.transport==='typed-http'?typedCatalog(p):remoteCatalog(p,(await store.recordRead('operation','',inventoryKey(p.id)))?.tools??[])));
adminConfig.connectors=[...(adminConfig.connectors??[]).filter(d=>!['exa','xero',...installedProviders.map(p=>p.id)].includes(d.id)),xeroCatalog,exaCatalog,...installedCatalogs];const administration=new PlatformAdmin(store,adminConfig,p=>workspaceMember(identityConfig,p));await assertOidcActivation(store,identityConfig,adminConfig);await administration.bootstrap();
const connectorProviders=new Map([['xero',connectorRuntime.provider],...installedProviders.map(p=>[p.id,p])]),vaultKey=await connectorVaultKey(adminConfig,identityConfig,{kind:store.kind});
let connectorRegistry;const oauthBroker=new OAuthBroker({store,key:vaultKey,origin,providers:connectorProviders,...(connectorRuntime.fetcher?{fetcher:(input,options)=>installedProviders.some(p=>new URL(input).origin===new URL(p.endpoint).origin)?fetch(input,options):connectorRuntime.fetcher(input,options)}:{}),access:(u,id)=>connectorRegistry.access(u,id)});const exaService=new ServiceKeyProfile({id:'exa',vault:oauthBroker,store,fallbackKeyProvider:exa.keyProvider});connectorRegistry=new ConnectorRegistry({admin:administration,broker:oauthBroker,runner:mcpRunner,providers:connectorProviders,store,services:new Map([['exa',exaService]])});administration.connections={status:(user,id)=>id==='exa'?exaService.status():oauthBroker.status(user,id),application:id=>id==='exa'?exaService.application():oauthBroker.application(id),ready:async id=>id==='exa'||(await oauthBroker.application(id)).configured};await migrateExaPolicy(administration);exa.keyProvider=()=>exaService.key();exa.authorizer=async(user,type)=>{await connectorRegistry.access(user,'exa',type);return key=>exaService.authorize(connectorRegistry,user,type,key)};exa.policyStatus=async user=>{try{const grant=await connectorRegistry.access(user,'exa'),state=await administration.state(),allowedTypes=state.version===grant.version?EXA_SEARCH_TYPES.filter(t=>state.connectors.exa.tools.includes(t.id)).map(t=>t.id):[];return{available:allowedTypes.length>0,allowedTypes}}catch(e){if(e.status!==403)throw e;return{available:false,allowedTypes:[]}}};gateway.connectors=connectorRegistry;publications.connectorQueries=(a,c)=>connectorRegistry.data.plans(a,c);const retainedData=new RetainedDataService({store,gateway,connectors:connectorRegistry});const registeredBrain=sourceBrain?new BrainCapabilityBinding(connectorRegistry,knowledgeExtension.bindingConfiguration({operatorIdentityConfig,settings:adminConfig.connectorExtensions?.[sourceBrain.id]??adminConfig.ccBrain})):null;let brainRegistryManaged=!!registeredBrain&&!!(await administration.state()).connectors[sourceBrain.id];if(registeredBrain&&(identityConfig?.adapter==='oidc'||brainRegistryManaged))gateway.base=new ConnectedGateway(randomBytes(32),registeredBrain,store,{client:registeredBrain.client});

const modelSettings=new ModelSettings({store,vault:oauthBroker,admin:administration,hostCredentialSource,hostProviderKey});
useModelSettings(modelSettings);
const analytics=await new Analytics({store,gateway,extractionModel:process.env.ANALYTICS_FIXTURE==='1'?undefined:extractWithModel,...(process.env.FAST_RELEVANCE_FIXTURE==='1'?{decision:await (async()=>{if(!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??'')||process.env.ANALYTICS_FIXTURE!=='1')throw Error('Decision double requires disposable analytics-test state');return (await import('../../tests/fixtures/relevance-model.mjs')).relevanceDecision})()}:{}),model:process.env.ANALYTICS_FIXTURE==='1'?await (async()=>{if(!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Analytics double requires disposable test state');return (await import('../../tests/fixtures/analytics-model.mjs')).analyticsModel})():analyseWithModel,cache:storage.cache}).init();
if(process.env.PUBLICATION_FIXTURE==='1'&&!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Publication model double requires disposable test state');
const viewerChat=new PublishedChat({publications,gateway,context:discussionContext,model:process.env.CHAT_STREAM_FIXTURE==='1'||process.env.PUBLICATION_FIXTURE==='1'?async({input})=>({output:'Private answer for '+input.question+' · '+input.coverage.records+' records'}):chatWithModel});
const discussion=new PublishedChat({publications,gateway,draft:true,context:discussionContext,model:viewerChat.model});
async function discussionContext(user,a,descriptor,text,draft){
 const inventory=draft?await artefactFiles.state(user,a,'view',undefined,{metadataOnly:true}):null;
 const datasets=inventory?(inventory.dataPolicy?.mode==='snapshot'?inventory.dataPolicy.datasets:inventory.datasets):descriptor.uploadedDatasets??[];
 const names=datasets.map(d=>d.name),rank=name=>name.toLowerCase().split(/[_ -]+/).filter(word=>word&&text.toLowerCase().includes(word)).length;
 const samples=[],evidence=[];
 for(const name of [...names].sort((x,y)=>rank(y)-rank(x)).slice(0,3)){
  const query={dataset:'uploaded-file',name,limit:100};
  try{
   const page=await gateway.query(user,a,query);
   const preview=discussionDataset(name,page);
   samples.push({query,returned:preview.returned,totalRows:page.totalRows,digest:createHash('sha256').update(JSON.stringify(page.rows)).digest('hex')});
   evidence.push(preview);
  }catch(error){if(![403,404,409,422,503].includes(error.status))throw error}
 }
 let source;
 if(draft){
  try{await store.authorize(user,a,'source');const r=await store.revision(await store.head(a));if(r)source=[r.source,...Object.values(webModules(r))].join('\n').slice(0,16000)}
  catch(error){if(error.status!==403)throw error}
 }
 return {spark:{title:descriptor.title,datasets:evidence,source},manifest:{samples,sourceCode:!!source}};
}
const initialDataIdentity=registeredBrain&&(identityConfig?.adapter==='oidc'||brainRegistryManaged)?registeredBrain:brainIdentity;let discovery=initialDataIdentity?new BrainDiscovery(randomBytes(32),initialDataIdentity,store,gateway.base.client):null;
const collaborationOptions={allowMember:p=>workspaceMember(identityConfig,p)};
// A configured document worker also serves native development with local file storage.
const fileScanner=await configuredFileScanner();
await bootstrapDevelopmentAdmin(administration,{user:process.env.DEVELOPMENT_ADMIN_USER,identity:identityConfig,storage:store.kind,host:deploy.bindHost,deployed:deploy.deployed});
const fileSecurity=await new FileSecurity({store,admin:administration,scanner:fileScanner}).init();
const artefactFiles=new ArtefactFiles(store,storage.objects??localFileObjects((process.env.STATE_DIR??'.phase0')+'/uploaded-objects'),
 {isolated:!!storage.objects||!!process.env.DOCUMENT_WORKER_IMAGE,scanner:fileScanner});
const fileImports=new FileImports({store,files:artefactFiles,connectors:connectorRegistry});
const dataAcquisition=new DataAcquisition({store,files:artefactFiles}),sourceDataReview=new SourceDataReview();
artefactFiles.sourceAccess=(user,id,source)=>fileImports.verify(user,id,source);
gateway.files=artefactFiles;
retainedData.uploads=new UploadedData(artefactFiles);
const pythonAnalysis=new PythonAnalysis({store,files:artefactFiles,gateway,analytics,explainer:process.env.ANALYTICS_FIXTURE==='1'?analytics.model:explainWithModel,checkModel:process.env.ANALYTICS_FIXTURE==='1'?undefined:async(user,id,pinned)=>{const configured=await modelSettings.model('explanation');if(configured)return configured;const preference=pinned?{modelId:pinned.id,settings:pinned.settings}:await store.recordRead('authoring-model',user,id)??{modelId:null};return authoringModels.configured(preference.modelId,preference.settings)}});
viewerChat.python=discussion.python=pythonAnalysis;
if(viewerChat.model===chatWithModel)viewerChat.classify=discussion.classify=chatWithModel;
const reviewTracker=new ReviewTracker(store,artefactFiles,pythonAnalysis);
const preparationReview=new PreparationReview({store,model:process.env.ANALYTICS_FIXTURE==='1'?analytics.model:explainWithModel,analyses:pythonAnalysis,resolveModel:(user,id)=>pythonAnalysis.checkModel?.(user,id)});
artefactFiles.analyses=pythonAnalysis;
const chartReaders=new Set();
const frames=new FrameAssociations({store,checkAccess:scopeForCheck,framePort,frameOrigin:deploy.frameOrigin,runRelease:(u,a,id,fn)=>publications.run(u,a,id,fn)}),controllers=new Map(),toolContexts=new Map(),processing=new Set(),eventQueues=new Map();
const authentication=new IdentityAdministration({store,admin:administration,operatorConfig:operatorIdentityConfig,adminConfig,origin,sessions,idle:async()=>{for(const a of await store.artefactList())if(await store.experimentBusy(a.id))return false;return !analytics.running.size&&!viewerChat.running.size}});
let identityEpoch=identityConfig?.deploymentEpoch??0,identitySync;
async function syncAuthentication(){
 await connectorRegistry.reloadInventories();if(identitySync)return identitySync;
 identitySync=(async()=>{const state=await authentication.state(),managed=brainRegistryManaged||!!registeredBrain&&!!(await administration.state()).connectors[sourceBrain.id];if(state.epoch===identityEpoch&&managed===brainRegistryManaged)return;
  const changed=state.epoch!==identityEpoch,next=changed?await activeIdentityConfiguration(store,operatorIdentityConfig,adminConfig):identityConfig;
  if(deploy.deployed&&(!next||next.testOnly))throw new Fault(503,'Invalid deployed identity activation');if(changed)await assertOidcActivation(store,next,adminConfig);
  const previousClient=gateway.base.client;identityConfig=next;if(changed)identity=next?new (next.adapter==='oidc'?OidcIdentity:Identity)(next,store,sessions,origin):null;brainRegistryManaged=managed;brainIdentity=identity&&next.adapter!=='oidc'?identity:null;
  const dataIdentity=registeredBrain&&(next?.adapter==='oidc'||brainRegistryManaged)?registeredBrain:brainIdentity;gateway.base=dataIdentity?new ConnectedGateway(randomBytes(32),dataIdentity,store,{...(dataIdentity===registeredBrain?{client:registeredBrain.client}:{})}):identity?new UnconnectedSourceGateway():new DataGateway(randomBytes(32));discovery=dataIdentity?new BrainDiscovery(randomBytes(32),dataIdentity,store,gateway.base.client):null;identityEpoch=state.epoch;if(previousClient!==gateway.base.client)await previousClient?.close?.();
 })().finally(()=>{identitySync=null});return identitySync;
}

const turnBus=new EventEmitter();turnBus.setMaxListeners(128);const streamCounts=new Map(),streamStops=new Set();
const authoringModels=new AuthoringModels({managed:()=>modelSettings.buildChoices(),policy:async()=>(await modelSettings.state())?.policy,defaultModel:process.env.MODEL_CATALOG_FIXTURE==='1'?async()=>{if(!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Model fixture requires disposable state');return {provider:'openrouter',baseUrl:'https://openrouter.ai/api/v1',api:'openai-completions',id:'anthropic/fixture',reasoning:true,input:['text'],contextWindow:200000,maxTokens:65536}}:selectedModel,...(process.env.MODEL_CATALOG_FIXTURE==='1'?{fetcher:async()=>{if(!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Model fixture requires disposable state');return Response.json({data:['anthropic/fixture','openai/fixture','deepseek/fixture','z-ai/glm-fixture','qwen/fixture','google/blocked'].map(id=>({id,name:id,context_length:200000,architecture:{input_modalities:['text','image'],output_modalities:['text']},supported_parameters:['tools','reasoning'],...(id==='qwen/fixture'?{reasoning:{mandatory:true,default_enabled:true,default_effort:'xhigh',supported_efforts:['xhigh','low','minimal']}}:{}),top_provider:{max_completion_tokens:65536},pricing:{prompt:'0.000001',completion:'0.000002'}}))})}}:{})});
const presentationData=new PresentationDataAccess({store,gateway,objects:storage.objects??new LocalNativeObjects(process.env.STATE_DIR??'.phase0')});
const workbooks=new Workbooks({store,objects:storage.objects,dataAccess:presentationData});
const presentations=new Presentations({store,objects:storage.objects,dataAccess:presentationData});
const documentPlans=new DocumentPlans(presentations);
if(process.env.DOCUMENT_PLAN_FIXTURE==='1'&&!/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''))throw Error('Document-plan fixture requires disposable test state');
const documentCoherence=new DocumentCoherence(documentPlans,{model:process.env.DOCUMENT_PLAN_FIXTURE==='1'?async({input})=>({output:{findings:input.outline.length>1?[{title:'A related section may need updating',reason:'The updated argument may affect the conclusion.',suggestion:'Review the conclusion against the current argument.',sections:[input.outline[0].id,input.outline.at(-1).id],quotes:[input.outline[0].title,input.outline.at(-1).title],certainty:'possible'}]:[]},model:{id:'synthetic-review'}}):explainWithModel});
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
async function processTurn(turn,mode,dataDecision){
 let buildModel=turn.model,continuation=null;
 let madeProgress=false;
 const blockers=new Set();
 function advanced(){madeProgress=true;blockers.clear()}

 const controller=new AbortController(),blueprintUse=new BlueprintUse();controllers.set(turn.id,controller);
 let initialDataVersion=turn.checkpoint?.dataVersion??0;
 if(turn.checkpoint?.dataSelection)turn.dataSelection=structuredClone(turn.checkpoint.dataSelection);
 const sparkKind=(await store.artefact(turn.artefact))?.kind??'web';
 const dashboardEdit=sparkKind==='dashboard',dataAuthoring=sparkKind==='web'||dashboardEdit;
 const dashboardKey='dashboard-shared:'+turn.artefact;
 const currentDashboard=async c=>await store.recordRead('operation','',dashboardKey,c)??{version:0,cards:[]};
 let dashboardCandidate;
 const authoringChat=await store.messages(turn.user,editBucket(turn.artefact,turn.chatId));
 const webImportUrls=new Set([...(turn.checkpoint?.webImportUrls??[]),...userFileUrls(turn.checkpoint?.originalPrompt??turn.prompt),...authoringChat.filter(message=>message.role==='user').flatMap(message=>userFileUrls(message.text))].slice(0,100));
 const failedWebDownloads=new Map();
 const uploadedSourceFiles=new Set(turn.checkpoint?.uploadedSourceFiles??[]);
 let sourceEvidenceSeen=!!turn.checkpoint?.sourceEvidenceSeen,hasAttachedFiles=false,acquisitionActive=!!turn.checkpoint?.acquisitionActive;
 const connectedReads=new Map((turn.checkpoint?.connectedReads??[]).map(r=>[JSON.stringify(r),r]));
 const pdfReviewFiles=new Set(turn.checkpoint?.pdfReviewFiles??[]);
 const saveEvidenceCheckpoint=async()=>{
  turn.checkpoint.acquisitionActive=acquisitionActive;turn.checkpoint.coveragePlanId=coveragePlanId;turn.checkpoint.originalsOnly=originalsOnly;turn.checkpoint.needsCoveragePlan=needsCoveragePlan;turn.checkpoint.unplannedSave=unplannedSave;
  if(sourceEvidenceSeen)turn.checkpoint.sourceEvidenceSeen=true;
  if(connectedReads.size)turn.checkpoint.connectedReads=[...connectedReads.values()];
  if(uploadedSourceFiles.size)turn.checkpoint.uploadedSourceFiles=[...uploadedSourceFiles];
  if(pdfReviewFiles.size)turn.checkpoint.pdfReviewFiles=[...pdfReviewFiles];
  await store.saveBuildCheckpoint(turn,turn.checkpoint);
 };
 let pdfFiles=[],comparisonRequired=false;
 let comparisonPlan=turn.checkpoint?.comparisonPlan??null;
 const requestIntent=turn.checkpoint?.originalPrompt??turn.prompt;
 const requestedView=sparkKind==='web'&&requiresBuiltView(requestIntent);
 const originalsOnly=!!turn.checkpoint?.originalsOnly||dataDecision?.status==='declined';
 const explicitReview=sparkKind==='web'&&requestsProvisionalReview(requestIntent);
 if(explicitReview)acquisitionActive=true;
 let unplannedSave=!!turn.checkpoint?.unplannedSave;
 let needsCoveragePlan=!!turn.checkpoint?.needsCoveragePlan||explicitReview;
 let coveragePlanId=turn.checkpoint?.coveragePlanId??dataDecision?.planId;
 const inspectedOriginals=new Set();
 const inspectedSourceContent=new Set();
 let inspectedCapture;
 const acquisitionWorkflow=()=>dataAcquisition.workflow(turn.user,turn.artefact,{intent:requestIntent});
 const pendingSourceAssessment=async fileId=>{
  if(!coveragePlanId)return null;
  const state=await dataAcquisition.state(turn.user,turn.artefact);
  const original=state.originals?.findLast(item=>item.fileId===fileId&&item.status==='attached');
  if(!original)return null;
  for(const item of state.plan?.requirements??[]){
   const candidate=item.shortlist?.find(c=>c.url===original.url);
   if(!candidate)continue;
   if(candidate.assessment?.fit==='unsuitable')return {ok:false,guidance:'This original was marked unsuitable. Choose another original.',nextAction:sourceChoice(item,state.originals)};
   const nextAction=sourceChoice(item,state.originals);
   if(nextAction)return {ok:false,blockedBy:'source-assessment',nextAction};
  }
  return null;
 };
 const refreshCoverage=async()=>{
  if(!coveragePlanId)return;
  const workflow=await acquisitionWorkflow();
  acquisitionActive=(!comparisonPlan&&workflow.needsAssembledComparison)||workflow.planId!==coveragePlanId||!workflow.coverage.length||workflow.coverage.some(item=>item.status!=='covered');
 };
 // Bounded inspection for web originals PI acquired for this plan. User drops stay passive.
 const inspectPlannedOriginal=async()=>{
  const state=await dataAcquisition.state(turn.user,turn.artefact);
  const query=state.plan?.fields.find(field=>field.type==='number')?.title;
  if(!coveragePlanId||state.plan?.id!==coveragePlanId||!query||inspectedOriginals.size>=2)return;
  const {files}=await artefactFiles.list(turn.user,turn.artefact);
  const file=files.find(f=>f.format==='pdf'&&!inspectedOriginals.has(f.id)&&state.plan.requirements?.some(r=>
   r.fileIds?.includes(f.id)||state.originals?.some(o=>o.fileId===f.id&&r.urls.includes(o.url))));
  if(!file)return;
  inspectedOriginals.add(file.id);
  const result=await artefactFiles.findPdfCandidates(turn.user,turn.artefact,{fileId:file.id,query:query.slice(0,160),limit:3},{assess:true});
  const candidates=await dataAcquisition.registerCandidates(turn.user,turn.artefact,file.id,result.candidates);
  if(candidates.length)inspectedSourceContent.add(file.id);
  return {fileId:file.id,query,candidates:candidates.map(({page,candidateId,assessment,labels})=>({page,candidateId,assessment,labels:labels?.slice(0,10)}))};
 };
 const inspectAfterSave=async(file,requirements=[])=>{
  try{
   if(requirements.length&&['html','htm'].includes(file?.format)){
    const sample=await artefactFiles.inspectSingleHtmlTable(turn.user,turn.artefact,file.id);
    if(sample){
     inspectedSourceContent.add(file.id);
     return {...sample,requirementIds:requirements.map(item=>item.id),
      guidance:'Assess this original now with acquire_data assess. Cite the section and a sample row, choose fit and describe coverage against the request. The first and last rows are samples. Read further if continuity or units are unclear. For a sufficient source use suggest_file_dataset on this section, then configure_file_dataset to save it.'};
    }
   }
   return await inspectPlannedOriginal();
  }catch(error){
   // Candidate inspection cannot undo an already completed attachment or plan save.
   return {unavailable:true,reason:error.message};
  }
 };
 const scopedInputs=async()=>{
  const workflow=await acquisitionWorkflow(),state=await artefactFiles.state(turn.user,turn.artefact);
  return {verified:new Set(workflow.coverage.filter(r=>r.status==='covered').map(r=>r.binding.dataset)),
   definitions:state.dataPolicy?.mode==='snapshot'?state.dataPolicy.datasets:state.datasets};
 };
 const extendFileBudget=()=>{context.modelRequestLimit=48;if(buildModel&&!buildModel.authoringSettings?.timeoutSeconds&&authoringTurnBudget(buildModel)<420000)buildModel={...buildModel,authoringSettings:{...buildModel.authoringSettings,timeoutSeconds:420}}};
 const verifySaved=async result=>{
  const names=result.datasets?.map(dataset=>dataset.name)??(result.name?[result.name]:[]);
  const verified=[];
  for(const name of names)verified.push(await dataAcquisition.verifyDataset(turn.user,turn.artefact,name));
  if(verified.length){
   advanced();
   if(needsCoveragePlan&&!coveragePlanId)unplannedSave=true;
   if(coveragePlanId)await refreshCoverage();else if(!needsCoveragePlan)acquisitionActive=false;
  }
  const workflow=acquisitionActive?await acquisitionWorkflow():null;
  const nextActions=workflow?.nextActions??verified.map(dataset=>({tool:'query_data',arguments:{dataset:'uploaded-file',name:dataset.name,limit:5}}));
  return {...result,verifiedDatasets:verified,...(workflow?{coverage:workflow.coverage}:{}),nextActions};
 };
 const prepareComparison=async input=>{
  const {files,datasets}=await artefactFiles.list(turn.user,turn.artefact);
  return reportComparison({files:files.filter(file=>file.format==='pdf'),datasets,
   query:query=>artefactFiles.query(turn.user,turn.artefact,query)},input);
 };
 const checkUploadedSources=async (entry,modules)=>{
  const source=projectSource(entry,modules);
  const names=literalUploadedDatasetNames(source),acquisition=await dataAcquisition.inspect(turn.user,turn.artefact);
  const researchContext=sourceEvidenceSeen||hasAttachedFiles||acquisition.receipts.length>0||/dataset\s*:\s*['\"]exa/.test(source);
  const observationDiagnostics=sourceObservationDiagnostics(source,{hasSourceEvidence:researchContext||!!names.length||!!uploadedSourceFiles.size||!!pdfReviewFiles.size,files:{...modules,'App.tsx':entry}});
  if(!names.length&&!uploadedSourceFiles.size&&!pdfReviewFiles.size&&!observationDiagnostics.length&&!researchContext)return [];
  const priorNames=literalUploadedDatasetNames((await store.revision(turn.base))?.source??'');
  const inventory=await artefactFiles.list(turn.user,turn.artefact);
  const boundFiles=new Set(inventory.datasets.filter(dataset=>names.includes(dataset.name)).flatMap(dataset=>dataset.fileIds??[dataset.fileId]).filter(Boolean));
  const comparisonFiles=comparisonPlan&&new Set(comparisonPlan.sourceIds);
  const sourceFiles=new Set([...uploadedSourceFiles].filter(id=>boundFiles.has(id)&&(!comparisonFiles||!comparisonFiles.has(id)&&!pdfFiles.some(file=>file.id===id))));
  const reviewFiles=comparisonFiles?new Set():new Set([...pdfReviewFiles].filter(id=>boundFiles.has(id)));
  const approvedFallback=inventory.datasets.some(dataset=>names.includes(dataset.name)&&dataset.kind==='provisional'&&dataset.provisional?.approvedBy);
  const diagnostics=uploadedDatasetDiagnostics(names,priorNames,approvedFallback?new Set():sourceFiles,inventory,approvedFallback?new Set():reviewFiles);
  if(comparisonPlan){
   diagnostics.push(...comparisonBindings(comparisonPlan,inventory.datasets,literalUploadedQueries(source),comparisonSourceStrings(source)));
   if(hasStaticComparisonFigures(source))diagnostics.push('Render currency amounts, percentages and basis-point changes from verified query results instead of static dashboard text.');
  }
  diagnostics.push(...observationDiagnostics);
  if(!diagnostics.length&&(researchContext||names.length)){
   diagnostics.push(...await sourceDataReview.check({source,intent:turn.checkpoint?.originalPrompt??turn.prompt,datasets:inventory.datasets,connectedReads:[...connectedReads.values()],plan:acquisition.plan,verified:acquisition.verifiedDatasets??[],model:turn.model,signal:controller.signal}));
  }
  return diagnostics;
 };
 let nativeProject=turn.checkpoint?.project??null;
 const nativeBoundary=nativeRequestBoundary();
 let nativeComplete=!!(turn.resumeOf&&turn.checkpoint?.nativeRequestComplete&&nativeProject&&!turn.checkpoint.presentationReply&&['presentation','workbook'].includes(sparkKind));
 let candidate=nativeProject?{source:turn.checkpoint?.source??JSON.stringify({format:'spark-native-project-v1',pending:true}),build:{kind:sparkKind,project:nativeProject,code:'',map:'',recordSchemas:{},versions:{office:nativeProject.toolchain}}}:null,editingSource=turn.checkpoint?.source??null,editingModules=turn.checkpoint?.modules??webModules(await store.revision(turn.base)),attempts=0,stagedModules=sparkKind==='web'&&hasStagedWebModules(turn.checkpoint,turn.base),lastRejection=null,documentPlanRejection=null,sourcePause=null,modelPause=null,repairDiagnostics=turn.checkpoint?.repairDiagnostics??[];const sourceBudget=sourceBuildBudget();const progress=new VisibleProgress(async snapshot=>{await store.updateProgress(turn,snapshot);turnBus.emit(turn.id)});
 const research=['presentation','workbook'].includes(sparkKind)?new PresentationResearch(presentationData,turn,{onCapture:async id=>{
  turn.checkpoint={...(turn.checkpoint??{version:1,originalPrompt:turn.prompt,source:editingSource,modules:editingModules,dataSelection:turn.dataSelection??null,dataVersion:initialDataVersion}),presentationSources:id};await saveEvidenceCheckpoint();
 }}):null;
 const recovery=sparkKind==='presentation'?new PresentationRecovery(presentations,turn,{lineage:()=>research.lineage(),onCheckpoint:async id=>{
  turn.checkpoint={version:1,webImportUrls:[...webImportUrls],originalPrompt:turn.checkpoint?.originalPrompt??turn.prompt,source:editingSource,modules:editingModules,dataSelection:turn.dataSelection??null,dataVersion:initialDataVersion,presentationDraft:id,...(research?.entries?.length?{presentationSources:research.id}:{}),...(nativeProject?{project:nativeProject}:{}),...(turn.checkpoint?.presentationReply?{presentationReply:turn.checkpoint.presentationReply}:{})};
  await saveEvidenceCheckpoint();
 }}):null;
 const checkpointNative=async()=>{if(sparkKind!=='presentation')return;turn.checkpoint={...(turn.checkpoint??{}),version:1,originalPrompt:turn.checkpoint?.originalPrompt??turn.prompt,source:candidate?.source,project:nativeProject,dataVersion:initialDataVersion,dataSelection:turn.dataSelection??null,...(research?.entries?.length?{presentationSources:research.id}:{})};await saveEvidenceCheckpoint()};
 let buildPlan=turn.checkpoint?.buildPlan??null,checkedPlanDraft=turn.checkpoint?.checkedPlanDraft??null;
 const planReply=turn.checkpoint?.planReply;
 const savePlan=async()=>{
  turn.checkpoint={...(turn.checkpoint??{}),version:1,originalPrompt:requestIntent,dataVersion:initialDataVersion,
   dataSelection:turn.dataSelection??null,source:editingSource,modules:editingModules,stagedModules,buildPlan,checkedPlanDraft,webImportUrls:[...webImportUrls]};
  await saveEvidenceCheckpoint();
  await event(turn,{type:'build-plan',plan:buildPlan});
 };
 const context={turn,controller,model:turn.model,onModelBudget:error=>{modelPause=error},onModelRequest:metadata=>{progress.status('Waiting for the model response');return event(turn,{type:'model-request',...metadata})},invoke:async(operation,payload)=>fileImports.withScope(async()=>{
  if(controller.signal.aborted||(await store.getTurn(turn.id))?.status!=='running')throw new Fault(409,'Turn cancelled');
  await store.authorize(turn.user,turn.artefact,['update','search','select','live-query','data-mode'].includes(operation)?'edit':operation==='source'?'source':'view');
  if(operation==='web-build-plan'){
   if(sparkKind!=='web')throw new Fault(400,'Build plans are available for Web App Sparks');
   await store.authorize(turn.user,turn.artefact,'edit');
   if(payload.action==='inspect')return {plan:buildPlan};
   if(payload.action==='create'){
    if(buildPlan||attempts||candidate)throw new Fault(409,'Create the plan before changing the app');
    buildPlan=makeWebBuildPlan(payload);
   }else{
    const nextDraft=candidate?{source:candidate.source,modules:editingModules}:null;
    const matchesChecked=JSON.stringify(nextDraft)===JSON.stringify(checkedPlanDraft);
    const checkedUpdate=!!nextDraft&&(payload.action==='verify'?matchesChecked:!matchesChecked);
    const nextPlan=advanceWebBuildPlan(buildPlan,payload,{checkedUpdate});
    if(payload.action==='verify'){
     const diagnostics=fixedInlineThemeDiagnostics(candidate.source);
     if(diagnostics.length){
      buildPlan=advanceWebBuildPlan(buildPlan,{action:'repair',step:buildPlan.steps.length,evidence:diagnostics.join(' ')});
      await savePlan();
      return {ok:false,plan:buildPlan,diagnostics};
     }
    }
    buildPlan=nextPlan;
    if(payload.action==='check_step')checkedPlanDraft=structuredClone(nextDraft);
    if(buildPlan.review.status==='checked')lastRejection=null;
   }
   await savePlan();
   return {plan:buildPlan};
  }
  if(operation==='update'&&buildPlan){
   const restoring=!candidate&&payload?.source===checkedPlanDraft?.source&&!payload?.patches&&!payload?.files;
   if(['blocked','checked'].includes(buildPlan.review.status)&&!restoring)throw new Fault(409,'This plan is no longer accepting edits');
   if(buildPlan.steps.every(step=>step.status==='checked')&&!restoring)throw new Fault(409,'Verify the checked draft or reopen a failed step before editing');
  }
  if(dataAuthoring&&['configure-file-dataset','suggest-file-dataset','collect-pdf-fields','find-pdf-candidates'].includes(operation))extendFileBudget();
  if(dataAuthoring&&!coveragePlanId&&requestsStructuredOutput(requestIntent)&&
   (['read-artefact-files','import-artefact-file','find-pdf-candidates','suggest-file-dataset'].includes(operation)||operation==='query'&&payload.dataset==='exa')){
   needsCoveragePlan=true;acquisitionActive=true;
  }
  if(dataAuthoring&&unplannedSave&&!coveragePlanId&&!['source','data-acquisition'].includes(operation))
   return {ok:false,blockedBy:'coverage-plan',guidance:'The extraction is saved. Call acquire_data plan. Provide name, intent and requirements [{id,label,fileIds,urls}]. The saved dataset names and file IDs are in read_source.'};
  if(dataAuthoring&&!coveragePlanId&&startsFileCoverage(operation,payload)){
   acquisitionActive=true;
   needsCoveragePlan=true;
  }
  if(dataAuthoring&&coveragePlanId&&!gatheringOperation(operation))await refreshCoverage();
  if(dataAuthoring&&acquisitionActive&&!gatheringOperation(operation))return {ok:false,blockedBy:'acquisition',acquisition:await acquisitionWorkflow(),guidance:'Use the listed extraction tools and acquire_data bind for each required input.'};
  if(operation==='discover-file-downloads'){
   const result=await fileImports.discover(turn.user,turn.artefact,payload,{signal:controller.signal,allowedWebUrls:webImportUrls});
   for(const link of result.links)if(webImportUrls.size<100)webImportUrls.add(link.url);
   return result;
  }
  if(operation==='import-artefact-file'){
   sourceEvidenceSeen=true;extendFileBudget();let result;
   const web=payload.kind==='web'&&webImportUrls.has(payload.url);
   if(web&&dataAuthoring&&requestsStructuredOutput(requestIntent)&&!userFileUrls(requestIntent).includes(payload.url)){
    const state=await dataAcquisition.state(turn.user,turn.artefact);
    const planned=coveragePlanId&&state.plan?.requirements.some(r=>r.shortlist?.some(c=>c.url===payload.url)||r.recovery?.leads.some(l=>l.url===payload.url));
    const ranked=state.plan?.requirements.filter(r=>r.shortlist?.some(c=>c.url===payload.url))??[];
    if(planned&&ranked.length&&!state.originals?.some(o=>o.url===payload.url&&o.status==='attached')&&
       !ranked.some(r=>sourceChoice(r,state.originals)?.arguments.url===payload.url||r.recovery?.leads?.some(l=>l.url===payload.url))){
     return {ok:false,blockedBy:'source-order',nextAction:sourceChoice(ranked[0],state.originals),guidance:'Inspect the highest-ranked available original first. Once it is sufficient, extract that source. A partial assessment advances to the next original.'};
    }
    if(state.receipts.length&&!planned&&(comparisonIntent(requestIntent)||coveragePlanId&&state.plan?.requirements.length>1))return {ok:false,blockedBy:'shortlist',
     expectedVersion:state.version,requirements:state.plan?.requirements.map(({id,label})=>({id,label})),
     guidance:'Submit one acquire_data call with action:"plan", the returned expectedVersion and requirements:[{id,label,urls:[...],shortlist:[{url,reason}]}]. Amend the matching existing items together. Use native arrays, and put urls inside each item. One candidate needs soleSourceReason. Rank observed originals by relevant coverage and download the strongest first. For an initial plan also supply intent and name.'};
   }
   const previous=web&&failedWebDownloads.get(payload.url);
   if(previous&&Date.now()<previous.retryAt)throw new Fault(previous.status,'This URL already failed in this turn. Try another observed original or acquire_data recover for the missing item.');
   try{result=await fileImports.import(turn.user,turn.artefact,payload,{signal:controller.signal,allowedWebUrls:webImportUrls})}
   catch(error){
    if(error instanceof TerminalToolError)throw error;
    if(web){
     failedWebDownloads.set(payload.url,{status:error.status??502,retryAt:error.status>=500||error.status===429?Date.now()+60000:Infinity});
     await dataAcquisition.recordOriginal(turn.user,turn.artefact,{url:payload.url,status:'failed',reason:error.message});
     throw new Fault(error.status??502,error.message+'. Keep verified datasets. Try another observed original, or plan the missing item and use acquire_data recover with requirementId and a targeted query.');
    }
    if(payload.kind==='mcp')await dataAcquisition.recordOriginal(turn.user,turn.artefact,{url:payload.uri,status:'failed',reason:error.message});
    throw error;
   }
   await dataAcquisition.recordOriginal(turn.user,turn.artefact,{url:payload.url??payload.uri,fileId:result.id,status:'attached'});
   if(dataAuthoring){uploadedSourceFiles.add(result.id);hasAttachedFiles=true}
   pdfFiles=(await artefactFiles.list(turn.user,turn.artefact)).files.filter(file=>file.format==='pdf');comparisonRequired=isPdfComparison(requestIntent,pdfFiles);
   event(turn,{type:'activity',text:'Attached file '+result.name});
   const acquisition=await acquisitionWorkflow();
   const requirements=web&&coveragePlanId===acquisition.planId?acquisition.coverage.filter(item=>
    item.shortlist?.some(candidate=>candidate.url===payload.url&&!candidate.assessment)):[];
   const candidateInspection=await inspectAfterSave(result,requirements);
   // In a batch each receipt should direct PI to this original. The full plan is available via inspect.
   const progress=candidateInspection?.sampleRows?{stage:acquisition.stage,planId:acquisition.planId,
    nextActions:acquisition.nextActions.filter(action=>action.arguments?.fileId===result.id)}:acquisition;
   return {...result,fileId:result.id,datasetSaved:false,candidateInspection,acquisition:progress};
  }
  if(operation==='read-artefact-files'){
   const result=await artefactFiles.raw(turn.user,turn.artefact,payload);
   if(result.tableMatches?.length){
    const {sections,...file}=result.file;
    result.file={...file,sectionCount:sections.length};
    result.nextAction={tool:'suggest_file_dataset',arguments:{fileId:file.id,section:result.tableMatches[0].section},guidance:'Inspect the ranked table matches and choose the applicable original table. The preview keeps dated numeric columns.'};
   }
   if(dataAuthoring&&(result.rows?.length||result.text||result.matches?.length)){uploadedSourceFiles.add(result.file.id);inspectedSourceContent.add(result.file.id)}
   if(dataAuthoring&&acquisitionActive){
    const action=passageAction(result,(await dataAcquisition.state(turn.user,turn.artefact)).plan?.fields);
    if(action){inspectedCapture=action;return {...result,nextAction:action};}
   }
   return research&&result.file&&(result.rows||result.matches||result.text!==undefined)
    ?research.capture({dataset:'uploaded-file',fileId:payload.fileId},{...result,provenance:{file:result.file}}):result;
  }
  if(operation==='collect-pdf-fields'){
   const result=await artefactFiles.collectPdfFields(turn.user,turn.artefact,payload);
   for(const document of result.documents)document.tables=await dataAcquisition.registerCandidates(turn.user,turn.artefact,document.fileId,document.tables);
   await store.recordTransaction(turn.artefact,turn.user,async c=>{
    await store.recordWrite('operation','','candidate-fields:'+turn.artefact,
     {...result,capturedAt:new Date().toISOString(),brief:turn.prompt},c);
   });
   return result;
  }
  if(operation==='data-acquisition'){
   // Report unusable PDF evidence when binding the input, before PI authors the dashboard.
   if(payload.action==='bind'&&payload.dataset&&pdfReviewFiles.size&&!comparisonPlan){
    const inventory=await artefactFiles.list(turn.user,turn.artefact);
    const dataset=inventory.datasets.find(item=>item.name===payload.dataset);
    if(dataset&&!(dataset.kind==='provisional'&&dataset.provisional?.approvedBy)){
     const files=new Set((dataset.fileIds??[dataset.fileId]).filter(id=>pdfReviewFiles.has(id)));
     const diagnostics=uploadedDatasetDiagnostics([dataset.name],[],new Set(),inventory,files);
     if(diagnostics.length)return {ok:false,blockedBy:'uploaded-data',diagnostics,acquisition:await acquisitionWorkflow()};
    }
   }
   let result;
   try{result=await dataAcquisition.invoke(turn.user,turn.artefact,payload,{
    requestIntent,inspectedSourceContent,allowedUrls:webImportUrls,restricted:downloadRestriction(requestIntent),previousPlanId:coveragePlanId,originalsOnly,
    budgetExhausted:authoringTurnBudget(buildModel??{})-(Date.now()-turn.started)<15000,
    search:async terms=>{
     const q={dataset:'exa',query:terms,limit:4};
     const page=await gateway.query(turn.user,turn.artefact,q,undefined,undefined,{live:true,signal:controller.signal});
     const result=await dataAcquisition.capture(turn.user,turn.artefact,q,page);
     addSearchFileChoices(result.rows??[],webImportUrls);
     await event(turn,{type:'alternative-search',requirementId:payload.requirementId,query:terms,count:result.rows.length});
     return result;
    }
   })}catch(error){
    if(!error.recovery)throw error;
    return {ok:false,guidance:error.message,...error.recovery,acquisition:await acquisitionWorkflow()};
   }
   if(dataAuthoring&&payload.action==='plan'){
    coveragePlanId=result.plan.id;
    acquisitionActive=true;
    candidate=null;
   }
   if(dataAuthoring&&payload.action==='bind'){
    const previouslyGathering=acquisitionActive;
    coveragePlanId=(await dataAcquisition.state(turn.user,turn.artefact)).plan.id;
    await refreshCoverage();
    if(previouslyGathering&&!acquisitionActive)advanced();
   }
   if(result.approvalRequired){
    acquisitionActive=true;candidate=null;lastRejection=null;repairDiagnostics=[];attempts=0;stagedModules=false;
    editingSource=null;editingModules=webModules(await store.revision(turn.base));
   }
   return {...result,...(payload.action==='plan'?{candidateInspection:await inspectAfterSave()}:{}),acquisition:await acquisitionWorkflow()};
  }
  if(operation==='extraction-plan'){
   return await artefactFiles.extractionPlan(turn.user,turn.artefact,payload)??{version:0,fields:[],sources:[],guidance:'No file extraction plan exists. Start it with expectedVersion 0 if a multi-file extraction plan is needed.'};
  }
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
   result.candidates=await dataAcquisition.registerCandidates(turn.user,turn.artefact,payload.fileId,result.candidates);
   if(result.candidates.length)inspectedSourceContent.add(payload.fileId);
   const readable=result.candidates.find(candidate=>candidate.assessment?.status==='readable'&&candidate.candidateId);
   if(readable)inspectedCapture=readable.nextAction;
   const evidence=await artefactFiles.extractionEvidence(turn.user,turn.artefact,{fieldId:payload.fieldId,fileId:payload.fileId,
    search:{query:payload.query,at:new Date().toISOString(),readable:result.candidates.some(candidate=>candidate.assessment?.status==='readable'),
     candidates:result.candidates.slice(0,12).map(candidate=>({page:candidate.page,candidateId:candidate.candidateId,kind:candidate.kind,region:candidate.captureRegion??candidate.region,assessment:candidate.assessment}))}});
   if(evidence?.recorded===false)result.fieldGuidance=evidence.guidance;
   return result;
  }
  if(operation==='select-pdf-table'){
   extendFileBudget();
   if(payload.save&&!payload.candidateId)throw new Fault(409,'Save using a candidateId returned by find_pdf_candidates, collect_candidate_fields or a successful select_pdf_table preview. Do not guess page/header coordinates.');
   if(payload.candidateId!==undefined){
    const candidate=await dataAcquisition.resolveCandidate(turn.user,turn.artefact,payload.candidateId);
    if((payload.fileId!==undefined&&payload.fileId!==candidate.fileId)||(payload.page!==undefined&&payload.page!==candidate.page)||
       payload.region!==undefined||payload.headerRow!==undefined)throw new Fault(400,'Use the candidateId by itself as the PDF selection');
    payload={...payload,...candidate};
   }
   if(payload.save){const pending=await pendingSourceAssessment(payload.fileId);if(pending)return pending}
   if(dataAuthoring&&typeof payload.fileId==='string')pdfReviewFiles.add(payload.fileId);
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
   if(dataAuthoring&&(payload.region||payload.headerRow!==undefined))uploadedSourceFiles.add(payload.fileId);
   if(result.datasetSaved){result=await verifySaved(result);turn.uploadedDataChanged=true}
   else if(result.assessment?.status==='readable'){
    const region=result.region??payload.region;
    const [selection]=await dataAcquisition.registerCandidates(turn.user,turn.artefact,payload.fileId,[{page:payload.page,region,assessment:result.assessment}]);
    result.candidateId=selection.candidateId;
    result.nextAction={tool:'select_pdf_table',arguments:{candidateId:selection.candidateId,save:true,datasetName:'<choose_dataset_name>'}};
   }else if(result.periodHeaderRows?.length){
    result.periodHeaderRows=await dataAcquisition.registerCandidates(turn.user,turn.artefact,payload.fileId,
     result.periodHeaderRows.filter(h=>h.region).map(h=>({...h,page:payload.page})));
    result.guidance='Preview a matching periodHeaderRows candidateId. A readable preview returns the exact save action.';
   }
   if(result.assessment?.status==='rejected'){const file=(await artefactFiles.list(turn.user,turn.artefact)).files.find(file=>file.id===payload.fileId);await dataAcquisition.recordOriginal(turn.user,turn.artefact,{url:file?.source?.url,fileId:payload.fileId,status:'capture-rejected',reason:result.assessment.reason,candidateId:payload.candidateId})}
   const evidence=await artefactFiles.extractionEvidence(turn.user,turn.artefact,{fieldId:payload.fieldId,fileId:payload.fileId,
    capture:{page:payload.page,region:payload.region,readable:result.assessment?.status==='readable',
     saved:!!result.datasetSaved,datasets:result.datasets??[],assessment:result.assessment}});
   if(evidence?.recorded===false)result.fieldGuidance=evidence.guidance;
   return result;
  }
  if(operation==='read-pdf-chart-table'){
   extendFileBudget();
   if(payload.save){const pending=await pendingSourceAssessment(payload.fileId);if(pending)return pending}
   const result=await artefactFiles.stageChart(turn.user,turn.artefact,payload);
   if(dataAuthoring)uploadedSourceFiles.add(payload.fileId);
   if(result.datasetSaved){
    turn.uploadedDataChanged=true;
    return verifySaved(result);
   }
   return result;
  }
  if(operation==='extend-uploaded-dataset'){
   const result=await artefactFiles.extendCombined(turn.user,turn.artefact,payload);
   if(result.status==='saved')turn.uploadedDataChanged=true;
   return result;
  }
  if(operation==='compose-uploaded-dataset'){
   if(coveragePlanId&&payload.inputs?.some(input=>Object.keys(input.constants??{}).some(k=>!payload.keyFields?.includes(k))))throw new Fault(422,'Constants may identify matching keys. Map observations from saved source columns.');
   const result=await artefactFiles.compose(turn.user,turn.artefact,payload);
   turn.uploadedDataChanged=true;
   if(coveragePlanId){
    const plan=(await dataAcquisition.state(turn.user,turn.artefact)).plan,diagnostics=[];
    for(const item of plan.requirements){
     try{
      const current=await dataAcquisition.state(turn.user,turn.artefact);
      await dataAcquisition.bind(turn.user,turn.artefact,{dataset:result.name,requirementId:item.id,columns:(plan.fields.length?plan.fields:result.spec.columns.filter(c=>c.type==='number')).map(f=>f.key),expectedVersion:current.version},{allowMissing:true});
     }catch(error){if(![400,422].includes(error.status))throw error;diagnostics.push({item:item.label,reason:error.message})}
    }
    await refreshCoverage();
    return {...result,diagnostics,acquisition:await acquisitionWorkflow()};
   }
   return result;
  }
  if(operation==='python-analysis'&&coveragePlanId&&['configure','start'].includes(payload.action)){
   const {verified,definitions}=await scopedInputs();
   const inputs=payload.action==='configure'?payload.inputs:(await pythonAnalysis.project(turn.user,turn.artefact)).recipes.find(r=>r.name===payload.name)?.inputs;
   if(!inputs?.length||inputs.some(i=>i.query?.dataset!=='uploaded-file'||!coveredInputs(i.query.name,verified,definitions)))
    throw new Fault(409,'Prepare this request using its coverage-bound datasets or analyses derived from them.');
  }
  if(operation==='python-analysis'){const result=await pythonAnalysis.invoke(turn.user,turn.artefact,payload,{intent:turn.checkpoint?.originalPrompt??turn.prompt,waitForRun:true,signal:controllers.get(turn.id)?.signal});if(payload.action==='get'&&result.status==='completed')turn.uploadedDataChanged=true;return result;}
  if(operation==='suggest-file-dataset'){const file=(await artefactFiles.list(turn.user,turn.artefact)).files.find(file=>file.id===payload.fileId);if(file?.format==='pdf')return {ok:false,nextAction:{tool:'find_pdf_candidates',arguments:{fileId:file.id,query:'<one requested measure>'}},guidance:'PDFs use the PDF reviewer. Select a returned candidateId and save it; this detector is only for spreadsheets.'};return artefactFiles.suggestDataset(turn.user,turn.artefact,payload)}
  if(operation==='configure-file-dataset'){
   if(!payload.preview){const pending=await pendingSourceAssessment(payload.fileId);if(pending)return pending}
   if(payload.spec?.columns?.some(column=>column.type==='number')){
    const {files}=await artefactFiles.state(turn.user,turn.artefact,'view',undefined,{metadataOnly:true});
    if(files.find(file=>file.id===payload.fileId)?.format==='pdf'){
     const workflow=await acquisitionWorkflow();
     return {ok:false,blockedBy:'pdf-reviewer',acquisition:workflow,guidance:'For numeric PDF tables call find_pdf_candidates with this fileId and one requested field, then select_pdf_table with its candidateId. Spreadsheet recipes do not capture PDF table regions.'};
    }
   }
   const plan=coveragePlanId?(await dataAcquisition.state(turn.user,turn.artefact)).plan:null;
   const planned=plan?.requirements.length>1&&!payload.spec?.columns?.some(c=>['unit','currency'].includes(c.key))?plan.fields:[];
   const missingUnits=planned.filter(field=>field.measurement&&payload.spec?.columns?.some(c=>c.key===field.key&&c.type==='number'&&!c.measurement));
   if(missingUnits.length&&!payload.preview)throw new Fault(422,'Supply the source measurement for '+missingUnits.map(f=>f.key+' (planned '+JSON.stringify(f.measurement)+')').join(', ')+'. Verify the reported unit and scale, preview again, then save.');
   const configured=await artefactFiles.configure(turn.user,turn.artefact,payload);
   const result=payload.preview?configured:await verifySaved(configured);
   if(dataAuthoring)uploadedSourceFiles.add(payload.fileId);
   if(!payload.preview)turn.uploadedDataChanged=true;
   return {...result,datasetSaved:!payload.preview,...(missingUnits.length?{missingSourceMeasurements:missingUnits.map(({key,measurement})=>({key,planned:measurement}))}:{}),...(payload.preview?{guidance:'Preview only. Verify the typed values, then call configure_file_dataset with preview:false to save before building.'}:{})};
  }
  if(sparkKind==='workbook'){
   if(operation==='source')return {kind:'workbook',baseRevision:turn.base,project:publicProject(nativeProject??await workbooks.current(turn.user,turn.artefact,turn.base)),starters:STARTERS.filter(s=>s.id!=='forecast'),dataSources:sourceDescription(await store.artefact(turn.artefact)),research:await research.inspect(),guidance:'Use inspect_workbook for bounded ranges and workbook_guidance for optional recipe instructions. Native workbooks capture source data; browser formulas recalculate locally. Edits use targeted tools, not App.tsx.'};
   if(operation==='workbook-guidance')return workbookGuidance(payload);
   if(operation==='presentation-research')return research.inspect(payload);
   if(operation==='workbook-inspect')return workbooks.inspect(turn.user,turn.artefact,turn.base,payload,nativeProject);
   if(['workbook-create','workbook-edit'].includes(operation)){
    if(++attempts>24)throw new Fault(429,'Workbook update budget reached; resume to continue prepared work');
    let update;try{update=await workbooks.build(turn.user,turn.artefact,turn.base,{...payload,operation:operation==='workbook-create'?'create':'edit'},{project:nativeProject,research:await research.lineage()});}catch(e){lastRejection=e;throw e}
    advanced();candidate=update.candidate;nativeProject=candidate.build.project;lastRejection=null;await checkpointNative();
    turn.checkpoint={version:1,webImportUrls:[...webImportUrls],originalPrompt:turn.checkpoint?.originalPrompt??turn.prompt,source:candidate.source,project:nativeProject,dataVersion:initialDataVersion,dataSelection:turn.dataSelection??null,...(research?.entries?.length?{presentationSources:research.id}:{})};await saveEvidenceCheckpoint();
    await event(turn,{type:'build',kind:'workbook'});return update.result;
   }
   if(!['schema','datasets','search','query','select'].includes(operation))throw new Fault(400,'This tool is not available for a Spreadsheet Spark');
  }
  if(sparkKind==='presentation'){
   if(operation==='document-blueprint')return blueprintUse.read(payload);
   if(operation==='document-plan-review')return documentCoherence.start(turn.user,turn.artefact,{planId:payload?.planId});
   if(operation==='document-plan-inspect'){const plan=await documentPlans.read(turn.user,turn.artefact,{project:nativeProject??await presentations.current(turn.user,turn.artefact,turn.base),planId:payload?.planId});turn.planReadVersion=plan?.version??0;if(documentPlanRejection?.status===409)documentPlanRejection=null;return {plan,blueprints:listBlueprints()}}
   if(operation==='document-plan-edit'){
    const input={...payload};delete input.__manual;if(input.requestId)input.requestId=planFingerprint([turn.id,payload.__manual?'manual':'pi',input.requestId,...(payload.__manual?[]:[input.expectedVersion])]);let update;try{if(!payload?.__manual)blueprintUse.check(input);update=await documentPlans.edit(turn.user,turn.artefact,turn.base,input,{project:nativeProject,research:await research.lineage()})}catch(e){documentPlanRejection=e;throw e}documentPlanRejection=null;advanced();candidate=update.candidate;nativeProject=candidate.build.project;if(!payload?.__manual)turn.planReadVersion=update.result.plan.version;
    turn.checkpoint={...(turn.checkpoint??{}),version:1,originalPrompt:turn.checkpoint?.originalPrompt??turn.prompt,source:candidate.source,project:nativeProject,dataVersion:initialDataVersion,dataSelection:turn.dataSelection??null,...(research?.entries?.length?{presentationSources:research.id}:{})};await saveEvidenceCheckpoint();await event(turn,{type:'document-plan',version:update.result.plan.version});return {ok:true,plan:update.result.plan,appliesWhenTurnSucceeds:true};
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
    if(update?.candidate){advanced();candidate=update.candidate;nativeProject=candidate.build.project;lastRejection=null;await checkpointNative();await event(turn,{type:'build',kind:'presentation'});return update.result}
    progress.status('Adjusting the layout so the text fits');return update;
   }
   if(['presentation-begin','presentation-append','presentation-notes','presentation-finish'].includes(operation)){
    await store.authorize(turn.user,turn.artefact,'edit');
    if(operation==='presentation-finish'&&++attempts>6)throw new Fault(429,'Presentation check budget reached; prepared work is retained');
    const action=({'presentation-begin':'begin','presentation-append':'append','presentation-notes':'notes','presentation-finish':'finish'})[operation];
    let update;try{update=await recovery.assemble(action,payload,{project:nativeProject,signal:controller.signal});}catch(e){if(operation==='presentation-finish')lastRejection=e;throw e}
    if(update?.candidate){advanced();candidate=update.candidate;nativeProject=candidate.build.project;lastRejection=null;await checkpointNative();await event(turn,{type:'build',kind:'presentation'});return update.result}
    if(update?.status==='needs_repair')progress.status('Adjusting the layout so the text fits');return update;
   }
   if(['presentation-create','presentation-template-create','presentation-edit'].includes(operation)){
    if(++attempts>6){if(recovery?.ref)return recovery.decision();throw new Fault(429,'Presentation check budget reached; stop this request')}
    await store.authorize(turn.user,turn.artefact,'edit');
    let update;try{update=await recovery.build({...payload,operation:operation==='presentation-edit'?'edit':'create'},{project:nativeProject,signal:controller.signal});}catch(e){lastRejection=e;throw e}
    if(!update?.candidate){progress.status('Adjusting the layout so the text fits');return update}
    if(controller.signal.aborted||(await store.getTurn(turn.id))?.status!=='running')throw new Fault(409,'Presentation request cancelled');
    advanced();candidate=update.candidate;nativeProject=candidate.build.project;lastRejection=null;await checkpointNative();event(turn,{type:'build',kind:'presentation'});return update.result;
   }
   if(!['schema','datasets','search','query','select','sdk-guidance'].includes(operation))throw new Fault(400,'This tool is not available for a Presentation Spark');
  }
  if(operation==='sdk-guidance'){const loaded=sdkGuidance(payload);event(turn,{type:'sdk-guidance-loaded',topic:loaded.topic,version:loaded.version??null});return loaded;}
  if(operation==='skill'){const loaded=skills.read(payload);event(turn,{type:'skill-loaded',name:loaded.name,version:loaded.version,resource:loaded.resource});return loaded}
  if(dashboardEdit&&operation==='source'){
   const layout=dashboardCandidate??await currentDashboard();
   const inventory=await artefactFiles.state(turn.user,turn.artefact,'source',undefined,{metadataOnly:true});
   return {kind:'dashboard',version:layout.expectedVersion??layout.version,cards:layout.cards.map(({id,title,wide,display,binding,analysis})=>({id,title,wide,display,binding,analysis})),
    datasets:inventory.datasets.map(({name,kind,spec})=>({name,kind,columns:spec?.columns})),
    files:inventory.files.map(({id,name})=>({id,name})),dataSources:sourceDescription(await store.artefact(turn.artefact)),
    guidance:'Call update_artefact with source containing JSON {expectedVersion,cards:[...]}. Include existing cards you intend to keep as {id,wide?,display?}. Add a card with {title,dataset,display,category?,measure?,wide?}. Display is bar, pie, table or meter. Use column keys from the saved dataset. For charts provide both category and measure columns. A card can show up to 100 complete rows; save a smaller calculation or filtered dataset when needed. To change a dataset binding replace the card entry with a new dataset card. Never omit existing cards unless asked to remove them.'};
  }
  if(dashboardEdit&&operation==='update'){
   if(payload.files||payload.patches||payload.check===false||typeof payload.source!=='string')throw new Fault(400,'Supply the checked Dashboard layout JSON in source.');
   let input;try{input=JSON.parse(payload.source)}catch{throw new Fault(400,'Dashboard layout must be JSON. Read the card specification with read_source.')}
   const layout=await currentDashboard();
   if(!input||input.expectedVersion!==layout.version)throw new Fault(409,'Dashboard changed. Read the current layout before editing.');
   if(!Array.isArray(input.cards)||input.cards.length>12)throw new Fault(400,'Supply up to 12 dashboard cards.');
   const old=new Map(layout.cards.map(card=>[card.id,card])),cards=[];
   const inventory=await artefactFiles.state(turn.user,turn.artefact,'source',undefined,{metadataOnly:true});
   for(const card of input.cards){
    if(!card||typeof card!=='object'||Array.isArray(card)||Object.keys(card).some(key=>!['id','title','dataset','category','measure','display','wide'].includes(key))||
     (card.wide!==undefined&&typeof card.wide!=='boolean')||(card.display!==undefined&&!['bar','pie','table','meter'].includes(card.display)))throw new Fault(400,'Invalid dashboard card');
    if(card.id){
     const retained=old.get(card.id);
     if(!retained||cards.some(item=>item.id===card.id)||card.dataset!==undefined||card.category!==undefined||card.measure!==undefined||card.title!==undefined)throw new Fault(400,'Use a unique existing card ID with optional size or display.');
     cards.push({...retained,wide:card.wide??retained.wide,display:card.display??retained.display});continue;
    }
    const title=typeof card.title==='string'?card.title.trim():'';
    if(!title||title.length>80||typeof card.dataset!=='string'||!card.display)throw new Fault(400,'Give the card a short title, saved dataset and display.');
    const query={dataset:'uploaded-file',name:card.dataset,limit:100},page=await gateway.query(turn.user,turn.artefact,query);
    if(!page.rows.length||page.nextOffset!=null)throw new Fault(422,'Prepare a saved result with 1–100 complete rows for this card.');
    const columns=page.provenance?.columns??[];
    const projected=card.category||card.measure?[columns.find(column=>column.key===card.category),columns.find(column=>column.key===card.measure)]:columns;
    if(!projected.length||projected.some(column=>!column))throw new Fault(400,'Choose columns from the saved dataset.');
    if(card.display!=='table'){
     const [category,measure]=projected;
     if(projected.length!==2||category.type==='number'||measure.type!=='number'||page.rows.length>10||
      new Set(page.rows.map(row=>row[category.key])).size!==page.rows.length||
      page.rows.some(row=>typeof row[category.key]!=='string'||!Number.isFinite(row[measure.key])||(['pie','meter'].includes(card.display)&&row[measure.key]<0))||
      (card.display==='pie'&&(page.rows.length<2||!page.rows.some(row=>row[measure.key]>0))))throw new Fault(422,'Choose a table or prepare 1–10 unique categories with suitable numeric values for the chart.');
    }
    const rows=page.rows.map(row=>Object.fromEntries(projected.map(({key})=>[key,row[key]??null])));
    const dataset=inventory.datasets.find(item=>item.name===card.dataset);
    const analysis=dataset?.kind==='analysis'?{name:dataset.recipe.name,version:dataset.recipe.version}:null;
    const snapshot=await artefactFiles.objects.put(Buffer.from(JSON.stringify({rows,inputCount:page.totalRows,presentation:card.display,
     recipe:{intent:'Saved dataset · '+card.dataset,inputs:[{name:'dataset',query:{dataset:'uploaded-file',name:card.dataset}}],columns:projected}})),'application/json');
    await dataAcquisition.verifyDataset(turn.user,turn.artefact,card.dataset);
    if(coveragePlanId)await refreshCoverage();
    cards.push({id:randomUUID(),title,wide:card.wide,display:card.display,analysis,snapshot,binding:{dataset:card.dataset,category:card.category,measure:card.measure},
     evidence:[{samples:[{query,totalRows:page.totalRows,digest:createHash('sha256').update(JSON.stringify(page.rows)).digest('hex')}]}]});
   }
   advanced();lastRejection=null;
   dashboardCandidate={expectedVersion:layout.version,cards};
   await event(turn,{type:'activity',text:'Checked dashboard cards'});
   return {ok:true,cardCount:cards.length,appliesWhenTurnSucceeds:true};
  }
  if(operation==='source'){
   const source=editingSource??(await store.revision(turn.base))?.source??EMPTY_SOURCE;
   const uploadedDataWarning=literalUploadedDatasetNames(source).length&&embeddedUploadedObservations(source)
    ?'The current source embeds reported values. These are not verified dataset results. For an upload dashboard request, replace them with values read from saved datasets before reporting completion.':undefined;
   const extractionPlan=await artefactFiles.extractionPlan(turn.user,turn.artefact);
   const {files:uploadedFiles}=await artefactFiles.list(turn.user,turn.artefact);
   const project=await pythonAnalysis.inspect(turn.user,turn.artefact);
   const analysisProject={format:project.format,version:project.version,files:project.files.map(({path,version})=>({path,version})),recipes:project.recipes.map(({name,version,path})=>({name,version,path}))};
   const comparison=comparisonPlan??(comparisonRequired?{required:true,files:pdfFiles.map(({id,name})=>({id,name})),next:'Start or inspect plan_file_extraction, then use prepare_report_comparison to inspect saved extracts and validate matching measures before update_artefact.'}:undefined);
   return {currentDate:new Date().toISOString().slice(0,10),acquisition:await acquisitionWorkflow(),source,files:editingModules,analysisProject,uploadedFiles,uploadedFileGuidance:uploadedFiles.length?'These files are already uploaded. Inspect them with read_artefact_files before asking for another upload. Extract requested spreadsheet data using suggest_file_dataset and configure_file_dataset; use select_pdf_table for PDFs.':undefined,uploadedDataWarning,comparison,extractionPlan,chartGuidance:extractionPlan?'For comparison graphs preserve the mapped measures for every subject, the same chart type and common periods. Use separate labelled panels for distinct currencies. Read data guidance before editing graphs.':undefined,pending:editingSource!==null,baseRevision:turn.base,recordPolicies:await authoringRecordPolicies(store,turn.user,turn.artefact,turn.base),artefact:{id:turn.artefact,title:(await store.artefact(turn.artefact)).title},dataSources:sourceDescription(await store.artefact(turn.artefact)),dataAcquisition:await dataAcquisition.inspect(turn.user,turn.artefact),sdk:SDK_OVERVIEW,latestReview:(await store.messages(turn.user,editBucket(turn.artefact,turn.chatId))).findLast(m=>m.outcome==='review')?.review??null};;
  }
  if(operation==='datasets'){const result=await gateway.inspectDataset(turn.user,turn.artefact,payload,controller.signal);return research?research.capture({dataset:'ccbrain-metadata',...(payload?.name?{name:payload.name}:{})},{...result,guidance:'Use the named typed dataset to research this native document. Capture the relevant values in its saved contents with source/as-of notes; do not build runtime React queries.'}):result}
  if(operation==='schema')return gateway.schema(turn.user,turn.artefact,turn.dataSelection?.documents,turn.dataSelection?.queries);
  if(operation==='analytics'&&turn.dataSelection&&payload?.request?.inputs?.query)throw new Fault(409,'Analyse newly selected sources through the runtime SDK after this request completes');
  if(operation==='analytics')return analytics.invoke(turn.user,turn.artefact,payload);
  if(operation==='query'){sourceEvidenceSeen=true;let result=await gateway.query(turn.user,turn.artefact,payload,turn.dataSelection?.documents,turn.dataSelection?.queries,{live:!!turn.dataSelection,signal:controller.signal});
   const receipt=connectedReadReceipt(payload,result);
   if(receipt&&connectedReads.size<64)connectedReads.set(JSON.stringify(receipt),receipt);
   if(payload.dataset==='uploaded-file'&&result.rows?.length){await dataAcquisition.verifyDataset(turn.user,turn.artefact,payload.name);if(coveragePlanId)await refreshCoverage();else if(!needsCoveragePlan)acquisitionActive=false}if(payload.dataset==='exa'){
   result=await dataAcquisition.capture(turn.user,turn.artefact,payload,result);
   addSearchFileChoices(result.rows??[],webImportUrls);
  }
  return research?research.capture(payload,result):authoringPage(result,payload)}
  if(['search','select','live-query','data-mode'].includes(operation)){
   const a=await store.artefact(turn.artefact);if(!discovery||a?.sourceArtefact!=='knowledge'||a.owner!==turn.user)throw new Fault(403,'Source discovery requires your own CC Brain Spark');
   if(operation==='search'){sourceEvidenceSeen=true;if((turn.searches=(turn.searches??0)+1)>12)throw new Fault(429,'Search limit reached for this request');const result=await discovery.search(turn.user,payload);return research?research.capture({dataset:'ccbrain',search:payload},result,{search:true}):result}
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
   const approvedFallback=(await artefactFiles.state(turn.user,turn.artefact,'view',undefined,{metadataOnly:true})).datasets.some(dataset=>dataset.kind==='provisional'&&literalUploadedDatasetNames(projectSource(payload?.source??editingSource??'',editingModules)).includes(dataset.name));
   const updateSource=projectSource(payload?.source??editingSource??'',editingModules);
   const verifiedComparison=coveragePlanId&&!acquisitionActive&&comparisonRequired?await scopedInputs():null;
   const composed=verifiedComparison?.verified.size===1&&verifiedComparison.definitions.some(d=>d.kind==='combined'&&verifiedComparison.verified.has(d.name)&&literalUploadedDatasetNames(updateSource).includes(d.name));
   if(comparisonRequired&&!comparisonPlan&&!composed&&!approvedFallback&&(literalUploadedDatasetNames(updateSource).length||hasStaticComparisonFigures(updateSource)||embeddedUploadedObservations(updateSource))){
    const {datasets}=await artefactFiles.list(turn.user,turn.artefact);
    const names=datasets.filter(reviewablePdfTable).map(dataset=>dataset.name);
    const next=names.length?'Call prepare_report_comparison({datasets:'+JSON.stringify(names.slice(0,12))+'}) to get exact series and reported periods.':'Use find_pdf_candidates and select_pdf_table to save the missing source datasets.';
    const diagnostics=['A verified report comparison is required before editing. '+next+' Submit the measures, a common reported period per measure (e.g. "2025"), and exact series or explicit gaps.'];
    lastRejection=new Error(diagnostics[0]);
    await event(turn,{type:'diagnostics',diagnostics});
    acquisitionActive=true;
    return {ok:false,blockedBy:'comparison-data',diagnostics,previewChanged:false,acquisition:await acquisitionWorkflow()};
   }
   if(!sourceBudget.begin()){
    sourcePause=Object.assign(new Fault(429,'This build reached its source edit safety limit. Pending work is saved for resume.'),{code:'BUILD_SOURCE_PAUSED'});
    throw sourcePause;
   }
   try{const next=updateWebProject({source:editingSource??(await store.revision(turn.base))?.source??EMPTY_SOURCE,modules:editingModules},payload,{newProject:!turn.base});editingSource=next.source;editingModules=next.modules;if(next.stageOnly){candidate=null;stagedModules=true;turn.checkpoint={...turn.checkpoint,version:1,webImportUrls:[...webImportUrls],originalPrompt:turn.checkpoint?.originalPrompt??turn.prompt,source:editingSource,modules:editingModules,dataSelection:turn.dataSelection??null,dataVersion:initialDataVersion,stagedModules:true};await saveEvidenceCheckpoint();return {ok:true,stageOnly:true,previewChanged:false,requiresCheckedUpdate:true,guidance:'Module staged. Before writing App.tsx, make sure the preparation returns the rows, filtered series and totals the dashboard needs. Keep filtering, joins and aggregation in the preparation. App.tsx should query the verified datasets and render the prepared outputs. Submit a checked update to finish.'}}stagedModules=false;payload={source:editingSource}}catch(e){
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
   candidate=null;
   if(coveragePlanId){
    const {verified,definitions}=await scopedInputs();
    const prior=await store.revision(turn.base);
    const reads=inspectUploadedReads(projectSource(payload.source,editingModules));
    const names=[...new Set(reads.queries.map(q=>q.name))];
    const diagnostics=coverageBindingDiagnostics(
     names,verified,definitions,
     literalUploadedDatasetNames(projectSource(prior?.source??'',webModules(prior))),reads.unresolvedHelpers
    );
    for(const name of names){
     const dataset=definitions.find(d=>d.name===name);
     if(dataset?.kind==='combined'&&!dataset.comparison&&(dataset.spec.inputs??[]).some(i=>i.pivot)&&(!verified.has(name)||verified.size!==1))
      diagnostics.push('Verify the assembled comparison for each requested source before using '+name+'. Recompose after correcting missing mappings.');
    }
    if(diagnostics.length)return {ok:false,blockedBy:'coverage-bindings',diagnostics};
   }
   const uploadDiagnostics=await checkUploadedSources(payload.source,editingModules);
   if(uploadDiagnostics.length){
    if(!connectedReads.size&&!literalUploadedDatasetNames(projectSource(payload.source,editingModules)).length)acquisitionActive=true;
    candidate=null;repairDiagnostics=uploadDiagnostics;lastRejection=new Error(repairDiagnostics.join('\n'));
    event(turn,{type:'diagnostics',diagnostics:repairDiagnostics});
    if(sourceBudget.checked(false))sourcePause=Object.assign(new Fault(429,'Several consecutive data-provenance checks failed. Pending work is saved for resume.'),{code:'BUILD_SOURCE_PAUSED'});
    return {ok:false,...(sourcePause?{resumeRequired:true}:{}),blockedBy:'uploaded-data',diagnostics:repairDiagnostics,previewChanged:false,remainingRepairs:sourceBudget.remainingRepairs};
   }
   event(turn,{type:'activity',text:`Validating candidate ${attempts}`});
   const diagnostics=policy.ok?[]:policy.diagnostics;
   const build=diagnostics.length?{ok:false,diagnostics}:await compileCandidate(payload.source,{signal:controller.signal,modules:editingModules});
   if(build.ok){try{await store.checkRecordSchemas(turn.artefact,build.recordSchemas??{})}catch(e){build.ok=false;build.diagnostics=[e.message]}}
   const exhausted=sourceBudget.checked(build.ok);
   progress.checkResult(build.ok);
   if(build.ok){
    advanced();candidate={source:payload.source,build};stagedModules=false;lastRejection=null;repairDiagnostics=[];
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
 let layoutDecision=null;const rawInvoke=context.invoke;context.invoke=async(...args)=>{try{const result=await rawInvoke(...args);return sparkKind==='web'&&result&&typeof result==='object'?{...result,authoringPhase:unplannedSave&&!coveragePlanId?'plan':acquisitionActive?'acquire':'build'}:result}catch(e){if(e instanceof PresentationDecision){layoutDecision=e;controller.abort(e);throw e}throw e}};
 const guardedTools=terminalToolGuard(context.invoke,error=>{progress.block(error);void event(turn,{type:'terminal-tool-error',code:error.code,text:error.message,retryable:false});controller.abort(error)});
 context.invoke=serialTools(async(operation,payload)=>{
  if(nativeBoundary.closed||nativeComplete)throw new Fault(409,'The native request is being applied');
  const {__completeNativeCall,...input}=payload??{};
  const previous=candidate;
  const result=await guardedTools(operation,input);
  if(__completeNativeCall&&['presentation','workbook'].includes(sparkKind)&&candidate&&candidate!==previous&&result?.ok&&
     !lastRejection&&!documentPlanRejection&&!recovery?.unresolved&&!controller.signal.aborted){
   await nativeBoundary.accept(__completeNativeCall,async()=>{
    turn.checkpoint.nativeRequestComplete=true;
    try{await saveEvidenceCheckpoint()}catch(error){delete turn.checkpoint.nativeRequestComplete;throw error}
    nativeComplete=true;
   });
  }
  if(turn.automaticContinuation&&operation==='update'&&result?.ok===false){
   const reason=JSON.stringify([result.blockedBy,result.diagnostics]);
   if(blockers.has(reason)){
    sourcePause=Object.assign(new Fault(409,'Build paused: the same check failed again. '+(result.diagnostics?.[0]??result.blockedBy??'Review the pending edit.')),{code:'BUILD_SOURCE_PAUSED'});
    controller.abort(sourcePause);throw sourcePause;
   }
   blockers.add(reason);
  }
  progress.toolResult(operation,result);
  if(nativeComplete&&__completeNativeCall)progress.accept({type:'tool_execution_end',toolCallId:__completeNativeCall,isError:false});
  return sourceTrustResult(operation,result)});
 try{
  if(recovery?.ref){const restored=await recovery.restore();if(restored&&!nativeComplete){nativeProject=restored;candidate={source:JSON.stringify({format:'spark-native-project-v1',pending:true}),build:{kind:'presentation',project:restored,code:'',map:'',recordSchemas:{},versions:{office:restored.toolchain}}}}}
  if(dataDecision&&sparkKind==='web'){
   await dataAcquisition.bindApproved(turn.user,turn.artefact,dataDecision);
   await refreshCoverage();
  }
  if(mode==='pi'&&sparkKind==='web'){
   const attached=(await artefactFiles.list(turn.user,turn.artefact)).files;
   hasAttachedFiles=attached.length>0;pdfFiles=attached.filter(file=>file.format==='pdf');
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
   if(sparkKind==='web'&&editingSource!==null&&!stagedModules){
    if(repairDiagnostics.length)lastRejection=Object.assign(new Error(repairDiagnostics.join('\n')),{code:'BUILD_SOURCE_PAUSED'});
    else await context.invoke('update',{source:editingSource});
   }
  }
  if(mode==='seed'){
   if(!seeds[turn.artefact])throw new Fault(400,'This connected Spark requires a Pi request');
   event(turn,{type:'activity',text:'Deterministic fixture example (not model generation)'});
   await context.invoke('update',{source:seeds[turn.artefact]});
  }else if(!nativeComplete){
   let session=pool.sessions.get(`${turn.user}:${turn.artefact}`);if(session&&((session.chatId??'original')!==(turn.chatId??'original')||turn.model&&session.modelId!==turn.model.id))session=null;
   const token=session&&!session.rpc.failure?session.token:randomBytes(32).toString('hex');
   toolContexts.set(token,context);
   const pricing=authoringModels.pricing(buildModel);
   session=await pool.create(turn.user,turn.artefact,token,buildModel,sparkKind,turn.chatId);
   const fresh=await session.rpc.command('new_session');
   if(fresh?.cancelled)throw Error('Pi could not start a fresh turn session');
   const priorChat=recentAuthoringChat(authoringChat,turn.id);
   let usage;
   const [state,rates]=await Promise.all([session.rpc.command('get_state'),pricing]);
   event(turn,{type:'agent-guidance',version:AGENT_GUIDANCE_VERSION});
   event(turn,{type:'pi-isolation',executor:containerEngine().engine,upstreamModel:session.model});
   event(turn,{type:'model',model:state?.model?`${state.model.provider}/${state.model.id}`:'configured Pi default'});
   const runPrompt=async message=>{
    let providerPause;
    if(nativeComplete)return;
    const prompting=session.rpc.prompt(message,{timeout:()=>authoringTurnBudget(buildModel??{})-(Date.now()-turn.started),signal:controller.signal,onEvent:e=>{
    if(e.type==='message_end'&&e.message?.role==='assistant'){
     const next=addAuthoringUsage(usage,e.message.usage,rates);
     if(next!==usage){usage=next;event(turn,{type:'turn-usage',usage})}
    }
    if(nativeComplete)return;
    if(!dataAuthoring)nativeBoundary.observe(e);
    progress.accept(e);
    if(e.type==='message_end'&&e.message?.role==='assistant')providerPause=e.message.stopReason==='error'?temporaryProviderBudgetPause(buildModel?.provider,e.message.errorMessage):null;
    if(e.type==='tool_execution_start')event(turn,{type:'activity',text:e.toolName});
    if(e.type==='message_end'&&e.message?.role==='assistant'&&e.message?.stopReason==='error'){lastRejection=new Error(e.message.errorMessage??'Model request failed');event(turn,{type:'provider-error',text:lastRejection.message})}
    if(e.type==='message_end'&&e.message?.role==='assistant'&&e.message?.stopReason==='length'){progress.status('The response ran out of room. Preparing a complete update');lastRejection=new Error('Model output token limit reached before a complete source update was produced');event(turn,{type:'output-limit',text:lastRejection.message})}
   }});
    if(dataAuthoring)await prompting;
    else await Promise.race([prompting,nativeBoundary.completed]);
    if(nativeComplete){
     toolContexts.delete(token);
     await context.invoke.drain();
     if(pool.sessions.get(session.key)===session)pool.sessions.delete(session.key);
     // Wind down this model session independently of revision promotion.
     if(session.name)void session.rpc.stop().catch(()=>{}).finally(()=>{session.rpc.close();return pool.cleanup(session)}).catch(()=>{});
     return;
    }
    if(providerPause&&!candidate)throw providerPause;
   };
   const continuation=sparkKind==='workbook'?`Continue the paused workbook. Original request: ${turn.checkpoint?.originalPrompt}. Read read_source and inspect_workbook to see retained pending files. Continue only missing edits; do not recreate completed sheets.`:sparkKind==='presentation'?`Continue the paused presentation without restarting completed preparation. Original request: ${turn.checkpoint?.originalPrompt}. User layout direction: ${recovery?.state?.userDirection??'continue the saved work'}. Use read_source.prepared. If status is assembling, continue only missing batches/notes with append_presentation_elements/set_presentation_notes, then finish_presentation; accepted batches are retained. Otherwise use presentation_recovery to inspect and patch/retry the durable draft. Do not recreate a rejected deck from memory. Active base revision ${turn.base??'none'}.`:`Continue the paused request without restarting completed research. Original request: ${turn.checkpoint?.originalPrompt}. The pending source and data selection have been restored; use read_source to inspect that pending source (not the unchanged preview). Continue from the session history, correct any incomplete work, and finish the update. ${stagedModules?'Data modules were staged. Finish one working slice of the interface and submit its App.tsx as a checked update before expanding the build. Load any displayed connected records through the SDK at runtime. ':''}For uploaded data, verify saved dataset bindings before updating. Saved diagnostics: ${JSON.stringify(repairDiagnostics)}. Active base revision ${turn.base??'none'}.`;
   const comparisonWorkflow=comparisonRequired&&coveragePlanId?' For mixed-format sources, compose_uploaded_dataset can assemble the selected measures across original extracts. Bind the combined dataset for each required subject and read it in the dashboard.':comparisonRequired?' This request requires prepare_report_comparison before update_artefact. First use collect_candidate_fields across all reports with two or three concepts from the brief. Assess the returned inventories together for common measures and relevant single-source fields, considering definition, units, period and reporting scope. Then start plan_file_extraction with the selected fields, target dataset name and source subjects. Use fieldId on searches and captures to record coverage. Resolve every planned field. Record unavailable or incompatible with a reason only after searching and inspecting candidates. A missing extract does not establish absence. Reuse available saved table extracts. For missing counterparts, search one exact metric phrase at a time, e.g. search net sales and turnover in separate calls. Preview and save table candidate IDs using lower-case dataset names. Inspect exact series and periods with prepare_report_comparison({datasets:[...]}) and validate the checklist before writing any source. Use one exact shared period instead of a range. When the brief leaves the year open, use the most recent shared period. The successful tool saves a combined dataset. Read its returned dataset name with useQuery({dataset:"uploaded-file",name:"report_comparison",limit:100}) to build the comparison table. Each row includes measure, period, subject, display, value, unit, currency and basis. Read display after checking its type. Individual verified cell queries remain available. Use a simple side-by-side table first. Leave supporting extracts with unverified units or scope in Datasets.':'';
   if(buildPlan?.review.status==='blocked'){
    buildPlan={...buildPlan,review:{...buildPlan.review,status:'queued',repairs:0}};
    await savePlan();
   }
   const planGuide=sparkKind==='web'?WEB_PLAN_GUIDANCE:'';
   await runPrompt(priorChat+planGuide+(planReply?'User clarification on the blocked step: '+planReply+' ': '')+(buildPlan?'Saved plan: '+JSON.stringify(buildPlan)+' ': '')+'Current date: '+new Date().toISOString().slice(0,10)+'. '+decisionGuidance(dataDecision)+(explicitReview?'Downloads are restricted. Use acquire_data plan and propose to open the actual review card from retained evidence. ':'')+'For latest results verify reporting dates from current sources; do not assume a year from model memory. '+(turn.resumeOf?continuation+comparisonWorkflow:`Active base revision ${turn.base??'none'}. Re-read current source; prior session context may be stale.${comparisonWorkflow} Request: ${turn.prompt}`));
   if(sparkKind==='web'&&!buildPlan&&!candidate&&!attempts&&turn.events.some(e=>e.type==='output-limit')&&
     authoringTurnBudget(buildModel??{})-(Date.now()-turn.started)>20000){
    await runPrompt('Your previous response hit the output limit before editing. Reassess the request against the current source. Try a targeted patch for one cohesive change. If separate checked milestones are needed, create web_build_plan with the reason, then complete the first small patch. Avoid regenerating the entire app.');
   }
   for(let pass=0;buildPlan&&!['blocked','checked'].includes(buildPlan.review.status)&&pass<8&&!sourcePause&&!modelPause&&
      !controller.signal.aborted&&authoringTurnBudget(buildModel??{})-(Date.now()-turn.started)>15000;pass++){
    const previous=buildPlan;
    await runPrompt('Continue the saved Web App plan in order. Check only the next step or complete final verification by reusing recorded passing evidence and checking outstanding requirements and cross-step interactions. If verification flags a correctable issue, use repair and fix the affected step. Current plan: '+JSON.stringify(buildPlan));
    if(previous===buildPlan)break;
   }
   if(buildPlan&&buildPlan.review.status!=='checked'){
    const reason=buildPlan.review.status==='blocked'?buildPlan.review.evidence:'Your checked plan steps are saved. Resume to continue the remaining work.';
    throw Object.assign(Error(reason),{code:'BUILD_SOURCE_PAUSED'});
   }
   if(!coveragePlanId&&failedWebDownloads.size&&acquisitionActive&&!downloadRestriction(requestIntent)&&!sourcePause&&!modelPause&&!controller.signal.aborted&&authoringTurnBudget(buildModel??{})-(Date.now()-turn.started)>20000){
    await event(turn,{type:'acquisition-recovery',reason:'unplanned-web-failure'});
    await runPrompt('The requested data is still missing after an original failed. Declare the missing requirement in acquire_data plan, then try unused original sources and recover by a different search route. Continue the original request.');
   }
   if(coveragePlanId&&acquisitionActive&&!downloadRestriction(requestIntent)&&!sourcePause&&!modelPause&&!controller.signal.aborted){
    const state=await dataAcquisition.state(turn.user,turn.artefact);
    if(state.plan?.id===coveragePlanId&&state.receipts.length&&!state.originals?.length&&state.plan.requirements.length>1&&state.plan.requirements.every(r=>!r.shortlist?.length&&!r.fileIds?.length)&&!state.proposals.some(p=>p.planId===coveragePlanId&&p.status==='pending')&&authoringTurnBudget(buildModel??{})-(Date.now()-turn.started)>20000){
     await event(turn,{type:'acquisition-recovery',reason:'observed-sources-need-ranking'});
     await runPrompt('Search results were found, but no original was ranked or attached. Continue gathering evidence before attempting source edits. Submit one acquire_data plan call at expectedVersion '+state.version+' with requirements:[{id,label,urls:[...],shortlist:[{url,reason}]}] for the matching items. Use exact search-result URLs and retain existing IDs. Inspect and extract the strongest relevant originals. If PI is choosing the subjects, establish that each can supply the requested measure before committing to the selection.');
    }
    const routes=(await acquisitionWorkflow()).nextActions.filter(a=>['assess-alternatives','search-alternatives'].includes(a.stage));
    if(routes.length&&!state.proposals.some(p=>p.planId===coveragePlanId&&p.status==='pending')&&authoringTurnBudget(buildModel??{})-(Date.now()-turn.started)>20000){
     await event(turn,{type:'acquisition-recovery',reason:'unused-alternative-routes'});
     await runPrompt('Continue the original request. Some missing items still have unexplored source routes. Use acquire_data recover for each requirement with a targeted search query and follow credible originals. Preserve completed extracts. '+JSON.stringify(routes).slice(0,8000));
    }
   }
   if((unplannedSave||inspectedCapture)&&acquisitionActive&&!explicitReview&&!sourcePause&&!modelPause&&!controller.signal.aborted&&authoringTurnBudget(buildModel??{})-(Date.now()-turn.started)>20000){
    const inventory=await artefactFiles.list(turn.user,turn.artefact);
    const saved=inventory.datasets.map(d=>({dataset:d.name,fileId:d.fileId,columns:d.spec?.columns.map(c=>c.key)}));
    await event(turn,{type:'acquisition-recovery',reason:unplannedSave?'saved-extracts-need-coverage':'inspected-source-needs-extraction'});
    await runPrompt((inspectedCapture?'You inspected an original with this actionable capture: '+JSON.stringify(inspectedCapture)+'. Preview and save a relevant selection. ':'')+'Finish the original request. First use acquire_data to plan any undeclared requirements from the request and bind each using actual saved column keys. Use fileIds for originals already in this Spark. As soon as coverage is verified, a requested view still requires a checked source update. Saved extracts: '+JSON.stringify(saved).slice(0,12000));
   }
   if(requestedView&&coveragePlanId&&!acquisitionActive&&!candidate&&!sourcePause&&!modelPause&&!controller.signal.aborted&&authoringTurnBudget(buildModel??{})-(Date.now()-turn.started)>20000){
    await event(turn,{type:'acquisition-recovery',reason:'requested-view-missing'});
    await runPrompt('The requested view has no checked source update yet. Your datasets are saved. Use update_artefact to build the requested interface over those datasets. Only a passing checked update creates the preview.');
   }
   if(explicitReview&&!sourcePause&&!modelPause&&!controller.signal.aborted&&acquisitionActive){
    const state=await dataAcquisition.state(turn.user,turn.artefact);
    if(!state.proposals.some(p=>p.planId===coveragePlanId&&p.status==='pending')&&authoringTurnBudget(buildModel??{})-(Date.now()-turn.started)>20000){
     await event(turn,{type:'acquisition-recovery',reason:'requested-review-card-missing'});
     await runPrompt('The requested host review card is missing. Call acquire_data inspect, then plan if necessary, then propose with raw readings and retained receipt IDs. The host displays the decision. If evidence is insufficient, explain that gap. Do not present provisional figures or a mock card in chat.');
    }
   }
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
   if(!nativeComplete){const stats=await session.rpc.command('get_session_stats');event(turn,{type:'usage',stats})}
  }
  if(turn.dataSelection){const a=await store.artefact(turn.artefact);if((turn.dataSelection.dataMode??a.dataMode??'live')==='snapshot')turn.dataSelection.snapshot=await captureSnapshot(gateway,store,turn.user,turn.artefact,turn.dataSelection,controller.signal);}
  await progress.complete();await eventQueues.get(turn.id);if((await store.getTurn(turn.id))?.status!=='running')return;
  if(dataAuthoring&&(!dashboardEdit||dashboardCandidate||coveragePlanId)){
   if(coveragePlanId)await refreshCoverage();
   const acquisition=await dataAcquisition.state(turn.user,turn.artefact),incomplete=incompleteAcquisition(acquisitionActive,{...acquisition,proposals:acquisition.proposals.filter(p=>p.planId===coveragePlanId)});
   if(!incomplete&&requestedView&&!candidate&&(coveragePlanId||needsCoveragePlan)&&!acquisition.proposals.some(p=>p.planId===coveragePlanId&&p.status==='pending')){
    const detail='The requested view was not built. Saved extractions are available in Datasets. No dashboard update was applied.';
    progress.rejectAnswer(detail);throw new Fault(409,detail);
   }
   if(incomplete){const coverage=coveragePlanId?(await acquisitionWorkflow()).coverage:[];
    const remaining=coverage.filter(item=>item.status==='open').map(item=>item.label);
    const saved=coverage.filter(item=>item.status==='covered').map(item=>item.binding.dataset);
    const detail=incomplete+(saved.length?' Verified datasets: '+[...new Set(saved)].join(', ')+'.':'')+(remaining.length?' Still needed: '+remaining.join(', ')+'.':'');
    progress.rejectAnswer(detail);await event(turn,{type:'acquisition-incomplete',verifiedDatasets:acquisition.verifiedDatasets?.map(item=>item.name)??[]});throw new Fault(409,detail)}
  }
  if(dashboardCandidate&&!lastRejection){
   for(const card of dashboardCandidate.cards)for(const proof of card.evidence)await discussion.verify(turn.user,turn.artefact,proof,controller.signal);
   await store.recordTransaction(turn.artefact,turn.user,async c=>{
    await store.authorize(turn.user,turn.artefact,'edit',c);
    if(controller.signal.aborted||(await store.getTurn(turn.id))?.status!=='running')throw new Fault(409,'Dashboard edit cancelled');
    const live=await currentDashboard(c);
    if(live.version!==dashboardCandidate.expectedVersion)throw new Fault(409,'Dashboard changed while Pi was editing. Try again.');
    await store.recordWrite('operation','',dashboardKey,{version:live.version+1,cards:dashboardCandidate.cards},c);
   });
   turn.outcome='data';const finished=await store.finishTurn(turn,'succeeded');
   if(finished?.status==='succeeded')await store.message(turn.user,editBucket(turn.artefact,turn.chatId),{id:turn.id+':assistant',role:'assistant',...progress.result(),text:progress.result().text.trim()||'Updated the dashboard cards.',outcome:'data',turnId:turn.id});
   return;
  }
  if(stagedModules&&!candidate&&!lastRejection)throw Object.assign(new Fault(409,'Data logic is saved as pending work. Resume to finish and check the interface before it can be shown.'),{code:'BUILD_SOURCE_PAUSED'});
  if(!candidate&&!lastRejection&&!documentPlanRejection&&attempts===0&&progress.result().text.trim()){
   turn.outcome=turn.dataSelection||turn.uploadedDataChanged?'data':'answer';turn.durationMs=Date.now()-turn.started;
   await store.authorize(turn.user,turn.artefact,'view');const finished=await store.finishTurn(turn,'succeeded');
   if(finished?.status==='succeeded')await store.message(turn.user,editBucket(turn.artefact,turn.chatId),{id:turn.id+':assistant',role:'assistant',...progress.result(),outcome:turn.outcome,turnId:turn.id,revision:turn.base,durationMs:turn.durationMs+(turn.started-(turn.activityStarted??turn.started))});return;
  }
  if(layoutDecision)throw layoutDecision;
  if(recovery?.unresolved)await recovery.decision();
  if(documentPlanRejection)throw documentPlanRejection;
  if(lastRejection&&['presentation','workbook'].includes(sparkKind))throw lastRejection;
  if(!candidate)throw lastRejection??new Error('No valid source candidate produced. Inspect diagnostics or Pi configuration.');
  if(sparkKind==='web'){
   const diagnostics=await checkUploadedSources(candidate.source,editingModules);
   if(diagnostics.length)throw new Error(diagnostics.join('\n'));
  }
  if(sparkKind==='presentation')await documentPlans.assertProject(turn.user,turn.artefact,candidate.build.project);
  if(['presentation','workbook'].includes(sparkKind))for(const file of candidate.build.project.files)await (sparkKind==='workbook'?workbooks:presentations).assertFile(turn.user,turn.artefact,file);
  if(nativeComplete){
   await store.authorize(turn.user,turn.artefact,'edit');
   if(controller.signal.aborted)throw new Fault(409,'Native request cancelled');
   if(((await store.artefact(turn.artefact)).dataVersion??0)!==initialDataVersion)throw new Fault(409,'Source settings changed before the native request could be applied');
  }
  const revision=await store.commit(turn.artefact,turn.base,candidate.source,candidate.build,turn.id,{dataSelection:turn.dataSelection,user:turn.user});
  await event(turn,{type:'preview-ready',revision:revision.id,timeToCheckedBuildMs:(turn.events.find(e=>e.type==='build')?.at??Date.now())-turn.started,timeToPreviewReadyMs:Date.now()-turn.started});
  if(sparkKind==='presentation')await documentCoherence.schedule(turn.user,turn.artefact);
  turn.revision=revision.id;turn.durationMs=Date.now()-turn.started;await store.finishTurn(turn,'succeeded');
  await store.message(turn.user,editBucket(turn.artefact,turn.chatId),{id:turn.id+':assistant',role:'assistant',...progress.result(),text:nativeComplete?'Your checked '+(sparkKind==='workbook'?'spreadsheet':'presentation')+' changes are ready in Preview.':progress.result().text||(mode==='seed'?'Validated fixture example ready. This example is deterministic; use Pi mode for model generation.':'Your changes are now visible in the preview.'),turnId:turn.id,outcome:'edit',revision:revision.id,durationMs:turn.durationMs+(turn.started-(turn.activityStarted??turn.started)),timings:candidate.build.timings});
 }catch(e){
  e=guardedTools.failure??layoutDecision??sourcePause??modelPause??e;if(guardedTools.failure)turn.failure={code:e.code,retryable:false,requiresSetup:true};
  if((['BUILD_TIMEOUT','PRESENTATION_DECISION','BUILD_SOURCE_PAUSED','BUILD_MODEL_REQUEST_PAUSED'].includes(e.code))&&!guardedTools.failure){
   controller.abort();await context.invoke.drain();progress.pause();await progress.flush();await eventQueues.get(turn.id)?.catch(()=>{});
   turn.checkpoint={version:1,webImportUrls:[...webImportUrls],originalPrompt:turn.checkpoint?.originalPrompt??turn.prompt,source:editingSource,modules:editingModules,dataSelection:turn.dataSelection??null,dataVersion:initialDataVersion,...(sparkKind==='web'?{stagedModules}:{}),...(repairDiagnostics.length?{repairDiagnostics}:{}),...(e.code==='BUILD_SOURCE_PAUSED'?{sourceRepairPaused:true}:{}),...(e.code==='BUILD_MODEL_REQUEST_PAUSED'?{modelRequestPaused:true,...(e.modelRetryAt?{modelRetryAt:e.modelRetryAt}:{})}:{}),...(nativeProject?{project:nativeProject}:{}),...(recovery?.ref?{presentationDraft:recovery.ref}:{}),...(research?.entries?.length?{presentationSources:research.id}:{}),...(e.code==='PRESENTATION_DECISION'?{presentationDecision:e.decision}:{}),...(turn.checkpoint?.presentationReply?{presentationReply:turn.checkpoint.presentationReply}:{})};turn.resumable=true;
   if(buildPlan){
    turn.checkpoint.buildPlan=buildPlan;
    turn.checkpoint.checkedPlanDraft=checkedPlanDraft;
    if(planReply)turn.checkpoint.planReply=planReply;
    if(checkedPlanDraft)Object.assign(turn.checkpoint,checkedPlanDraft,{stagedModules:false,repairDiagnostics:[]});
   }
   if(uploadedSourceFiles.size)turn.checkpoint.uploadedSourceFiles=[...uploadedSourceFiles];
   turn.checkpoint.acquisitionActive=acquisitionActive;turn.checkpoint.coveragePlanId=coveragePlanId;turn.checkpoint.originalsOnly=originalsOnly;turn.checkpoint.needsCoveragePlan=needsCoveragePlan;turn.checkpoint.unplannedSave=unplannedSave;
   if(sourceEvidenceSeen)turn.checkpoint.sourceEvidenceSeen=true;
  if(connectedReads.size)turn.checkpoint.connectedReads=[...connectedReads.values()];
   if(pdfReviewFiles.size)turn.checkpoint.pdfReviewFiles=[...pdfReviewFiles];
   if(comparisonPlan)turn.checkpoint.comparisonPlan=comparisonPlan;

   if(e.code==='PRESENTATION_DECISION'){progress.status('Your layout choice is needed');await progress.flush()}await store.finishTurn(turn,'paused',e.message);const key=`${turn.user}:${turn.artefact}`,pausedSession=pool.sessions.get(key);if(pausedSession?.rpc.failure&&pausedSession.name){pool.sessions.delete(key);await pool.cleanup(pausedSession)}
   if(!stopping&&mode==='pi'&&canAutoContinue(turn,e.code,{progress:madeProgress})){
    try{
     const decisionPending=!!layoutDecision||!!turn.checkpoint.presentationDecision||!!(coveragePlanId&&(await dataAcquisition.state(turn.user,turn.artefact)).proposals.some(p=>p.status==='pending'&&p.planId===coveragePlanId));
     if(decisionPending)return;
     const next=await store.turn(turn.user,turn.artefact,'Continue from saved work','automatic-'+turn.id,{
      resumeOf:turn.id,automaticContinuation:true,expectedBase:turn.base,modelSelection:{version:turn.modelPreferenceVersion,model:turn.model}});
     if(!next.duplicate)continuation=next.turn;
    }catch(err){if(![403,404,409,429].includes(err.status))console.error('Automatic continuation unavailable',err.name)}
   }
   return;
  }
  if(attempts>0&&!guardedTools.failure)progress.applicationFailed();
  await progress.flush().catch(()=>{});await eventQueues.get(turn.id)?.catch(()=>{});
  try{const current=await store.getTurn(turn.id);if(current?.status==='running'){await store.finishTurn(turn,'failed',e.message);await store.message(turn.user,editBucket(turn.artefact,turn.chatId),{id:turn.id+':assistant',role:'assistant',text:guardedTools.failure?terminalFailureMessage(e):failureMessage(e.message),outcome:'failed',activity:progress.result().activity,turnId:turn.id,revision:turn.base})}}catch{console.error('Unable to persist turn outcome; reconcile from durable state after recovery')}
 }finally{controller.abort();progress.dispose();turnBus.emit(turn.id);eventQueues.delete(turn.id);controllers.delete(turn.id);for(const [k,v]of toolContexts)if(v.turn.id===turn.id)toolContexts.delete(k);
  if(continuation){const task=processTurn(continuation,'pi');processing.add(task);task.finally(()=>processing.delete(task))}
 }

}
async function processPresentationImport(turn,input){
 const controller=new AbortController();controllers.set(turn.id,controller);
 try{await event(turn,{type:'activity',text:'Checking the uploaded presentation'});const update=await presentations.build(turn.user,turn.artefact,turn.base,{operation:'import',...input},{signal:controller.signal});if(controller.signal.aborted||(await store.getTurn(turn.id))?.status!=='running')return;const revision=await store.commit(turn.artefact,turn.base,update.candidate.source,update.candidate.build,turn.id);await store.message(turn.user,editBucket(turn.artefact,turn.chatId),{id:turn.id+':assistant',role:'assistant',text:'Your presentation is saved and ready to preview.',turnId:turn.id,outcome:'edit',revision:revision.id});}
 catch(e){if((await store.getTurn(turn.id))?.status==='running'){await store.finishTurn(turn,'failed',e.message);await store.message(turn.user,editBucket(turn.artefact,turn.chatId),{id:turn.id+':assistant',role:'assistant',text:'The presentation was not imported: '+e.message,turnId:turn.id,outcome:'failed',revision:turn.base})}}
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
  if((await store.getTurn(turn.id))?.status!=='running')return;turn.outcome='review';const finished=await store.finishTurn(turn,'succeeded');if(finished?.status==='succeeded')await store.message(turn.user,editBucket(turn.artefact,turn.chatId),{id:turn.id+':assistant',role:'assistant',text,outcome:'review',review,turnId:turn.id,revision:turn.base,durationMs:Date.now()-turn.started});
 }catch(e){await progress.flush().catch(()=>{});if((await store.getTurn(turn.id))?.status==='running'){await store.finishTurn(turn,'failed',e.message);await store.message(turn.user,editBucket(turn.artefact,turn.chatId),{id:turn.id+':assistant',role:'assistant',text:'The review could not finish: '+e.message+'. Your Spark was not changed.',outcome:'review',turnId:turn.id,revision:turn.base})}}
 finally{controller.abort();progress.dispose();if(association)await frames.revoke(session,association.binding).catch(()=>{});controllers.delete(turn.id);turnBus.emit(turn.id);eventQueues.delete(turn.id)}
}

async function processActivation(turn,revision){
 const controller=new AbortController();controllers.set(turn.id,controller);
 try{
  const checkedCompiler=async(source,options)=>{const a=await store.artefact(turn.artefact),policy=a?.sourceArtefact==='knowledge'?connectedSourcePolicy(projectSource(source,options?.modules)):{ok:true};return policy.ok?compileCandidate(source,options):policy};
  const nativeKind=(await store.artefact(turn.artefact))?.kind;const native=['presentation','workbook'].includes(nativeKind);
  const activated=native?await (nativeKind==='workbook'?workbooks:presentations).restore(turn,revision,{signal:controller.signal}):await activateHistoricalRevision(store,turn,revision,checkedCompiler,{signal:controller.signal,onActivity:text=>event(turn,{type:'activity',text})});
  await eventQueues.get(turn.id);turn.revision=activated.id;await store.finishTurn(turn,'succeeded');
  await store.message(turn.user,editBucket(turn.artefact,turn.chatId),{id:turn.id+':assistant',role:'assistant',text:native?'The earlier document is active. Later versions remain in history.':`Historical revision ${revision.slice(0,9)} activated as a new validated draft. Saved scenarios and settings are unchanged.`,revision:activated.id});
 }catch(e){try{if((await store.getTurn(turn.id))?.status==='running'){await store.finishTurn(turn,'failed',e.message);await store.message(turn.user,editBucket(turn.artefact,turn.chatId),{id:turn.id+':assistant',role:'assistant',text:'Activation did not replace your preview: '+e.message,revision:turn.base})}}catch{console.error('Unable to persist activation outcome; reconcile from durable state after recovery')}}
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
   if(path==='/api/review-tracker'&&req.method==='POST'){
    const {artefact,action,...input}=await readBody(req,12000);
    if(action==='save'){await reviewTracker.save(user,artefact,input);return json(res,200,{saved:true})}
    if(action!=='inspect')throw new Fault(400,'Unknown review action');
    return json(res,200,await reviewTracker.inspect(user,artefact));
   }
   if(path==='/api/preparation-review'&&req.method==='POST'){const {artefact,action,id,revision}=await readBody(req,2000);if(action==='progress')return json(res,200,await preparationReview.progress(user,artefact,id,revision));return json(res,200,action==='explain'?await preparationReview.explain(user,artefact,id):await preparationReview.inspect(user,artefact))}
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
     const result=await readChartWithModel({png,selection:{fileId:input.fileId,page:input.page,region:input.region},signal:AbortSignal.timeout(45000)});
     await scopeForCheck(user,input.artefact);
     await store.authorize(user,input.artefact,'edit');
     return json(res,200,await artefactFiles.visionCache(user,input.artefact,input,result));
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
   if(path==='/api/file-datasets/warnings'&&req.method==='POST'){
    const {artefact,name,offset,version}=await readBody(req);
    await scopeForCheck(user,artefact);
    return json(res,200,await artefactFiles.query(user,artefact,{dataset:'uploaded-file',name,limit:1},undefined,undefined,false,{offset,version}));
   }
   if(path==='/api/html-source-document'&&req.method==='POST'){
    const {artefact,...input}=await readBody(req);
    return json(res,200,await artefactFiles.htmlDocument(user,artefact,input));
   }
   if(path==='/api/html-source-review'&&req.method==='POST'){
    const {artefact,...input}=await readBody(req,256*1024);
    return json(res,200,await artefactFiles.htmlReview(user,artefact,input));
   }
   if(path==='/api/file-datasets/suggest'&&req.method==='POST'){
    const input=await readBody(req);return json(res,200,await artefactFiles.suggestRecipe(user,input.artefact,input));
   }
   if(path==='/api/data-acquisition'&&req.method==='GET')return json(res,200,await dataAcquisition.inspect(user,url.searchParams.get('artefact')));
   if(path==='/api/data-acquisition'&&req.method==='POST'){await editor(session);const {artefact,...input}=await readBody(req,2000);if(await store.experimentBusy(artefact))throw new Fault(409,'Wait for the active request before deciding.');return json(res,200,await dataAcquisition.decide(user,artefact,input));}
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
   if(path==='/api/admin/models/catalog'&&req.method==='POST'){await administration.require(user);return json(res,200,await modelSettings.catalog(user,await readBody(req)))}
   if(path==='/api/admin/models'&&req.method==='GET')return json(res,200,await modelSettings.view(user));
   if(path==='/api/admin/models'&&req.method==='POST'){
    await administration.require(user);
    if((identity||store.kind!=='file')&&!adminConfig.vaultKey)throw new Fault(503,'Configure the durable connector vault key before saving credentials');
    return json(res,200,await modelSettings.save(user,await readBody(req)));
   }
   if(path==='/api/admin/authentication'&&req.method==='GET')return json(res,200,await authentication.view(user,session));
   if(path==='/api/admin/authentication'&&req.method==='POST'){const result=await authentication.mutate(user,session,await readBody(req));await syncAuthentication();return json(res,200,result)}
   if(path==='/api/admin/connector-inventory'&&req.method==='POST'){const input=await readBody(req);if(!input||Object.keys(input).some(k=>k!=='connectorId'))throw new Fault(400,'Connector required');return json(res,200,await connectorRegistry.reviewInventory(user,input.connectorId))}
   if(path==='/api/admin/connector-key'&&req.method==='POST'){await administration.require(user);if((identity||store.kind!=='file')&&!adminConfig.vaultKey)throw new Fault(503,'Configure the durable connector vault key before saving credentials');const input=await readBody(req);if(!input||input.connectorId!=='exa'||Object.keys(input).some(k=>!['connectorId','apiKey','expectedVersion'].includes(k)))throw new Fault(400,'Invalid service-key settings');const result=await exaService.configure(input,c=>administration.require(user,c));await administration.recordAudit(user,'exa','service-credentials');return json(res,200,result)}
   if(path==='/api/admin/oauth'&&req.method==='POST'){await administration.require(user);if((identity||store.kind!=='file')&&!adminConfig.vaultKey)throw new Fault(503,'The operator must configure the durable connector vault key before saving credentials');const input=await readBody(req);if(!input||Object.keys(input).some(k=>!['connectorId','clientId','clientSecret','expectedVersion'].includes(k)))throw new Fault(400,'Invalid OAuth application settings');const result=await oauthBroker.configure(input.connectorId,input,c=>administration.require(user,c));await administration.recordAudit(user,input.connectorId,'oauth-application');return json(res,200,result)}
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
   if(path==='/api/published'&&req.method==='GET'){const a=url.searchParams.get('artefact');return await publications.run(user,a,null,async()=>{const descriptor=await store.artefact(a),p=await publications.pointer(a);await scopeForCheck(user,a);const modes=descriptor.chatModes??defaultChatModes;
    let editDraft=false;if(modes.edit)try{await publications.base.authorize(user,a,'edit');editDraft=!!(await store.principal(user)).editor}catch(e){if(e.status!==403)throw e}
    return json(res,200,{chatModes:modes,editDraft,editThreads:editDraft?(await chatList(publications.base,user,a)).filter(t=>t.type==='edit'):[],threads:modes.discuss?await chatList(store,user,a,true):[],title:descriptor.title,provisionalData:(await artefactFiles.state(user,a,'view',undefined,{metadataOnly:true})).datasets.filter(dataset=>dataset.provisional).map(dataset=>({name:dataset.name,...dataset.provisional})),head:await store.head(a),releaseId:p.releaseId,version:p.version,user:await store.principal(user),recordClock:(await store.recordRead('record-clock','',a))?.version??0,recordTypes:Object.keys(await store.recordDefinitions(a,await store.head(a))),...(url.searchParams.get('meta')==='1'||!modes.discuss?{}:{chat:await viewerChat.messages(user,a),request:await (async()=>{const jobs=(await store.viewerRequests(user)).filter(j=>j.artefact===a&&!j.draft&&(j.chatId??'original')==='original').sort((x,y)=>y.createdMs-x.createdMs);return jobs[0]?viewerChat.public(jobs[0]):null})()})})})}
   if(path==='/api/published/edit-chat'&&req.method==='POST'){
    const body=await readBody(req,2000),a=body.artefact;
    return await publications.run(user,a,null,async()=>{
     if(!(await store.artefact(a)).chatModes?.edit)throw new Fault(403,'Editing chat is disabled for this release');
     await publications.base.authorize(user,a,'edit');
     const chat=await newChat(publications.base,user,a,'edit',body.title);
     return json(res,201,chat);
    });
   }
   if(path==='/api/chats/trash'&&['GET','POST'].includes(req.method)){
    const data=req.method==='GET'?Object.fromEntries(url.searchParams):await readBody(req,2000);
    const published=data.published===true||data.published==='true',a=data.artefact;
    const action=async()=>{
     if(published)await viewerChat.allowed(user,a);
     return json(res,200,req.method==='GET'?{chats:await chatTrash(store,user,a,published)}:
      await manageChat(store,user,a,{id:data.id,action:data.action,confirmed:data.confirmed,published},(u,s,id)=>pool.purgeChat(u,s,id)));
    };
    return published?await publications.run(user,a,null,action):await action();
   }
   if(path==='/api/chats'&&req.method==='POST'){
    const body=await readBody(req,2000),a=body.artefact;
    const create=async()=>{if(body.published)await viewerChat.allowed(user,a);return json(res,201,await newChat(store,user,a,body.type,body.title,body.published===true))};
    return body.published===true?await publications.run(user,a,null,create):await create();
   }
   if(path==='/api/dashboard-layout'&&['GET','POST'].includes(req.method)){
    const body=req.method==='GET'?Object.fromEntries(url.searchParams):await readBody(req,12000),a=body.artefact;
    const access=await store.authorize(user,a,'view');
    if((await store.artefact(a))?.kind!=='dashboard')throw new Fault(400,'Choose a Dashboard Spark');
    const key='dashboard-shared:'+a;
    const read=async c=>await store.recordRead('operation','',key,c)??{version:0,cards:[]};
    if(req.method==='GET'){
     const layout=await read(),cards=[];
     for(const card of layout.cards){
      try{
       for(const manifest of card.evidence)await discussion.verify(user,a,manifest);
       const snapshot=JSON.parse((await artefactFiles.objects.get(card.snapshot)).toString());
       const calculation={...snapshot,recipe:{...snapshot.recipe,source:''}};
       if(access.source&&card.analysis){
        const recipe=await pythonAnalysis.inspect(user,a,card.analysis);
        calculation.recipe.source=recipe.source;
       }
       cards.push({id:card.id,title:card.title,wide:card.wide,display:card.display,calculation});
      }catch(error){
       if(![400,401,403,404,409,422,429,502,503].includes(error.status))throw error;
      }
     }
     await store.authorize(user,a,'view');
     const promoted=access.edit?await store.recordRead('operation',user,key)??{}:{};
     return json(res,200,{version:layout.version,cards,promotedIds:Object.keys(promoted)});
    }
    await store.authorize(user,a,'edit');await store.authorize(user,a,'source');
    if(body.action==='explain'){
     const card=(await read()).cards.find(item=>item.id===body.id);
     if(!card?.analysis)throw new Fault(404,'Dashboard calculation unavailable');
     for(const manifest of card.evidence)await discussion.verify(user,a,manifest);
     const {source,inputs,parameters,columns}=await pythonAnalysis.inspect(user,a,card.analysis);
     return json(res,200,await pythonAnalysis.explain(user,a,{source,inputs,parameters,columns}));
    }
    if(body.action==='promote'){
     if(typeof body.chatId!=='string'||typeof body.messageId!=='string')throw new Fault(400,'Choose an Ask calculation');
     const thread=await getChat(store,user,a,body.chatId);
     if(thread.type!=='discuss')throw new Fault(400,'Choose an Ask calculation');
     const reply=await discussion.verifiedReply(user,a,thread.id,body.messageId);
     if(!reply.calculation?.rows.length)throw new Fault(400,'This reply has no calculation result to add');
     const current=await read(),known=(await store.recordRead('operation',user,key)??{})[reply.id];
     if(known)return json(res,200,{id:known});
     if(current.cards.length>=12)throw new Fault(413,'A Dashboard supports up to 12 cards.');
     const analysis=await discussion.saveAnalysis(user,a,{chatId:thread.id,messageId:reply.id});
     const messages=await store.messages(user,discussion.bucket(a,thread.id)),evidence=[];
     for(const id of [...new Set([...(reply.manifest.prior??[]),reply.id])]){
      const manifest=messages.find(message=>message.id===id)?.manifest;
      if(!manifest)throw new Fault(409,'Earlier evidence unavailable');
      const {prior,...binding}=manifest;
      evidence.push(binding);
     }
     const {rows,presentation,inputCount,recipe}=reply.calculation;
     const snapshot=await artefactFiles.objects.put(Buffer.from(JSON.stringify({
      rows,presentation,inputCount,recipe:{intent:'Saved calculation · '+analysis.name,inputs:recipe.inputs,columns:recipe.columns}
     })),'application/json');
     const id=await store.recordTransaction(a,user,async c=>{
      await store.authorize(user,a,'edit',c);await store.authorize(user,a,'source',c);
      const refs=await store.recordRead('operation',user,key,c)??{},layout=await read(c);
      if(refs[reply.id])return refs[reply.id];
      if(layout.cards.length>=12)throw new Fault(413,'A Dashboard supports up to 12 cards.');
      const id=randomUUID();
      await store.recordWrite('operation','',key,{version:layout.version+1,cards:[...layout.cards,{id,analysis:{name:analysis.name,version:analysis.version},snapshot,evidence}]},c);
      await store.recordWrite('operation',user,key,{...refs,[reply.id]:id},c);
      return id;
     });
     return json(res,200,{id});
    }
    if(body.action!=='layout'||!Number.isSafeInteger(body.expectedVersion)||!Array.isArray(body.cards)||body.cards.length>12||
      body.cards.some(card=>!card||Object.keys(card).some(field=>!['id','wide','display'].includes(field))||typeof card.id!=='string'||
       (card.wide!==undefined&&typeof card.wide!=='boolean')||(card.display!==undefined&&!['bar','pie','table','meter'].includes(card.display)))||
      new Set(body.cards.map(card=>card.id)).size!==body.cards.length)throw new Fault(400,'Invalid dashboard layout');
    const version=await store.recordTransaction(a,user,async c=>{
     await store.authorize(user,a,'edit',c);await store.authorize(user,a,'source',c);
     const layout=await read(c);
     if(layout.version!==body.expectedVersion)throw new Fault(409,'Dashboard changed. Reload before editing its layout.');
     const byId=new Map(layout.cards.map(card=>[card.id,card]));
     if(body.cards.some(card=>!byId.has(card.id)))throw new Fault(400,'Unknown dashboard card');
     const ordered=body.cards.map(({id,wide,display})=>({...byId.get(id),wide,display}));
     const visible=new Set(ordered.map(card=>card.id));
     const cards=layout.cards.map(card=>visible.has(card.id)?ordered.shift():card);
     await store.recordWrite('operation','',key,{version:layout.version+1,cards},c);
     return layout.version+1;
    });
    return json(res,200,{version});
   }
   if(path==='/api/chats/save-analysis'&&req.method==='POST'){
    const body=await readBody(req,2000),a=body.artefact,published=body.published===true,service=published?viewerChat:discussion;
    const result=await service.saveAnalysis(user,a,body,discussion);
    return json(res,200,result);
   }
   if(path==='/api/published/chat'||path==='/api/discussion'){
    const published=path==='/api/published/chat',service=published?viewerChat:discussion;
    const body=req.method==='GET'?Object.fromEntries(url.searchParams):await readBody(req),a=body.artefact;
    const interact=async()=>{
     await service.allowed(user,a);
     const thread=await getChat(store,user,a,body.chatId,published);if(thread.type==='edit')await store.authorize(user,a,'edit');
     if(req.method==='POST'&&body.action==='explain')return json(res,200,await service.explainCalculation(user,a,thread.id,body.replyId));
     if(req.method==='GET'&&body.inspectEvidence){
      const records=await service.connectedRecords(user,a,thread.id,body.inspectEvidence);
      return json(res,200,connectedEvidenceInspection(records,body,[user,a,thread.id,body.inspectEvidence]));
     }
     if(req.method==='GET'&&!body.id){
      if(body.historyOnly==='1'&&thread.type==='edit'&&!(await store.messages(user,service.bucket(a,thread.id))).length)return json(res,200,{chat:[],before:null});
      const jobs=(await store.viewerRequests(user)).filter(j=>j.artefact===a&&!!j.draft===!published&&(j.chatId??'original')===thread.id).sort((x,y)=>y.createdMs-x.createdMs);
      return json(res,200,{...await service.historyPage(user,a,{chatId:thread.id,before:body.before}),modelChoices:(await modelSettings.choices('chat')).map(m=>({id:m.selectionId,name:m.name,provider:m.provider})),canSaveAnalysis:await publications.canSaveAnalysis(user,a,thread.type),request:jobs[0]?service.public(jobs[0]):null});
     }
     if(body.id){const job=await store.recordRead('viewer-turn',user,body.id);if((job?.chatId??'original')!==thread.id)throw new Fault(404,'Reply unavailable')}
     if(req.method==='POST'&&thread.type==='edit'&&body.action!=='stop')throw new Fault(409,'Open an Ask chat to ask a question');
     return json(res,200,req.method==='GET'?await service.get(user,a,body.id):body.action==='stop'?await service.stop(user,a,body.id):await service.start(user,a,{text:body.text,requestId:body.requestId,chatId:thread.id,modelRef:body.modelRef,requireCalculation:body.requireCalculation}));
    };
    return published?await publications.run(user,a,null,interact):await interact();
   }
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
   if(path==='/api/original-chat/access'){
    if(req.method==='GET')return json(res,200,await originalChatSharing(store,user,artefact,collaborationOptions));
    if(req.method==='POST'){
     const {artefact:id,...input}=await readBody(req,12000);
     return json(res,200,await originalChatSharing(store,user,id,collaborationOptions,input));
    }
   }
   if(path==='/api/original-chat'){
    if(req.method==='GET')return json(res,200,await sharedOriginalChat(store,user,artefact,collaborationOptions,{before:url.searchParams.get('before')??undefined}));
    if(req.method==='POST'){
     const {artefact:id,reply,requestId}=await readBody(req,65000);
     if(reply===undefined)throw new Fault(400,'Reply required');
     return json(res,200,await sharedOriginalChat(store,user,id,collaborationOptions,{reply,requestId}));
    }
   }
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
    await scopeForCheck(user,artefact);const head=await store.head(artefact);let sourceAllowed=true,editAllowed=true;try{await store.authorize(user,artefact,'edit')}catch(e){if(e.status===403)editAllowed=false;else throw e}try{await store.authorize(user,artefact,'source')}catch(e){if(e.status===403)sourceAllowed=false;else throw e}const threads=await chatList(store,user,artefact),thread=threads.find(t=>t.id===(url.searchParams.get('chat')??'original'));if(!thread)throw new Fault(404,'Chat unavailable');const shared=thread.id==='original'?await sharedExperiment(store,user,artefact):null,sharedIds=new Set(shared?.messages.map(m=>m.id)??[]),chat=(thread.type==='discuss'?[]:await store.messages(user,editBucket(artefact,thread.id))).filter(m=>!sharedIds.has(m.id));await store.authorize(user,artefact,'view');const artefactInfo=await store.artefact(artefact);if(identity&&artefact==='knowledge'&&!artefactInfo.owner)editAllowed=false;const currentRevision=sourceAllowed?await store.revision(head):null,collaboration=await store.collaboration(artefact),recordClock=(await store.recordRead('record-clock','',artefact))?.version??0,recordTypes=[];
    if(head)for(const type of Object.keys(await store.recordDefinitions(artefact,head)))recordTypes.push(await managedRecordInfo(store,user,artefact,head,{type}));
    await store.authorize(user,artefact);
    const acquisition=await dataAcquisition.inspect(user,artefact),fileIndex=await artefactFiles.state(user,artefact,'view',undefined,{metadataOnly:true});
    const currentDefinitions=fileIndex.dataPolicy?.mode==='snapshot'?fileIndex.dataPolicy.datasets:fileIndex.datasets;
    return json(res,200,{head,kind:artefactInfo.kind??'web',project:['presentation','workbook'].includes(artefactInfo.kind)?publicProject(await (artefactInfo.kind==='workbook'?workbooks:presentations).current(user,artefact,head)):null,dataSources:sourceDescription(artefactInfo),dataAcquisition:{...acquisition,coverage:coverageStatus(acquisition.plan,currentDefinitions)},provisionalData:fileIndex.datasets.filter(dataset=>dataset.provisional).map(dataset=>({name:dataset.name,...dataset.provisional})),recordState:{canManage:artefactInfo.owner===user,version:collaboration.version,clock:recordClock,types:recordTypes},dataVersion:(await store.artefact(artefact)).dataVersion??0,uploadedDatasetVersion:artefact==='none'?0:await artefactFiles.version(user,artefact),dataPolicy:await retainedData.info(user,artefact,{unmanaged:!!(sourceAllowed&&currentRevision&&artefactInfo.sourceArtefact==='knowledge'&&!connectedSourcePolicy(currentRevision.source).ok)}),permissions:{source:sourceAllowed,edit:editAllowed},threads,thread,sharedExample:shared,chat,turns:(await store.turns(user,artefact,thread.id)).map(publicTurn),source:sourceAllowed?currentRevision?.source??EMPTY_SOURCE:undefined,modules:sourceAllowed?webModules(currentRevision):undefined,saves:await store.saves(user,artefact)});
   }
   if(path==='/api/frame'&&req.method==='POST'){
    const body=await readBody(req);if(['dashboard','presentation','workbook'].includes((await store.artefact(body.artefact))?.kind))throw new Fault(400,'This Spark uses its own output view');const f=body.published===true?await publications.run(user,body.artefact,null,()=>frames.issue(session,body.artefact,body.previous)):await frames.issue(session,body.artefact,body.previous);let links={};
    if(body.calculationLinks===true&&!body.published){
     try{await store.authorize(user,body.artefact,'source');const rev=await store.revision(f.revision),modules=webModules(rev);links=preparationLabels(rev?.source,modules,preparationDefinitions(modules).definitions,{automaticLinks:true})}catch(error){if(error.status!==403)throw error}
    }
    return json(res,200,{links,binding:f.binding,origin:f.origin,revision:f.revision,expires:f.expires,url:`${f.origin}/preview/${f.binding}/index.html?parent=${encodeURIComponent(origin)}`});
   }
   if(path==='/api/bridge'&&req.method==='POST'){
    const body=await readBody(req);return json(res,200,await runtimeCall(session,body.binding,body.operation,body.payload));
   }
   if(path==='/api/query'&&req.method==='POST'){const body=await readBody(req);await scopeForCheck(user,body.artefact);return json(res,200,await gateway.query(user,body.artefact,body.query));}
   if(path==='/api/record'&&req.method==='POST'){const body=await readBody(req);await scopeForCheck(user,body.artefact);return json(res,200,await gateway.get(user,body.artefact,body.id,body.dataset));}
   if(path==='/api/turn'&&req.method==='POST'){
    await editor(session);const body=validateTurnInput(await readBody(req,TURN_BODY_BYTES));const nativeTurn=['presentation','workbook'].includes((await store.artefact(body.artefact))?.kind);const review=nativeTurn?null:reviewIntent(body.prompt,body.intent);if(review&&!await store.head(body.artefact))throw new Fault(409,'Build a Spark before reviewing it');await scopeForCheck(user,body.artefact);if(identity&&body.artefact==='knowledge'&&!(await store.artefact(body.artefact)).owner)throw new Fault(409,'Use New Spark to create a named Spark before editing this starter');
    let modelSelection;if(body.mode==='pi'||review){const preference=await authoringModels.preference(store,user,body.artefact);const scripted=(process.env.CHAT_STREAM_FIXTURE==='1'||process.env.PRESENTATION_FIXTURE==='1'||process.env.WORKBOOK_FIXTURE==='1')&&/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??'');const model=scripted?(preference.modelId?await authoringModels.resolve(preference.modelId):{provider:'fixture',id:'scripted',contextWindow:200000,maxTokens:65536,input:['text']}):await authoringModels.configured(preference.modelId,preference.settings);if(scripted)model.authoringSettings=preference.settings;if(!scripted)checkPromptContext(body.prompt,PI_SYSTEM_PROMPT,model,modelOutputLimit(model));modelSelection={version:preference.version,model};}
    await store.authorize(user,body.artefact,'edit');
    const thread=await getChat(store,user,body.artefact,body.chatId);if(thread.type!=='edit')throw new Fault(403,'Use an editing chat to change this Spark');
    const decision=body.dataDecision?await dataAcquisition.continuation(user,body.artefact,body.dataDecision):undefined;
    const {turn,duplicate}=await store.turn(user,body.artefact,body.prompt,body.requestId,{chatId:thread.id,modelSelection,inputHash:decision?.proposalId,kind:review?'review':'authoring'});if(!duplicate){const task=review?processReview(turn,session,review):processTurn(turn,body.mode,decision);processing.add(task);task.finally(()=>processing.delete(task));}return json(res,202,{id:turn.id,status:turn.status});
   }
   if(path==='/api/turn/resume'&&req.method==='POST'){
    await editor(session);const body=await readBody(req);if(typeof body?.id!=='string'||body.reply!==undefined&&(typeof body.reply!=='string'||!body.reply.trim()||body.reply.length>1000))throw new Fault(400,'Paused build and a bounded reply are required');const parent=await store.getTurn(body.id);if(!parent||parent.user!==user)throw new Fault(404,'Paused build unavailable');await scopeForCheck(user,parent.artefact);await store.authorize(user,parent.artefact,'edit');
    if(parent.checkpoint?.buildPlan?.review.status==='blocked'&&!body.reply)throw new Fault(400,'Reply to the blocked build plan before continuing');
    if(parent.checkpoint?.presentationDecision&&!body.reply)throw new Fault(400,'Choose how to change the layout before continuing');
    if(!parent.checkpoint||parent.kind!=='authoring')throw new Fault(409,'This request has no resumable build checkpoint');
    const preference=await authoringModels.preference(store,user,parent.artefact);
    let modelSelection;
    if(!parent.checkpoint.nativeRequestComplete||parent.status==='cancelled'||body.reply){
     const scripted=(process.env.CHAT_STREAM_FIXTURE==='1'||process.env.PRESENTATION_FIXTURE==='1'||process.env.WORKBOOK_FIXTURE==='1')&&/^\.phase0\/browser-test-/.test(process.env.STATE_DIR??''),model=scripted?{provider:'fixture',id:'scripted',contextWindow:200000,maxTokens:65536,input:['text']}:await authoringModels.configured(preference.modelId,preference.settings);if(scripted)model.authoringSettings=preference.settings;if(!scripted)checkPromptContext(parent.checkpoint.originalPrompt,PI_SYSTEM_PROMPT,model,modelOutputLimit(model));
     modelSelection={version:preference.version,model};
    }
    const {turn,duplicate}=await store.turn(user,parent.artefact,body.reply?(parent.checkpoint.buildPlan?'Continue the build plan: ':'Continue the prepared slides: ')+body.reply:'Resume the paused build',body.requestId,{resumeOf:parent.id,expectedBase:parent.base,modelSelection});if(!duplicate){if(body.reply){if(turn.checkpoint.buildPlan)turn.checkpoint.planReply=body.reply;else{turn.checkpoint.presentationReply=body.reply;delete turn.checkpoint.presentationDecision;}await store.saveBuildCheckpoint(turn,turn.checkpoint)}const task=processTurn(turn,'pi');processing.add(task);task.finally(()=>processing.delete(task))}return json(res,202,{id:turn.id,status:turn.status});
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
async function scopeForCheck(user,id){await syncAuthentication();if(identity&&!workspaceMember(identityConfig,await store.principal(user)))throw new Fault(403,'Workspace access is no longer available');await store.authorize(user,id);if(identity&&id==='knowledge'&&!(await store.artefact(id))?.owner)throw new Fault(403,'This legacy source starter is not a shared Spark. Create a Spark to use CC Brain.');await gateway.baseSchema(user,id);if(id!=='none')await artefactFiles.state(user,id);}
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
  const revision=await store.revision(b.revision);if(!revision)throw new Fault(404,'Revision unavailable');
  const runtime=await chartRuntime(revision);
  res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  if(match[2]==='app.css'){res.writeHead(200,{'Content-Type':'text/css'});return res.end(revision.css??'')}
  if(match[2]==='app.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(revision.code.replaceAll('/runtime/platform.js',`/runtime/${runtime.id}/platform.js`));}
  if(match[2]==='entry.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(`import {mount} from '/runtime/${runtime.id}/platform.js';import App from './app.js';(${followPreviewAppearance.toString()})();(${installChartSourceLinks.toString()})();(${installCalculationLinks.toString()})();mount(App);`);}
  res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'none'; img-src 'none'; font-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'; frame-ancestors ${origin}`);
  res.writeHead(200,{'Content-Type':'text/html'});res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/runtime/${runtime.id}/runtime.css">${revision.css?'<link rel="stylesheet" href="./app.css">':''}<style>${previewAppearanceCss}\n${reviewControlCss}</style></head><body><div id="root"></div><script type="module" src="./entry.js"></script></body></html>`);
 });}catch(e){json(res,e.status??500,toolErrorPayload(e));}
});
await mkdir(process.env.STATE_DIR??'.phase0',{recursive:true});
server.listen(port,deploy.bindHost,()=>console.log(`Workspace ${origin} · ${process.env.BUILD_EXECUTOR??containerEngine().engine} compiler · ${identity?'Configured per-user identity':'fixture-only development principals'}`));
frameServer.listen(framePort,deploy.bindHost,()=>console.log(`Isolated frames ${deploy.previewBase} (one hostname per Spark)`));
const cancellationPoll=setInterval(()=>{for(const [id,controller]of controllers)store.getTurn(id).then(t=>{if(t?.status!=='running')controller.abort()}).catch(()=>{})},2000);cancellationPoll.unref();
let stopping=false;
async function shutdown(){if(stopping)return;stopping=true;clearInterval(cancellationPoll);for(const stop of streamStops)stop();server.close();frameServer.close();for(const c of controllers.values())c.abort();analytics.close();await pythonAnalysis.close();await documentCoherence.close();viewerChat.close();discussion.close();pool.close();await Promise.allSettled([...processing]);server.closeAllConnections();frameServer.closeAllConnections();await gateway.base.client?.close?.();await mcpRunner.close();await storage.close();}
process.on('SIGINT',()=>shutdown().catch(()=>process.exitCode=1));process.on('SIGTERM',()=>shutdown().catch(()=>process.exitCode=1));
