import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir, readFile, writeFile, link, unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Fault} from './data.mjs';
import {containerEngine} from './deployment.mjs';
import {runProcess} from './compiler.mjs';

export const UPLOAD_MAX = 16 * 1024 * 1024;
const formats = new Set(['pdf', 'md', 'csv', 'xls', 'xlsx', 'pptx', 'docx']);
const parser = fileURLToPath(new URL('../../scripts/read-upload.py', import.meta.url));
const hash = value => createHash('sha256').update(value).digest('hex');
export const artefactFilesKey = id => 'artefact-files:' + id;
const validChartName=name=>typeof name==='string'&&/^[a-z][a-z0-9_-]{0,59}$/.test(name);
const whole = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const inputKeys = (input, keys) => input && typeof input === 'object' && !Array.isArray(input) &&
 Object.keys(input).every(field => keys.includes(field));

// The disposable development store uses the same immutable object contract.
export function localFileObjects(dir) {
 return {
  async put(data) {
   const sha256 = hash(data);
   await mkdir(dir, {recursive:true, mode:0o700});
   const pending = join(dir, randomUUID());
   try {
    await writeFile(pending, data, {flag:'wx', mode:0o600});
    await link(pending, join(dir, sha256)).catch(error => {if(error.code !== 'EEXIST') throw error});
   } finally {
    await unlink(pending).catch(error => {if(error.code !== 'ENOENT') throw error});
   }
   return {sha256, bytes:data.length};
  },
  async get(ref) {
   if(!/^[a-f0-9]{64}$/.test(ref.sha256)) throw new Error('Invalid upload object reference');
   const data = await readFile(join(dir, ref.sha256));
   if(data.length !== ref.bytes || hash(data) !== ref.sha256) throw new Error('Upload failed integrity check');
   return data;
  }
 };
}

const readerEnv = {PATH:'/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin', LANG:'C.UTF-8',
 OPENPYXL_LXML:'False', OPENPYXL_DEFUSEDXML:'True'};

async function parse(data, format, isolated, options=[]) {
 if(!isolated) return runReader(process.env.UPLOAD_PYTHON ?? '/usr/bin/python3',['-I',parser,format,...options],data,readerEnv);
 const {engine} = containerEngine();
 const image = process.env.DOCUMENT_WORKER_IMAGE ?? 'localhost/sparks-native-worker:1';
 const inspected = await runProcess(engine,['image','inspect',image],undefined,{timeout:8000}).catch(()=>null);
 if(inspected?.code !== 0) throw new Fault(503,'Build and configure the approved native worker image with the file readers.');
 const [worker] = JSON.parse(inspected.stdout);
 const imageId = worker?.Id;
 const readerVersion=worker.Config?.Labels?.['org.sparks.file-reader'];
 if(!/^sha256:[a-f0-9]{64}$/.test(imageId)||!['1','2','3','4'].includes(readerVersion)||(format==='pdf-image'&&readerVersion==='1')||
    (format==='pdf-text-region'&&Number(readerVersion)<3)||(format==='pdf-layout'&&readerVersion!=='4'))
  throw new Fault(503,'Update the pinned native worker image to enable this file reader.');
 const name = 'sparks-file-reader-'+randomUUID();
 const args = ['run','--rm','--pull=never','--name',name,'-i','--network','none','--read-only',
  '--cap-drop=ALL','--security-opt=no-new-privileges','--memory=512m','--cpus=1','--pids-limit=32',
  '--user','1000:1000','--tmpfs','/tmp:rw,nosuid,nodev,noexec,size=16m',
  '-e','OPENPYXL_LXML=False','-e','OPENPYXL_DEFUSEDXML=True',
  '--entrypoint','/usr/bin/python3',imageId,'-I','/opt/sparks/read-upload.py',format,...options];
 try {return await runReader(engine,args,data)}
 finally {await runProcess(engine,['rm','-f',name],undefined,{timeout:5000}).catch(()=>{})}
}

function runReader(command,args,data,env) {
 return new Promise((resolve, reject) => {
  const child = spawn(command,args,{stdio:['pipe','pipe','ignore'],cwd:'/tmp',env});
  let bytes = 0;
  const chunks = [];
  const timeout = setTimeout(() => child.kill('SIGKILL'), 12000);
  child.stdin.on('error', () => {});
  child.once('error', () => reject(new Fault(503, 'File reader is unavailable')));
  child.stdout.on('data', chunk => {
   bytes += chunk.length;
   if(bytes > 4 * 1024 * 1024) child.kill('SIGKILL');
   else chunks.push(chunk);
  });
  child.once('close', code => {
   clearTimeout(timeout);
   if(code !== 0) return reject(new Fault(422, 'Could not read this file. Check its format, protection and extraction limits.'));
   try { resolve(JSON.parse(Buffer.concat(chunks).toString())) }
   catch { reject(new Fault(422, 'File reader returned invalid content')) }
  });
  child.stdin.end(data);
 });
}

const text = row => row.map(value => String(value ?? '')).join(' | ');
const describe = ({id,name,format,uploadedAt,original,sections}) =>
 ({id,name,format,uploadedAt,sha256:original.sha256,sections});
const types = new Set(['text','number','boolean','date']);
function specFor(input, sections) {
 if(!inputKeys(input,['section','startRow','endRow','headerRow','columns','delimiter','splitColumns','excludeLabels','labelColumn']) ||
    !whole(input.section,1,sections.length) || !whole(input.startRow,1,10000) ||
    !whole(input.endRow,input.startRow,10000) ||
    !Array.isArray(input.columns) || !whole(input.columns.length,1,30) ||
    (input.splitColumns!==undefined&&(typeof input.splitColumns!=='boolean'||(input.splitColumns&&input.delimiter!==undefined))) ||
    (input.delimiter !== undefined && (typeof input.delimiter !== 'string' || !input.delimiter || input.delimiter.length > 10))) {
  throw new Fault(400,'Provide a section, inclusive row bounds and up to 30 typed columns');
 }
 const rows = sections[input.section-1].rows;
 if(input.endRow > rows.length || (input.headerRow !== undefined && !whole(input.headerRow,1,input.startRow-1)))
  throw new Fault(400,'Row bounds must match the selected section');
 if(input.excludeLabels !== undefined && (!Array.isArray(input.excludeLabels) ||
    input.excludeLabels.length > 30 || !input.excludeLabels.every(label => typeof label === 'string' && label.length <= 120) ||
    !whole(input.labelColumn ?? 1,1,256))) throw new Fault(400,'Invalid excluded labels');
 const names = new Set();
 for(const column of input.columns) {
  if(!inputKeys(column,['key','column','type','header']) || typeof column.key !== 'string' ||
     !/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(column.key) || ['id','source','constructor','prototype'].includes(column.key) ||
     names.has(column.key) || !types.has(column.type) || !whole(column.column,1,256) ||
     (column.header !== undefined && (input.headerRow === undefined || typeof column.header !== 'string' || column.header.length > 200)))
   throw new Fault(400,'Each column needs a unique field name, one-based column and supported type');
  names.add(column.key);
 }
}

