import {createHash,randomUUID} from 'node:crypto';
import ts from 'typescript';
import {Fault} from './data.mjs';
import {preparationDefinitions} from '../worker/preparation-contract.mjs';
import {webModules} from './web-project.mjs';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function sourceChecker(tree,file,source){
 return ts.createProgram([file],{noLib:true,noResolve:true,jsx:ts.JsxEmit.Preserve},{
  getSourceFile:name=>name===file?tree:undefined,getDefaultLibFileName:()=>'',writeFile(){},
  getCurrentDirectory:()=>'',getDirectories:()=>[],fileExists:name=>name===file,readFile:name=>name===file?source:undefined,
  getCanonicalFileName:name=>name,useCaseSensitiveFileNames:()=>true,getNewLine:()=>'\n'
 }).getTypeChecker();
}
function datasetReads(file,source){
 const tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,file.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 const checker=sourceChecker(tree,file,source),reads=[];
 function resolve(expr,seen=new Set()){
  if(!expr||seen.has(expr))return;
  seen.add(expr);
  if(ts.isParenthesizedExpression(expr)||ts.isAsExpression(expr)||ts.isSatisfiesExpression(expr))return resolve(expr.expression,seen);
  if(!ts.isIdentifier(expr))return expr;
  const decl=checker.getSymbolAtLocation(expr)?.valueDeclaration;
  if(decl&&ts.isVariableDeclaration(decl)&&(decl.parent.flags&ts.NodeFlags.Const))return resolve(decl.initializer,seen);
 }
 function visit(node){
  if(ts.isCallExpression(node)){
   const callee=node.expression,qualified=ts.isPropertyAccessExpression(callee);
   const binding=checker.getSymbolAtLocation(qualified?callee.expression:callee)?.declarations?.[0];
   const method=qualified?callee.name.text:binding&&(binding.propertyName??binding.name)?.text;
   const imp=binding&&(ts.isImportSpecifier(binding)||ts.isNamespaceImport(binding))?binding.parent:undefined;
   let declaration=imp;while(declaration&&!ts.isImportDeclaration(declaration))declaration=declaration.parent;
   if(declaration?.moduleSpecifier.text==='@platform/sdk'&&['query','useQuery'].includes(method)&&
      (qualified?ts.isNamespaceImport(binding):ts.isImportSpecifier(binding))){
    const obj=resolve(node.arguments[0]);
    if(obj&&ts.isObjectLiteralExpression(obj)){
     const field=key=>{
      const p=[...obj.properties].reverse().find(p=>ts.isSpreadAssignment(p)||(p.name&&ts.isComputedPropertyName(p.name))||p.name?.text===key);
      if(!p||ts.isSpreadAssignment(p)||ts.isComputedPropertyName(p.name))return;
      if(p&&ts.isShorthandPropertyAssignment(p))return resolve(checker.getShorthandAssignmentValueSymbol(p)?.valueDeclaration?.initializer);
      return resolve(p?.initializer);
     };
     const kind=field('dataset'),name=field('name');
     if(kind&&ts.isStringLiteralLike(kind)&&kind.text==='uploaded-file'&&name&&ts.isStringLiteralLike(name))
      reads.push({file,name:name.text,start:node.getStart(tree),end:node.end});
    }
   }
  }
  ts.forEachChild(node,visit);
 }
 visit(tree);return reads;
}
function dashboardSections(revision){
 const file='App.tsx',tree=ts.createSourceFile(file,revision.source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const checker=sourceChecker(tree,file,revision.source);
 const elements=[],items=[],counts=new Map();
 function walk(node,visit){visit(node);ts.forEachChild(node,child=>walk(child,visit))}
 const opening=n=>ts.isJsxElement(n)?n.openingElement:n;
 const tag=n=>opening(n).tagName.getText(tree);
 const attr=(n,key)=>opening(n).attributes.properties.find(p=>p.name?.text===key)?.initializer;
 const within=(n,parent)=>n.pos>=parent.pos&&n.end<=parent.end;
 function label(n){
  return (ts.isJsxElement(n)?n.children:[]).map(c=>ts.isJsxText(c)?c.text:' ').join('').replace(/\s+/g,' ').trim().replace(/^[, :–—-]+|[, :–—-]+$/g,'').replace(/\s+by$/i,'').trim();
 }
 walk(tree,n=>{if(ts.isJsxElement(n)||ts.isJsxSelfClosingElement(n))elements.push(n)});
 const widgets=elements.filter(n=>['table','SparkChart'].includes(tag(n)));
 const sections=elements.filter(n=>tag(n)==='section');
 const descendants=(n,predicate)=>elements.filter(el=>within(el,n)&&predicate(el));
 function record(node,title,description){
  const refs=new Set();
  function visit(n){
   if(!ts.isIdentifier(n))return;
   const symbol=ts.isShorthandPropertyAssignment(n.parent)?checker.getShorthandAssignmentValueSymbol(n.parent):checker.getSymbolAtLocation(n);
   let declaration=symbol?.valueDeclaration;
   while(declaration&&ts.isBindingElement(declaration))declaration=declaration.parent.parent;
   if(!declaration||!(ts.isVariableDeclaration(declaration)||ts.isFunctionDeclaration(declaration))||
    within(declaration,node)||within(node,declaration)||refs.has(declaration))return;
   refs.add(declaration);walk(declaration,visit);
  }
  walk(node,visit);
  const references=[...refs].sort((a,b)=>a.pos-b.pos).filter(d=>![...refs].some(other=>other!==d&&within(d,other)));
  const count=(counts.get(title)??0)+1;counts.set(title,count);
  items.push({key:'display/'+title+'/'+count,kind:'source',title:count===1?title:title+' ('+count+')',description,file,revision:revision.id,
   start:node.getStart(tree),end:node.end,references:references.map(d=>({start:d.getStart(tree),end:d.end})),
   fingerprint:digest([node.getText(tree),...references.map(d=>d.getText(tree)).sort()])});
 }
 for(const widget of widgets){
  const table=tag(widget)==='table',kind=table?'Table':'Chart';
  let heading='';
  for(let scope=widget.parent;scope&&!heading;scope=scope.parent){
   if(!ts.isJsxElement(scope))continue;
   if(descendants(scope,n=>widgets.includes(n)).length>1)break;
   const headings=descendants(scope,n=>/^h[1-6]$/.test(tag(n)));
   if(headings.length===1)heading=label(headings[0]);
  }
  const columns=table?descendants(widget,n=>tag(n)==='th').map(label).filter(Boolean):[];
  const name=attr(widget,'aria-label')?.text??attr(widget,'label')?.text??heading;
  const unit=attr(widget,'unit')?.text;
  const sourceNames=new Set(),seen=new Set();
  function collectNames(expr){
   if(!expr||seen.has(expr))return;
   seen.add(expr);
   if(ts.isStringLiteralLike(expr))sourceNames.add(expr.text);
   else if(ts.isConditionalExpression(expr)){collectNames(expr.whenTrue);collectNames(expr.whenFalse)}
   else if(ts.isArrayLiteralExpression(expr))expr.elements.forEach(collectNames);
   else if(ts.isCallExpression(expr)&&expr.expression.getText(tree)==='JSON.stringify')collectNames(expr.arguments[0]);
   else if(ts.isIdentifier(expr))collectNames(checker.getSymbolAtLocation(expr)?.valueDeclaration?.initializer);
   else if(ts.isJsxExpression(expr)||ts.isParenthesizedExpression(expr)||ts.isAsExpression(expr))collectNames(expr.expression);
  }
  collectNames(attr(widget,table?'data-source-datasets':'sourceDatasets'));
  const sources=sourceNames.size?' Linked datasets: '+[...sourceNames].join(', ')+'.':'';
  record(widget,[kind,name||columns.slice(0,3).join(', ')].filter(Boolean).join(' · '),
   (table?(columns.length?'Check the displayed columns: '+columns.join(', ')+'.':'Check the rows and columns shown.'):'Check the plotted values'+(unit?' ('+unit+')':'')+' and their data source.')+sources);
 }
 for(const section of sections){
  if(widgets.some(n=>within(n,section))||sections.some(n=>n!==section&&within(n,section)))continue;
  const headings=descendants(section,n=>/^h[1-6]$/.test(tag(n))).map(label).filter(Boolean);
  const controls=descendants(section,n=>tag(n)==='label').map(label).filter(Boolean);
  const groups=descendants(section,n=>attr(n,'role')?.text==='group').map(n=>attr(n,'aria-label')?.text).filter(Boolean);
  const names=headings.length?headings:[...groups,...controls];
  const captions=descendants(section,n=>tag(n)==='p').map(label).filter(Boolean);
  record(section,names.join(' · ')||(captions.length?'Summary figures · '+(captions.find(c=>c.length>8)??captions[0]):'Dashboard section'),
   controls.length?'Check the available choices and how they change the display.':'Check the values and labels shown in this section.');
 }
 if(!items.length){
  const root=elements.find(n=>tag(n)==='main')??elements.at(-1);
  if(root){
   let outer=root;
   for(let p=root.parent;p;p=p.parent)if(ts.isJsxElement(p)||ts.isJsxFragment(p))outer=p;
   const title=descendants(outer,n=>/^h[1-6]$/.test(tag(n))).map(label).find(Boolean);
   record(outer,title||'Dashboard view','Check the content shown in this view.');
  }
 }
 return items;
}
export function codeReviewItems(revision){
 if(!revision?.source||revision.kind&&revision.kind!=='web')return [];
 const modules=webModules(revision),{definitions,stepSources}=preparationDefinitions(modules,{includeStepSources:true,includeHelperReferences:true});
 const items=[],helperItems=new Map();
 for(const def of definitions)for(const step of def.steps){
  const {start,end,helpers,dependencies}=stepSources[def.id][step.id],source=modules[def.file];
  items.push({key:'step/'+def.id+'/'+step.id,kind:'step',helperKeys:helpers.map(h=>'helper/'+def.file+'/'+h.name),title:step.title,file:def.file,preparation:def.id,step:step.id,
   start,end,references:[...helpers,...dependencies].map(({name,start,end})=>({name,start,end})),revision:revision.id,fingerprint:digest([source.slice(start,end),...[...helpers,...dependencies].map(h=>source.slice(h.start,h.end))])});
  for(const helper of helpers){
   const key='helper/'+def.file+'/'+helper.name;
   if(!helperItems.has(key)){
    const references=helper.references;
    helperItems.set(key,{key,kind:'helper',title:helper.name,file:def.file,start:helper.start,end:helper.end,references,revision:revision.id,
     fingerprint:digest([helper,...references].map(h=>source.slice(h.start,h.end))),
     callers:new Set()});
   }
   helperItems.get(key).callers.add(step.title);
  }
 }
 for(const {callers,...item} of helperItems.values())items.push({...item,description:'Used by: '+[...callers].join(', ')});
 items.push(...dashboardSections(revision));
 return items;
}

export class ReviewTracker{
 constructor(store,files,analyses){Object.assign(this,{store,files,analyses});this.codeCache=new Map()}
 async items(user,id){
  await this.store.authorize(user,id,'source');
  const head=await this.store.head(id);
  if(!this.codeCache.has(head)){
   const revision=head?await this.store.revision(head):null;
   const reads=revision?.source?Object.entries({'App.tsx':revision.source,...webModules(revision)}).flatMap(([file,src])=>datasetReads(file,src)):[];
   this.codeCache.set(head,{items:codeReviewItems(revision),reads});if(this.codeCache.size>64)this.codeCache.delete(this.codeCache.keys().next().value);
  }
  const inventory=await this.files.list(user,id),project=await this.analyses.project(user,id);
  const items=[...inventory.datasets.map(d=>({key:'dataset/'+d.name,kind:'dataset',title:d.name,version:d.version,reads:this.codeCache.get(head).reads.filter(r=>r.name===d.name),
   fingerprint:digest([d.fileId,d.version,d.recipe,d.spec,d.fileIds])})),...this.codeCache.get(head).items];
  for(const recipe of project.recipes){
   const source=(await this.files.objects.get(recipe.file)).toString('utf8');
   let cells;
   try{cells=(await this.analyses.flow(user,id,{source})).cells}catch(error){
    if(error.status!==503)throw error;
    // Keep the saved script inspectable when the optional Python flow worker is unavailable.
    cells=[{id:'script',line:1,endLine:source.split('\n').length,title:'Saved script'}];
   }
   const lines=source.split('\n'),counts=new Map();
   for(const cell of cells){
    const code=lines.slice(cell.line-1,cell.endLine).join('\n').trim();
    const first=code.split('\n').find(s=>s.trim()&&!s.trim().startsWith('#'))?.trim()??cell.title;
    const label=first.match(/^(?:async )?(?:def|class)\s+(\w+)/)?.[1]??first.split(/\s*=\s*(?!=)/)[0].slice(0,90);
    const count=counts.get(label)??0;counts.set(label,count+1);
    items.push({key:'python/'+recipe.name+'/'+label+'/'+count,kind:'python',title:label,analysis:recipe.name,file:recipe.path,
     cell:cell.id,line:cell.line,endLine:cell.endLine,version:recipe.version,fingerprint:digest(code)});
   }
  }
  return items;
 }
 async inspect(user,id){
  const items=await this.items(user,id);
  const log=await this.store.recordRead('operation','','review-tracker:'+id)??{};
  return {items:items.map(item=>{
   const history=log[item.key]??[],last=history.at(-1);
   return {...item,status:last?.fingerprint===item.fingerprint?last.status:'pending',history:history.slice(-20).reverse()};
  })};
 }
 async save(user,id,input){
  await this.store.authorize(user,id,'edit');
  if(!['approved','changes','pending'].includes(input.status)||typeof input.comment!=='string'||input.comment.length>2000)
   throw new Fault(400,'Choose a review status and use at most 2,000 characters for the comment.');
  const items=await this.items(user,id),item=items.find(i=>i.key===input.key);
  if(!item||item.fingerprint!==input.fingerprint)throw new Fault(409,'This item has changed. Reopen it before signing off.');
  const reviewer=(await this.store.principal(user)).label??user;
  await this.store.recordTransaction(id,user,async c=>{
   await this.store.authorize(user,id,'edit',c);await this.store.authorize(user,id,'source',c);
   let current;
   if(item.kind==='dataset'){
    current=(await this.files.state(user,id,'view',c,{metadataOnly:true})).datasets.find(d=>d.name===item.title)?.version===item.version;
   }else if(item.kind==='python'){
    current=(await this.analyses.project(user,id,c)).recipes.find(r=>r.name===item.analysis)?.version===item.version;
   }else current=await this.store.head(id,c)===item.revision;
   if(!current)throw new Fault(409,'This item has changed. Reopen it before signing off.');
   const key='review-tracker:'+id,log=await this.store.recordRead('operation','',key,c)??{},updated={...log};
   const helpers=input.helpers??[];
   if(!Array.isArray(helpers)||(helpers.length&&(item.kind!=='step'||input.status!=='approved'||
    helpers.length!==item.helperKeys.length||new Set(helpers.map(h=>h?.key)).size!==helpers.length||
    helpers.some(h=>!item.helperKeys.includes(h?.key)))))throw new Fault(400,'Choose the functions used by this step.');
   const at=new Date().toISOString();
   for(const request of [input,...helpers]){
    const target=items.find(i=>i.key===request.key),history=log[request.key]??[],last=history.at(-1);
    if(!target||target.fingerprint!==request.fingerprint)throw new Fault(409,'This item has changed. Reopen it before signing off.');
    if((last?.id??null)!==request.previous)throw new Fault(409,'Another review was saved. Check the latest decision before continuing.');
    if(request!==input&&last?.status==='approved'&&last.fingerprint===target.fingerprint)continue;
    updated[target.key]=[...history,{id:randomUUID(),fingerprint:target.fingerprint,status:input.status,comment:input.comment.trim(),
     user,reviewer,at,revision:target.revision,version:target.version}];
   }
   await this.store.recordWrite('operation','',key,updated,c);
  });
 }
}
