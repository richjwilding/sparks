import {readFile} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
import {createClient} from 'redis';
import {S3Client,HeadBucketCommand,GetObjectCommand,PutObjectCommand} from '@aws-sdk/client-s3';
export async function configuration(path=process.env.STORAGE_CONFIG??'.local/storage.json'){
 const value=JSON.parse(await readFile(path,'utf8'));
 if(!value.postgres?.url||!value.redis?.url||!value.s3?.endpoint||!value.s3?.bucket||!value.s3?.accessKeyId||!value.s3?.secretAccessKey)throw Error('Incomplete trusted storage configuration');
 return value;
}
export class TransientCache{
 constructor(url,prefix='builder:'){this.prefix=prefix;this.client=createClient({url,socket:{connectTimeout:1500,reconnectStrategy:()=>false},disableOfflineQueue:true});this.client.on('error',()=>{});}
 async connect(){if(this.connecting)return this.connecting;if(this.client.isOpen)return;this.connecting=this.client.connect().catch(()=>{}).finally(()=>this.connecting=null);return this.connecting}
 async get(key){if(!this.client.isReady){void this.connect();return null}try{return this.client.isReady?await this.client.get(this.prefix+key):null}catch{return null}}
 async set(key,value,seconds=60){if(!this.client.isReady){void this.connect();return}try{if(this.client.isReady)await this.client.set(this.prefix+key,value,{EX:seconds})}catch{}}
 async delete(key){try{if(this.client.isReady)await this.client.del(this.prefix+key)}catch{}}
 async ping(){try{return this.client.isReady&&await this.client.ping()==='PONG'}catch{return false}}
 async close(){if(this.client.isOpen)this.client.destroy()}
}
export class ObjectStore{
 constructor(config,cache){this.bucket=config.bucket;this.cache=cache;this.client=new S3Client({endpoint:config.endpoint,region:config.region??'us-east-1',forcePathStyle:true,credentials:{accessKeyId:config.accessKeyId,secretAccessKey:config.secretAccessKey},maxAttempts:2,requestHandler:{connectionTimeout:2000,requestTimeout:15000},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'});}
 async ready(){await this.client.send(new HeadBucketCommand({Bucket:this.bucket}))}
 async put(value,type='text/plain'){
  const data=Buffer.isBuffer(value)?value:Buffer.from(value);const sha256=createHash('sha256').update(data).digest('hex');const key='blobs/'+sha256;
  // A content-addressed key can only be overwritten with the identical content.
  await this.client.send(new PutObjectCommand({Bucket:this.bucket,Key:key,Body:data,ContentLength:data.length,ContentType:type,Metadata:{sha256}}));
  return {key,sha256,bytes:data.length,type};
 }
 async get(ref){
  if(!ref||!/^blobs\/[a-f0-9]{64}$/.test(ref.key)||ref.key!=='blobs/'+ref.sha256||!Number.isSafeInteger(ref.bytes)||ref.bytes<0||ref.bytes>32*1024*1024)throw Error('Invalid object reference');
  const hit=await this.cache?.get('object:'+ref.sha256);let data=hit?Buffer.from(hit,'base64'):null;
  if(!data){const response=await this.client.send(new GetObjectCommand({Bucket:this.bucket,Key:ref.key}));if(response.ContentLength!==undefined&&response.ContentLength>32*1024*1024){response.Body.destroy?.();throw Error('Object exceeds size limit')}data=Buffer.from(await response.Body.transformToByteArray());}
  if(data.length!==ref.bytes||createHash('sha256').update(data).digest('hex')!==ref.sha256)throw Error('Stored object integrity check failed');
  if(!hit)await this.cache?.set('object:'+ref.sha256,data.toString('base64'),60);return data;
 }
 close(){this.client.destroy()}
}
export class Sessions{
 constructor(cache,authority=null){this.cache=cache;this.authority=authority;this.memory=new Map()}
 async create(user,properties={}){const id=randomBytes(24).toString('hex'),session={...properties,id,user,expires:Date.now()+8*3600000};if(this.authority)await this.authority.write('session','',id,session);this.memory.set(id,session);await this.cache?.set('session:'+id,JSON.stringify(session),28800);return session}
 async get(id){if(!id)return null;let session=this.authority?await this.authority.read('session','',id):this.memory.get(id);if(this.authority)return session&&session.expires>Date.now()?session:null;if(!session){const data=await this.cache?.get('session:'+id);if(data){try{session=JSON.parse(data)}catch{}}}if(!session||session.id!==id||session.expires<Date.now())return null;return session}
 async delete(id){if(this.authority)await this.authority.pool.query("DELETE FROM documents WHERE kind='session' AND owner='' AND key=$1",[id]);this.memory.delete(id);await this.cache?.delete('session:'+id)}
}
