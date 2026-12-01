import ts from 'typescript';
import {validPreparationName} from '../runtime/preparation.mjs';
// Resolve references in this module only. The reviewer never loads files from an import path.
function stepSourceReader(tree,includeHelperReferences){
 const options={noLib:true,noResolve:true,types:[],target:ts.ScriptTarget.Latest};
 const host={...ts.createCompilerHost(options),getSourceFile:name=>name===tree.fileName?tree:undefined,
  fileExists:name=>name===tree.fileName,readFile:name=>name===tree.fileName?tree.text:undefined};
 const checker=ts.createProgram([tree.fileName],options,host).getTypeChecker();
 const range=node=>({start:node.getStart(tree),end:node.end});
 const byBlock=new Map();
 function read(step,withReferences){
  const helpers=[],dependencies=[],seen=new Set([step]);
  function visit(node){
   if(ts.isTypeNode(node))return;
   if(ts.isIdentifier(node)){
    const symbol=ts.isShorthandPropertyAssignment(node.parent)?checker.getShorthandAssignmentValueSymbol(node.parent):checker.getSymbolAtLocation(node);
    const decl=symbol?.valueDeclaration;
    let block;
    if(decl&&ts.isFunctionDeclaration(decl)&&decl.body&&decl.parent===tree)block=decl;
    if(decl&&ts.isVariableDeclaration(decl)&&decl.parent.parent.parent===tree&&decl.initializer)block=decl;
    if(block&&!seen.has(block)){
     seen.add(block);
     const fn=ts.isFunctionDeclaration(block)||ts.isArrowFunction(block.initializer)||ts.isFunctionExpression(block.initializer);
     const entry={name:symbol.name,...range(block)};
     if(fn&&withReferences){
      if(!byBlock.has(block)){
       const nested=read(block,false);
       byBlock.set(block,[...nested.helpers,...nested.dependencies]);
      }
      entry.references=byBlock.get(block);
     }
     (fn?helpers:dependencies).push(entry);ts.forEachChild(block,visit);
    }
   }
   ts.forEachChild(node,visit);
  }
  ts.forEachChild(step,visit);
  return {...range(step),helpers,dependencies};
 }
 return step=>read(step,includeHelperReferences);
}

export function preparationDefinitions(modules,{includeStepSources=false,includeHelperReferences=false}={}){
 const definitions=[],diagnostics=[],stepSources=Object.create(null);
 for(const [path,source]of Object.entries(modules)){
  const tree=ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS),calls=new Set();
  for(const statement of tree.statements)if(ts.isImportDeclaration(statement)&&statement.moduleSpecifier.text==='@platform/sdk'){
   const clause=statement.importClause,bindings=clause?.namedBindings;
   if(clause?.isTypeOnly)continue;
   if(!bindings||!ts.isNamedImports(bindings)||clause.name)diagnostics.push(path+': import only definePreparation and types from the SDK');
   else for(const item of bindings.elements)if(!item.isTypeOnly){if((item.propertyName??item.name).text==='definePreparation')calls.add(item.name.text);else diagnostics.push(path+': source queries belong in App.tsx; pass their results as named preparation inputs')}
  }
  const property=(node,name)=>node&&ts.isObjectLiteralExpression(node)?node.properties.find(p=>ts.isPropertyAssignment(p)&&(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name))&&p.name.text===name)?.initializer:undefined;
  const text=node=>node&&ts.isStringLiteralLike(node)?node.text:undefined;
  const texts=node=>node&&ts.isArrayLiteralExpression(node)&&node.elements.every(e=>text(e)!==undefined)?node.elements.map(text):undefined;
  const found=[];let sawCall=false;
  const readStep=includeStepSources?stepSourceReader(tree,includeHelperReferences):null;
  function visit(node){if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&calls.has(node.expression.text)){
   sawCall=true;
   if(node.arguments.length!==1||!ts.isObjectLiteralExpression(node.arguments[0])){
    diagnostics.push(path+": definePreparation takes one literal object and at most one result type. Example: definePreparation({id:'summary',inputs:['rows'],steps:[{id:'selected',title:'Select rows',inputs:['rows'],run:({rows})=>rows}],output:'selected'}). Put the calculation inside run and call the returned function with its named inputs.");
    return;
   }
   const config=node.arguments[0],id=text(property(config,'id')),inputs=texts(property(config,'inputs')),output=text(property(config,'output')),list=property(config,'steps');
   const steps=list&&ts.isArrayLiteralExpression(list)?list.elements.map(step=>({id:text(property(step,'id')),title:text(property(step,'title')),inputs:texts(property(step,'inputs')),line:tree.getLineAndCharacterOfPosition(step.getStart()).line+1,endLine:tree.getLineAndCharacterOfPosition(step.end).line+1})):[];
   if(!validPreparationName(id)||!inputs?.length||inputs.length>12||new Set(inputs).size!==inputs.length||!inputs.every(validPreparationName)||!output||!steps.length||steps.length>16||steps.some(s=>!validPreparationName(s.id)||!s.title||s.title.length>100||!s.inputs?.length))diagnostics.push(path+': declare literal preparation IDs, distinct named inputs (up to 12), steps (up to 16), short titles and output so the reviewer can identify them');
   else {const known=new Set(inputs);for(const step of steps){if(known.has(step.id)||step.inputs.some(i=>!known.has(i)))diagnostics.push(path+': preparation steps need distinct IDs and only original or earlier inputs');known.add(step.id)}if(!steps.some(s=>s.id===output))diagnostics.push(path+': output must name a preparation step');found.push({file:path,id,inputs,output,steps});if(readStep)stepSources[id]=Object.fromEntries(steps.map((s,i)=>[s.id,readStep(list.elements[i])]))}
  }ts.forEachChild(node,visit)}visit(tree);
  if(!sawCall)diagnostics.push(path+': expose the data transformation with definePreparation');
  definitions.push(...found);
 }
 if(new Set(definitions.map(d=>d.id)).size!==definitions.length)diagnostics.push('Preparation IDs must be unique across modules');
 return {definitions,diagnostics,...(includeStepSources?{stepSources}:{})};
}
