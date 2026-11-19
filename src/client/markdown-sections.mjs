// Markdown itself is parsed by react-markdown. This pass only locates foldable
// headings, ignoring heading-like text inside fenced code blocks.
export function markdownSections(text){
 const root={body:'',children:[]},stack=[{level:0,node:root}];let fence=null,count=0;
 for(const line of text.replaceAll('\r\n','\n').split('\n')){
  const marker=/^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
  if(marker){if(!fence)fence=marker;else if(marker[0]===fence[0]&&marker.length>=fence.length)fence=null;stack.at(-1).node.body+=line+'\n';continue}
  const heading=!fence&&/^ {0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/.exec(line);
  const bold=!fence&&!heading&&/^\*\*([^*\n]{1,100})\*\*(?::)?(?:\s+(\(.*\):?))?\s*$/.exec(line);
  if((heading||bold)&&count++<60){
   const level=heading?heading[1].length:2,title=heading?heading[2]:bold[1];
   while(stack.length>1&&stack.at(-1).level>=level)stack.pop();
   const node={title,body:bold?.[2]?bold[2]+'\n':'',children:[]};stack.at(-1).node.children.push(node);stack.push({level,node});
  }else stack.at(-1).node.body+=line+'\n';
 }
 return root;
}