function cast(value, type) {
 if(value === undefined || value === null || String(value).trim() === '') return null;
 const clean = String(value).trim();
 if(type === 'text') return clean;
 if(type === 'date' && /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2})?$/.test(clean)) {
  const date = new Date(clean.slice(0,10));
  if(Number.isFinite(+date) && date.toISOString().slice(0,10) === clean.slice(0,10)) return clean;
 }
 if(type === 'boolean' && /^(true|false)$/i.test(clean)) return clean.toLowerCase() === 'true';
 if(type === 'number'){
  const signed=clean.replace(/^\(([^()]+)\)$/,'-$1');
  const number=/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(signed)?signed.replaceAll(',',''):signed;
  if(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(number)&&Number.isFinite(Number(number)))return Number(number);
 }
 return undefined;
}

export function extractRows(sections, spec, file) {
 specFor(spec,sections);
 const section = sections[spec.section-1];
 const grid = row => row.length!==1 ? row : spec.splitColumns ? String(row[0]).trim().split(/\s{2,}/) :
  spec.delimiter ? String(row[0]).split(spec.delimiter) : row;
 const warnings = [];
 let invalidCells = 0;
 for(const column of spec.columns) {
  if(column.header !== undefined && String(grid(section.rows[spec.headerRow-1])[column.column-1] ?? '').trim() !== column.header.trim())
   warnings.push({row:spec.headerRow,column:column.column,issue:'Header does not match the recipe'});
 }
 const headerMismatch = warnings.length > 0;
 const rows = [];
 if(!headerMismatch) for(let i=spec.startRow-1;i<spec.endRow;i++) {
  const cells = grid(section.rows[i]);
  if(!cells.some(cell => String(cell ?? '').trim())) continue;
  const label = String(cells[(spec.labelColumn ?? 1)-1] ?? '').trim().toLowerCase();
  if(spec.excludeLabels?.some(value => value.trim().toLowerCase() === label)) continue;
  const row = {id:file.id+':'+spec.section+':'+(i+1),source:{fileId:file.id,section:spec.section,label:section.label,row:i+1}};
  for(const column of spec.columns) {
   const value = cast(cells[column.column-1],column.type);
   if(value === undefined) {
    invalidCells++;
    if(warnings.length < 25) warnings.push({row:i+1,column:column.column,issue:'Expected '+column.type});
   }
   row[column.key] = value ?? null;
  }
  rows.push(row);
 }
 return {rows,warnings,invalidCells,status:headerMismatch?'needs_review':invalidCells?'degraded':'ready'};
}

