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
export function literalUploadedQueries(source){
 const file=ts.createSourceFile('App.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const bindings=new Set();
 for(const statement of file.statements){
  if(!ts.isImportDeclaration(statement)||statement.moduleSpecifier.text!=='@platform/sdk')continue;
  const imports=statement.importClause?.namedBindings;
  if(imports&&ts.isNamedImports(imports))for(const item of imports.elements)
   if(['query','useQuery'].includes((item.propertyName??item.name).text))bindings.add(item.name.text);
 }
 const queries=[];
 // Resolve visible const aliases without executing JavaScript. Parameters and
 // mutable declarations stop lookup so an outer constant cannot mask a dynamic value.
 function binds(node,name){return ts.isIdentifier(node)?node.text===name:(ts.isObjectBindingPattern(node)||ts.isArrayBindingPattern(node))&&node.elements.some(element=>ts.isBindingElement(element)&&binds(element.name,name))}
 function resolve(node,seen=new Set()){
  while(node&&(ts.isParenthesizedExpression(node)||ts.isAsExpression(node)||ts.isSatisfiesExpression(node)))node=node.expression;
  if(!node||!ts.isIdentifier(node)||seen.has(node))return node;
  seen.add(node);const name=node.text;
  for(let scope=node.parent;scope;scope=scope.parent){
   if(ts.isFunctionLike(scope)&&scope.parameters.some(parameter=>binds(parameter.name,name)))return undefined;
   if(ts.isBlock(scope)||ts.isSourceFile(scope))for(const statement of scope.statements){
    if(!ts.isVariableStatement(statement))continue;
    for(const declaration of statement.declarationList.declarations)if(binds(declaration.name,name))return ts.isIdentifier(declaration.name)&&statement.declarationList.flags&ts.NodeFlags.Const?resolve(declaration.initializer,seen):undefined;
   }
  }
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
 function visit(node){
  if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&bindings.has(node.expression.text)&&node.arguments.length){
   const properties=propertiesOf(node.arguments[0]);
   if(properties?.get('dataset')==='uploaded-file'&&typeof properties.get('name')==='string')queries.push(Object.fromEntries(properties));
  }
  ts.forEachChild(node,visit);
 }
 if(bindings.size)visit(file);
 return queries;
}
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
   if(item.kind==='chart'&&item.textRegion)return sourceIds(item);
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
export function embeddedUploadedObservations(source){
 const file=ts.createSourceFile('App.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const numeric=node=>!!node&&(ts.isNumericLiteral(node)||
  ts.isPrefixUnaryExpression(node)&&[ts.SyntaxKind.MinusToken,ts.SyntaxKind.PlusToken].includes(node.operator)&&ts.isNumericLiteral(node.operand));
 let embedded=false;
 function visit(node){
  if(ts.isArrayLiteralExpression(node)){
   let observations=0;
   for(const entry of node.elements){
    if(!ts.isObjectLiteralExpression(entry))continue;
    const fields=new Map(entry.properties.filter(property=>ts.isPropertyAssignment(property)&&
      (ts.isIdentifier(property.name)||ts.isStringLiteral(property.name))).map(property=>[property.name.text,property.initializer]));
    const metric=fields.get('metric')??fields.get('series');
    const period=fields.get('year')??fields.get('period')??fields.get('category');
    const dated=period&&(ts.isNumericLiteral(period)||ts.isStringLiteralLike(period))&&
     /^(?:19|20)\d{2}(?:-\d{2}(?:-\d{2})?)?$/.test(period.text);
    const named=metric&&ts.isStringLiteralLike(metric)&&
     (numeric(fields.get('prior'))||period&&(numeric(period)||ts.isStringLiteralLike(period)));
    if(numeric(fields.get('value'))&&(dated||named))observations++;
    if(observations>=2){embedded=true;return}
   }
  }
  if(!embedded)ts.forEachChild(node,visit);
 }
 visit(file);
 return embedded;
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
