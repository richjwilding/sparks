import {Fault} from './data.mjs';
// Applies model-authored exact replacements in an in-memory editing buffer only.
// The complete result still goes through policy, compile, record compatibility and CAS.
export function sourceUpdate(current,input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['source','patches'].includes(k))||Object.hasOwn(input,'source')===Object.hasOwn(input,'patches'))throw new Fault(400,'Supply either complete source or exact patches');
 let result;
 if(Object.hasOwn(input,'source')){if(typeof input.source!=='string')throw new Fault(400,'Source must be text');result=input.source}
 else{
  if(!Array.isArray(input.patches)||!input.patches.length||input.patches.length>50||Buffer.byteLength(JSON.stringify(input.patches))>150000)throw new Fault(400,'Supply 1–50 bounded exact source patches');
  result=current;
  for(const [index,patch] of input.patches.entries()){
   if(!patch||typeof patch!=='object'||Array.isArray(patch)||Object.keys(patch).some(k=>!['old','new'].includes(k))||typeof patch.old!=='string'||!patch.old||typeof patch.new!=='string')
    throw new Fault(400,'Each patch needs nonempty old text and replacement new text');
   const at=result.indexOf(patch.old);
   if(at<0)throw new Fault(409,`Patch ${index+1} found no exact match. Read the current source and copy the exact text, including whitespace.`);
   let next=result.indexOf(patch.old,at+1);
   if(next>=0){
    const lines=[result.slice(0,at).split('\n').length];
    while(next>=0&&lines.length<5){
     lines.push(result.slice(0,next).split('\n').length);
     next=result.indexOf(patch.old,next+1);
    }
    throw new Fault(409,`Patch ${index+1} must match exactly once. It matched at lines ${lines.join(', ')}${next>=0?' and more':''}. Include the surrounding component or series name in each patch, or send the complete source if replacing all occurrences.`);
   }
   result=result.slice(0,at)+patch.new+result.slice(at+patch.old.length);
   if(Buffer.byteLength(result)>150000)throw new Fault(413,'Source exceeds 150 KB');
  }
 }
 if(Buffer.byteLength(result)>150000)throw new Fault(413,'Source exceeds 150 KB');return result;
}