export class ArtefactFiles {
 constructor(store, objects, {isolated=false}={}) {
  this.store = store;
  this.objects = objects;
  this.isolated = isolated;
  this.parsing = 0;
 }
 async state(user, id, action='view', c) {
  if(typeof id !== 'string' || id === 'none') throw new Fault(400,'Choose a Spark');
  await this.store.authorize(user,id,action,c);
  return await this.store.recordRead('operation','',artefactFilesKey(id),c) ?? {files:[],datasets:[]};
 }
 async list(user,id,{includeDrafts=false}={}) {
  const state = await this.state(user,id);
  const result={files:state.files.map(describe),datasets:state.datasets.map(({snapshot,...dataset}) => dataset)};
  if(!includeDrafts)return result;
  try{await this.store.authorize(user,id,'edit')}catch(error){if(error.status===403)return result;throw error}
  const drafts=await Promise.all(state.files.filter(file=>file.format==='pdf').map(file=>
   this.store.recordRead('operation','','chart-draft:'+id+':'+file.id)));
  const chartDrafts=drafts.filter(Boolean).flatMap(draft=>{
   const names=draft.sections?.map(section=>section.datasetName)??(draft.datasetName?[draft.datasetName]:[]);
   const alreadySaved=names.length&&names.every(name=>state.datasets.some(dataset=>dataset.fileId===draft.fileId&&dataset.name===name));
   return alreadySaved?[]:[{fileId:draft.fileId,page:draft.page,names}];
  });
  return {...result,chartDrafts};
 }
 async upload(user, id, input) {
  if(!inputKeys(input,['artefact','name','bytes']) || typeof input.name !== 'string' ||
     !input.name.trim() || input.name.length > 200 || /[\x00-\x1f/\\]/.test(input.name) ||
     typeof input.bytes !== 'string' || input.bytes.length > Math.ceil(UPLOAD_MAX/3)*4 ||
     !/^[A-Za-z0-9+/]+={0,2}$/.test(input.bytes)) throw new Fault(400,'Choose a supported, nonempty file within 16 MB');
  const name = input.name.trim();
  const format = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  if(!formats.has(format)) throw new Fault(415,'Supported files are PDF, Markdown, CSV, XLS, XLSX, PPTX and DOCX');
  const bytes = Buffer.from(input.bytes,'base64');
  if(bytes.length > UPLOAD_MAX) throw new Fault(413,'Files must be at most 16 MB');
  if(!bytes.length || bytes.toString('base64') !== input.bytes) throw new Fault(400,'Invalid file encoding');
  const idForFile = hash(JSON.stringify([name,hash(bytes)]));
  const current = await this.state(user,id,'edit');
  const existing = current.files.find(file => file.id === idForFile);
  if(existing) return describe(existing);
  if(current.files.length >= 20) throw new Fault(413,'A Spark can hold up to 20 files');
  if(this.parsing >= 2) throw new Fault(429,'File readers are busy. Try again shortly.');
  let content;
  this.parsing++;
  try {content = await parse(bytes,format,this.isolated)}
  finally {this.parsing--}
  const [original,parsed] = await Promise.all([this.objects.put(bytes,'application/octet-stream'),
   this.objects.put(Buffer.from(JSON.stringify(content)),'application/json')]);
  const file = {id:idForFile,name,format,original,parsed,uploadedAt:new Date().toISOString(),
   sections:content.map(({label,rows}) => ({label,rows:rows.length}))};
  return this.store.recordTransaction(id,user,async c => {
   const state = await this.state(user,id,'edit',c);
   const existing = state.files.find(file => file.id === idForFile);
   if(existing) return describe(existing);
   if(state.files.length >= 20) throw new Fault(413,'A Spark can hold up to 20 files');
   await this.store.recordWrite('operation','',artefactFilesKey(id),{...state,files:[...state.files,file]},c);
   return describe(file);
  });
 }
 file(state,fileId,includeRemoved=false) {
  const file = state.files.find(file => file.id === fileId) ?? (includeRemoved?state.removedFiles?.find(file=>file.id===fileId):null);
  if(!file) throw new Fault(404,'File unavailable in this Spark');
  return file;
 }
 async content(file) {
  return JSON.parse((await this.objects.get(file.parsed)).toString());
 }
 async removeFile(user,id,input) {
  if(!inputKeys(input,['artefact','fileId'])||typeof input.fileId!=='string')throw new Fault(400,'Choose an uploaded file');
  return this.store.recordTransaction(id,user,async c=>{
   const state=await this.state(user,id,'edit',c),file=this.file(state,input.fileId);
   if(state.datasets.some(item=>item.fileId===file.id))throw new Fault(409,'Remove the datasets that use this file first');
   await this.store.recordWrite('operation','',artefactFilesKey(id),{
    ...state,files:state.files.filter(item=>item.id!==file.id),
    removedFiles:[...(state.removedFiles??[]).filter(item=>item.id!==file.id),file]
   },c);
   return {removed:file.id};
  });
 }
 async raw(user,id,input) {
  if(!inputKeys(input,['fileId','section','startRow','limit','query','offset','context','row','characterOffset']))
   throw new Fault(400,'Invalid file read');
  if(input.fileId === undefined) {
   if(Object.keys(input).length) throw new Fault(400,'Select a file first');
   return this.list(user,id);
  }
  const file = this.file(await this.state(user,id),input.fileId);
  const sections = await this.content(file);
  await this.state(user,id);
  if(input.section !== undefined && !whole(input.section,1,sections.length)) throw new Fault(400,'Invalid section');
  if(input.row !== undefined) {
   const section = sections[input.section-1];
   const offset = input.characterOffset ?? 0;
   if(!section || !whole(input.row,1,section.rows.length) || !whole(offset,0,2000000))
    throw new Fault(400,'Select a section and row');
   const line = text(section.rows[input.row-1]);
   return {file:describe(file),section:input.section,row:input.row,text:line.slice(offset,offset+4000),
    nextCharacterOffset:offset+4000<line.length?offset+4000:null};
  }
  const limit = input.limit ?? 10;
  if(!whole(limit,1,30)) throw new Fault(400,'Choose a page size between 1 and 30');
  const entry = (section,row) => {
   const cells = sections[section-1].rows[row-1];
   return {section,row,text:text(cells).slice(0,500),cells:cells.slice(0,30).map(value =>
    typeof value === 'string' ? value.slice(0,80) : value)};
  };
  if(input.query !== undefined) {
   const offset=input.offset??0, context=input.context??1;
   if(typeof input.query !== 'string' || !input.query.trim() || input.query.length > 200 ||
      !whole(offset,0,10000) || !whole(context,0,3)) throw new Fault(400,'Invalid search request');
   const needle = input.query.trim().toLowerCase();
   const matches = [];
   let count = 0;
   for(const [index,section] of sections.entries()) {
    if(input.section !== undefined && input.section !== index+1) continue;
    for(const [r,cells] of section.rows.entries()) {
     const line = text(cells);
     const position = line.toLowerCase().indexOf(needle);
     if(position < 0 || count++ < offset || matches.length >= Math.min(limit,10)) continue;
     const around = [];
     for(let i=Math.max(0,r-context);i<=Math.min(section.rows.length-1,r+context);i++)
      around.push({row:i+1,text:text(section.rows[i]).slice(0,220)});
     matches.push({section:index+1,row:r+1,characterOffset:Math.max(0,position-100),
      excerpt:line.slice(Math.max(0,position-100),position+needle.length+100),around});
    }
   }
   return {file:describe(file),matches,totalRows:count,nextOffset:offset+matches.length<count?offset+matches.length:null};
  }
  if(input.section === undefined) return {file:describe(file)};
  const start = input.startRow??1;
  if(!whole(start,1,10001)) throw new Fault(400,'Invalid starting row');
  const totalRows = sections[input.section-1].rows.length;
  const rows = [];
  for(let i=start;i<=Math.min(totalRows,start+limit-1);i++) rows.push(entry(input.section,i));
  return {file:describe(file),rows,totalRows,nextRow:start+rows.length<=totalRows?start+rows.length:null};
 }
 async pdfImage(user,id,{fileId,page,region}={}) {
  if(!whole(page,1,500) || (region!==undefined && (!Array.isArray(region) || region.length!==4 ||
    !region.every(value=>whole(value,0,1600)) || region[2]<8 || region[3]<8 ||
    region[0]+region[2]>1600 || region[1]+region[3]>1600))) throw new Fault(400,'Choose a valid PDF page and crop');
  const file=this.file(await this.state(user,id,'edit'),fileId);
  if(file.format!=='pdf')throw new Fault(400,'Choose a PDF file');
  if(this.parsing>=2)throw new Fault(429,'File readers are busy');
  this.parsing++;
  try {
   const output=await parse(await this.objects.get(file.original),'pdf-image',this.isolated,[page,...(region??[])].map(String));
   await this.state(user,id,'edit');
   return output;
  }finally{this.parsing--}
 }
 async pdfLayout(user,id,{fileId,page}={}) {
  if(!whole(page,1,500))throw new Fault(400,'Choose a PDF page');
  const file=this.file(await this.state(user,id,'edit'),fileId);
  if(file.format!=='pdf')throw new Fault(400,'Choose a PDF file');
  if(this.parsing>=2)throw new Fault(429,'File readers are busy');
  this.parsing++;
  try{
   const source=(await this.content(file)).find(item=>item.label==='Page '+page);
   if(!source)return {rows:[]};
   const layout=await parse(await this.objects.get(file.original),'pdf-layout',this.isolated,[String(page)]);
   await this.state(user,id,'edit');
   const entries=new Map();
   source.rows.forEach((line,index)=>{
    const key=pdfTextKey(text(line));
    if(key)entries.set(key,entries.has(key)?null:index+1);
   });
   return {rows:layout.rows.flatMap(row=>{
    const key=pdfTextKey(row.text);
    const match=pdfTextKey(text(source.rows[row.row-1]??[]))===key?row.row:entries.get(key);
    return match?[{row:match,cells:row.cells}]:[];
   })};
  }finally{this.parsing--}
 }
 async pdfTextRegion(user,id,{fileId,page,region,picks}={}) {
  if(!whole(page,1,500)||!Array.isArray(region)||region.length!==4||
     !region.every(value=>whole(value,0,1600))||region[2]<8||region[3]<8||
     region[0]+region[2]>1600||region[1]+region[3]>1600)throw new Fault(400,'Choose a valid PDF text region');
  const file=this.file(await this.state(user,id,'edit'),fileId);
  if(file.format!=='pdf')throw new Fault(400,'Choose a PDF file');
  if(this.parsing>=2)throw new Fault(429,'File readers are busy');
  this.parsing++;
  try{
   const source=(await this.content(file)).find(item=>item.label==='Page '+page);
   if(!source)return {rows:[],suggestion:null};
   if(picks!==undefined){
    if(!Array.isArray(picks)||picks.length>120||picks.some(pick=>
     !inputKeys(pick,['row','columns'])||!whole(pick.row,1,source.rows.length)||!Array.isArray(pick.columns)||
     !pick.columns.length||pick.columns.length>50||pick.columns.some(column=>!whole(column,0,49))))
     throw new Fault(400,'Invalid PDF cell selection');
    await this.state(user,id,'edit');
    return selectedPdfTable(source.rows,picks);
   }
   const {lines}=await parse(await this.objects.get(file.original),'pdf-text-region',this.isolated,[page,...region].map(String));
   await this.state(user,id,'edit');
   return matchPdfTextRegion(source.rows,lines);
  }finally{this.parsing--}
 }
 async pdfTable(user,id,{fileId,page,header,start,end,columns,seriesRows}={}) {
  if(!whole(page,1,500)||!whole(header,1,10000)||!whole(start,header+1,10000)||!whole(end,start,(seriesRows===undefined?Math.min(start+14,10000):10000)))
   throw new Fault(400,'Choose the header row and a range of up to 15 series rows');
  const file=this.file(await this.state(user,id,'edit'),fileId);
  if(file.format!=='pdf')throw new Fault(400,'Choose a PDF source');
  const source=(await this.content(file)).find(item=>item.label==='Page '+page);
  if(!source||source.rows.length<end)throw new Fault(400,'These rows are outside the selected page');
  const headerCells=pdfPeriodCells(text(source.rows[header-1])).filter(cell=>pdfPeriod(cell.value));
  const categories=headerCells.map(cell=>cell.value);
  if(!whole(categories.length,2,30)||new Set(categories).size!==categories.length)
   throw new Fault(422,'The header needs distinct year or period labels in separate columns');
  if(columns!==undefined&&(!Array.isArray(columns)||!columns.length||columns.length>categories.length||
     new Set(columns).size!==columns.length||columns.some(column=>!whole(column,0,categories.length-1))))
   throw new Fault(400,'Selected columns are outside the table');
  const selected=columns?new Set(columns):null;
  if(seriesRows!==undefined&&(!Array.isArray(seriesRows)||!whole(seriesRows.length,1,15)||
     new Set(seriesRows).size!==seriesRows.length||seriesRows.some(row=>!whole(row,start,end))))
   throw new Fault(400,'Selected rows are outside the table');
  const rows=[];
  for(const row of seriesRows??Array.from({length:end-start+1},(_,index)=>start+index)){
   const aligned=alignPdfRow(text(source.rows[row-1]),headerCells);
   if(!aligned)throw new Fault(422,'Could not align periods at source row '+row);
   const {label:sourceLabel,values}=aligned;
   const label=pdfDisplayLabel(sourceLabel);
   let sourceHeading='';
   for(let cursor=row-1;cursor>header;cursor--){
    const line=text(source.rows[cursor-1]);
    if(pdfHeading(line)){sourceHeading=pdfSeriesLabel(pdfCells(line)[0]);break}
   }
   const measurement=pdfMeasurement(sourceLabel,sourceHeading);
   if(!label||values.length!==categories.length)throw new Fault(422,'Column count differs at source row '+row);
   for(const [index,cell] of values.entries()){
    if(selected&&!selected.has(index))continue;
    const token=cell==null||pdfBlank(cell)?null:cell.replaceAll(',','').replace(/^\((.*)\)$/,'-$1');
    const sourceValue=token===null?null:Number(token);
    const value=measurement&&token!==null?Number(token+'e'+Math.log10(measurement.scale)):sourceValue;
    rows.push({series:label,category:categories[index],value,method:'text',quality:value===null?'unresolved':'exact',sourceRow:row,
     sourceLabel,sourceHeading,sourcePeriod:categories[index],...(measurement?{measurement,...(sourceValue===null?{}:{sourceValue})}:{})});
   }
  }
  const counts=new Map();
  for(const point of new Map(rows.map(point=>[point.sourceRow,point])).values())
   counts.set(point.series,(counts.get(point.series)??0)+1);
  for(const point of rows){
   if(counts.get(pdfDisplayLabel(point.sourceLabel))>1)point.series=(point.sourceHeading?
    pdfDisplayLabel(point.sourceHeading)+' — '+pdfDisplayLabel(point.sourceLabel):point.series+' (row '+point.sourceRow+')').slice(0,120);
  }
  await this.state(user,id,'edit');
  return {rows:chartRows(rows,true)};
 }
 async chartLabelSuggestions(user,id,input,decision,signal) {
  const {rows}=await this.pdfTable(user,id,input);
  const candidates=[...new Map(rows.map(point=>[point.sourceRow,point])).values()];
  const records=candidates.filter(point=>point.sourceHeading).map(point=>({
   id:point.sourceRow,rowLabel:pdfDisplayLabel(point.sourceLabel),heading:pdfDisplayLabel(point.sourceHeading),
   siblings:candidates.filter(sibling=>sibling.sourceRow!==point.sourceRow&&sibling.sourceHeading===point.sourceHeading)
    .map(sibling=>pdfDisplayLabel(sibling.sourceLabel))
  }));
  const result=[];
  for(let offset=0;offset<records.length;offset+=8){
   const batch=records.slice(offset,offset+8);
   const {decisions}=await decision({records:batch,signal});
   for(const answer of decisions){
    const row=batch.find(item=>item.id===answer.recordId);
    if(!row)continue;
    const qualifier=row.rowLabel.replace(/^\((.+)\)$/,'$1');
    const needsParent=answer.decision==='exclude'||(answer.decision==='uncertain'&&/^(?:high|low|average|minimum|maximum|at\b.*)$/i.test(qualifier));
    const duplicate=records.some(other=>other.id!==row.id&&other.rowLabel===row.rowLabel);
    result.push({row:row.id,status:answer.decision==='uncertain'||duplicate?'review':'suggested',
     label:needsParent||duplicate?(row.heading+' — '+qualifier).slice(0,120):row.rowLabel});
   }
  }
  await this.state(user,id,'edit');
  return {suggestions:result};
 }
 async stageChart(user,id,input) {
  const {fileId,page,header,start,end,seriesRows,noteRows,datasetName,sections,save=false,periodUnit=null}=input;
  if(typeof save!=='boolean'||(save&&datasetName===undefined&&sections===undefined))throw new Fault(400,'Choose a name before saving the extraction');
  if(periodUnit!==null&&!['year','quarter','month','week','day'].includes(periodUnit))throw new Fault(400,'Choose a valid period unit');
  if(datasetName!==undefined&&!validChartName(datasetName))throw new Fault(400,'Choose a valid dataset name');
  if(sections!==undefined&&(!Array.isArray(sections)||!whole(sections.length,2,15)||datasetName!==undefined||seriesRows!==undefined||
     sections.some(section=>!validChartName(section?.datasetName)||!Array.isArray(section.seriesRows)||!whole(section.seriesRows.length,1,15))||
     new Set(sections.map(section=>section.datasetName)).size!==sections.length))
   throw new Fault(400,'Choose distinct names and source rows for each dataset');
  const chosen=sections?.flatMap(section=>section.seriesRows)??seriesRows;
  const spec={fileId,page,header,start,end,...(chosen?{seriesRows:chosen}:{}),...(noteRows?{noteRows}:{}),
   ...(datasetName?{datasetName}:{}),...(sections?{sections}:{}),periodUnit};
  const preview=await this.chartDraftPreview(user,id,spec);
  if(save){
   if(!preview.rows.some(row=>row.value!==null))throw new Fault(422,'The selected table has no readable values');
   const datasets=sections?sections.map(section=>({name:section.datasetName,
    rows:preview.rows.filter(row=>section.seriesRows.includes(row.sourceRow))})):[{name:datasetName,rows:preview.rows}];
   if(datasets.some(dataset=>!dataset.rows.some(row=>row.value!==null)))throw new Fault(422,'Each saved section needs a readable value');
   const saved=await this.saveCharts(user,id,{fileId,page,noteRows,periodUnit,datasets},{reviewSource:true});
   return {datasetSaved:true,datasets:saved.map(({name,version})=>({name,version})),
    guidance:'These snapshots are available to query now. Verify them with query_data, then update the dashboard. Invite the user to use Review source in Datasets.'};
  }
  await this.store.recordTransaction(id,user,async c=>{
   this.file(await this.state(user,id,'edit',c),fileId);
   await this.store.recordWrite('operation','','chart-draft:'+id+':'+fileId,spec,c);
  });
  return {...preview,reviewReady:true,datasetSaved:false,guidance:'This is a draft. Open it in Datasets and save it before building a chart that queries its name.'};
 }
 async chartDraftPreview(user,id,spec){
  const preview=await this.pdfTable(user,id,spec);
  if(spec.noteRows===undefined)return preview;
  const file=this.file(await this.state(user,id,'edit'),spec.fileId);
  const section=(await this.content(file)).find(item=>item.label==='Page '+spec.page);
  if(!Array.isArray(spec.noteRows)||spec.noteRows.length>120||spec.noteRows.some(row=>!whole(row,1,section?.rows.length??0)))
   throw new Fault(400,'A footnote source row is outside the selected page');
  return {...preview,footnotes:pdfFootnotes(section.rows,[...new Set(preview.rows.map(point=>point.sourceRow))],spec.noteRows)};
 }
 async chartDraft(user,id,fileId) {
  this.file(await this.state(user,id,'edit'),fileId);
  const spec=await this.store.recordRead('operation','','chart-draft:'+id+':'+fileId);
  return spec?{...spec,...await this.chartDraftPreview(user,id,spec)}:null;
 }
 async saveChart(user,id,input) {
  const [dataset]=await this.saveCharts(user,id,{...input,datasets:[input],partitioned:false});
  return dataset;
 }
 async saveCharts(user,id,input,{reviewSource=false}={}) {
  const {fileId,page,region,textRegion,datasets,noteRows=[],periodUnit=null,partitioned=false}=input;
  const validRegion=value=>value==null||(Array.isArray(value)&&value.length===4&&value.every(part=>whole(part,0,1600))&&
   value[2]>=8&&value[3]>=8&&value[0]+value[2]<=1600&&value[1]+value[3]<=1600);
  if(!whole(page,1,500)||!validRegion(region)||!validRegion(textRegion))
   throw new Fault(400,'Choose a valid chart page or region');
  if(periodUnit!==null&&!['year','quarter','month','week','day'].includes(periodUnit))
   throw new Fault(400,'Choose a valid period unit');
  if(!Array.isArray(datasets)||!whole(datasets.length,1,20)||typeof partitioned!=='boolean'||
     datasets.some(dataset=>!validChartName(dataset?.name)||!whole(dataset.expectedVersion??0,0,Number.MAX_SAFE_INTEGER))||
     new Set(datasets.map(dataset=>dataset.name)).size!==datasets.length)
   throw new Fault(400,'Choose a distinct name for each dataset');
  const file=this.file(await this.state(user,id,'edit'),fileId);
  if(file.format!=='pdf')throw new Fault(400,'Choose a PDF source');
  const section=(await this.content(file)).find(item=>item.label==='Page '+page);
  if(!Array.isArray(noteRows)||noteRows.length>120||noteRows.some(row=>!whole(row,1,section?.rows.length??0)))
   throw new Fault(400,'A footnote source row is outside the selected page');
  const owners=new Map();
  const parsed=datasets.map(({name,rows,expectedVersion=0})=>{
   const points=chartRows(rows,true).map((row,index)=>{
    if(row.sourceRow&&!section?.rows[row.sourceRow-1])throw new Fault(400,'A chart source row is outside the selected page');
    if(row.method==='vision'&&!region)throw new Fault(400,'Vision values require a selected chart region');
    if(row.sourceRow){
     if(owners.has(row.sourceRow)&&owners.get(row.sourceRow)!==name)throw new Fault(422,'A source row can only belong to one dataset in this split');
     owners.set(row.sourceRow,name);
    }
    return {...row,id:fileId+':chart:'+(index+1),
     source:{fileId,section:page,label:'Page '+page,row:row.sourceRow??0,page,...(!row.sourceRow&&region?{region}:{})}};
   });
   return {name,expectedVersion,points};
  });
  const capturedAt=new Date().toISOString();
  const sharedRows=section?noteRows.filter(row=>{
   const cells=pdfPositionedCells(text(section.rows[row-1]));
   const [label,...values]=cells.slice(cells[0]?.value==='l'?1:0);
   return label&&!pdfPeriod(label.value)&&values.length>0&&values.every(cell=>pdfNumber(cell.value)||pdfBlank(cell.value));
  }):[];
  const tableRows=[...new Set([...owners.keys(),...sharedRows])];
  const scopedNotes=new Set(section&&tableRows.length?pdfFootnotes(section.rows,tableRows,noteRows)
   .filter(note=>note.references.length).map(note=>note.marker):[]);
  const prepared=await Promise.all(parsed.map(async ({name,expectedVersion,points})=>{
   const sourceRows=[...new Set(points.flatMap(point=>point.sourceRow?[point.sourceRow]:[]))].sort((a,b)=>a-b);
   const footnotes=section&&sourceRows.length?pdfFootnotes(section.rows,sourceRows,noteRows)
    .filter(note=>!(partitioned||datasets.length>1)||note.references.length||!scopedNotes.has(note.marker)):[];
   const snapshot=await this.objects.put(Buffer.from(JSON.stringify({series:chartSeries(points),footnotes,noteRows,periodUnit,status:'ready',warnings:[]})),'application/json');
   return {name,expectedVersion,sourceRows,snapshot};
  }));
  return this.store.recordTransaction(id,user,async c=>{
   const state=await this.state(user,id,'edit',c);
   this.file(state,fileId);
   const names=new Set(prepared.map(dataset=>dataset.name));
   const retained=state.datasets.filter(dataset=>!names.has(dataset.name));
   if(retained.length+prepared.length>20)throw new Fault(413,'A Spark can hold up to 20 extracted datasets');
   const version=nextDatasetVersion(state);
   const saved=prepared.map(({name,expectedVersion,sourceRows,snapshot},index)=>{
    const prior=state.datasets.find(dataset=>dataset.name===name);
    if((prior?.version??0)!==expectedVersion||(prior&&(prior.kind!=='chart'||prior.fileId!==fileId)))
     throw new Fault(409,'Dataset changed or the name is already in use. Reload before saving.');
    return {name,fileId,mode:'snapshot',version:version+index,capturedAt,kind:'chart',region:region??null,...(reviewSource?{reviewSource:true}:{}),
     ...(textRegion&&sourceRows.length?{textRegion}:{}),
     ...(partitioned||prepared.length>1||prior?.partitioned?{partitioned:true,sourceRows}:{}),
     spec:{section:page,columns:[
      {key:'series',type:'text'},{key:'category',type:'text'},{key:'value',type:'number'},
      {key:'method',type:'text'},{key:'quality',type:'text'}]},snapshot};
   });
   await this.store.recordWrite('operation','',artefactFilesKey(id),{...state,datasetVersion:version+saved.length-1,datasets:[...retained,...saved]},c);
   return saved.map(({snapshot,...dataset})=>dataset);
  });
 }
 async verify(user,id,fileId,sha256) {
  const file = this.file(await this.state(user,id),fileId,true);
  if(file.original.sha256 !== sha256) throw new Fault(409,'Uploaded source no longer matches its receipt');
 }
 async configure(user,id,input) {
  if(!inputKeys(input,['artefact','name','fileId','spec','mode','expectedVersion','preview']) ||
     typeof input.name !== 'string' || !/^[a-z][a-z0-9_-]{0,59}$/.test(input.name) ||
     !['live','snapshot'].includes(input.mode) || !whole(input.expectedVersion,0,Number.MAX_SAFE_INTEGER) ||
     (input.preview !== undefined && typeof input.preview !== 'boolean')) throw new Fault(400,'Invalid dataset configuration');
  const initial = await this.state(user,id,'edit');
  const currentVersion = initial.datasets.find(dataset => dataset.name === input.name)?.version ?? 0;
  if(!input.preview && currentVersion !== input.expectedVersion) throw new Fault(409,'Dataset changed. Reload and try again.');
  const file = this.file(initial,input.fileId);
  const result = extractRows(await this.content(file),input.spec,file);
  const {rows,...quality} = result;
  if(input.preview) {
   await this.state(user,id,'edit');
   return {...quality,totalRows:rows.length,rows:boundedPreview(rows)};
  }
  if(result.status === 'needs_review') throw new Fault(409,'Correct the header mismatch before saving');
  const capturedAt = input.mode === 'snapshot' ? new Date().toISOString() : null;
  const data = capturedAt ? Buffer.from(JSON.stringify(result)) : null;
  if(data?.length > 8 * 1024 * 1024) throw new Fault(413,'Extracted snapshot exceeds 8 MB. Narrow the recipe.');
  const snapshot = data ? await this.objects.put(data,'application/json') : null;
  return this.store.recordTransaction(id,user,async c => {
   const state = await this.state(user,id,'edit',c);
   const prior = state.datasets.find(dataset => dataset.name === input.name);
   if((prior?.version??0) !== input.expectedVersion) throw new Fault(409,'Dataset changed. Reload and try again.');
   if(!prior && state.datasets.length >= 20) throw new Fault(413,'A Spark can hold up to 20 extracted datasets');
   const dataset = {name:input.name,fileId:file.id,spec:input.spec,mode:input.mode,version:nextDatasetVersion(state),capturedAt};
   const datasets = state.datasets.filter(item => item.name !== input.name);
   await this.store.recordWrite('operation','',artefactFilesKey(id),{...state,datasetVersion:dataset.version,datasets:[...datasets,{...dataset,snapshot}]},c);
   return {...dataset,...quality,totalRows:rows.length,rows:boundedPreview(rows)};
  });
 }
 async remove(user,id,input) {
  if(!inputKeys(input,['artefact','name','expectedVersion'])||typeof input.name!=='string'||
     !whole(input.expectedVersion,1,Number.MAX_SAFE_INTEGER))throw new Fault(400,'Choose a saved dataset version');
  return this.store.recordTransaction(id,user,async c=>{
   const state=await this.state(user,id,'edit',c);
   const dataset=state.datasets.find(item=>item.name===input.name);
   if(!dataset)throw new Fault(404,'Dataset no longer exists');
   if(dataset.version!==input.expectedVersion)throw new Fault(409,'Dataset changed. Reload before removing.');
   await this.store.recordWrite('operation','',artefactFilesKey(id),{
    ...state,datasetVersion:nextDatasetVersion(state),datasets:state.datasets.filter(item=>item.name!==input.name)
   },c);
   return {removed:dataset.name};
  });
 }
 async query(user,id,input,pinned) {
  if(!inputKeys(input,['dataset','name','offset','limit','shape']) || (input.shape!==undefined&&input.shape!=='series') || typeof input.name !== 'string' ||
     !whole(input.offset??0,0,10000) || !whole(input.limit??25,1,100)) throw new Fault(400,'Invalid uploaded dataset query');
  const state = await this.state(user,id);
  const dataset = (pinned??state.datasets).find(item => item.name === input.name);
  if(!dataset) throw new Fault(404,'Uploaded dataset unavailable in this Spark');
  const file = this.file(state,dataset.fileId,!!pinned);
  const result = dataset.snapshot ? JSON.parse((await this.objects.get(dataset.snapshot)).toString()) :
   extractRows(await this.content(file),dataset.spec,file);
  const current = await this.state(user,id);
  if(!pinned && current.datasets.find(item => item.name === input.name)?.version !== dataset.version)
   throw new Fault(409,'Dataset changed during this read. Reload and try again.');
  if(input.shape==='series'&&dataset.kind!=='chart')throw new Fault(400,'Series queries require a chart snapshot');
  const periodLabel=period=>result.periodUnit==='year'&&/^\d{2}$/.test(period)?'20'+period:period;
  const series=dataset.kind==='chart'?(result.series??chartSeries(result.rows)).map(group=>({...group,entries:group.entries.map(point=>({
   ...point,periodLabel:periodLabel(point.period)
  }))})):null;
  const entries=input.shape==='series'?series:result.rows
   ?(series?result.rows.map(point=>({...point,periodLabel:periodLabel(point.category)})):result.rows)
   :series.flatMap(({label,entries})=>entries.map(({period,...point})=>({...point,series:label,category:period})));
  const offset=input.offset??0, rows=boundedPreview(entries.slice(offset),input.limit??25,512*1024);
  return {rows,totalRows:entries.length,complete:offset===0&&rows.length===entries.length,nextOffset:offset+rows.length<entries.length?offset+rows.length:null,
   provenance:{type:'uploaded-file',file:describe(file),recipeVersion:dataset.version,dataMode:dataset.mode,
    capturedAt:dataset.capturedAt,status:result.status,warnings:result.warnings,
    ...(dataset.kind==='chart'?{footnotes:result.footnotes??[],noteRows:result.noteRows??[],periodUnit:result.periodUnit??null}:{} )}};
 }
}

