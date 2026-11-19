import {checkAnalysisSchemas} from './analysis-schema-check.mjs';
import {artefactStyles} from './styles.mjs';
import ts from 'typescript';
import {createHash} from 'node:crypto';
import {validateDefinitions} from './record-schemas.mjs';
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
const sdkTypes = "export type McpQuery={dataset:'mcp';connector:string;tool:string;arguments:Record<string,unknown>};export type McpPage={rows:{id:string;source:string;text:string}[];totalRows:null;nextCursor:null;complete:false;provenance:{connector:string;tool:string;organisation:{id:string;name?:string};observedAt:string;dataMode:'live';coverage:string}};export function query(q:McpQuery):Promise<McpPage>;export function useQuery(q:McpQuery):{data:McpPage|null;loading:boolean;error:string|null;reload:()=>void};export type WebSearchQuery={dataset:'exa';query:string;type?:'auto'|'lite'|'deep-lite'|'deep'|'neural'|'fast'|'instant'|'deep-reasoning';category?:string;limit?:number;includeDomains?:string[];excludeDomains?:string[];startPublishedDate?:string;endPublishedDate?:string;text?:boolean};export type WebSearchRow={id:string;source:'exa';url:string;title:string;publishedDate:string|null;author:string|null;highlights:string[];text:string|null;rank:number};export type WebSearchPage={rows:WebSearchRow[];totalRows:number;nextCursor:null;complete:false;provenance:Record<string,unknown>};export function query(q:WebSearchQuery):Promise<WebSearchPage>;export function useQuery(q:WebSearchQuery):{data:WebSearchPage|null;loading:boolean;error:string|null;reload:()=>void}; export type Row={id:string;companyId:string;entity:string;sector:string;metric:string;period:string;value:number;unit:string;source:Record<string,unknown>;date?:string;kind?:string;subject?:string;sender?:string;participants?:string[];text?:string;phaseIds?:string[];topicIds?:string[];milestone?:boolean;classification?:{status:string;method:string;taxonomyVersion:string;evidence:{phaseId:string;sourceId:string;excerpt:string}[]}}; export type Query={dataset?:'base'|'annual'|'pagination'|'communications';metric?:string;period?:string;sector?:string;companyId?:string;limit?:number;cursor?:string}; export type Page={rows:Row[];totalRows:number;nextCursor:string|null;complete:boolean;provenance:Record<string,unknown>}; export function query(q?:Query):Promise<Page>; export function useQuery(q?:Query):{data:Page|null;loading:boolean;error:string|null;reload:()=>void}; export type SavedScenario={name:string;value:Record<string,number>;version:number;scope:'personal'}; export function saveScenario(name:string,value:Record<string,number>,expectedVersion?:number):Promise<SavedScenario>; export function loadScenarios():Promise<SavedScenario[]>; export function loadScenario(name:string):Promise<SavedScenario|null>; export function useScenarios():{data:SavedScenario[]|null;loading:boolean;error:string|null;reload:()=>void}; export type ArtefactRecord<T>={id:string;type:string;value:T;version:number;schemaVersion:number;scope:'personal'|'shared';canWrite?:boolean}; export type RecordInfo={type:string;scope:'personal'|'shared';policyVersion:number;canWrite:boolean}; export function loadRecordInfo(type:string):Promise<RecordInfo>; export function loadRecord<T=Record<string,unknown>>(type:string,id:string):Promise<ArtefactRecord<T>|null>; export function saveRecord<T=Record<string,unknown>>(type:string,id:string,value:T,expectedVersion?:number):Promise<ArtefactRecord<T>>; export function useRecord<T=Record<string,unknown>>(type:string,id:string,options?:{autoRefresh?:boolean}):{data:ArtefactRecord<T>|null;loading:boolean;error:string|null;reload:()=>void;scope:'personal'|'shared'|null;canWrite:boolean;policyVersion:number;stale:boolean;refreshing:boolean}; export function currency(n:number):string;";
export async function compile(source, {mode='light',sdkDeclarations=''}={}) {
  if(typeof source!=='string'||Buffer.byteLength(source)>150000) return {ok:false,diagnostics:['Source must be a TSX string under 150 KB']};
  const started=performance.now();if(typeof sdkDeclarations!=='string'||Buffer.byteLength(sdkDeclarations)>131072)throw Error('Invalid installed SDK declarations'); const file=ts.createSourceFile('/virtual/App.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX); const violations=[];
  const legacyCharts=file.statements.some(n=>(ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&ts.isStringLiteral(n.moduleSpecifier)&&n.moduleSpecifier.text==='recharts');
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
  const allowed=new Set(['react','@platform/sdk','recharts','@platform/charts','@platform/ui']);
  const chartExports=new Set(['BarChart','LineChart','AreaChart','PieChart','ScatterChart','ComposedChart','ResponsiveContainer','XAxis','YAxis','CartesianGrid','Tooltip','Legend','Bar','Line','Area','Pie','Cell','Scatter','ReferenceLine','LabelList']);
  function visit(node){
    if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&analyticsCalls.has(node.expression.text)){
      const property=(value,name)=>ts.isObjectLiteralExpression(value)?value.properties.find(p=>ts.isPropertyAssignment(p)&&(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name))&&p.name.text===name)?.initializer:undefined;
      const input=node.arguments[0],inputs=input&&property(input,'inputs'),filter=inputs&&property(inputs,'filter'),categories=filter&&property(filter,'categoryIds');
      if(categories&&ts.isArrayLiteralExpression(categories)&&categories.elements.length===0)violations.push('Analysis filters require at least one real parent taxonomy category; categoryIds cannot be empty, even with include/exclude overrides.');
    }
    if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&analyticsCalls.has(node.expression.text)){let arg=node.arguments[0];while(arg&&ts.isParenthesizedExpression(arg))arg=arg.expression;if(arg&&ts.isAsExpression(arg)&&arg.type.kind===ts.SyntaxKind.AnyKeyword)violations.push('Do not cast analytics requests to any. General analyse requires method llm; label requires a pinned taxonomy. Fix the typed request; omit requestId unless you supply a fresh valid operation identity.');}
    if(ts.isImportDeclaration(node)||ts.isExportDeclaration(node)) {
      if(node.moduleSpecifier && (!ts.isStringLiteral(node.moduleSpecifier)||!allowed.has(node.moduleSpecifier.text))) violations.push(`Import not approved: ${node.moduleSpecifier.getText(file)}`);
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
  visit(file); if(violations.length) return {ok:false,diagnostics:[...new Set(violations)]};
  const options={paths:{'@platform/charts':[`${process.cwd()}/src/runtime/charts.tsx`],'@platform/ui':[`${process.cwd()}/src/runtime/ui/index.ts`]},strict:true,noEmit:true,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,jsx:ts.JsxEmit.React,esModuleInterop:true,allowSyntheticDefaultImports:true,skipLibCheck:true,lib:['lib.es2022.d.ts','lib.dom.d.ts'],types:['react','react-dom']};
  const host=ts.createCompilerHost(options),origGet=host.getSourceFile.bind(host),origExists=host.fileExists.bind(host),origRead=host.readFile.bind(host);
  const path=`${process.cwd()}/.virtual-App.tsx`,decl=`${process.cwd()}/.virtual-sdk.d.ts`,contract=`${process.cwd()}/.virtual-contract.tsx`;
  host.fileExists=p=>p===path||p===decl||p===contract||origExists(p);
  host.readFile=p=>p===path?source:p===decl?`declare module '@platform/sdk' {${sdkTypes}\n${sdkDeclarations}\n${readFileSync(new URL('./analytics-types.txt',import.meta.url),'utf8')}}`:p===contract?"import type {ComponentType} from 'react';import App from './.virtual-App';const Component:ComponentType=App;export default Component;":origRead(p);
  host.getSourceFile=(p,languageVersion,...args)=>p===path||p===decl||p===contract?ts.createSourceFile(p,host.readFile(p),languageVersion,true):origGet(p,languageVersion,...args);
  const program=ts.createProgram([path,decl,contract],options,host);
  const diagnostics=ts.getPreEmitDiagnostics(program).map(d=>{const loc=d.file&&d.start!==undefined?d.file.getLineAndCharacterOfPosition(d.start):null;return `${d.file?.fileName===path?'App.tsx':d.file?.fileName??'TypeScript'}${loc?`:${loc.line+1}:${loc.character+1}`:''}: ${ts.flattenDiagnosticMessageText(d.messageText,' ')}`;});
  diagnostics.push(...checkAnalysisSchemas(program,program.getSourceFile(path)));
  if(diagnostics.length)return {ok:false,diagnostics};
  const checked=performance.now();
  try {
    const full=mode==='full';
    const plugins=full?[{name:'full-project',setup(build){build.onResolve({filter:/^generated-app$/},()=>({path:'app',namespace:'generated'}));build.onLoad({filter:/.*/,namespace:'generated'},()=>({contents:source,loader:'tsx',resolveDir:process.cwd()}));build.onResolve({filter:/^@platform\/(sdk|charts|ui)$/},()=>({path:`${process.cwd()}/src/runtime/platform.tsx`}));}}]:[{name:'approved-platform-imports',setup(build){build.onResolve({filter:/.*/},args=>{if(allowed.has(args.path))return {path:'/runtime/platform.js',external:true};return {errors:[{text:`Import not approved: ${args.path}`} ]};});}}];
    const contents=full?"import App from 'generated-app';import {mount} from './src/runtime/platform.tsx';mount(App);":source;
    const result=await esbuild.build({stdin:{contents,loader:'tsx',sourcefile:'App.tsx',resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser',minify:true,define:{'process.env.NODE_ENV':'"production"'},sourcemap:'external',outfile:'app.js',plugins,logLevel:'silent'});
    const code=result.outputFiles.find(x=>x.path.endsWith('app.js')).text,map=result.outputFiles.find(x=>x.path.endsWith('.map')).text;
    return {ok:true,code,map,css:await artefactStyles(source),recordSchemas,timings:{typeAndPolicyMs:checked-started,compileMs:performance.now()-checked,totalMs:performance.now()-started},versions:{sourceDeclarations:sdkDeclarations?createHash('sha256').update(sdkDeclarations).digest('hex'):null,typescript:ts.version,esbuild:esbuild.version,chartEngine:legacyCharts?'recharts-legacy':'tanstack-v1'}};
  }catch(e){return {ok:false,diagnostics:[e.message]};}
}
if(process.argv.includes('--stdio')) {try{const result=await (async()=>{const input=JSON.parse(readFileSync(0,'utf8'));return compile(input.source,{mode:input.mode,sdkDeclarations:input.sdkDeclarations})})();writeFileSync(1,JSON.stringify(result));}catch(e){writeFileSync(1,JSON.stringify({ok:false,diagnostics:[e.message]}));process.exitCode=1;}}
