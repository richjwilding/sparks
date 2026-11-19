import {mkdir,mkdtemp,writeFile,readFile,rm,readdir} from 'node:fs/promises';
import {dirname,resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {canonical} from '../worker/record-schemas.mjs';
const hash=x=>createHash('sha256').update(canonical(x)).digest('hex');
export const documentKey=row=>row.documentId&&row.source?row.source+':'+row.documentId:String(row.id);
export function spoolRoot(store){return resolve(store.file?dirname(store.file):process.env.STATE_DIR??'.phase0','analysis-spool')}
export async function cleanSpools(store){const root=spoolRoot(store);for(const dir of await readdir(root,{withFileTypes:true}).catch(()=>[])){if(!dir.isDirectory()||!/^job-[A-Za-z0-9]+$/.test(dir.name))continue;try{const owner=JSON.parse(await readFile(join(root,dir.name,'owner.json'),'utf8')),job=await store.recordRead('analysis-job',owner.user,JSON.stringify([owner.artefact,owner.id]));if(!job||!['queued','running'].includes(job.status))await rm(join(root,dir.name),{recursive:true,force:true})}catch{}}}
export class DocumentSpool{
 static async create(store,owner){const root=spoolRoot(store);await mkdir(root,{recursive:true,mode:0o700});const path=await mkdtemp(join(root,'job-'));await writeFile(join(path,'owner.json'),JSON.stringify(owner),{mode:0o600});return new DocumentSpool(path)}
 constructor(path){this.path=path;this.documents=new Map();this.chunkCount=0}
 async add(row,text){const key=documentKey(row);let doc=this.documents.get(key);if(!doc){doc={key,id:String(row.id),documentId:row.documentId,source:row.source,title:String(row.title??row.subject??'').slice(0,300),date:String(row.date??'').slice(0,80),author:String(row.author??'').slice(0,200),chunks:[]};this.documents.set(key,doc)}const index=Number.isInteger(row.chunk)?row.chunk:0,name=hash([key,index])+'.json';if(doc.chunks.some(c=>c.index===index))throw Error('Source returned conflicting duplicate document chunks');const chunk={id:String(row.id),index,hash:hash(row),name,hasMore:row.hasMore===true};await writeFile(join(this.path,name),JSON.stringify({text}),{mode:0o600});doc.chunks.push(chunk);doc.chunks.sort((a,b)=>a.index-b.index);doc.id=doc.chunks[0].id;this.chunkCount++}
 metadata(){return [...this.documents.values()].map(d=>({id:d.id,documentId:d.documentId,source:d.source,title:d.title,date:d.date,author:d.author,dateBasis:'source-index metadata',unit:'document',hash:d.chunks.length===1?d.chunks[0].hash:hash(d.chunks.map(({id,index,hash})=>({id,index,hash}))),chunks:d.chunks.map(({id,index,hash})=>({id,index,hash}))}))}
 async *parts(byteLimit){for(const doc of this.documents.values()){if(doc.chunks.some((c,i)=>c.index!==i)||doc.chunks.at(-1)?.hasMore)throw Error('Source document is incomplete; no document classification was accepted');let pieces=[],part=0;
 const record=()=>({id:doc.id,text:pieces.join('\n\n')});
 for(const chunk of doc.chunks){let text=JSON.parse(await readFile(join(this.path,chunk.name),'utf8')).text;while(text.length){const full=[...pieces,text].join('\n\n');if(Buffer.byteLength(canonical({id:doc.id,text:full}))<=byteLimit){pieces.push(text);text='';continue}if(pieces.length){yield {...record(),evidenceTexts:pieces,documentKey:doc.key,partIndex:part++};pieces=[];continue}let lo=0,hi=text.length;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(Buffer.byteLength(canonical({id:doc.id,text:text.slice(0,mid)}))<=byteLimit)lo=mid;else hi=mid-1}if(!lo)throw Error('Model input budget cannot hold a document fragment');if(lo<text.length&&/[\uD800-\uDBFF]/.test(text[lo-1]))lo--;if(!lo)throw Error('Model input budget cannot hold a document character');pieces=[text.slice(0,lo)];text=text.slice(lo);yield {...record(),evidenceTexts:pieces,documentKey:doc.key,partIndex:part++};pieces=[]}}
 if(pieces.length)yield {...record(),evidenceTexts:pieces,documentKey:doc.key,partIndex:part++};
 }}
 async dispose(){await rm(this.path,{recursive:true,force:true})}
}
