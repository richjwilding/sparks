import ts from 'typescript';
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
export function literalUploadedDatasetNames(source){
 const file=ts.createSourceFile('App.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const bindings=new Set();
 for(const statement of file.statements){
  if(!ts.isImportDeclaration(statement)||statement.moduleSpecifier.text!=='@platform/sdk')continue;
  const imports=statement.importClause?.namedBindings;
  if(imports&&ts.isNamedImports(imports))for(const item of imports.elements)
   if(['query','useQuery'].includes((item.propertyName??item.name).text))bindings.add(item.name.text);
 }
 const names=new Set();
 function visit(node){
  if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&bindings.has(node.expression.text)&&
     node.arguments.length&&ts.isObjectLiteralExpression(node.arguments[0])){
   const properties=new Map(node.arguments[0].properties.filter(property=>ts.isPropertyAssignment(property)&&
    (ts.isIdentifier(property.name)||ts.isStringLiteral(property.name))).map(property=>[property.name.text,property.initializer]));
   const dataset=properties.get('dataset'),name=properties.get('name');
   if(dataset&&name&&ts.isStringLiteralLike(dataset)&&dataset.text==='uploaded-file'&&ts.isStringLiteralLike(name))names.add(name.text);
  }
  ts.forEachChild(node,visit);
 }
 if(bindings.size)visit(file);
 return [...names];
}
export async function compileCandidate(source, {signal, mode='light', executor=process.env.BUILD_EXECUTOR??containerEngine().engine}={}) {
  if(!['podman','docker','process'].includes(executor))throw new Error('Unknown build executor');
  if(running>=4)throw new Error('Build capacity reached');running++;
  const name=`builder-check-${crypto.randomUUID()}`;
  try {
    const args=executor!=='process'?['run','--rm','--name',name,'-i','--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--pids-limit=64','--memory=768m','--cpus=1','--tmpfs=/tmp:rw,noexec,nosuid,size=64m',containerEngine().image]:['src/worker/compile.mjs','--stdio'];
    const result=await runProcess(executor!=='process'?executor:process.execPath,args,JSON.stringify({source,mode,sdkDeclarations:sourceDeclarations()}),{signal,cwd:resolve('.'),timeout:60000});
    if(result.code!==0)throw new Error(`Compiler worker failed: ${result.stderr.slice(0,1200)}`);
    const output=JSON.parse(result.stdout);output.executor=executor;if(output.ok&&mode==='light'){output.runtime=JSON.parse(readFileSync(resolve('dist/runtime/'+(output.versions?.chartEngine==='tanstack-v1'?'manifest.json':'legacy-manifest.json')),'utf8'));output.code=output.code.replaceAll('/runtime/platform.js',`/runtime/${output.runtime.id}/platform.js`);}return output;
  } finally {
    running--;
    if(['podman','docker'].includes(executor)) {const cleaner=spawn(executor,['rm','-f',name],{stdio:'ignore'});cleaner.on('error',()=>{});}
  }
}
