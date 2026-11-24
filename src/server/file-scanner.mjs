import net from 'node:net';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Fault} from './data.mjs';

// A protocol client only: no ClamAV code or library is linked or redistributed.
export class ClamdScanner {
 constructor({endpoint,maxAgeHours=72,timeoutMs=30000}={}) {
  if(typeof endpoint!=='string')throw Error('Configure the file scanner endpoint');
  if(endpoint.startsWith('unix:///'))this.address={path:endpoint.slice(7)};
  else {
   const url=new URL(endpoint);
   if(url.protocol!=='tcp:'||!url.hostname||!url.port||url.username||url.password||url.search||url.hash||url.pathname)
    throw Error('Use a private tcp://host:port or unix:///path scanner endpoint');
   this.address={host:url.hostname.replace(/^\[|\]$/g,''),port:Number(url.port)};
  }
  if(!Number.isFinite(maxAgeHours)||maxAgeHours<1||maxAgeHours>168||!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>60000)
   throw Error('Invalid file scanner freshness or timeout');
  this.maxAgeHours=maxAgeHours;this.timeoutMs=timeoutMs;this.active=0;this.clean=new Map();
 }
 command(command,data) {
  return new Promise((resolve,reject)=>{
   const socket=net.createConnection(this.address);let response=Buffer.alloc(0),settled=false;
   const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);socket.destroy();error?reject(error):resolve(value)};
   const unavailable=()=>new Fault(503,'File malware scanner unavailable. Processing is blocked; try again shortly.');
   const timer=setTimeout(()=>finish(unavailable()),this.timeoutMs);
   socket.on('error',()=>finish(unavailable()));
   socket.on('end',()=>finish(unavailable()));
   socket.on('data',chunk=>{
    response=Buffer.concat([response,chunk]);
    if(response.length>4096)return finish(unavailable());
    const end=response.indexOf(0);
    if(end>=0)finish(null,response.subarray(0,end).toString('utf8'));
   });
   socket.on('connect',async()=>{
    try{
     const write=chunk=>new Promise((ok,fail)=>socket.write(chunk,error=>error?fail(error):ok()));
     await write(Buffer.from('z'+command+'\0'));
     if(data){
      for(let offset=0;offset<data.length&&!settled;offset+=65536){
       const chunk=data.subarray(offset,offset+65536),size=Buffer.alloc(4);size.writeUInt32BE(chunk.length);
       await write(Buffer.concat([size,chunk]));
      }
      if(!settled)await write(Buffer.alloc(4));
     }
    }catch{finish(unavailable())}
   });
  });
 }
 async status() {
  // VERSION describes the loaded engine/database, not merely downloaded files.
  const version=await this.command('VERSION');
  const match=/^ClamAV ([^/\s]+)\/(\d+)\/(.+)$/.exec(version);
  const databaseTime=match?Date.parse(match[3]+' UTC'):NaN;
  const age=Date.now()-databaseTime;
  if(!match||!Number.isFinite(databaseTime)||age>this.maxAgeHours*3600000||age< -3600000)
   throw new Fault(503,'File scanner signatures are stale or unverifiable. Processing is blocked until they update.');
  return {enabled:true,provider:'clamd',engine:match[1],database:match[2],databaseAt:new Date(databaseTime).toISOString(),maxAgeHours:this.maxAgeHours,version};
 }
 async scan(bytes) {
  if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>16*1024*1024)throw new Fault(413,'Invalid file scan size');
  if(this.active>=2)throw new Fault(429,'File malware scanner is busy. Try again shortly.');
  this.active++;
  try{
   const status=await this.status(),sha256=createHash('sha256').update(bytes).digest('hex');
   const key=sha256+':'+status.version,prior=this.clean.get(key);
   if(prior&&Date.now()-Date.parse(prior.scannedAt)<3600000)return prior;
   const result=await this.command('INSTREAM',bytes);
   if(result.endsWith(' FOUND'))throw new Fault(422,'File rejected by the malware scanner. No content was extracted.');
   if(result!=='stream: OK')throw new Fault(503,'File malware scan did not complete. Processing is blocked; try again shortly.');
   const receipt={status:'passed',provider:'clamd',sha256,engine:status.engine,database:status.database,databaseAt:status.databaseAt,scannedAt:new Date().toISOString()};
   if(this.clean.size>=256)this.clean.delete(this.clean.keys().next().value);
   this.clean.set(key,receipt);return receipt;
  }finally{this.active--}
 }
}

export async function configuredFileScanner(env=process.env) {
 if(env.FILE_SCANNER_ENDPOINT)return new ClamdScanner({endpoint:env.FILE_SCANNER_ENDPOINT});
 if(env.FILE_SCANNER_CONFIG==='none')return null;
 let config;
 try{config=JSON.parse(await readFile(env.FILE_SCANNER_CONFIG??'.local/file-scanner.json','utf8'))}
 catch(error){if(error.code==='ENOENT'&&!env.FILE_SCANNER_CONFIG)return null;throw error}
 if(config.provider!=='clamd')throw Error('Unsupported file scanner provider');
 return new ClamdScanner(config);
}
