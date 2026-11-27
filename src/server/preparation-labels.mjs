// Discover labels only where the source connects a preparation output to a
// chart's data or the outer row loop of a labelled section.
import ts from 'typescript';

function children(node,predicate){
 const result=[];
 function visit(child){if(predicate(child))result.push(child);else ts.forEachChild(child,visit)}
 ts.forEachChild(node,visit);return result;
}
function unwrap(node){
 while(node&&(ts.isAsExpression(node)||ts.isParenthesizedExpression(node)||ts.isNonNullExpression(node)||ts.isSatisfiesExpression(node)))node=node.expression;
 return node;
}
function field(node,name){return node?.properties?.find(p=>p.name?.text===name)?.initializer}
function attribute(node,name){return node.attributes.properties.find(p=>p.name?.text===name)?.initializer}
function uiTitle(node){
 for(let scope=node;scope;scope=scope.parent){
  if(!ts.isJsxElement(scope))continue;
  const heading=attribute(scope.openingElement,'aria-label');
  if(heading&&ts.isStringLiteral(heading))return heading.text;
  if(scope.openingElement.tagName.getText()==='section'){
   const headings=children(scope,n=>ts.isJsxElement(n)&&/^h[1-6]$/.test(n.openingElement.tagName.getText()));
   if(headings.length===1&&headings[0].children.every(ts.isJsxText))return headings[0].children.map(c=>c.text.trim()).join(' ');
  }
 }
}
export function preparationLabels(appSource,modules,definitions,{automaticLinks=false}={}){
 const labels={};
 if(!appSource||!definitions.length)return labels;
 const app=ts.createSourceFile('App.tsx',appSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const vars=children(app,ts.isVariableDeclaration);
 const uses=children(app,n=>ts.isJsxSelfClosingElement(n)||ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.name.text==='map');
 for(const def of definitions){
  const mod=ts.createSourceFile(def.file,modules[def.file],ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
  const decl=children(mod,ts.isVariableDeclaration).find(d=>ts.isCallExpression(d.initializer??d)&&field(d.initializer.arguments[0],'id')?.text===def.id);
  if(!decl)continue;
  const cfg=decl.initializer.arguments[0],step=field(cfg,'steps')?.elements?.find(s=>field(s,'id')?.text===def.output);
  const run=field(step,'run');if(!run?.body)continue;
  const local=children(run.body,ts.isVariableDeclaration);
  const resolve=(n,seen=new Set())=>{
   n=unwrap(n);if(!n||!ts.isIdentifier(n)||seen.has(n.text))return n;
   const declarations=local.filter(d=>d.name.text===n.text);if(declarations.length!==1)return n;
   seen.add(n.text);return resolve(declarations[0].initializer,seen);
  };
  const output=resolve(ts.isBlock(run.body)?run.body.statements.findLast(ts.isReturnStatement)?.expression:run.body);
  if(!output||!ts.isObjectLiteralExpression(output))continue;
  const names=new Map();
  for(const prop of output.properties){
   const input=resolve(prop.initializer??prop.name);
   if(input&&ts.isIdentifier(input)&&def.steps.some(s=>s.id===input.text))names.set(prop.name?.text,input.text);
  }
  const imports=app.statements.filter(s=>ts.isImportDeclaration(s)&&s.moduleSpecifier.text==='./'+def.file.replace(/\.ts$/,'')).flatMap(s=>s.importClause?.namedBindings?.elements??[]);
  const prepare=imports.find(i=>(i.propertyName??i.name).text===decl.name.text)?.name.text;
  if(!prepare)continue;
  const results=new Set(vars.filter(d=>d.initializer&&ts.isIdentifier(d.name)&&children(d,n=>ts.isCallExpression(n)&&n.expression.getText()===prepare).length).map(d=>d.name.text));
  const aliases=new Map();
  for(const d of vars)if(ts.isObjectBindingPattern(d.name)&&results.has(d.initializer?.getText()))for(const el of d.name.elements)aliases.set(el.name.text,(el.propertyName??el.name).text);
  const matches=new Map(),explicit=new Map();
  for(const use of uses){
   let value,title;
   if(ts.isJsxSelfClosingElement(use)){
    if(use.tagName.getText()==='ExplainCalculation'&&attribute(use,'preparation')?.text===def.id){
     const target=attribute(use,'step')?.text,label=attribute(use,'label')?.text;
     if(label&&def.steps.some(step=>step.id===target))explicit.set(target,uiTitle(use)??label);
    }
    value=attribute(use,'data')?.expression;title=attribute(use,'label')?.text??uiTitle(use);
   }else{
    let parent=use.parent;while(parent&&!(ts.isCallExpression(parent)&&parent.expression?.name?.text==='map')&&!(ts.isJsxElement(parent)&&parent.openingElement.tagName.getText()==='thead'))parent=parent.parent;
    if(parent)continue;
    value=use.expression.expression;title=uiTitle(use);
   }
   const node=unwrap(value);
   const key=node&&ts.isIdentifier(node)?aliases.get(node.text):node&&ts.isPropertyAccessExpression(node)&&results.has(node.expression.getText())?node.name.text:null;
   const id=names.get(key);if(id&&title){if(!matches.has(id))matches.set(id,new Set());matches.get(id).add(title)}
  }
  if(automaticLinks)for(const id of explicit.keys())matches.delete(id);
  labels[def.id]={...Object.fromEntries([...matches].filter(([,titles])=>titles.size===1).map(([id,titles])=>[id,[...titles][0]])),...Object.fromEntries(automaticLinks?[]:explicit)};
 }
 return labels;
}
