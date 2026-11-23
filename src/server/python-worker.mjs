import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {containerEngine} from './deployment.mjs';
import {runProcess} from './compiler.mjs';
import {Fault} from './data.mjs';
export class PythonWorker{
 constructor({image=process.env.ANALYSIS_WORKER_IMAGE??'localhost/sparks-analysis-worker:1',timeout=60000}={}){this.image=image;this.timeout=timeout;this.pending=new Map();this.active=0}
 async runtime(){
  const {engine}=containerEngine();
  const result=await runProcess(engine,['image','inspect',this.image],undefined,{timeout:10000});
  if(result.code!==0)throw new Fault(503,'Build and configure the approved Python analysis worker first.');
  const [image]=JSON.parse(result.stdout);
  if(!/^sha256:[a-f0-9]{64}$/.test(image?.Id)||image.Config?.Labels?.['org.sparks.analysis-runtime']!=='1')
   throw new Fault(503,'The configured image is not an approved Python analysis runtime.');
  return {id:image.Id,version:1,flow:image.Config?.Labels?.['org.sparks.analysis-inspection']==='1',checks:image.Config?.Labels?.['org.sparks.analysis-checks']==='1'};
 }
 async run(input,{signal,runtime,scope}={}){
  runtime??=await this.runtime();
  const key=JSON.stringify([scope,runtime.id,input]);
  if(!signal&&this.pending.has(key))return this.pending.get(key);
  if(this.active>=2)throw new Fault(429,'Python analysis workers are busy.');
  this.active++;
  const work=this.execute(input,runtime,signal);if(!signal)this.pending.set(key,work);
  try{return await work}finally{if(!signal)this.pending.delete(key);this.active--}
 }
 async execute(input,runtime,signal){
  const {engine}=containerEngine(),name='sparks-analysis-'+randomUUID();
  const args=['run','--rm','--pull=never','--name',name,'-i','--network=none','--read-only','--cap-drop=ALL',
   '--security-opt=no-new-privileges','--memory=512m','--cpus=1','--pids-limit=32','--user','1000:1000',
   '--tmpfs','/tmp:rw,nosuid,nodev,noexec,size=64m',runtime.id];
  try{
   return await new Promise((resolve,reject)=>{
    const child=spawn(engine,args,{stdio:['pipe','pipe','pipe']});let output=[],size=0,done=false;
    const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);error?reject(error):resolve(value)};
    const cancel=()=>{child.kill('SIGKILL');finish(new Fault(409,'Python analysis cancelled or timed out.'))};
    const timer=setTimeout(cancel,this.timeout);signal?.addEventListener('abort',cancel,{once:true});
    child.on('error',()=>finish(new Fault(503,'Python analysis container engine is unavailable.')));
    child.stdout.on('data',chunk=>{size+=chunk.length;if(size>8*1024*1024)cancel();else output.push(chunk)});
    // Untrusted stderr is intentionally discarded, never copied to trusted logs.
    child.stderr.resume();child.stdin.on('error',()=>{});
    child.on('close',code=>{try{
     const result=JSON.parse(Buffer.concat(output).toString());
     if(code!==0||result.error)return finish(new Fault(422,result.error??'Python analysis failed.'));
     if(!Array.isArray(result.rows))return finish(new Fault(422,'Python analysis returned invalid rows.'));
     finish(null,{...result,runtime});
    }catch{finish(new Fault(422,'Python analysis returned invalid or oversized output.'))}});
    if(signal?.aborted){cancel();return}child.stdin.end(JSON.stringify(input));
   });
  }finally{await runProcess(engine,['rm','-f',name],undefined,{timeout:10000}).catch(()=>{})}
 }
}
