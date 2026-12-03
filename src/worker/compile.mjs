import {checkAnalysisSchemas} from './analysis-schema-check.mjs';
import {artefactStyles} from './styles.mjs';
import ts from 'typescript';
import {createHash} from 'node:crypto';
import {posix} from 'node:path';
import {preparationDefinitions} from './preparation-contract.mjs';
import {validateDefinitions} from './record-schemas.mjs';
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
const sdkTypes = "export type UploadedFileQuery={dataset:'uploaded-file';name:string;offset?:number;limit?:number};export type UploadedFileRow={id:string;source:{fileId:string;section:number;label:string;row:number}} & Record<string,unknown>;export type UploadedFilePage={rows:UploadedFileRow[];totalRows:number;nextOffset:number|null;complete:boolean;provenance:{type:'uploaded-file';recipeVersion:number;dataRevision?:number;dataMode:'live'|'snapshot';capturedAt:string|null;status:'ready'|'degraded'|'provisional';provisionalEvidence?:{dataset:string;origin:string;approvedBy:string;approvedAt:string}[];warnings:unknown[];columns?:{key:string;title?:string;type?:string;measurement?:ChartMeasurement}[];periodUnit?:'year'|'quarter'|'month'|'week'|'day'|null}};export type ChartComparisonQuery={dataset:'uploaded-file';name:string;shape:'comparison';series:string;period:string;denominator?:string};export type ChartComparisonPage=Omit<UploadedFilePage,'rows'> & {rows:{id:string;series:string;period:string;value:number;display:string;unit:string;currency:string|null;source:UploadedFileRow['source'];denominatorSource?:UploadedFileRow['source']}[]};export function query(q:ChartComparisonQuery):Promise<ChartComparisonPage>;export function useQuery(q:ChartComparisonQuery):{data:ChartComparisonPage|null;loading:boolean;error:string|null;reload:()=>void};export type ChartSeriesQuery=UploadedFileQuery & {shape:'series'};export type ChartMeasurement={unit:string;currency:string|null;scale:number;sourceUnit:string};export type ChartPoint={id:string;period:string;periodLabel:string;value:number|null;method:'text'|'manual'|'vision';quality:'exact'|'estimated'|'unresolved';sourceLabel?:string;sourceHeading?:string;sourceValue?:number;measurement?:ChartMeasurement;sourceMeasurement?:ChartMeasurement;source:UploadedFileRow['source']};export type ChartFootnote={marker:string;text:string|null;sourceRows:number[];complete:boolean;references:{row:number;label:string;seriesRows:number[]}[]};export type ChartSeriesPage=Omit<UploadedFilePage,'rows'|'provenance'> & {provenance:UploadedFilePage['provenance'] & {footnotes:ChartFootnote[]};rows:{id:string;label:string;entries:ChartPoint[]}[]};export function query(q:ChartSeriesQuery):Promise<ChartSeriesPage>;export function useQuery(q:ChartSeriesQuery):{data:ChartSeriesPage|null;loading:boolean;error:string|null;reload:()=>void};export function query(q:UploadedFileQuery):Promise<UploadedFilePage>;export function useQuery(q:UploadedFileQuery):{data:UploadedFilePage|null;loading:boolean;error:string|null;reload:()=>void};export type TypedSourceQuery={dataset:'typed';connector:string;tool:string;arguments:Record<string,unknown>};export type TypedSourcePage={rows:({id:string}&Record<string,unknown>)[];schema:Record<string,unknown>;totalRows:number|null;nextCursor:string|null;complete:boolean;provenance:{connector:string;tool:string;adapterVersion:string;observedAt:string;dataMode:'live'|'snapshot';coverage:string}};export function query(q:TypedSourceQuery):Promise<TypedSourcePage>;export function useQuery(q:TypedSourceQuery):{data:TypedSourcePage|null;loading:boolean;error:string|null;reload:()=>void};export type McpQuery={dataset:'mcp';connector:string;tool:string;arguments:Record<string,unknown>};export type McpPage={rows:{id:string;source:string;text:string}[];totalRows:null;nextCursor:null;complete:false;provenance:{connector:string;tool:string;organisation:{id:string;name?:string};observedAt:string;dataMode:'live';coverage:string}};export function query(q:McpQuery):Promise<McpPage>;export function useQuery(q:McpQuery):{data:McpPage|null;loading:boolean;error:string|null;reload:()=>void};export type WebSearchQuery={dataset:'exa';query:string;type?:'auto'|'lite'|'deep-lite'|'deep'|'neural'|'fast'|'instant'|'deep-reasoning';category?:string;limit?:number;includeDomains?:string[];excludeDomains?:string[];startPublishedDate?:string;endPublishedDate?:string;text?:boolean};export type WebSearchRow={id:string;source:'exa';url:string;title:string;publishedDate:string|null;author:string|null;highlights:string[];text:string|null;rank:number};export type WebSearchPage={rows:WebSearchRow[];totalRows:number;nextCursor:null;complete:false;provenance:Record<string,unknown>};export function query(q:WebSearchQuery):Promise<WebSearchPage>;export function useQuery(q:WebSearchQuery):{data:WebSearchPage|null;loading:boolean;error:string|null;reload:()=>void}; export type Row={id:string;companyId:string;entity:string;sector:string;metric:string;period:string;value:number;unit:string;source:Record<string,unknown>;date?:string;kind?:string;subject?:string;sender?:string;participants?:string[];text?:string;phaseIds?:string[];topicIds?:string[];milestone?:boolean;classification?:{status:string;method:string;taxonomyVersion:string;evidence:{phaseId:string;sourceId:string;excerpt:string}[]}}; export type Query={dataset?:'base'|'annual'|'pagination'|'communications';metric?:string;period?:string;sector?:string;companyId?:string;limit?:number;cursor?:string}; export type Page={rows:Row[];totalRows:number;nextCursor:string|null;complete:boolean;provenance:Record<string,unknown>}; export function query(q?:Query):Promise<Page>; export function useQuery(q?:Query):{data:Page|null;loading:boolean;error:string|null;reload:()=>void}; export type SavedScenario={name:string;value:Record<string,number>;version:number;scope:'personal'}; export function saveScenario(name:string,value:Record<string,number>,expectedVersion?:number):Promise<SavedScenario>; export function loadScenarios():Promise<SavedScenario[]>; export function loadScenario(name:string):Promise<SavedScenario|null>; export function useScenarios():{data:SavedScenario[]|null;loading:boolean;error:string|null;reload:()=>void}; export type ArtefactRecord<T>={id:string;type:string;value:T;version:number;schemaVersion:number;scope:'personal'|'shared';canWrite?:boolean}; export type RecordInfo={type:string;scope:'personal'|'shared';policyVersion:number;canWrite:boolean}; export function loadRecordInfo(type:string):Promise<RecordInfo>; export function loadRecord<T=Record<string,unknown>>(type:string,id:string):Promise<ArtefactRecord<T>|null>; export function saveRecord<T=Record<string,unknown>>(type:string,id:string,value:T,expectedVersion?:number):Promise<ArtefactRecord<T>>; export function useRecord<T=Record<string,unknown>>(type:string,id:string,options?:{autoRefresh?:boolean}):{data:ArtefactRecord<T>|null;loading:boolean;error:string|null;reload:()=>void;scope:'personal'|'shared'|null;canWrite:boolean;policyVersion:number;stale:boolean;refreshing:boolean}; export function currency(n:number):string;";
export async function compile(source, {mode='light',sdkDeclarations='',modules={}}={}) {
  if(typeof source!=='string'||Buffer.byteLength(source)>150000) return {ok:false,diagnostics:['Source must be a TSX string under 150 KB']};
  if(!modules||typeof modules!=='object'||Array.isArray(modules)||Object.keys(modules).length>12||Buffer.byteLength(JSON.stringify(modules))>200000||Object.entries(modules).some(([p,s])=>!/^data\/[a-zA-Z][a-zA-Z0-9_-]*\.ts$/.test(p)||typeof s!=='string'||Buffer.byteLength(s)>100000))return {ok:false,diagnostics:['Use bounded data/name.ts modules']};
  const sources={'App.tsx':source,...modules},trees=Object.entries(sources).map(([p,s])=>ts.createSourceFile(p,s,ts.ScriptTarget.Latest,true,p.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS));
  for(const tree of trees){
   if(tree.parseDiagnostics.some(d=>d.code===1127&&tree.text.startsWith('\\n',d.start))){
    return {ok:false,diagnostics:[tree.fileName+': found a literal backslash-n between code tokens. Resend the file with actual line breaks. Preserve intentional escapes inside string literals.']};
   }
  }
  const preparation=preparationDefinitions(modules);if(preparation.diagnostics.length)return {ok:false,diagnostics:preparation.diagnostics};
  const started=performance.now();if(typeof sdkDeclarations!=='string'||Buffer.byteLength(sdkDeclarations)>131072)throw Error('Invalid installed SDK declarations'); let file=trees[0]; const violations=[];
  const legacyCharts=trees.some(f=>f.statements.some(n=>(ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&ts.isStringLiteral(n.moduleSpecifier)&&n.moduleSpecifier.text==='recharts'));
  let recordSchemas={};
  function literal(node){
    if(ts.isAsExpression(node)||ts.isSatisfiesExpression(node)||ts.isParenthesizedExpression(node))return literal(node.expression);
    if(ts.isStringLiteral(node)||ts.isNumericLiteral(node))return ts.isNumericLiteral(node)?Number(node.text):node.text;
    if(node.kind===ts.SyntaxKind.TrueKeyword)return true;if(node.kind===ts.SyntaxKind.FalseKeyword)return false;if(node.kind===ts.SyntaxKind.NullKeyword)return null;
    if(ts.isPrefixUnaryExpression(node)&&node.operator===ts.SyntaxKind.MinusToken&&ts.isNumericLiteral(node.operand))return -Number(node.operand.text);
    if(ts.isArrayLiteralExpression(node))return node.elements.map(literal);
    if(ts.isObjectLiteralExpression(node)){const result=Object.create(null);for(const p of node.properties){if(!ts.isPropertyAssignment(p)||(!ts.isIdentifier(p.name)&&!ts.isStringLiteral(p.name)))throw Error('Use literal property names in recordSchemas');const key=p.name.text;if(Object.hasOwn(result,key))throw Error('Duplicate record schema field');result[key]=literal(p.initializer)}return result;}
    throw Error('recordSchemas must be an exported static JSON literal, not executable code');
  }
  try{for(const statement of file.statements)if(ts.isVariableStatement(statement))for(const declaration of statement.declarationList.declarations)if(ts.isIdentifier(declaration.name)&&declaration.name.text==='recordSchemas'){
    if(!statement.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword)||!(statement.declarationList.flags&ts.NodeFlags.Const)||!declaration.initializer)throw Error('Declare export const recordSchemas');
    recordSchemas=validateDefinitions(literal(declaration.initializer));
  }}catch(e){return {ok:false,diagnostics:[e.message]}}
  const analyticsCalls=new Set();for(const statement of file.statements)if(ts.isImportDeclaration(statement)&&statement.moduleSpecifier.text==='@platform/sdk'&&statement.importClause?.namedBindings&&ts.isNamedImports(statement.importClause.namedBindings))for(const binding of statement.importClause.namedBindings.elements)if(['analyse','startAnalysis','discoverCategories','applyLabels','reviewRelevance'].includes((binding.propertyName??binding.name).text))analyticsCalls.add(binding.name.text);
  const sdkQueries=new Set(),sdkNamespaces=new Set();
  for(const statement of file.statements){
    if(!ts.isImportDeclaration(statement)||statement.moduleSpecifier.text!=='@platform/sdk')continue;
    const bindings=statement.importClause?.namedBindings;
    if(bindings&&ts.isNamedImports(bindings))for(const item of bindings.elements)
      if(['query','useQuery'].includes((item.propertyName??item.name).text))sdkQueries.add(item.name.text);
    if(bindings&&ts.isNamespaceImport(bindings))sdkNamespaces.add(bindings.name.text);
  }
  function checkUploadedChartQuery(node){
    const callee=node.expression;
    const isSdk=ts.isIdentifier(callee)&&sdkQueries.has(callee.text)||
      ts.isPropertyAccessExpression(callee)&&ts.isIdentifier(callee.expression)&&sdkNamespaces.has(callee.expression.text)&&
      ['query','useQuery'].includes(callee.name.text);
    if(!isSdk)return;
    if(ts.isIdentifier(callee)&&callee.text==='useQuery'){
      const enclosing=[];
      for(let parent=node.parent;parent;parent=parent.parent)
        if(ts.isArrowFunction(parent)||ts.isFunctionExpression(parent)||ts.isFunctionDeclaration(parent))enclosing.push(parent);
      if(enclosing.length>1||ts.isAwaitExpression(node.parent))
        violations.push('Call useQuery synchronously at the top level of the React component. For an async effect use query instead and await the returned page.rows.');
    }

    let input=node.arguments[0],castToAny=false;
    while(input){
      if(ts.isAsExpression(input)||ts.isTypeAssertionExpression(input)){
        castToAny||=input.type.kind===ts.SyntaxKind.AnyKeyword;
      }else if(!ts.isParenthesizedExpression(input)&&!ts.isSatisfiesExpression(input))break;
      input=input.expression;
    }
    if(!input||!ts.isObjectLiteralExpression(input))return;
    const fields=new Map(input.properties.filter(property=>ts.isPropertyAssignment(property)&&
      (ts.isIdentifier(property.name)||ts.isStringLiteral(property.name))).map(property=>[property.name.text,property.initializer]));
    const shape=fields.get('shape'),dataset=fields.get('dataset');
    if(!shape||!ts.isStringLiteralLike(shape)||!['comparison','series'].includes(shape.text))return;
    if(dataset&&(!ts.isStringLiteralLike(dataset)||dataset.text!=='uploaded-file'))return;
    const location=file.getLineAndCharacterOfPosition(node.getStart(file));
    const diagnostic=message=>violations.push(`App.tsx:${location.line+1}:${location.character+1}: ${message}`);
    if(!dataset&&!input.properties.some(ts.isSpreadAssignment))diagnostic('Chart snapshot queries must include dataset: "uploaded-file".');
    if(castToAny)diagnostic('Use the typed uploaded-file chart query. Casting to any hides invalid query arguments.');
    if(shape.text==='series'&&(fields.has('series')||fields.has('period')||fields.has('denominator')))
      diagnostic('For shape: "series", choose the series by label from data.rows, then read its entries. Use shape: "comparison" for a single series and period.');
  }
  const allowed=new Set(['react','@platform/sdk','recharts','@platform/charts','@platform/ui']);
  const chartExports=new Set(['BarChart','LineChart','AreaChart','PieChart','ScatterChart','ComposedChart','ResponsiveContainer','XAxis','YAxis','CartesianGrid','Tooltip','Legend','Bar','Line','Area','Pie','Cell','Scatter','ReferenceLine','LabelList']);
  function visit(node){
    if(Object.keys(modules).length&&file.fileName==='App.tsx'&&ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&['reduce','flatMap'].includes(node.expression.name.text))violations.push('Move joins and aggregate calculations into a named data/prepare.ts preparation step. App.tsx can filter the displayed outputs in response to user controls.');
    if(file.fileName!=='App.tsx'&&ts.isIdentifier(node)&&['window','document','location','parent','globalThis','setTimeout','setInterval'].includes(node.text))violations.push('Data preparation must be synchronous and independent of browser state: '+node.text);
    if(ts.isCallExpression(node))checkUploadedChartQuery(node);
    if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&analyticsCalls.has(node.expression.text)){
      const property=(value,name)=>ts.isObjectLiteralExpression(value)?value.properties.find(p=>ts.isPropertyAssignment(p)&&(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name))&&p.name.text===name)?.initializer:undefined;
      const input=node.arguments[0],inputs=input&&property(input,'inputs'),filter=inputs&&property(inputs,'filter'),categories=filter&&property(filter,'categoryIds');
      if(categories&&ts.isArrayLiteralExpression(categories)&&categories.elements.length===0)violations.push('Analysis filters require at least one real parent taxonomy category; categoryIds cannot be empty, even with include/exclude overrides.');
    }
    if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&analyticsCalls.has(node.expression.text)){let arg=node.arguments[0];while(arg&&ts.isParenthesizedExpression(arg))arg=arg.expression;if(arg&&ts.isAsExpression(arg)&&arg.type.kind===ts.SyntaxKind.AnyKeyword)violations.push('Do not cast analytics requests to any. General analyse requires method llm; label requires a pinned taxonomy. Fix the typed request; omit requestId unless you supply a fresh valid operation identity.');}
    if(ts.isImportDeclaration(node)||ts.isExportDeclaration(node)) {
      if(node.moduleSpecifier){const spec=ts.isStringLiteral(node.moduleSpecifier)?node.moduleSpecifier.text:'';const local=spec.startsWith('.')?posix.normalize(posix.join(posix.dirname(file.fileName),spec)):null;
       if(!allowed.has(spec)&&!(local&&[local,local+'.ts'].some(p=>Object.hasOwn(modules,p))))violations.push(`Import not approved: ${node.moduleSpecifier.getText(file)}`);
       if(file.fileName!=='App.tsx'&&allowed.has(spec)&&spec!=='@platform/sdk')violations.push('Data preparation modules must be independent of React, charts and UI');
      }
    }
    if(ts.isImportDeclaration(node)&&node.moduleSpecifier.text==='recharts'){
      const clause=node.importClause,bindings=clause?.namedBindings;
      if(!bindings||!ts.isNamedImports(bindings)||clause?.name)violations.push('Use named imports from the approved Recharts catalogue');
      else for(const item of bindings.elements)if(!chartExports.has((item.propertyName??item.name).text))violations.push('Chart component not approved: '+(item.propertyName??item.name).text);
    }
    if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword) violations.push('Dynamic imports are not permitted');
    if(ts.isIdentifier(node)&&['eval','Function','require','WebAssembly','Worker','SharedWorker','fetch','XMLHttpRequest','WebSocket','EventSource','navigator','serviceWorker','importScripts'].includes(node.text)) violations.push(`Restricted runtime capability: ${node.text}`);
    ts.forEachChild(node,visit);
  }
  for(const tree of trees){file=tree;visit(file)}
  if(violations.length) return {ok:false,diagnostics:[...new Set(violations)]};
  const options={paths:{'@platform/charts':[`${process.cwd()}/src/runtime/charts.tsx`],'@platform/ui':[`${process.cwd()}/src/runtime/ui/index.ts`]},strict:true,noEmit:true,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,jsx:ts.JsxEmit.React,esModuleInterop:true,allowSyntheticDefaultImports:true,skipLibCheck:true,lib:['lib.es2022.d.ts','lib.dom.d.ts'],types:['react','react-dom']};
  const host=ts.createCompilerHost(options),origGet=host.getSourceFile.bind(host),origExists=host.fileExists.bind(host),origRead=host.readFile.bind(host);
  const base=`${process.cwd()}/.virtual`,path=base+'/App.tsx',decl=base+'/sdk.d.ts',contract=base+'/contract.tsx',virtual=new Map(Object.entries(sources).map(([p,s])=>[base+'/'+p,s]));
  virtual.set(decl,`declare module '@platform/sdk' {${sdkTypes}\n${sdkDeclarations}\n${readFileSync(new URL('./analytics-types.txt',import.meta.url),'utf8')}\n${readFileSync(new URL('./preparation-types.txt',import.meta.url),'utf8')}}`);
  virtual.set(contract,"import type {ComponentType} from 'react';import App from './App';const Component:ComponentType=App;export default Component;");
  const origDirectory=host.directoryExists?.bind(host);host.directoryExists=p=>p===base||p===base+'/data'||origDirectory?.(p)||false;
  host.fileExists=p=>virtual.has(p)||origExists(p);host.readFile=p=>virtual.get(p)??origRead(p);
  host.getSourceFile=(p,languageVersion,...args)=>virtual.has(p)?ts.createSourceFile(p,virtual.get(p),languageVersion,true):origGet(p,languageVersion,...args);
  const program=ts.createProgram([...virtual.keys()],options,host);
  const diagnostics=ts.getPreEmitDiagnostics(program).map(d=>{const loc=d.file&&d.start!==undefined?d.file.getLineAndCharacterOfPosition(d.start):null;return `${d.file?.fileName===path?'App.tsx':d.file?.fileName??'TypeScript'}${loc?`:${loc.line+1}:${loc.character+1}`:''}: ${ts.flattenDiagnosticMessageText(d.messageText,' ')}`;});
  diagnostics.push(...checkAnalysisSchemas(program,program.getSourceFile(path)));
  if(diagnostics.length)return {ok:false,diagnostics};
  const checked=performance.now();
  try {
    const full=mode==='full';
    const plugins=[{name:'web-project',setup(build){
     build.onResolve({filter:/^generated-app$/},()=>({path:'App.tsx',namespace:'web-project'}));
     build.onLoad({filter:/.*/,namespace:'web-project'},args=>({contents:sources[args.path],loader:args.path.endsWith('.tsx')?'tsx':'ts',resolveDir:process.cwd()}));
     build.onResolve({filter:/.*/,namespace:'web-project'},args=>{
      if(allowed.has(args.path))return full?(args.path.startsWith('@platform/')?{path:`${process.cwd()}/src/runtime/platform.tsx`}:undefined):{path:'/runtime/platform.js',external:true};
      const target=posix.normalize(posix.join(posix.dirname(args.importer),args.path));const found=[target,target+'.ts'].find(p=>Object.hasOwn(modules,p));
      return found?{path:found,namespace:'web-project'}:{errors:[{text:`Import not approved: ${args.path}`}]};
     });
    }}];
    const contents=full?"import App from 'generated-app';import {mount} from './src/runtime/platform.tsx';mount(App);":"export {default} from 'generated-app';export * from 'generated-app';";
    const result=await esbuild.build({stdin:{contents,loader:'tsx',sourcefile:'App.tsx',resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser',minify:true,define:{'process.env.NODE_ENV':'"production"'},sourcemap:'external',outfile:'app.js',plugins,logLevel:'silent'});
    const code=result.outputFiles.find(x=>x.path.endsWith('app.js')).text,map=result.outputFiles.find(x=>x.path.endsWith('.map')).text;
    return {ok:true,code,map,css:await artefactStyles(Object.values(sources).join('\n')),recordSchemas,...(Object.keys(modules).length?{project:{format:'spark-web-project-v1',modules}}:{}),timings:{typeAndPolicyMs:checked-started,compileMs:performance.now()-checked,totalMs:performance.now()-started},versions:{sourceDeclarations:sdkDeclarations?createHash('sha256').update(sdkDeclarations).digest('hex'):null,typescript:ts.version,esbuild:esbuild.version,chartEngine:legacyCharts?'recharts-legacy':'tanstack-v1'}};
  }catch(e){return {ok:false,diagnostics:[e.message]};}
}
if(process.argv.includes('--stdio')) {try{const result=await (async()=>{const input=JSON.parse(readFileSync(0,'utf8'));return compile(input.source,{mode:input.mode,sdkDeclarations:input.sdkDeclarations,modules:input.modules})})();writeFileSync(1,JSON.stringify(result));}catch(e){writeFileSync(1,JSON.stringify({ok:false,diagnostics:[e.message]}));process.exitCode=1;}}