const pdfTextKey=value=>value.trim().replace(/\s+/g,' ');
const pdfCells=value=>value.trim().split(/\s{2,}/);

const pdfPeriod=value=>/^\d{2,4}$/.test(value);
const pdfNumber=value=>/^[-+]?\d+(?:\.\d+)?$/.test(value.replaceAll(',','').replace(/^\((.*)\)$/,'-$1'));
const pdfBlank=value=>/^[-–—]$/.test(value);
const pdfPositionedCells=line=>[...line.matchAll(/\S+(?:[ \t]\S+)*/g)].map(match=>({value:match[0],end:match.index+match[0].length}));
function pdfPeriodCells(line){
 const cells=pdfPositionedCells(line);
 return /^(?:year|period)$/i.test(cells[0]?.value)?cells.slice(1):cells;
}
function alignPdfRow(line,periods){
 const cells=pdfPositionedCells(line);
 const labelIndex=cells[0]?.value==='l'?1:0;
 const label=pdfSeriesLabel(cells[labelIndex]?.value??'');
 const data=cells.slice(labelIndex+1);
 if(!label||pdfPeriod(label)||!data.length||data.length>periods.length||
    !data.every(cell=>pdfNumber(cell.value)||pdfBlank(cell.value)))return null;
 const sparse=data.length!==periods.length;
 const values=Array(periods.length).fill(null),indices=new Map();
 for(const [index,cell] of data.entries()){
  let column=index;
  if(sparse){
   column=periods.reduce((closest,period,i)=>Math.abs(period.end-cell.end)<Math.abs(periods[closest].end-cell.end)?i:closest,0);
   const distance=Math.min(periods[column].end-(periods[column-1]?.end??-Infinity),
    (periods[column+1]?.end??Infinity)-periods[column].end);
   if(Math.abs(periods[column].end-cell.end)>=distance/2||values[column]!==null)return null;
  }
  values[column]=cell.value;
  indices.set(index+labelIndex+1,column);
 }
 return {label,values,indices};
}
const noteMarker=/^(?:\(([a-z])\)|\[([a-z])\])$/i;
const noteDefinition=/^\s*(?:\(([a-z])\)|\[([a-z])\])\s+(\S.*)$/i;
const noteReference=/(?:\(([a-z])\)|\[([a-z])\])$/i;
const noteId=match=>(match?.[1]??match?.[2])?.toLowerCase();
const pdfSeriesLabel=value=>value.replace(/^l\s+/,'').replace(noteReference,'').trim();
const currencyNames={'€':'EUR','£':'GBP','US$':'USD','CA$':'CAD','A$':'AUD','¥':null,
 EUR:'EUR',GBP:'GBP',USD:'USD',CAD:'CAD',AUD:'AUD',JPY:'JPY',CHF:'CHF','$':null};
