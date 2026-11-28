import net from 'node:net';
import {Resolver} from 'node:dns/promises';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Fault} from './data.mjs';

// A protocol client only: no ClamAV code or library is linked or redistributed.
export class ClamdScanner {
 constructor({endpoint,maxAgeHours=72,timeoutMs=30000,queueTimeoutMs=10000}={}) {
  if(typeof endpoint!=='string')throw Error('Configure the file scanner endpoint');
  if(endpoint.startsWith('unix:///'))this.address={path:endpoint.slice(7)};
  else {
   const url=new URL(endpoint);
   if(url.protocol!=='tcp:'||!url.hostname||!url.port||url.username||url.password||url.search||url.hash||url.pathname)
    throw Error('Use a private tcp://host:port or unix:///path scanner endpoint');
   this.address={host:url.hostname.replace(/^\[|\]$/g,''),port:Number(url.port)};
  }
  if(!Number.isFinite(maxAgeHours)||maxAgeHours<1||maxAgeHours>168||!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>60000||
   !Number.isInteger(queueTimeoutMs)||queueTimeoutMs<25||queueTimeoutMs>30000)
   throw Error('Invalid file scanner freshness or timeout');
  this.maxAgeHours=maxAgeHours;this.timeoutMs=timeoutMs;this.queueTimeoutMs=queueTimeoutMs;
  this.active=0;this.queue=[];this.inflight=new Map();this.clean=new Map();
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
 async publisherDatabase() {
  const now=Date.now();
  if(this.publisherCache?.until>now)return this.publisherCache.value;
  if(this.publisherLookup)return this.publisherLookup;
  this.publisherLookup=(async()=>{
   let value=null;
   try{
    const records=await this.resolvePublisher();
    if(records.length===1){
     const fields=records[0].join('').split(':');
     const publishedAt=Number(fields[3])*1000;
     if(fields.length>=8&&/^\d+$/.test(fields[2])&&/^\d+$/.test(fields[3])&&
        publishedAt<=now&&now-publishedAt<3*3600000)
      value={database:fields[2],publishedAt};
    }
   }catch{/* An unavailable publisher cannot establish freshness. */}
   this.publisherCache={value,until:value?Math.min(now+300000,value.publishedAt+3*3600000):now+30000};
   return value;
  })();
  try{return await this.publisherLookup}finally{this.publisherLookup=null}
 }
 resolvePublisher(){
  const resolver=new Resolver({timeout:1200,tries:1});
  return resolver.resolveTxt('current.cvd.clamav.net');
 }
 async status() {
  // VERSION describes the loaded engine/database, not merely downloaded files.
  const version=await this.command('VERSION');
  const match=/^ClamAV ([^/\s]+)\/(\d+)\/(.+)$/.exec(version);
  const databaseTime=match?Date.parse(match[3]+' UTC'):NaN;
  const age=Date.now()-databaseTime;
  if(!match||!Number.isFinite(databaseTime)||age< -3600000)
   throw new Fault(503,'File scanner signatures are stale or unverifiable. Processing is blocked until they update.');
  let publisher;
  if(age>this.maxAgeHours*3600000){
   publisher=await this.publisherDatabase();
   if(!publisher)throw new Fault(503,'File scanner signatures exceed the age limit and the latest version could not be verified.');
   if(publisher.database!==match[2])throw new Fault(503,'File scanner signatures exceed the age limit and differ from the latest daily database. Waiting for the scanner to update.');
  }
  return {...(publisher?{publisherConfirmed:true}:{}),enabled:true,provider:'clamd',engine:match[1],database:match[2],databaseAt:new Date(databaseTime).toISOString(),maxAgeHours:this.maxAgeHours,version};
 }
 async scan(bytes) {
  if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>32*1024*1024)throw new Fault(413,'Invalid file scan size');
  // Every caller still checks loaded signature health, including cache hits.
  // Those inexpensive probes do not consume physical scan capacity.
  const status=await this.status(),sha256=createHash('sha256').update(bytes).digest('hex');
  const key=sha256+':'+status.version,prior=this.cached(key);
  if(prior)return prior;
  const existing=this.inflight.get(key);if(existing)return existing;
  const work=this.scanNew(bytes,sha256);this.inflight.set(key,work);
  try{return await work}finally{if(this.inflight.get(key)===work)this.inflight.delete(key)}
 }
 cached(key){const receipt=this.clean.get(key);return receipt&&Date.now()-Date.parse(receipt.scannedAt)<3600000?receipt:null}
 acquire(){
  if(this.active<2){this.active++;return Promise.resolve()}
  if(this.queue.length>=8)return Promise.reject(new Fault(429,'File malware scanner is busy. Try again shortly.'));
  return new Promise((resolve,reject)=>{
   const waiter={resolve:()=>{clearTimeout(waiter.timer);resolve()}};
   waiter.timer=setTimeout(()=>{
    const index=this.queue.indexOf(waiter);if(index>=0)this.queue.splice(index,1);
    reject(new Fault(429,'File malware scanner is busy. Try again shortly.'));
   },this.queueTimeoutMs);
   this.queue.push(waiter);
  });
 }
 release(){const next=this.queue.shift();if(next)next.resolve();else this.active--}
 async scanNew(bytes,sha256){
  await this.acquire();
  try{
   // Queue waiting or a concurrent database reload can change the engine used.
   // Cache only a verdict observed under a stable loaded version; retry once
   // if signatures changed while the byte stream was being scanned.
   for(let attempt=0;attempt<2;attempt++){
    const status=await this.status(),key=sha256+':'+status.version,prior=this.cached(key);
    if(prior)return prior;
    const result=await this.command('INSTREAM',bytes);
    if(result.endsWith(' FOUND')){
     if(result.startsWith('stream: Heuristics.Limits.Exceeded'))throw new Fault(422,'File exceeds malware scan limits and could not be fully scanned. No content was extracted.');
     if(result.startsWith('stream: Heuristics.Encrypted.'))throw new Fault(422,'File contains encrypted content the malware scanner could not inspect. No content was extracted.');
     throw new Fault(422,'File rejected by the malware scanner. No content was extracted.');
    }
    if(result!=='stream: OK')throw new Fault(503,'File malware scan did not complete. Processing is blocked; try again shortly.');
    if((await this.status()).version!==status.version)continue;
    const receipt={status:'passed',provider:'clamd',sha256,engine:status.engine,database:status.database,databaseAt:status.databaseAt,scannedAt:new Date().toISOString()};
    if(this.clean.size>=256)this.clean.delete(this.clean.keys().next().value);
    this.clean.set(key,receipt);return receipt;
   }
   throw new Fault(503,'File scanner signatures changed during scanning. Processing is blocked; try again shortly.');
  }finally{this.release()}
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
