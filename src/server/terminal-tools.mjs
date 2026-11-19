// Errors the model cannot repair within this turn (credentials, billing, setup).
export class TerminalToolError extends Error{
 constructor(status,code,message){super(message);this.status=status;this.code=code;this.retryable=false;this.requiresSetup=true}
}
export function toolErrorPayload(error){return {error:error.message,...(error instanceof TerminalToolError?{code:error.code,retryable:false,requiresSetup:true}:{})}}
export function terminalToolGuard(invoke,onTerminal=()=>{}){
 let failure=null;
 const call=async(operation,payload)=>{if(failure)throw failure;try{const result=await invoke(operation,payload);if(failure)throw failure;return result}catch(error){if(error instanceof TerminalToolError&&!failure){failure=error;onTerminal(error)}throw failure??error}};
 Object.defineProperty(call,'failure',{get:()=>failure});return call;
}
export const terminalFailureMessage=error=>error.message+' The build stopped and your preview is unchanged.';