const currencyPattern='(?:US\\$|CA\\$|A\\$|EUR|GBP|USD|CAD|AUD|JPY|CHF|[€£¥$])';
const scalePattern='(?:thousands?|millions?|billions?|mn|bn|m|k)';
const suffixUnit=new RegExp(`(?:\\s+|^)(?:\\(((?:${currencyPattern})(?:\\s*${scalePattern})?(?:\\s*per share)?)\\)|((?:${currencyPattern})(?:\\s*${scalePattern})?(?:\\s*per share)?))$`,'i');
const suffixScale=/\s+(?:\((thousands?|millions?|billions?)\)|(thousands?|millions?|billions?))$/i;
const scales={thousand:1000,k:1000,million:1000000,m:1000000,mn:1000000,billion:1000000000,bn:1000000000};
function unitSuffix(label){
 const currency=suffixUnit.exec(label),scale=suffixScale.exec(label);
 return currency?{match:currency,unit:(currency[1]??currency[2]).trim()}:
  scale?{match:scale,unit:(scale[1]??scale[2]).trim()}:null;
}
const pdfDisplayLabel=label=>{
 const found=unitSuffix(label);
 return found&&found.match.index>0?label.slice(0,found.match.index).trim():label;
};
function pdfMeasurement(label,heading){
 const own=unitSuffix(label),parent=unitSuffix(heading);
 const sourceUnit=own?.unit??parent?.unit;
 if(!sourceUnit)return /(?:%\s+of\b|\(\s*%\s*\)$)/i.test(heading)?{unit:'percent',currency:null,scale:1,sourceUnit:'%'}:null;
 const code=new RegExp(currencyPattern,'i').exec(own?.unit??'')?.[0]??
  new RegExp(currencyPattern,'i').exec(parent?.unit??'')?.[0];
 const scaleWord=sourceUnit.toLowerCase().match(new RegExp(`${scalePattern}(?=\\s|$)`))?.[0]?.replace(/s$/,'');
 const currency=code?currencyNames[code.toUpperCase()]??null:null;
 return {unit:/\bper share\b/i.test(sourceUnit)?'currency-per-share':code?'currency':'number',
  currency,scale:scales[scaleWord]??1,sourceUnit};
}

