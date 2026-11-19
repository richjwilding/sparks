import ts from 'typescript';
import {validateAnalysisOutputSchema} from './record-schemas.mjs';
// Read literal JSON/const bindings through TypeScript symbols. Never evaluate
// generated code; unresolved/dynamic expressions retain backend validation.
export function checkAnalysisSchemas(program,file){
 const checker=program.getTypeChecker(),diagnostics=[];
 const unwrap=n=>{while(n&&(ts.isAsExpression(n)||ts.isSatisfiesExpression(n)||ts.isParenthesizedExpression(n)))n=n.expression;return n};
 const constant=(node,seen)=>{const declaration=checker.getSymbolAtLocation(node)?.valueDeclaration;if(!declaration||!ts.isVariableDeclaration(declaration)||!(declaration.parent.flags&ts.NodeFlags.Const)||!declaration.initializer||seen.has(declaration))throw Error('dynamic');return declaration};
 function value(node,seen=new Set(),state={count:0},depth=0){
  node=unwrap(node);if(!node||++state.count>10000||depth>32)throw Error('dynamic');
  if(ts.isIdentifier(node)){const d=constant(node,seen);return value(d.initializer,new Set([...seen,d]),state,depth+1)}
  if(ts.isStringLiteral(node)||ts.isNumericLiteral(node))return ts.isNumericLiteral(node)?Number(node.text):node.text;
  if(node.kind===ts.SyntaxKind.TrueKeyword)return true;if(node.kind===ts.SyntaxKind.FalseKeyword)return false;if(node.kind===ts.SyntaxKind.NullKeyword)return null;
  if(ts.isPrefixUnaryExpression(node)&&node.operator===ts.SyntaxKind.MinusToken&&ts.isNumericLiteral(node.operand))return -Number(node.operand.text);
  if(ts.isArrayLiteralExpression(node))return node.elements.map(n=>value(n,seen,state,depth+1));
  if(ts.isObjectLiteralExpression(node)){const out=Object.create(null);for(const p of node.properties){if(ts.isSpreadAssignment(p)){const spread=value(p.expression,seen,state,depth+1);if(!spread||typeof spread!=='object'||Array.isArray(spread))throw Error('dynamic');Object.assign(out,spread)}else if(ts.isPropertyAssignment(p)&&(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name)))out[p.name.text]=value(p.initializer,seen,state,depth+1);else throw Error('dynamic')}return out}
  throw Error('dynamic');
 }
 function schemaExpression(node,seen=new Set()){
  node=unwrap(node);if(!node)return null;
  if(ts.isIdentifier(node)){try{const d=constant(node,seen);return schemaExpression(d.initializer,new Set([...seen,d]))}catch{return null}}
  if(!ts.isObjectLiteralExpression(node))return null;
  for(const p of [...node.properties].reverse()){if(ts.isSpreadAssignment(p))return null;if(ts.isPropertyAssignment(p)&&(ts.isIdentifier(p.name)||ts.isStringLiteral(p.name))&&p.name.text==='outputSchema')return p.initializer}return null;
 }
 function visit(node){
  if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)){
   const declaration=checker.getSymbolAtLocation(node.expression)?.declarations?.find(d=>ts.isImportSpecifier(d)),name=declaration&&(declaration.propertyName??declaration.name).text,mod=declaration?.parent?.parent?.parent?.moduleSpecifier;
   if(['analyse','startAnalysis'].includes(name)&&mod&&ts.isStringLiteral(mod)&&mod.text==='@platform/sdk'){
    const expression=schemaExpression(node.arguments[0]);if(expression){let schema,known=false;try{schema=value(expression);known=true}catch{}if(known)try{validateAnalysisOutputSchema(schema)}catch(error){const loc=file.getLineAndCharacterOfPosition(expression.getStart(file));diagnostics.push(`App.tsx:${loc.line+1}:${loc.character+1}: ${error.message}`)}}
   }
  }
  ts.forEachChild(node,visit);
 }
 visit(file);return diagnostics;
}
