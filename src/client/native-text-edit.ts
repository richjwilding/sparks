// Inline editing uses the rendered text itself, never a separately styled textbox.
export function editNativeText(root:HTMLElement,id:number,{initial,onInput,onDone,onCancel}:{initial?:string;onInput:()=>void;onDone:(text:string)=>void;onCancel:()=>void}){
 const shape=root.querySelector<HTMLElement>(`[data-native-id="${id}"]`),found=shape&&Array.from(shape.children).find((e):e is HTMLElement=>e instanceof HTMLElement&&e.tagName==='DIV'&&!!e.querySelector('span'));
 if(!found)return false;const target:HTMLElement=found;
 const original=target.innerHTML,originalStyle=target.getAttribute('style'),font=getComputedStyle(target.querySelector('span')!);for(const key of ['fontFamily','fontSize','fontWeight','fontStyle','color'] as const)target.style[key]=font[key];let finished=false;
 target.contentEditable='true';target.setAttribute('role','textbox');target.setAttribute('aria-label','Edit slide text');target.setAttribute('aria-multiline','true');target.classList.add('native-inline-text');target.style.pointerEvents='auto';
 const value=()=>target.innerText.replace(/\r/g,'').replace(/\n$/,'');
 const selectedLength=()=>{const selection=window.getSelection();return selection?.anchorNode&&target.contains(selection.anchorNode)&&selection.focusNode&&target.contains(selection.focusNode)?selection.toString().length:0};
 const stop=(e:Event)=>e.stopPropagation();
 const finish=(cancel=false)=>{if(finished)return;finished=true;const text=value();if(!cancel&&text.length>5000){finished=false;target.setAttribute('aria-invalid','true');target.focus();return}cleanup();target.innerHTML=original;if(cancel)onCancel();else onDone(text)};
 const key=(e:KeyboardEvent)=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();finish(true)}else if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();finish()}};
 const paste=(e:ClipboardEvent)=>{e.preventDefault();e.stopPropagation();document.execCommand('insertText',false,(e.clipboardData?.getData('text/plain')??'').slice(0,Math.max(0,5000-value().length+selectedLength())));onInput()};
 const before=(e:InputEvent)=>{if(e.inputType.startsWith('insert')&&value().length-selectedLength()+(e.data?.length??(['insertParagraph','insertLineBreak'].includes(e.inputType)?1:0))>5000)e.preventDefault()};
 const input=()=>{target.removeAttribute('aria-invalid');onInput()};
 const blur=()=>finish();const commit=()=>finish();
 function cleanup(){target.contentEditable='false';target.removeAttribute('role');target.removeAttribute('aria-label');target.removeAttribute('aria-multiline');target.removeAttribute('aria-invalid');target.classList.remove('native-inline-text');if(originalStyle===null)target.removeAttribute('style');else target.setAttribute('style',originalStyle);target.removeEventListener('keydown',key);target.removeEventListener('paste',paste);target.removeEventListener('beforeinput',before as EventListener);target.removeEventListener('input',input);target.removeEventListener('blur',blur);for(const name of ['pointerdown','pointermove','pointerup','click','dblclick'])target.removeEventListener(name,stop);window.removeEventListener('sparks-finish-text',commit)}
 target.addEventListener('keydown',key);target.addEventListener('paste',paste);target.addEventListener('beforeinput',before as EventListener);target.addEventListener('input',input);target.addEventListener('blur',blur);for(const name of ['pointerdown','pointermove','pointerup','click','dblclick'])target.addEventListener(name,stop);window.addEventListener('sparks-finish-text',commit);
 target.focus({preventScroll:true});const range=document.createRange();range.selectNodeContents(target);const selection=window.getSelection();selection?.removeAllRanges();selection?.addRange(range);if(initial!==undefined){document.execCommand('insertText',false,initial);onInput()}
 return ()=>{if(!finished){finished=true;cleanup();target.innerHTML=original;onCancel()}};
}