const pdfHeading=value=>{
 const [label,...rest]=pdfCells(value);
 return label&&label.length<=180&&!noteMarker.test(label)&&!noteDefinition.test(label)&&
  rest.every(cell=>noteMarker.test(cell))&&!pdfPeriod(label);
};

function pdfFootnotes(pageRows,seriesRows,noteRows){
 const selected=new Set(noteRows),series=new Set(seriesRows),last=Math.max(...seriesRows);
 const lines=pageRows.map(text), notes=new Map();
 const get=marker=>{
  if(!notes.has(marker))notes.set(marker,{marker,references:[],text:null,sourceRows:[],complete:false});
  return notes.get(marker);
 };
 for(const row of new Set([...noteRows,...seriesRows])){
  if(row>last)continue;
  const line=lines[row-1],cells=pdfCells(line).slice(pdfCells(line)[0]==='l'?1:0);
  const isSeries=series.has(row);
  if(!isSeries&&!pdfHeading(line))continue;
  const inline=noteId(noteReference.exec(cells[0]));
  const separate=!isSeries&&cells.length>1?noteId(noteMarker.exec(cells.at(-1))):null;
  const previous=!isSeries&&selected.has(row-1)?noteId(noteMarker.exec(lines[row-2]?.trim()??'')):null;
  const marker=inline??separate??previous;
  if(!marker)continue;
  let appliesTo=[row];
  if(!isSeries){
   const nextHeading=lines.findIndex((value,index)=>index>=row&&index<last&&pdfHeading(value));
   appliesTo=seriesRows.filter(item=>item>row&&(nextHeading<0||item<nextHeading+1));
  }
  if(appliesTo.length)get(marker).references.push({row,label:pdfSeriesLabel(cells[0]),seriesRows:appliesTo});
 }
 for(let row=last+1;row<=lines.length;row++){
  const first=noteDefinition.exec(lines[row-1]);
  if(!first||!selected.has(row)||pdfCells(lines[row-1]).length!==1)continue;
  const marker=noteId(first),note=get(marker);
  if(note.sourceRows.length)continue;
  const parts=[first[3]],sourceRows=[row];
  let complete=true;
  const indent=lines[row-1].match(/^\s*/)[0].length;
  for(let next=row+1;next<=lines.length&&next<=row+20;next++){
   const value=lines[next-1];
   if(!value.trim()||noteDefinition.test(value)||pdfCells(value).length!==1||
      value.match(/^\s*/)[0].length<=indent)break;
   if(!selected.has(next)){complete=false;break}
   parts.push(value.trim());sourceRows.push(next);
  }
  Object.assign(note,{text:parts.join(' ').slice(0,6000),sourceRows,complete});
 }
 return [...notes.values()].sort((a,b)=>a.marker.localeCompare(b.marker));
}


