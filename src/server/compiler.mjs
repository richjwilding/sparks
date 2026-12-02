import {reviewablePdfTable} from './report-comparison.mjs';
import ts from 'typescript';
import {uploadedQueryError} from './uploaded-query.mjs';
import {sourceDeclarations} from './primary-source.mjs';
import {containerEngine} from './deployment.mjs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import {readFileSync} from 'node:fs';
let running = 0;
export function runProcess(command, args, input, { timeout = 60000, signal, cwd, env } = {}) {
  return new Promise((resolveResult, reject) => {
    const child = spawn(command, args, { cwd, env, stdio:['pipe','pipe','pipe'] });
    let stdout='',stderr='',bytes=0,settled=false;
    const finish=(error,result)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);error?reject(error):resolveResult(result);};
    const cancel=()=>{child.kill('SIGKILL');finish(new Error('Operation cancelled'));};
    const timer=setTimeout(()=>{child.kill('SIGKILL');finish(new Error('Worker timed out'));},timeout);
    child.on('error',e=>finish(e));
    child.stdout.on('data',c=>{bytes+=c.length;if(bytes>4*1024*1024)cancel();else stdout+=c;});
    child.stderr.on('data',c=>{stderr=(stderr+c).slice(-4000);});
    child.on('close',code=>finish(null,{code,stdout,stderr}));
    child.stdin.on('error',()=>{});child.stdin.end(input);
    signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
  });
}
export function inspectUploadedReads(source){
 const file=ts.createSourceFile('App.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const bindings=new Set();
 for(const statement of file.statements){
  if(!ts.isImportDeclaration(statement)||statement.moduleSpecifier.text!=='@platform/sdk')continue;
  const imports=statement.importClause?.namedBindings;
  if(imports&&ts.isNamedImports(imports))for(const item of imports.elements)
   if(['query','useQuery'].includes((item.propertyName??item.name).text))bindings.add(item.name.text);
 }
 const queries=[],unresolvedHelpers=new Set();
 if(!bindings.size)return {queries,unresolvedHelpers:[]};
 // Bind names in this source only. Nothing is executed or loaded from imports.
 const program=ts.createProgram([file.fileName],{noLib:true,noResolve:true,jsx:ts.JsxEmit.Preserve},{
  getSourceFile:name=>name===file.fileName?file:undefined,fileExists:name=>name===file.fileName,readFile:name=>name===file.fileName?source:undefined,
  getDefaultLibFileName:()=>'',writeFile(){},getCurrentDirectory:()=>'',getDirectories:()=>[],getCanonicalFileName:name=>name,useCaseSensitiveFileNames:()=>true,getNewLine:()=>'\n'
 });
 const checker=program.getTypeChecker(),calls=new Map(),reads=[],written=new Set();
 function symbol(node){return ts.isShorthandPropertyAssignment(node.parent)?checker.getShorthandAssignmentValueSymbol(node.parent):checker.getSymbolAtLocation(node)}
 function markWrite(node){
  while(ts.isPropertyAccessExpression(node)||ts.isElementAccessExpression(node))node=node.expression;
  if(ts.isIdentifier(node))written.add(symbol(node));
 }
 function index(node){
  if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)){
   const callee=symbol(node.expression);
   if(callee){
    if(!calls.has(callee))calls.set(callee,[]);
    calls.get(callee).push(node);
    if(bindings.has(node.expression.text)&&callee.declarations?.some(ts.isImportSpecifier)&&node.arguments.length)reads.push(node);
   }
  }
  if(ts.isBinaryExpression(node)&&node.operatorToken.kind>=ts.SyntaxKind.FirstAssignment&&node.operatorToken.kind<=ts.SyntaxKind.LastAssignment)markWrite(node.left);
  if(ts.isDeleteExpression(node))markWrite(node.expression);
  if((ts.isPrefixUnaryExpression(node)||ts.isPostfixUnaryExpression(node))&&[ts.SyntaxKind.PlusPlusToken,ts.SyntaxKind.MinusMinusToken].includes(node.operator))markWrite(node.operand);
  ts.forEachChild(node,index);
 }
 index(file);
 let argumentsByParameter=new Map();
 function resolve(node,seen=new Set()){
  while(node&&(ts.isParenthesizedExpression(node)||ts.isAsExpression(node)||ts.isSatisfiesExpression(node)))node=node.expression;
  if(!node||!ts.isIdentifier(node))return node;
  const binding=symbol(node),decl=binding?.valueDeclaration;
  if(!decl||seen.has(decl)||written.has(binding))return undefined;
  seen.add(decl);
  if(argumentsByParameter.has(decl))return resolve(argumentsByParameter.get(decl),seen);
  if(ts.isVariableDeclaration(decl)&&ts.isIdentifier(decl.name)&&decl.parent.flags&ts.NodeFlags.Const)return resolve(decl.initializer,seen);
  return undefined;
 }
 function literal(node,seen=new Set()){
  node=resolve(node);if(!node||seen.has(node))return undefined;seen.add(node);
  if(ts.isStringLiteralLike(node))return node.text;
  if(ts.isNumericLiteral(node))return Number(node.text);
  if(ts.isPrefixUnaryExpression(node)&&[ts.SyntaxKind.MinusToken,ts.SyntaxKind.PlusToken].includes(node.operator)){const value=literal(node.operand,seen);return typeof value==='number'?(node.operator===ts.SyntaxKind.MinusToken?-value:value):undefined}
  return node.kind===ts.SyntaxKind.TrueKeyword?true:node.kind===ts.SyntaxKind.FalseKeyword?false:node.kind===ts.SyntaxKind.NullKeyword?null:undefined;
 }
 function propertiesOf(node,seen=new Set()){
  node=resolve(node);if(!node||!ts.isObjectLiteralExpression(node)||seen.has(node))return null;seen.add(node);const properties=new Map();
  for(const property of node.properties){
   if(ts.isSpreadAssignment(property)){const spread=propertiesOf(property.expression,seen);if(spread)for(const [key,value]of spread)properties.set(key,value);else properties.clear()}
   else if(ts.isPropertyAssignment(property)&&(ts.isIdentifier(property.name)||ts.isStringLiteral(property.name)))properties.set(property.name.text,literal(property.initializer));
   else if(ts.isShorthandPropertyAssignment(property))properties.set(property.name.text,literal(property.name));
  }
  seen.delete(node);return properties;
 }
 function record(read){
  const fields=propertiesOf(read.arguments[0]);
  if(fields?.get('dataset')!==undefined&&fields.get('dataset')!=='uploaded-file')return true;
  if(fields?.get('dataset')!=='uploaded-file'||typeof fields.get('name')!=='string')return false;
  queries.push(Object.fromEntries(fields));return true;
 }
 for(const read of reads){
  // Pair parameters with one caller at a time so names and query options stay together.
  let fn=read.parent,name;
  for(;fn;fn=fn.parent){
   if(ts.isFunctionDeclaration(fn)){name=fn.name;break}
   if((ts.isArrowFunction(fn)||ts.isFunctionExpression(fn))&&ts.isVariableDeclaration(fn.parent)&&fn.parent.parent.flags&ts.NodeFlags.Const){name=fn.parent.name;break}
  }
  const binding=name&&ts.isIdentifier(name)?symbol(name):undefined;
  const callers=binding&&!written.has(binding)?calls.get(binding):undefined;
  if(!callers?.length){if(!record(read)&&binding)unresolvedHelpers.add(name.text);continue}
  for(const call of callers){
   argumentsByParameter=new Map(fn.parameters.map((parameter,i)=>[parameter,call.arguments[i]]));
   if(!record(read))unresolvedHelpers.add(name.text);
  }
  argumentsByParameter.clear();
 }
 return {queries,unresolvedHelpers:[...unresolvedHelpers]};
}
export function literalUploadedQueries(source){return inspectUploadedReads(source).queries}
export function uploadedQueryDiagnostics(source){return [...new Set(literalUploadedQueries(source).map(query=>{const error=uploadedQueryError(query,{partial:true});return error?'Uploaded dataset '+JSON.stringify(query.name)+': '+error:null}).filter(Boolean))]}
export function literalUploadedDatasetNames(source){
 return [...new Set(literalUploadedQueries(source).map(query=>query.name))];
}
export function comparisonSourceStrings(source){
 const file=ts.createSourceFile('App.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const strings=new Set();
 function visit(node){
  if(ts.isStringLiteralLike(node))strings.add(node.text);
  ts.forEachChild(node,visit);
 }
 visit(file);
 return strings;
}
export function hasStaticComparisonFigures(source){
 const file=ts.createSourceFile('App.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const formatted=/(?:[€£$]\s*[-+]?\d|\d\s*(?:%|bps\b|[bm]n\b))/i;
 function visit(node){
  if(ts.isJsxText(node)&&formatted.test(node.text))return true;
  if(ts.isJsxExpression(node)&&!ts.isJsxAttribute(node.parent)&&node.expression&&
     ts.isStringLiteralLike(node.expression)&&formatted.test(node.expression.text))return true;
  return ts.forEachChild(node,visit);
 }
 return !!visit(file);
}
export function uploadedDatasetDiagnostics(names,priorNames,requiredFiles,{files,datasets},pdfReviewFiles=new Set()){
 const byName=new Map(datasets.map(dataset=>[dataset.name,dataset]));
 const prior=new Set(priorNames);
 const sourceIds=dataset=>dataset?.fileIds??(dataset?.fileId?[dataset.fileId]:[]);
 const covered=new Set(names.flatMap(name=>sourceIds(byName.get(name))));
 const reviewedSources=dataset=>{
  const visit=(item,seen)=>{if(!item||seen.has(item.name))return [];seen.add(item.name);
   if(reviewablePdfTable(item))return sourceIds(item);
   const names=item.kind==='combined'?item.spec.inputs.map(input=>input.dataset):item.kind==='analysis'?item.recipe?.inputs?.filter(input=>input.query?.dataset==='uploaded-file').map(input=>input.query.name)??[]:[];
   return names.flatMap(name=>visit(byName.get(name),seen));
  };return visit(dataset,new Set());
 };
 const reviewBindings=new Set(datasets.filter(dataset=>names.includes(dataset.name)).flatMap(reviewedSources));
 const queryExample=dataset=>'useQuery({dataset:"uploaded-file",name:'+JSON.stringify(dataset)+'})';
 return [
  ...names.filter(name=>!prior.has(name)&&!byName.has(name)).map(name=>
   'Uploaded dataset "'+name+'" has not been saved. Save the extraction before querying it.'),
  ...files.filter(file=>pdfReviewFiles.has(file.id)&&!reviewBindings.has(file.id)).map(file=>{
   const saved=datasets.filter(dataset=>reviewedSources(dataset).includes(file.id)).map(dataset=>dataset.name);
   return saved.length?'Query a saved PDF extract for "'+file.name+'" with '+saved.map(queryExample).join(' or ')+'. Render the query result’s data.rows.':
    'No PDF region extraction has been saved for "'+file.name+'". Use find_pdf_candidates and select_pdf_table before editing the app, or report the extraction gap.';
  }),
  ...files.filter(file=>requiredFiles.has(file.id)&&!pdfReviewFiles.has(file.id)&&!covered.has(file.id)).map(file=>{
   const saved=datasets.filter(dataset=>sourceIds(dataset).includes(file.id)).map(dataset=>dataset.name);
   return saved.length
    ?'Query a saved dataset for "'+file.name+'" with '+saved.map(queryExample).join(' or ')+'. Render the query result’s data.rows.'
    :'No dataset has been saved for "'+file.name+'". A source edit cannot fix this. Return to the extraction tools and verify the saved values before building. If extraction cannot be verified, explain the gap to the user.';
  })
 ];
}
function embeddedObservationLocations(source,fileName='App.tsx',limit=8){
 const file=ts.createSourceFile(fileName,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const numeric=node=>!!node&&(ts.isNumericLiteral(node)||
  ts.isPrefixUnaryExpression(node)&&[ts.SyntaxKind.MinusToken,ts.SyntaxKind.PlusToken].includes(node.operator)&&ts.isNumericLiteral(node.operand));
 // Distinguish common rendering/configuration constants from observation rows.
 // This remains a structural check, not a proof of semantic provenance.
 const configuration=new Set(['style','styles','layout','options','config','configuration','axis','axes','domain','bounds','margin','padding','font','legend','palette','theme',
  'width','height','size','min','max','minimum','maximum','limit','offset','index','order','id','code','strokeWidth','fontSize','tickCount','threshold','target','columns',
  'year','period','date','fiscalYear','quarter','month','opacity','alpha','radius','barSize','lineWidth','strokeOpacity','fillOpacity']);
 const fieldsFor=node=>new Map(node.properties.filter(property=>ts.isPropertyAssignment(property)&&
  (ts.isIdentifier(property.name)||ts.isStringLiteral(property.name))).map(property=>[property.name.text,property.initializer]));
 const measurements=(node,depth=0)=>{
  if(depth>3)return 0;if(numeric(node))return 1;
  if(ts.isArrayLiteralExpression(node))return node.elements.reduce((n,item)=>n+measurements(item,depth+1),0);
  if(ts.isObjectLiteralExpression(node))return [...fieldsFor(node)].reduce((n,[key,value])=>n+(configuration.has(key)?0:measurements(value,depth+1)),0);
  return 0;
 };
 const locations=[];
 function visit(node){
  if(locations.length>=limit)return;
  if(ts.isArrayLiteralExpression(node)){
   let observations=0;
   for(const entry of node.elements){
    if(!ts.isObjectLiteralExpression(entry))continue;
    const fields=fieldsFor(entry);
    const metric=fields.get('metric')??fields.get('series');
    const period=fields.get('year')??fields.get('period')??fields.get('category');
    const dated=period&&(ts.isNumericLiteral(period)||ts.isStringLiteralLike(period))&&
     /^(?:19|20)\d{2}(?:-\d{2}(?:-\d{2})?)?$/.test(period.text);
    const named=metric&&ts.isStringLiteralLike(metric)&&
     (numeric(fields.get('prior'))||period&&(numeric(period)||ts.isStringLiteralLike(period)));
    const identity=[...fields].some(([key,value])=>!['key','type','color','format','unit','currency'].includes(key)&&ts.isStringLiteralLike(value)&&!!value.text.trim());
    const direct=[...fields].some(([key,value])=>key!=='value'&&!configuration.has(key)&&numeric(value));
    const grouped=[...fields].some(([key,value])=>!configuration.has(key)&&(ts.isObjectLiteralExpression(value)||ts.isArrayLiteralExpression(value))&&measurements(value)>=2);
    if(numeric(fields.get('value'))&&(dated||named)||identity&&(direct||grouped))observations++;
    if(observations>=2){
     const start=file.getLineAndCharacterOfPosition(node.getStart(file));
     const end=file.getLineAndCharacterOfPosition(node.getEnd()-1);
     locations.push(`${fileName}:${start.line+1}:${start.character+1}${end.line>start.line?`–${end.line+1}`:''}`);
     break;
    }
   }
  }
  ts.forEachChild(node,visit);
 }
 visit(file);
 return locations;
}
export function embeddedUploadedObservations(source){
 return embeddedObservationLocations(source,'App.tsx',1).length>0;
}
export function sourceObservationDiagnostics(source,{hasSourceEvidence=false,files={'App.tsx':source}}={}){
 if(!hasSourceEvidence||!embeddedUploadedObservations(source))return [];
 const locations=[];
 for(const [path,code] of Object.entries(files)){
  locations.push(...embeddedObservationLocations(code,path,8-locations.length));
  if(locations.length>=8)break;
 }
 const where=locations.length?' at '+locations.join(', '):'';
 return [`Embedded observation rows found${where}. Derive displayed metrics from saved dataset query results, including summary cards and fallback states. Web search is discovery, not permission to copy source figures into code. Failed or rejected source imports must remain explicit gaps.`];
}
export function fixedInlineThemeDiagnostics(source){
 const file=ts.createSourceFile('App.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const diagnostics=[];
 const themeProperty=/^(?:color|background(?:Color)?|border(?:Top|Right|Bottom|Left)?(?:Color)?)$/;
 const fixedColor=/(?:#[0-9a-f]{3,8}\b|(?:rgba?|hsla?)\()/i;
 function visit(node){
  if(diagnostics.length>=8)return;
  if(ts.isJsxAttribute(node)&&node.name.getText(file)==='style'&&node.initializer&&ts.isJsxExpression(node.initializer)){
   const value=node.initializer.expression;
   if(value&&ts.isObjectLiteralExpression(value))for(const property of value.properties){
    if(diagnostics.length>=8)break;
    if(!ts.isPropertyAssignment(property)||!ts.isIdentifier(property.name)&&!ts.isStringLiteralLike(property.name)||
       !themeProperty.test(property.name.text)||!ts.isStringLiteralLike(property.initializer)||
       !fixedColor.test(property.initializer.text)||/var\(/.test(property.initializer.text))continue;
    const {line,character}=file.getLineAndCharacterOfPosition(property.getStart(file));
    diagnostics.push(`App.tsx:${line+1}:${character+1}: Use a semantic theme token for inline ${property.name.text}. Check the preview in light and dark mode.`);
   }
  }
  ts.forEachChild(node,visit);
 }
 visit(file);
 return diagnostics;
}

export async function compileCandidate(source, {signal, mode='light', modules={},executor=process.env.BUILD_EXECUTOR??containerEngine().engine}={}) {
  const queryDiagnostics=[source,...Object.values(modules)].flatMap(uploadedQueryDiagnostics);if(queryDiagnostics.length)return {ok:false,diagnostics:queryDiagnostics,timings:{},executor};
  if(!['podman','docker','process'].includes(executor))throw new Error('Unknown build executor');
  if(running>=4)throw new Error('Build capacity reached');running++;
  const name=`builder-check-${crypto.randomUUID()}`;
  try {
    const args=executor!=='process'?['run','--rm','--name',name,'-i','--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--pids-limit=64','--memory=768m','--cpus=1','--tmpfs=/tmp:rw,noexec,nosuid,size=64m',containerEngine().image]:['src/worker/compile.mjs','--stdio'];
    const result=await runProcess(executor!=='process'?executor:process.execPath,args,JSON.stringify({source,modules,mode,sdkDeclarations:sourceDeclarations()}),{signal,cwd:resolve('.'),timeout:60000});
    if(result.code!==0)throw new Error(`Compiler worker failed: ${result.stderr.slice(0,1200)}`);
    const output=JSON.parse(result.stdout);output.executor=executor;if(output.ok&&mode==='light'){output.runtime=JSON.parse(readFileSync(resolve('dist/runtime/'+(output.versions?.chartEngine==='tanstack-v1'?'manifest.json':'legacy-manifest.json')),'utf8'));output.code=output.code.replaceAll('/runtime/platform.js',`/runtime/${output.runtime.id}/platform.js`);}return output;
  } finally {
    running--;
    if(['podman','docker'].includes(executor)) {const cleaner=spawn(executor,['rm','-f',name],{stdio:'ignore'});cleaner.on('error',()=>{});}
  }
}
