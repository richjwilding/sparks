import {Fault} from './data.mjs';
// OpenRouter capabilities distinguish mandatory reasoning and the actual
// effort levels a model accepts. Pi's custom provider alone cannot set these.
const efforts=['none','minimal','low','medium','high','xhigh','max'];
export function reasoningCapabilities(value){
 if(!value||typeof value!=='object'||typeof value.mandatory!=='boolean')return undefined;
 return {mandatory:value.mandatory,...(typeof value.default_enabled==='boolean'?{defaultEnabled:value.default_enabled}:{}),...(efforts.includes(value.default_effort)?{defaultEffort:value.default_effort}:{}),...(Array.isArray(value.supported_efforts)?{supportedEfforts:efforts.filter(e=>value.supported_efforts.includes(e))}:{})};
}
export function authoringReasoningPolicy(model){
 if(!model.reasoning)return {mode:'unsupported'};
 if(model.api!=='openai-completions')return {mode:'native-sdk',effort:model.authoringSettings?.reasoningEffort??'medium'};
 const c=model.reasoningConfig,available=c?.supportedEfforts?.filter(e=>e!=='none');
 // "Medium" means the middle advertised level when the provider has no
 // literal medium (e.g. GLM low/high/max -> high). Never pretend it is off.
 const effort=model.authoringSettings?.reasoningEffort??(available?.length?(available.includes('medium')?'medium':available[Math.floor(available.length/2)]):'medium');
 return {mode:c?.mandatory?'required':'enabled',effort,request:{effort}};
}
export function authoringTurnBudget(model){return model.authoringSettings?.timeoutSeconds?model.authoringSettings.timeoutSeconds*1000:model.reasoningConfig?.mandatory?600000:180000}

export function authoringThinkingLevel(model){return !model.reasoning?'off':model.api==='openai-completions'?'medium':model.authoringSettings?.reasoningEffort==='none'?'off':model.authoringSettings?.reasoningEffort??'medium'}

export const AUTHORING_LIMITS={minTimeoutSeconds:30,maxTimeoutSeconds:900,minOutputTokens:128,maxOutputTokens:131072};
export function validateAuthoringSettings(value={}){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['timeoutSeconds','maxOutputTokens','reasoningEffort'].includes(k)))throw new Fault(400,'Invalid build settings');
 const {timeoutSeconds,maxOutputTokens,reasoningEffort}=value;
 if(timeoutSeconds!=null&&(!Number.isSafeInteger(timeoutSeconds)||timeoutSeconds<30||timeoutSeconds>900))throw new Fault(400,'Build timeout must be 30–900 seconds');
 if(maxOutputTokens!=null&&(!Number.isSafeInteger(maxOutputTokens)||maxOutputTokens<128||maxOutputTokens>131072))throw new Fault(400,'Response limit must be 128–131,072 tokens');
 if(reasoningEffort!=null&&!efforts.includes(reasoningEffort))throw new Fault(400,'Invalid reasoning effort');
 return {timeoutSeconds:timeoutSeconds??null,maxOutputTokens:maxOutputTokens??null,reasoningEffort:reasoningEffort??null};
}
export function reasoningOptions(model){
 if(!model.reasoning)return [];
 const advertised=model.reasoningConfig?.supportedEfforts;
 return (advertised?.length?advertised:['none','minimal','low','medium','high','xhigh','max']).filter(e=>!(e==='none'&&model.reasoningConfig?.mandatory));
}
export function applyAuthoringSettings(model,value){
 const settings=validateAuthoringSettings(value);
 if(settings.reasoningEffort&&!reasoningOptions(model).includes(settings.reasoningEffort))throw new Fault(400,'This model does not support the selected reasoning effort; choose its default or a supported level');
 return {...model,authoringSettings:settings};
}
