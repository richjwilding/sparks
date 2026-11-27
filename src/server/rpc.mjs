import {spawn} from 'node:child_process';
import {EventEmitter} from 'node:events';
import {StringDecoder} from 'node:string_decoder';
import {randomUUID} from 'node:crypto';
export class Rpc extends EventEmitter {
 constructor(command,args,{cwd,env}={}){super();this.pending=new Map();this.decoder=new StringDecoder('utf8');this.buffer='';this.stderr='';this.child=spawn(command,args,{cwd,env,stdio:['pipe','pipe','pipe']});this.child.stdout.on('data',c=>this.feed(c));this.child.stderr.on('data',c=>{this.stderr=(this.stderr+c).slice(-3000)});this.child.on('error',e=>this.fail(e));this.child.on('exit',(code)=>this.fail(Error(`Pi exited (${code}) ${this.stderr.slice(-600)}`)));this.child.stdin.on('error',e=>this.fail(e));}
 feed(chunk){this.buffer+=this.decoder.write(chunk);if(this.buffer.length>2*1024*1024){this.close();this.fail(Error('RPC record exceeded limit'));return;}let nl;while((nl=this.buffer.indexOf('\n'))>=0){const line=this.buffer.slice(0,nl).replace(/\r$/,'');this.buffer=this.buffer.slice(nl+1);if(!line.trim())continue;try{const record=JSON.parse(line);if(record.type==='response'&&record.id&&this.pending.has(record.id)){const p=this.pending.get(record.id);this.pending.delete(record.id);clearTimeout(p.timer);record.success?p.resolve(record.data):p.reject(Error(record.error??'RPC command failed'));}else this.emit('event',record);}catch(e){this.fail(Error('Invalid RPC JSON'));}}}
 fail(error){this.failure=error;for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(error)}this.pending.clear();this.emit('failure',error);}
 command(type,data={},timeout=15000){if(this.failure)return Promise.reject(this.failure);return new Promise((resolve,reject)=>{const id=randomUUID();const timer=setTimeout(()=>{this.pending.delete(id);reject(Error(`RPC ${type} timed out`))},timeout);this.pending.set(id,{resolve,reject,timer});this.child.stdin.write(JSON.stringify({id,type,...data})+'\n',e=>{if(e){clearTimeout(timer);this.pending.delete(id);reject(e)}});});}
 async stop(){await this.command('clear_queue');await this.command('abort',{},10000);}
 async prompt(message,{signal,onEvent,timeout=180000}={}){
  if(this.failure)throw this.failure;
  return new Promise((resolve,reject)=>{
   let accepted=false,settled=false,pausing=false,pauseError,settlePause;let timer;
   const cleanup=()=>{clearTimeout(timer);this.off('event',event);this.off('failure',fail);signal?.removeEventListener('abort',cancel)};
   const fail=e=>{cleanup();reject(pauseError??e)};
   const done=()=>{if(!pausing&&accepted&&settled){cleanup();resolve()}};
   const event=e=>{onEvent?.(e);if(e.type==='agent_settled'){settled=true;settlePause?.();done()}};
   const cancel=()=>{this.stop().catch(()=>this.close());fail(Error('Operation cancelled'))};
   this.on('event',event);this.on('failure',fail);signal?.addEventListener('abort',cancel,{once:true});
   const remaining=()=>typeof timeout==='function'?timeout():timeout;
   const started=Date.now();
   const expire=async()=>{
    if(typeof timeout==='function'&&remaining()>0){timer=setTimeout(expire,remaining());return;}
    pausing=true;
    const error=pauseError=Object.assign(Error('Pi turn exceeded '+Math.round((Date.now()-started)/1000)+' second budget'),{code:'BUILD_TIMEOUT'});
    // Let Pi persist its aborted response/session before closing the worker.
    // No further model work starts while we wait for this bounded shutdown.
    try{await this.command('clear_queue',{},2000);await this.command('abort',{},5000);if(!settled)await new Promise(resolve=>{const wait=setTimeout(resolve,2000);settlePause=()=>{clearTimeout(wait);resolve()}})}catch{}
    this.failure=error;this.close();fail(error);
   };
   timer=setTimeout(expire,Math.max(1,remaining()));
   if(signal?.aborted){cancel();return;}
   this.command('prompt',{message}).then(r=>{accepted=true;if(r?.disposition==='handled')settled=true;done()},fail);
  });
 }
 close(){this.child.stdin.end();const timer=setTimeout(()=>this.child.kill('SIGKILL'),1000);timer.unref();}
}
