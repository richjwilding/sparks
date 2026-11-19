import ts from 'typescript';
// A generation quality gate, not a proof of semantic data flow or a security sandbox.
export function connectedSourcePolicy(source){
 if(typeof source!=='string')return {ok:false,diagnostics:['Source must be TSX text']};
 const file=ts.createSourceFile('App.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),queryNames=new Set(),namespaces=new Set();let calls=0,embedded=false;
 for(const statement of file.statements)if(ts.isImportDeclaration(statement)&&statement.moduleSpecifier.text==='@platform/sdk'){
  const bindings=statement.importClause?.namedBindings;if(bindings&&ts.isNamedImports(bindings))for(const e of bindings.elements)if(['query','useQuery','loadRecord','useRecord','analyse','startAnalysis','readAnalysis','discoverCategories','applyLabels','reviewRelevance'].includes((e.propertyName??e.name).text))queryNames.add(e.name.text);if(bindings&&ts.isNamespaceImport(bindings))namespaces.add(bindings.name.text);
 }
 function visit(node){
  if(ts.isCallExpression(node)&&(ts.isIdentifier(node.expression)&&queryNames.has(node.expression.text)||ts.isPropertyAccessExpression(node.expression)&&ts.isIdentifier(node.expression.expression)&&namespaces.has(node.expression.expression.text)&&['query','useQuery','loadRecord','useRecord','analyse','startAnalysis','readAnalysis','discoverCategories','applyLabels','reviewRelevance'].includes(node.expression.name.text)))calls++;
  if(ts.isArrayLiteralExpression(node))for(const element of node.elements)if(ts.isObjectLiteralExpression(element)){
   const props=new Map(element.properties.filter(ts.isPropertyAssignment).map(p=>[p.name.getText(file).replace(/['"]/g,''),p.initializer]));
   const dated=[...props].some(([k,v])=>/date|start|end|time/i.test(k)&&ts.isStringLiteralLike(v)&&/^\d{4}-\d{2}-\d{2}/.test(v.text));
   if(dated&&['summary','text','body','title'].some(k=>{const v=props.get(k);return v&&ts.isStringLiteralLike(v)&&v.text.length>5}))embedded=true;
  }
  ts.forEachChild(node,visit);
 }
 visit(file);const diagnostics=[];
 if(!calls)diagnostics.push('Connected artefacts must obtain displayed records through SDK query/useQuery or managed-record APIs at runtime. This applies to Live and Snapshot modes; snapshot records are managed by the backend, never copied into TSX.');
 if(embedded)diagnostics.push('Embedded dated source records detected. Remove hard-coded event/message arrays and derive the view from runtime rows. Static layout, taxonomy and parsing rules are allowed.');
 return {ok:diagnostics.length===0,diagnostics};
}