function pdfHeader(pageRows,row,width,minimum){
 for(let header=row-1;header>=minimum;header--){
  const values=pdfCells(text(pageRows[header-1]));
  const periods=/^(?:year|period)$/i.test(values[0])?values.slice(1):values;
  if(periods.length===width&&periods.every(pdfPeriod)&&
     periods.every((value,index)=>index===0||Number(value)>Number(periods[index-1])))return {header,periods};
 }
 return null;
}

export function selectedPdfTable(pageRows,picks){
 const selected=[...new Map(picks.map(pick=>[pick.row,[...new Set(pick.columns)].sort((a,b)=>a-b)])).entries()]
  .sort((a,b)=>a[0]-b[0]).map(([row,picked])=>({row,picked,line:text(pageRows[row-1])}));
 const tables=new Map();
 for(const item of selected){
  const minimum=Math.max(1,item.row-120,Math.min(selected[0].row,item.row-35));
  for(let header=item.row-1;header>=minimum;header--){
   const periods=pdfPeriodCells(text(pageRows[header-1]));
   if(!whole(periods.length,2,30)||!periods.every((period,i)=>pdfPeriod(period.value)&&
    (!i||Number(period.value)>Number(periods[i-1].value))))continue;
   const aligned=alignPdfRow(item.line,periods);
   if(!aligned)continue;
   const columns=item.picked.flatMap(column=>aligned.indices.has(column)?[aligned.indices.get(column)]:[]);
   if(columns.length){
    const table=tables.get(header)??{header,periods,candidates:[]};
    table.candidates.push({...item,...aligned,columns});
    tables.set(header,table);
   }
   break;
  }
 }
 const table=tables.size===1?[...tables.values()][0]:null;
 if(!table)return {suggestion:null,rows:selected.map(item=>({
  row:item.row,columns:item.picked.map(column=>pdfCells(item.line)[column]??'')
 }))};
 const {header,periods,candidates}=table;
 const first=candidates[0],last=candidates.at(-1);
 const headerPick=selected.find(item=>item.row===header);
 const headerOffset=pdfPositionedCells(text(pageRows[header-1])).length-periods.length;
 const columns=[...new Set([
  ...candidates.flatMap(item=>item.columns),
  ...(headerPick?.picked??[]).map(column=>column-headerOffset).filter(column=>column>=0&&column<periods.length)
 ])].sort((a,b)=>a-b);
 const complete=candidates.every(item=>columns.every(column=>item.values[column]===null||item.columns.includes(column)));
 const suggestion=complete&&candidates.length<=15&&candidates.length*columns.length<=150?{
  header,start:first.row,end:last.row,columns,
  ...(last.row-first.row+1===candidates.length?{}:{seriesRows:candidates.map(item=>item.row)})
 }:null;
 const numericRows=new Map(candidates.map(item=>[item.row,item]));
 const noteRows=selected.map(item=>item.row);
 const footnotes=pdfFootnotes(pageRows,candidates.map(item=>item.row),noteRows);
 return {rows:[],suggestion,noteRows,footnotes,table:{periods:columns.map(column=>periods[column].value),rows:
  selected.filter(item=>item.row<=last.row&&item.row!==header&&(numericRows.has(item.row)||pdfHeading(item.line)))
   .map(item=>{
    const parsed=numericRows.get(item.row);
    return {row:item.row,label:parsed?.label??pdfSeriesLabel(pdfCells(item.line)[0]),
     markers:footnotes.filter(note=>note.references.some(reference=>reference.row===item.row)).map(note=>note.marker),
     values:parsed?columns.map(column=>parsed.columns.includes(column)?parsed.values[column]:null):null};
   })
 }};
}

