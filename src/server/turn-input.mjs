import {Fault} from './data.mjs';
export const MAX_PROMPT_CHARACTERS=200000;
export const TURN_BODY_BYTES=2*1024*1024;
export function validateTurnInput(input){
 if(!input||typeof input.prompt!=='string'||!input.prompt.trim())throw new Fault(400,'Enter a message before sending');
 if(input.prompt.length>MAX_PROMPT_CHARACTERS)throw new Fault(413,`Your message has ${input.prompt.length.toLocaleString('en-GB')} characters. The limit is ${MAX_PROMPT_CHARACTERS.toLocaleString('en-GB')}; split the Markdown into smaller messages. Your draft has not been submitted.`);
 if(input.intent!==undefined&&!['edit','review','review-interactive'].includes(input.intent))throw new Fault(400,'Choose a valid request intent');
 if(!['pi','seed'].includes(input.mode))throw new Fault(400,'Choose a valid agent mode');return input;
}
// Conservative estimate, not provider tokenisation. Pi handles history compaction.
export function checkPromptContext(prompt,systemPrompt,model,outputTokens){const estimated=Math.ceil(Buffer.byteLength(prompt+systemPrompt,'utf8')/2)+outputTokens+4096,capacity=Number.isSafeInteger(model.contextWindow)&&model.contextWindow>0?model.contextWindow:32768;if(estimated>capacity)throw new Fault(413,'This message is too large for the configured model’s context capacity. Split the Markdown into smaller messages or choose a model with a larger context. Your draft has not been submitted.');}

// The visible transcript stays in the store. Pi gets only bounded conversational
// continuity and can retrieve current source and saved evidence through its tools.
export function recentAuthoringChat(messages,turnId){
 const current=messages.findIndex(message=>message.turnId===turnId);
 const earlier=current===-1?messages:messages.slice(0,current);
 const recent=earlier.filter(message=>['user','assistant'].includes(message.role)&&
  typeof message.text==='string'&&message.text.trim()&&!message.visual&&message.outcome!=='failed').slice(-4);
 if(!recent.length)return '';
 const excerpt=recent.map(({role,text})=>({role,text:text.length>1200?text.slice(0,1200)+'…':text}));
 return 'Recent chat excerpts for reference (the current request follows): '+JSON.stringify(excerpt)+'\n\n';
}
