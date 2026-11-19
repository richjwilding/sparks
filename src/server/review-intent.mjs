export function reviewIntent(prompt,intent){
 if(intent!==undefined&&!['edit','review','review-interactive'].includes(intent))throw Error('Choose a valid request intent');
 if(intent==='edit')return null;if(intent==='review'||intent==='review-interactive')return {interactive:intent==='review-interactive'};
 const p=prompt.trim().replace(/^(?:please\s+|can you\s+|could you\s+|would you\s+)/i,'');
 if(/^(?:review|inspect)\s+(?:(?:this|the|my|current)\s+)?(?:spark|preview|design|layout|interface|ui)\b/i.test(p)&&!/[;\n]|\b(?:fix|change|build|add|update|implement|apply)\b/i.test(p))return {interactive:/\b(?:interact|controls|buttons|filters|scenario|workflow|test)\b/i.test(p)};
 if(/^check\s+(?:(?:this|the|my|current)\s+)?(?:design|layout|preview|interface|ui)\b/i.test(p)&&!/[;\n]|\b(?:fix|change|build|add|update|implement|apply)\b/i.test(p))return {interactive:false};
 if(/^test\s+(?:(?:this|the|my|current)\s+)?(?:(?:scenario|spark|preview|filter)\s+)?(?:controls|interactions|workflow|buttons|filters)\b/i.test(p)&&!/[;\n]|\b(?:fix|change|build|add|update|implement|apply)\b/i.test(p))return {interactive:true};return null;
}