export function matchPdfTextRegion(pageRows,lines){
 const normal=pdfTextKey,cells=pdfCells;
 const page=pageRows.map(row=>normal(text(row)));
 const rows=lines.map(line=>{
  const cropped=normal(line);
  const exact=page.reduce((matches,value,index)=>value===cropped?[...matches,index+1]:matches,[]);
  if(exact.length===1)return {row:exact[0],text:line,complete:true};
  const partial=exact.length===0&&cropped.includes(' ')?page.reduce((matches,value,index)=>
   (' '+value+' ').includes(' '+cropped+' ')?[...matches,index+1]:matches,[]):[];
  return {row:partial.length===1?partial[0]:null,text:line,complete:false};
 });
 const candidates=rows.filter(item=>{
  const [label,...values]=cells(item.text);
  return item.complete&&label&&!/^\d{2,4}$/.test(label)&&values.length>=2&&values.every(pdfNumber);
 });
 const width=candidates.length?cells(candidates[0].text).length-1:0;
 let suggestion=null;
 if(rows.every(item=>item.complete)&&candidates.length>0&&candidates.length<=15&&width*candidates.length<=150&&
    candidates.every((item,index)=>item.row===candidates[0].row+index&&cells(item.text).length===width+1)){
  const start=candidates[0].row,end=candidates.at(-1).row;
  const firstSelected=rows.find(item=>item.row!==null)?.row??start;
  const minimum=Math.max(1,Math.min(firstSelected,start-35));
  const header=pdfHeader(pageRows,start,width,minimum);
  if(header)suggestion={header:header.header,start,end};
 }
 return {rows,suggestion};
}

function nextDatasetVersion(state){
 return Math.max(state.datasetVersion??0,...state.datasets.map(dataset=>dataset.version))+1;
}

function boundedPreview(rows, limit=10, maxBytes=64000) {
 const page = [];
 let bytes = 0;
 for(const row of rows.slice(0,limit)) {
  const size = Buffer.byteLength(JSON.stringify(row));
  if(page.length && bytes+size > maxBytes) break;
  if(size > 512*1024) throw new Fault(413,'An extracted row is too large. Narrow the recipe columns.');
  bytes += size;
  page.push(row);
 }
 return page;
}

function validChartMeasurement(value){
 return inputKeys(value,['unit','currency','scale','sourceUnit'])&&
  ['currency','currency-per-share','number','percent','index-points'].includes(value.unit)&&
  (value.currency===null||Object.values(currencyNames).includes(value.currency))&&
  [1,1000,1000000,1000000000].includes(value.scale)&&typeof value.sourceUnit==='string'&&value.sourceUnit.length<=60;
}

export function chartRows(rows,reviewed=false) {
 if(!Array.isArray(rows)||!whole(rows.length,1,150))throw new Fault(422,'Expected one to 150 chart points');
 const keys=new Set();
 return rows.map(row=>{
  if(!inputKeys(row,reviewed?['series','category','value','method','quality','sourceRow','sourceLabel','sourceHeading','sourcePeriod','measurement','sourceMeasurement','sourceValue']:['series','category','value'])||
    ![row.series,row.category].every(v=>typeof v==='string'&&v.trim()&&v.length<=120)||
    (row.value!==null&&(typeof row.value!=='number'||!Number.isFinite(row.value))))
   throw new Fault(422,'Invalid chart point');
  const series=row.series.trim(),category=row.category.trim(),key=JSON.stringify([series,category]);
  if(keys.has(key))throw new Fault(422,'Duplicate chart point for '+series+' / '+category);
  keys.add(key);
  const method=reviewed?row.method:'vision',quality=row.value===null?'unresolved':reviewed?row.quality:'estimated';
  if(!['vision','manual','text'].includes(method)||!['estimated','exact','unresolved'].includes(quality)||
     (method==='vision'&&quality==='exact')||(row.value!==null&&quality==='unresolved'))
   throw new Fault(422,'Invalid chart source or accuracy');
  if(row.sourceRow!==undefined&&!whole(row.sourceRow,1,10000))throw new Fault(422,'Invalid chart source row');
  if([row.sourceLabel,row.sourceHeading,row.sourcePeriod].some(value=>value!==undefined&&(typeof value!=='string'||value.length>180)))
   throw new Fault(422,'Invalid original series label');
  if([row.measurement,row.sourceMeasurement].some(value=>value!==undefined&&!validChartMeasurement(value))||
    (row.sourceValue!==undefined&&!Number.isFinite(row.sourceValue)))
   throw new Fault(422,'Invalid source measurement');
  return {series,category,value:row.value,method,quality,...(row.sourceRow?{sourceRow:row.sourceRow}:{}),
   ...(row.sourceLabel!==undefined?{sourceLabel:row.sourceLabel,sourceHeading:row.sourceHeading??'',sourcePeriod:row.sourcePeriod??category}:{}),
   ...(row.measurement?{measurement:row.measurement}:{}),
   ...(row.sourceMeasurement?{sourceMeasurement:row.sourceMeasurement}:{}),
   ...(row.sourceValue!==undefined?{sourceValue:row.sourceValue}:{})};
 });
}

function chartSeries(rows) {
 const series=new Map();
 for(const {series:label,category:period,...point} of rows){
  if(!series.has(label))series.set(label,{id:'series:'+label,label,entries:[]});
  series.get(label).entries.push({period,...point});
 }
 return [...series.values()];
}
