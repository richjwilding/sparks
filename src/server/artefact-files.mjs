import {provisionalSources} from './data-acquisition.mjs';
import {uploadedQueryError} from './uploaded-query.mjs';
import {AsyncLocalStorage} from 'node:async_hooks';
import {comparisonReading,formatComparisonValue} from './report-comparison.mjs';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir, readFile, writeFile, link, unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Fault} from './data.mjs';
import {containerEngine} from './deployment.mjs';
import {runProcess} from './compiler.mjs';

export const UPLOAD_MAX = 32 * 1024 * 1024;
const formats = new Set(['html','htm','json','pdf', 'md', 'csv', 'xls', 'xlsx', 'pptx', 'docx']);
const parser = fileURLToPath(new URL('../../scripts/read-upload.py', import.meta.url));
const hash = value => createHash('sha256').update(value).digest('hex');
export const artefactFilesKey = id => 'artefact-files:' + id;
const combinedField=value=>typeof value==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(value)&&
 !['id','source','constructor','prototype','toString','valueOf','hasOwnProperty','isPrototypeOf','propertyIsEnumerable','toLocaleString'].includes(value);
const combinedValue=value=>typeof value==='string'&&!!value.trim()||typeof value==='number'&&Number.isFinite(value)||typeof value==='boolean';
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
 const continuous=format==='html-document'&&options.at(-1)==='-2';
 const maxOutput=(continuous?32:4)*1024**2;
 if(!isolated) return runReader(process.env.UPLOAD_PYTHON ?? '/usr/bin/python3',['-I',parser,format,...options],data,readerEnv,maxOutput);
 const {engine} = containerEngine();
 const image = process.env.DOCUMENT_WORKER_IMAGE ?? 'localhost/sparks-native-worker:1';
 const inspected = await runProcess(engine,['image','inspect',image],undefined,{timeout:8000}).catch(()=>null);
 if(inspected?.code !== 0) throw new Fault(503,'Build and configure the approved native worker image with the file readers.');
 const [worker] = JSON.parse(inspected.stdout);
 const imageId = worker?.Id;
 const readerVersion=worker.Config?.Labels?.['org.sparks.file-reader'];
 if(!/^sha256:[a-f0-9]{64}$/.test(imageId)||!['1','2','3','4','5','6','7','8'].includes(readerVersion)||(Number(readerVersion)<8&&['pdf-info','pdf-range'].includes(format))||(continuous&&Number(readerVersion)<7)||(format==='html-document'&&Number(readerVersion)<6)||
    (Number(readerVersion)<5&&(data.length>16*1024**2||['json','html','htm'].includes(format)))||(format==='pdf-image'&&readerVersion==='1')||
    (format==='pdf-text-region'&&Number(readerVersion)<3)||(format==='pdf-layout'&&Number(readerVersion)<4))
  throw new Fault(503,'Update the pinned native worker image to enable this file reader.');
 const name = 'sparks-file-reader-'+randomUUID();
 const args = ['run','--rm','--pull=never','--name',name,'-i','--network','none','--read-only',
  '--cap-drop=ALL','--security-opt=no-new-privileges','--memory=512m','--cpus=1','--pids-limit=32',
  '--user','1000:1000','--tmpfs','/tmp:rw,nosuid,nodev,noexec,size=48m',
  '-e','OPENPYXL_LXML=False','-e','OPENPYXL_DEFUSEDXML=True',
  '--entrypoint','/usr/bin/python3',imageId,'-I','/opt/sparks/read-upload.py',format,...options];
 try {return await runReader(engine,args,data,undefined,maxOutput)}
 finally {await runProcess(engine,['rm','-f',name],undefined,{timeout:5000}).catch(()=>{})}
}

function runReader(command,args,data,env,maxOutput) {
 return new Promise((resolve, reject) => {
  const child = spawn(command,args,{stdio:['pipe','pipe','ignore'],cwd:'/tmp',env});
  let bytes = 0;
  const chunks = [];
  const timeout = setTimeout(() => child.kill('SIGKILL'), 12000);
  child.stdin.on('error', () => {});
  child.once('error', () => reject(new Fault(503, 'File reader is unavailable')));
  child.stdout.on('data', chunk => {
   bytes += chunk.length;
   if(bytes > maxOutput) child.kill('SIGKILL');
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

async function indexPdf(bytes,isolated,objects){
 const {pages}=await parse(bytes,'pdf-info',isolated);
 if(!Number.isSafeInteger(pages)||pages<1)throw new Fault(422,'Could not determine the PDF page count');
 const index={pages,segments:[],missing:[]},sections=[],end=Math.min(pages,500);
 async function indexRange(from,to,canSplit){
  let content;
  try{content=await parse(bytes,'pdf-range',isolated,[String(from),String(to)])}
  catch(error){
   if(error.status!==422)throw error;
   if(canSplit&&from<to){
    const mid=Math.floor((from+to)/2);
    await indexRange(from,mid,false);
    await indexRange(mid+1,to,false);
   }else index.missing.push({from,to});
   return;
  }
  const parsed=await objects.put(Buffer.from(JSON.stringify(content)),'application/json');
  index.segments.push({from,to,parsed});
  sections.push(...content.map(({label,rows})=>({label,rows:rows.length})));
 }
 for(let from=1;from<=end;from+=25)await indexRange(from,Math.min(from+24,end),true);
 if(end<pages)index.missing.push({from:end+1,to:pages});
 return {index,sections};
}

const text = row => row.map(value => String(value ?? '')).join(' | ');
const describe = ({id,name,format,uploadedAt,original,sections,source,malwareScan,pdfIndex}) =>
 ({id,name,format,uploadedAt,sha256:original.sha256,sections,...(pdfIndex?{pdfCoverage:{pages:pdfIndex.pages,missing:pdfIndex.missing}}:{}),...(source?{source}:{}),...(malwareScan?{malwareScan}:{})});
const types = new Set(['text','number','boolean','date']);
function specFor(input, sections) {
 if(!inputKeys(input,['section','startRow','endRow','headerRow','columns','corrections','delimiter','splitColumns','excludeLabels','labelColumn']) ||
    !whole(input.section,1,sections.length) || !whole(input.startRow,1,10000) ||
    !whole(input.endRow,input.startRow,10000) ||
    !Array.isArray(input.columns) || !whole(input.columns.length,1,256) ||
    (input.splitColumns!==undefined&&(typeof input.splitColumns!=='boolean'||(input.splitColumns&&input.delimiter!==undefined))) ||
    (input.delimiter !== undefined && (typeof input.delimiter !== 'string' || !input.delimiter || input.delimiter.length > 10))) {
  throw new Fault(400,'Provide a section, inclusive row bounds and up to 256 typed columns');
 }
 const rows = sections[input.section-1].rows;
 if(input.endRow > rows.length || (input.headerRow !== undefined && !whole(input.headerRow,1,input.startRow-1)))
  throw new Fault(400,'Row bounds must match the selected section. Section '+input.section+' has '+rows.length+' extracted rows. Use inclusive 1-based bounds within this section and a header before startRow. Reuse the suggested spec or preview the section before adjusting it.');
 if(input.excludeLabels !== undefined && (!Array.isArray(input.excludeLabels) ||
    input.excludeLabels.length > 30 || !input.excludeLabels.every(label => typeof label === 'string' && label.length <= 120) ||
    !whole(input.labelColumn ?? 1,1,256))) throw new Fault(400,'Invalid excluded labels');
 const names = new Set();
 for(const column of input.columns) {
  if(!inputKeys(column,['key','column','type','header','title','measurement','fromText']) || typeof column.key !== 'string' ||
     !/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(column.key) || ['id','source','constructor','prototype'].includes(column.key) ||
     names.has(column.key) || !types.has(column.type) || !whole(column.column,1,256) ||
     (column.title!==undefined&&(typeof column.title!=='string'||column.title.length>120))||
     (column.measurement!==undefined&&(column.type!=='number'||!validChartMeasurement(column.measurement)||
      (column.measurement.currency!==null&&!column.measurement.unit.startsWith('currency'))))||
     (column.header !== undefined && (input.headerRow === undefined || typeof column.header !== 'string' || column.header.length > 200)))
   throw new Fault(400,'Each column needs a unique field name, one-based column and supported type');
  if(column.fromText!==undefined){
   const range=column.fromText;
   if(!inputKeys(range,['after','before','row'])||!['after','before'].every(k=>typeof range[k]==='string'&&range[k].length<=512)||
      !(range.after||range.before)||(range.row!==undefined&&!whole(range.row,1,rows.length)))
    throw new Fault(400,'Text extraction needs literal after and before boundaries and an optional source row.');
  }
  names.add(column.key);
 }
 if(input.corrections!==undefined){
  if(!Array.isArray(input.corrections)||input.corrections.length>1000)throw new Fault(400,'Review up to 1,000 corrected cells per dataset');
  const seen=new Set();
  for(const change of input.corrections){
   const column=input.columns.find(c=>c.key===change?.key);
   if(!inputKeys(change,['row','key','value'])||!column||!whole(change.row,input.startRow,input.endRow)||
     typeof change.value!=='string'||change.value.length>4000||cast(change.value,column.type)===undefined||
     seen.has(change.row+':'+change.key))throw new Fault(400,'Invalid corrected value or source coordinate');
   seen.add(change.row+':'+change.key);
  }
 }
}

// Empty boundaries denote the start or end of the cell. Repeated opening
// boundaries are ambiguous; require a longer literal context in that case.
function locatedText(value,{after,before}){
 if(value==null)return undefined;
 const cell=String(value),index=cell.indexOf(after);
 if(index<0||after&&cell.indexOf(after,index+1)>=0)return undefined;
 const start=index+after.length,end=before?cell.indexOf(before,start):cell.length;
 return end>start?cell.slice(start,end).trim()||undefined:undefined;
}

function cast(value, type, dashIsMissing=true) {
 if(value === undefined || value === null || String(value).trim() === '') return null;
 const clean = String(value).trim();
 if(type === 'text') return clean;
 if(type === 'date' && /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2})?$/.test(clean)) {
  const date = new Date(clean.slice(0,10));
  if(Number.isFinite(+date) && date.toISOString().slice(0,10) === clean.slice(0,10)) return clean;
 }
 if(type === 'boolean' && /^(true|false)$/i.test(clean)) return clean.toLowerCase() === 'true';
 if(type === 'number'){
  if(dashIsMissing&&/^[-–—]$/.test(clean))return null;
  const signed=clean.replace(/^\(([^()]+)\)$/,'-$1');
  const number=/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(signed)?signed.replaceAll(',',''):signed;
  if(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(number)&&Number.isFinite(Number(number)))return Number(number);
 }
 return undefined;
}

// A filing may spread one heading across currency, value and spacer cells.
export function datedHtmlRecipe(rows,section){
 const period=/^(?:(?:year|period|quarter|month) (?:ended|ending) )?(?:(?:\d{1,2}[- ./])?[a-z]{3,9}[- ,./]+)?(?:19|20)\d{2}$/i;
 for(const [index,header] of rows.slice(0,8).entries()){
  const groups=new Map();
  for(const [col,value] of header.entries()){
   const label=String(value??'').trim();
   if(!period.test(label))continue;
   if(!groups.has(label))groups.set(label,[]);
   groups.get(label).push(col);
  }
  if(groups.size<2||groups.size>20)continue;
  const first=Math.min(...[...groups.values()].flat());
  if(!first)continue;
  const body=rows.slice(index+1);
  const columns=[];
  for(const [label,positions] of groups){
   const counts=positions.map(col=>body.reduce((n,row)=>n+Number(typeof cast(row[col],'number')==='number'),0));
   const count=Math.max(...counts);
   if(count<2)continue;
   const col=positions[counts.indexOf(count)];
   columns.push({key:'period_'+label.toLowerCase().replace(/[^a-z0-9]+/g,'_'),column:col+1,type:'number',header:label,title:label});
  }
  if(columns.length<2)continue;
  const start=body.findIndex(row=>String(row[0]??'').trim()&&columns.filter(c=>typeof cast(row[c.column-1],'number')==='number').length>=2);
  if(start<0)continue;
  return {section,headerRow:index+1,startRow:index+2+start,endRow:rows.length,
   columns:[{key:'metric',title:'Row label',column:1,type:'text'},...columns]};
 }
 return null;
}

export function suggestTabularRecipe(rows,section){
 const present=row=>row.some(value=>value!=null&&String(value).trim());
 const first=rows.findIndex(present);
 if(first<0)throw new Fault(422,'This section has no data rows');
 const sample=rows.slice(first,first+31).filter(present);
 const width=Math.max(...sample.map(row=>row.length));
 if(width>256)throw new Fault(413,'A worksheet supports up to 256 columns');
 const [head,...body]=sample;
 const headerLabel=value=>typeof value==='string'&&/^[A-Za-z][\w .%()/-]{0,79}$/.test(value.trim())&&!/^(true|false)$/i.test(value.trim());
 const identity=/^(?:category|period|year|fiscal_year|series|company|code|account|reference)(?:_id|_code)?$/i;
 const fieldKey=(value,index)=>String(value??'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'')||'column_'+(index+1);
 const typed=['boolean','date','number'];
 const hasHeader=body.length>0&&head.length>=2&&head.every(headerLabel)&&
  (head.some(value=>/^(?:id|name|value|category|period|year|series|company|amount|date|revenue|margin)$/i.test(value.trim()))||
   body.some(row=>row.some((value,index)=>index<head.length&&typed.some(type=>cast(value,type)!=null))));
 const used=new Set();
 const columns=Array.from({length:width},(_,index)=>{
  const label=hasHeader?head[index]?.trim():undefined;
  let base=hasHeader?fieldKey(label,index):'column_'+(index+1);
  if(!/^[a-z]/.test(base)||['id','source','constructor','prototype'].includes(base))base='field_'+base;
  base=base.slice(0,58);
  let key=base,suffix=2;
  while(used.has(key))key=base+'_'+suffix++;
  used.add(key);
  const values=(hasHeader?body:sample).map(row=>row[index]).filter(value=>value!=null&&String(value).trim());
  const leadingZero=values.some(value=>/^0\d+$/.test(String(value).trim()));
  const type=values.length&&!identity.test(key)&&!leadingZero?typed.find(type=>values.every(value=>cast(value,type)!==undefined))??'text':'text';
  return {key,column:index+1,type,...(label?{header:label}:{})};
 });
 return {section,startRow:first+(hasHeader?2:1),endRow:rows.length,...(hasHeader?{headerRow:first+1}:{}),columns};
}

export function extractRows(sections, spec, file, {warningOffset=0,warningLimit=25,dashIsMissing=true}={}) {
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
 const corrections=new Map((spec.corrections??[]).map(c=>[c.row+':'+c.key,c.value]));
 const headerMismatch = warnings.length > 0;
 const rows = [];
 if(!headerMismatch) for(let i=spec.startRow-1;i<spec.endRow;i++) {
  const cells = grid(section.rows[i]);
  if(!cells.some(cell => String(cell ?? '').trim())) continue;
  const label = String(cells[(spec.labelColumn ?? 1)-1] ?? '').trim().toLowerCase();
  if(spec.excludeLabels?.some(value => value.trim().toLowerCase() === label)) continue;
  const row = {id:file.id+':'+spec.section+':'+(i+1),source:{fileId:file.id,section:spec.section,label:section.label,row:i+1}};
  for(const column of spec.columns) {
   const range=column.fromText;
   const source=range?.row?grid(section.rows[range.row-1]):cells;
   const raw=source[column.column-1];
   const located=range?locatedText(raw,range):raw;
   const correction=corrections.get((i+1)+':'+column.key);
   if(correction!==undefined)(row.source.corrections??={})[column.key]={original:located??null,reviewed:correction};
   const parsed=correction!==undefined?cast(correction,column.type,dashIsMissing):range&&located===undefined?undefined:cast(located,column.type,dashIsMissing);
   const scaled=typeof parsed==='number'?parsed*(column.measurement?.scale??1):parsed;
   const value=typeof scaled==='number'&&!Number.isFinite(scaled)?undefined:scaled;
   if(value === undefined) {
    invalidCells++;
    if(invalidCells>warningOffset&&warnings.length<warningLimit)warnings.push({row:i+1,column:column.column,field:column.key,resultOffset:rows.length,issue:'Expected '+column.type});
   }
   row[column.key] = value ?? null;
  }
  rows.push(row);
 }
 const numericColumns=spec.columns.filter(column=>column.type==='number');
 const missingNumericValues=file.format==='pdf'&&!headerMismatch&&numericColumns.length>0&&
  !rows.some(row=>numericColumns.some(column=>typeof row[column.key]==='number'));
 if(missingNumericValues)warnings.unshift({issue:'No numeric values were extracted. Check the selected rows and column boundaries. For PDF layout text, try splitting columns or use the PDF table reader.'});
 return {rows,warnings,invalidCells,warningFormat:2,status:headerMismatch||missingNumericValues?'needs_review':invalidCells?'degraded':'ready'};
}

export class ArtefactFiles {
 constructor(store, objects, {isolated=false,scanner=null}={}) {
  this.store = store;
  this.objects = objects;
  this.isolated = isolated;
  this.scanner = scanner;
  this.parsing = 0;
  this.replays=new Map();
  this.readScope=new AsyncLocalStorage();
 }
 async state(user, id, action='view', c, {metadataOnly=false}={}) {
  if(typeof id !== 'string' || id === 'none') throw new Fault(400,'Choose a Spark');
  if(this.readScope.getStore()&&action==='edit')action='view';
  await this.store.authorize(user,id,action,c);
  const state=await this.store.recordRead('operation','',artefactFilesKey(id),c)??{files:[],datasets:[]};
  const artefact=await this.store.artefact(id,c);
  const policy=artefact?.releaseId?artefact.uploadedDataPolicy:state.dataPolicy;
  if(action==='view'&&policy?.sharing==='personal'&&artefact?.owner&&artefact.owner!==user)
   return {...state,files:[],datasets:[],removedFiles:[]};
  if(!c&&!metadataOnly){const files=[...state.files,...(policy?.files??[]),...(artefact?.uploadedFiles??[])],sources=new Map(files.filter(file=>file.source?.kind==='mcp').map(file=>[JSON.stringify([file.source.connector,file.source.uri]),file.source]));
   for(const source of sources.values()){if(!this.sourceAccess)throw new Fault(503,'Imported source access verification is unavailable');await this.sourceAccess(user,id,source)}
   if(this.scanner){const originals=new Map(files.map(file=>[file.original.sha256,file]));for(const file of originals.values())await this.scanOriginal(file)}}
  if(artefact?.releaseId&&action==='view')return {...state,files:artefact.uploadedFiles??state.files,
   datasets:artefact.uploadedDatasets??state.datasets,dataPolicy:artefact.uploadedDataPolicy};
  return state;
 }
 async version(user,id){return (await this.state(user,id,'view',undefined,{metadataOnly:true})).datasetVersion??0}
 async list(user,id,{includeDrafts=false}={}) {
  const state = await this.state(user,id);
  const datasets=[];
  for(const dataset of state.datasets){
   if(dataset.kind==='analysis'){
    let editor=false;try{await this.store.authorize(user,id,'source');editor=true}catch(error){if(error.status!==403)throw error}
    if(!editor)try{await this.analyses.verify(user,id,dataset.manifest,state)}catch(error){if([401,403,404].includes(error.status))continue;throw error}
    const {snapshot,inputSnapshot,manifest,recipe,acceptance,...summary}=dataset;datasets.push({...summary,analysisVersion:recipe.version,acceptanceStatus:acceptance?.status??'unchecked',checksCount:acceptance?.results?.length??0,provisionalEvidence:provisionalSources(dataset,state.datasets)});
   }else{
    if(dataset.analysisDependencies)try{for(const manifest of dataset.analysisDependencies)await this.analyses.verify(user,id,manifest,state)}catch(error){if([401,403,404].includes(error.status))continue;throw error}
    const {snapshot,analysisDependencies,...summary}=dataset;datasets.push({...summary,provisionalEvidence:provisionalSources(dataset,state.datasets)})
   }
  }
  const describedFiles=[];
  for(const file of state.files)describedFiles.push({...describe(file),malwareScan:await this.scanOriginal(file)??file.malwareScan??{status:'not-performed'}});
  const result={extractionPlan:await this.extractionPlan(user,id),files:describedFiles,datasets};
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
 async upload(user, id, input, {source,isolated=false}={}) {
  if(!inputKeys(input,['artefact','name','bytes']) || typeof input.name !== 'string' ||
     !input.name.trim() || input.name.length > 200 || /[\x00-\x1f/\\]/.test(input.name) ||
     typeof input.bytes !== 'string' || input.bytes.length > Math.ceil(UPLOAD_MAX/3)*4 ||
     !/^[A-Za-z0-9+/]+={0,2}$/.test(input.bytes)) throw new Fault(400,'Choose a supported, nonempty file within 32 MiB');
  const name = input.name.trim();
  const format = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  if(!formats.has(format)) throw new Fault(415,'Supported files are HTML, JSON, PDF, Markdown, CSV, XLS, XLSX, PPTX and DOCX');
  const bytes = Buffer.from(input.bytes,'base64');
  if(bytes.length > UPLOAD_MAX) throw new Fault(413,'Files must be at most 32 MiB');
  if(!bytes.length || bytes.toString('base64') !== input.bytes) throw new Fault(400,'Invalid file encoding');
  if(format==='pdf'&&!bytes.subarray(0,5).equals(Buffer.from('%PDF-'))||['xlsx','docx','pptx'].includes(format)&&!bytes.subarray(0,4).equals(Buffer.from([80,75,3,4]))||format==='xls'&&!bytes.subarray(0,8).equals(Buffer.from([208,207,17,224,161,177,26,225])))throw new Fault(415,'File signature does not match its format');
  if(['csv','md','html','htm','json'].includes(format)){try{new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{throw new Fault(415,'Text files must be UTF-8')}if(bytes.includes(0))throw new Fault(415,'Text files cannot contain binary data')}
  const idForFile = hash(JSON.stringify([name,hash(bytes),...(source?[[source.kind,source.url??null,source.connector??null,source.uri??null]]:[])]));
  const current = await this.state(user,id,'edit');
  const malwareScan=this.scanner?await this.scanner.scan(bytes):{status:'not-performed'};
  const existing = current.files.find(file => file.id === idForFile);
  if(existing&&source?.resource&&JSON.stringify(existing.source?.resource)!==JSON.stringify(source.resource)){
   if(source.resource.sha256!==existing.original.sha256||source.resource.size!==existing.original.bytes)throw new Fault(502,'Resource metadata does not match the retained file');
   return this.store.recordTransaction(id,user,async c=>{
    const state=await this.state(user,id,'edit',c),prior=this.file(state,idForFile);
    const updated={...prior,source:{...prior.source,mimeType:source.mimeType||prior.source?.mimeType,resource:{...prior.source?.resource,...source.resource},metadataUpdatedAt:new Date().toISOString()}};
    await this.store.recordWrite('operation','',artefactFilesKey(id),{...state,files:state.files.map(file=>file.id===idForFile?updated:file)},c);
    return describe(updated);
   });
  }
  if(existing) return describe(existing);
  if(current.files.length >= 20) throw new Fault(413,'A Spark can hold up to 20 files');
  if(this.parsing >= 2) throw new Fault(429,'File readers are busy. Try again shortly.');
  let content,pdf;
  this.parsing++;
  try {
   if(format==='pdf')pdf=await indexPdf(bytes,this.isolated||isolated,this.objects);
   else content=await parse(bytes,format,this.isolated||isolated);
  }
  finally {this.parsing--}
  if(source?.kind==='mcp'){if(!this.sourceAccess)throw new Fault(503,'Imported source access verification is unavailable');await this.sourceAccess(user,id,source)}
  const [original,parsed] = await Promise.all([this.objects.put(bytes,'application/octet-stream'),
   pdf?null:this.objects.put(Buffer.from(JSON.stringify(content)),'application/json')]);
  const file = {id:idForFile,name,format,original,...(pdf?{pdfIndex:pdf.index}:{parsed}),malwareScan,...(source?{source:{...source,processing:'isolated-reader',malwareScan:malwareScan.status}}:{}),uploadedAt:new Date().toISOString(),
   sections:pdf?.sections??content.map(({label,rows}) => ({label,rows:rows.length}))};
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
  await this.scanOriginal(file);
  if(!file.pdfIndex)return JSON.parse((await this.objects.get(file.parsed)).toString());
  const sections=[];
  for(const segment of file.pdfIndex.segments)sections.push(...JSON.parse((await this.objects.get(segment.parsed)).toString()));
  return sections;
 }
 async scanOriginal(file){if(this.scanner)return this.scanner.scan(await this.objects.get(file.original))}
 async removeFile(user,id,input) {
  if(!inputKeys(input,['artefact','fileId'])||typeof input.fileId!=='string')throw new Fault(400,'Choose an uploaded file');
  return this.store.recordTransaction(id,user,async c=>{
   const state=await this.state(user,id,'edit',c),file=this.file(state,input.fileId);
   if(state.datasets.some(item=>item.fileId===file.id||item.fileIds?.includes(file.id)))throw new Fault(409,'Remove the datasets that use this file first');
   await this.store.recordWrite('operation','',artefactFilesKey(id),{
    ...state,files:state.files.filter(item=>item.id!==file.id),
    removedFiles:[...(state.removedFiles??[]).filter(item=>item.id!==file.id),file]
   },c);
   return {removed:file.id};
  });
 }
 async inspectSingleHtmlTable(user,id,fileId){
  const file=this.file(await this.state(user,id),fileId);
  // The first HTML section is page text. Multiple tables need a targeted search.
  if(!['html','htm'].includes(file.format)||file.sections.length!==2)return;
  const sections=await this.content(file);
  await this.state(user,id);
  const rows=sections[1].rows;
  if(rows.length<2)return;
  const sampleRows=[...new Set([0,1,rows.length-1])].map(index=>({
   row:index+1,cells:rows[index].slice(0,12).map(value=>String(value??'').slice(0,100))
  }));
  return {fileId,section:2,rowCount:rows.length,sampleRows};
 }
 async raw(user,id,input,{maxRows=30}={}) {
  if(!inputKeys(input,['fileId','section','startRow','limit','query','offset','context','row','characterOffset']))
   throw new Fault(400,'Invalid file read');
  if(input.fileId === undefined) {
   if(Object.keys(input).length) throw new Fault(400,'Select a file first');
   const inventory=await this.list(user,id);
   return {...inventory,datasets:inventory.datasets.filter(dataset=>!dataset.flagged)};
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
  if(!whole(limit,1,maxRows)) throw new Fault(400,'Choose a page size between 1 and '+maxRows);
  const entry = (section,row) => {
   const cells = sections[section-1].rows[row-1];
   return {section,row,text:text(cells).slice(0,500),columnCount:cells.length,cellsTruncated:cells.length>30,cells:cells.slice(0,30).map(value =>
    typeof value === 'string' ? value.slice(0,80) : value)};
  };
  if(input.query !== undefined) {
   const offset=input.offset??0, context=input.context??1;
   if(typeof input.query !== 'string' || !input.query.trim() || input.query.length > 200 ||
      !whole(offset,0,10000) || !whole(context,0,3)) throw new Fault(400,'Invalid search request');
   const needle = input.query.trim().toLowerCase();
   const matches = [], tableMatches=[];
   const findTables=['html','htm'].includes(file.format)&&input.section===undefined;
   let count = 0;
   for(const [index,section] of sections.entries()) {
    if(input.section !== undefined && input.section !== index+1) continue;
    let best;
    for(const [r,cells] of section.rows.entries()) {
     const line = text(cells);
     const position = line.toLowerCase().indexOf(needle);
     if(findTables&&index>0&&position>=0){
      const exact=cells.some(cell=>String(cell).trim().toLowerCase()===needle);
      const values=cells.flatMap((cell,i)=>cell===null||String(cell).trim()===''?[]:[{column:i+1,text:String(cell).slice(0,90)}]);
      const score=(exact?2:0)+(values.some(v=>/^[($€£+-]?\d/.test(v.text))?1:0);
      if(!best||score>best.score)best={section:index+1,label:section.label,rows:section.rows.length,row:r+1,score,cells:values.slice(0,10)};
     }
     if(position < 0 || count++ < offset || matches.length >= Math.min(limit,10)) continue;
     const around = [];
     for(let i=Math.max(0,r-context);i<=Math.min(section.rows.length-1,r+context);i++)
      around.push({row:i+1,text:text(section.rows[i]).slice(0,220)});
     matches.push({section:index+1,row:r+1,characterOffset:Math.max(0,position-100),
      excerpt:line.slice(Math.max(0,position-100),position+needle.length+100),around});
    }
    if(best){
     const recipe=datedHtmlRecipe(section.rows,index+1);
     if(recipe){
      best.periods=recipe.columns.slice(1).map(c=>c.header);
      best.score+=1;
     }
     tableMatches.push(best);
    }
   }
   return {file:describe(file),matches,...(findTables?{tableMatches:tableMatches.sort((a,b)=>b.score-a.score||(b.periods?.length??0)-(a.periods?.length??0)||Math.min(b.rows,100)-Math.min(a.rows,100)).slice(0,6)}:{}),totalRows:count,nextOffset:offset+matches.length<count?offset+matches.length:null};
  }
  if(input.section === undefined) return {file:describe(file)};
  const start = input.startRow??1;
  if(!whole(start,1,10001)) throw new Fault(400,'Invalid starting row');
  const totalRows = sections[input.section-1].rows.length;
  const rows = [];
  for(let i=start;i<=Math.min(totalRows,start+limit-1);i++) rows.push(entry(input.section,i));
  return {file:describe(file),rows,totalRows,nextRow:start+rows.length<=totalRows?start+rows.length:null};
 }
 async visionCache(user,id,{fileId,page,region},result){
  const file=this.file(await this.state(user,id,'edit'),fileId);
  const promptVersion='chart-vision-v1';
  const key='vision-cache:'+id+':'+hash(JSON.stringify([file.original.sha256,page,region,promptVersion]));
  if(!result)return await this.store.recordRead('operation','',key);
  const value={...result,promptVersion,fileHash:file.original.sha256,page,region,capturedAt:new Date().toISOString()};
  await this.store.recordTransaction(id,user,async c=>{
   this.file(await this.state(user,id,'edit',c),fileId);
   await this.store.recordWrite('operation','',key,value,c);
  });
  return value;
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
   const output=await parse(await this.objects.get(file.original),'pdf-image',this.isolated||!!file.source,[page,...(region??[])].map(String));
   await this.state(user,id,'edit');
   return output;
  }finally{this.parsing--}
 }
 async pdfLayout(user,id,{fileId,page,geometry=false}={}) {
  if(!whole(page,1,500))throw new Fault(400,'Choose a PDF page');
  const file=this.file(await this.state(user,id,'edit'),fileId);
  if(file.format!=='pdf')throw new Fault(400,'Choose a PDF file');
  if(this.parsing>=2)throw new Fault(429,'File readers are busy');
  this.parsing++;
  try{
   const source=(await this.content(file)).find(item=>item.label==='Page '+page);
   if(!source)return {rows:[]};
   const layout=await parse(await this.objects.get(file.original),'pdf-layout',this.isolated||!!file.source,[String(page),...(geometry?['geometry']:[])]);
   await this.state(user,id,'edit');
   const entries=new Map();
   source.rows.forEach((line,index)=>{
    const key=pdfTextKey(text(line));
    if(key)entries.set(key,entries.has(key)?null:index+1);
   });
   return {regions:layout.regions??[],rows:layout.rows.flatMap(row=>{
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
    const selection=selectedPdfTable(source.rows,picks);
    if(selection.suggestion)return selection;
   }
   const {lines}=await parse(await this.objects.get(file.original),'pdf-text-region',this.isolated||!!file.source,[page,...region].map(String));
   await this.state(user,id,'edit');
   const selection=matchPdfTextRegion(source.rows,lines);
   if(selection.suggestion)return selection;
   const points=croppedPdfTable(source.rows,selection.rows);
   if(!points.length)return selection;
   const noteRows=selection.rows.flatMap(row=>row.row?[row.row]:[]);
   return {...selection,points,noteRows,footnotes:pdfFootnotes(source.rows,points.map(point=>point.sourceRow),noteRows)};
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
 async findPdfCandidates(user,id,{fileId,query,limit=8,pageOffset=0},{assess=false}={}){
  if(typeof query!=='string'||!query.trim()||query.length>160||!whole(limit,1,180)||!whole(pageOffset,0,500))
   throw new Fault(400,'Choose a valid search phrase and candidate window');
  const file=this.file(await this.state(user,id,'edit'),fileId);
  if(file.format!=='pdf')throw new Fault(400,'Choose a PDF source');
  const phrase=pdfTextKey(query).toLowerCase();
  const words=[...new Set(phrase.match(/[a-z0-9]+/g)??[])].filter(word=>word.length>2);
  const content=await this.content(file);
  const pageTokens=content.map(section=>new Set(pdfTextKey(section.rows.map(text).join(' ')).toLowerCase().match(/[a-z0-9]+/g)??[]));
  const weights=new Map(words.map(word=>[word,1+Math.log((content.length+1)/(1+pageTokens.filter(tokens=>tokens.has(word)).length))]));
  const score=value=>{
   const lower=pdfTextKey(value).toLowerCase();
   const tokens=new Set(lower.match(/[a-z0-9]+/g)??[]);
   return (lower.includes(phrase)?10:0)+words.filter(word=>tokens.has(word)).reduce((sum,word)=>sum+weights.get(word),0);
  };
  const pages=content.flatMap(section=>{
   const page=Number(section.label.match(/^Page (\d+)$/)?.[1]);
   if(!whole(page,1,500))return [];
   const hits=section.rows.flatMap((row,index)=>{
    const line=text(row),rank=score(line);
    return rank?[{row:index+1,text:line.trim().slice(0,220),rank}]:[];
   }).sort((a,b)=>b.rank-a.rank).slice(0,4);
   return hits.length?[{page,hits,rank:score(section.rows.map(text).join(' '))+hits[0].rank}]:[];
  }).sort((a,b)=>b.rank-a.rank);
  const candidates=[];
  const warnings=[];
  for(const {page,hits} of pages.slice(pageOffset,pageOffset+3)){
   try{
    const layout=await this.selectPdfTable(user,id,{fileId,page,startRow:Math.max(1,Math.min(...hits.map(hit=>hit.row))-2),limit:40,geometry:true,wholeRegions:assess});
    const tableRegions=new Set();
    for(const header of layout.periodHeaderRows){
     if(!header.region)continue;
     const nearby=hits.find(hit=>Math.abs(hit.row-header.row)<=8);
     for(const [region,bonus,rows] of [
      [preferredPdfTableRegion(header.region,layout.regions),assess?2:0,header.followingRows],
      [header.sampleRegion,0,header.followingRows.slice(0,3)]
     ]){
      if(!region||tableRegions.has(region.join(',')))continue;
      const context=pdfTableContext(region,layout.contextRows);
      const rank=Math.max(...rows.map(row=>score(row.label)),score(context.caption??''),0);
      if(!rank&&!nearby)continue;
      tableRegions.add(region.join(','));
      candidates.push({kind:'table',page,...context,headerRow:header.row,
       labels:rows.map(row=>row.label).filter(Boolean),rank:20+rank+(nearby?.rank??0)+bonus});
     }
    }
    for(const visual of (layout.regions??[])){
     if(visual.imageOnly)continue;
     const [x,y,w,h]=visual.region;
     const nearby=layout.rows.flatMap(row=>row.cells).filter(cell=>{
      const [left,top,width,height]=cell.box,center=left+width/2;
      return center>=x-10&&center<=x+w+10&&top+height>=y-55&&top<=y+h;
     });
     const labels=nearby.filter(cell=>score(cell.text)>0).slice(0,4).map(cell=>cell.text.slice(0,180));
     const isTable=['table-rules','aligned-columns','column-grid'].includes(visual.signal);
     if(isTable&&tableRegions.has(visual.region.join(',')))continue;
     const context=isTable?pdfTableContext(visual.region,layout.contextRows):{region:visual.region};
     const rank=Math.max(...labels.map(score),score(context.caption??''),0);
     if(rank)candidates.push({kind:visual.signal==='text-block'?'text-block':['table-rules','aligned-columns','column-grid'].includes(visual.signal)?'table':'figure',
      page,...context,signal:visual.signal,labels:visual.labels??labels,text:visual.text,rank:12+rank});
    }
    for(const hit of hits){
     const cells=layout.rows.find(row=>row.row===hit.row)?.cells??[];
     const bounds=pdfCellBounds(cells.map(cell=>cell.box));
     candidates.push({kind:'text-hit',page,row:hit.row,text:hit.text,...(bounds?{region:bounds}:{}),rank:hit.rank});
    }
   }catch(error){
    if(error.status!==422)throw error;
    warnings.push({page,message:error.message});
   }
  }
  if(assess){
   const shortlist=candidates.filter(candidate=>candidate.kind==='table').sort((a,b)=>b.rank-a.rank).slice(0,5);
   for(const candidate of shortlist){
    try{
     const result=await this.selectPdfTable(user,id,{fileId,page:candidate.page,region:candidate.captureRegion});
     candidate.assessment=result.assessment;
     if(result.assessment?.status==='readable'){
      candidate.labels=result.assessment.series;
      candidate.rank+=3+2*score(candidate.labels.join(' '));
     }else candidate.rank-=15;
    }catch(error){
     if(![400,422].includes(error.status))throw error;
     candidate.rank-=15;
     candidate.assessment={status:'rejected',reason:error.message};
    }
   }
  }
  return {candidates:candidates.sort((a,b)=>b.rank-a.rank).slice(0,limit).map(({rank,...candidate})=>({...candidate,score:rank})),
   pagesInspected:Math.max(0,Math.min(pages.length-pageOffset,3)),matchingPages:pages.length,
   moreMatchingPages:pages.length>pageOffset+3,nextPageOffset:pages.length>pageOffset+3?pageOffset+3:null,warnings,
    guidance:'Compare captions to distinguish similar tables. Use captureRegion for select_pdf_table and region for the outline with caption and notes. Verify the metrics before saving. Figure regions are geometry hints.'};
 }
 async collectPdfFields(user,id,{fileIds,queries,limit=3}){
  if(!Array.isArray(fileIds)||!whole(fileIds.length,1,10)||new Set(fileIds).size!==fileIds.length||
   !Array.isArray(queries)||!whole(queries.length,1,4)||queries.some(query=>typeof query!=='string'||!query.trim()||query.length>160)||
   !whole(limit,1,5))throw new Fault(400,'Choose up to ten files, four search concepts and one to five tables per document.');
  const documents=[];
  for(const fileId of fileIds){
   const file=this.file(await this.state(user,id,'edit'),fileId);
   const candidates=[],seen=new Set(),warnings=[];
   for(const query of queries){
    const result=await this.findPdfCandidates(user,id,{fileId,query,limit:12},{assess:true});
    warnings.push(...result.warnings);
    for(const candidate of result.candidates){
     if(candidate.kind!=='table'||candidate.assessment?.status!=='readable')continue;
     const key=JSON.stringify([candidate.page,candidate.headerRow??candidate.captureRegion]);
     if(seen.has(key))continue;
     seen.add(key);
     candidates.push({...candidate,query});
    }

   }
   const tables=[];
   for(const candidate of candidates.sort((a,b)=>b.score-a.score).slice(0,limit)){
    let region=candidate.captureRegion;
    if(candidate.headerRow!==undefined){
     const layout=await this.selectPdfTable(user,id,{fileId,page:candidate.page,wholeRegions:true,geometry:true});
     region=layout.periodHeaderRows.find(header=>header.row===candidate.headerRow)?.region??region;
    }
    const preview=await this.selectPdfTable(user,id,{fileId,page:candidate.page,region});
    if(preview.assessment?.status!=='readable')continue;
    const fields=[...new Set(preview.rows.map(row=>row.series))].map(label=>{
     const points=preview.rows.filter(row=>row.series===label);
     return {label,sourceLabel:points[0].sourceLabel,heading:points[0].sourceHeading,
      units:[...new Map(points.filter(point=>point.measurement).map(point=>[JSON.stringify(point.measurement),point.measurement])).values()],
      periods:points.filter(point=>Number.isFinite(point.value)).map(point=>point.category),
      sample:points.filter(point=>Number.isFinite(point.value)).slice(-3).map(point=>({period:point.category,value:point.value}))};
    });
    const duplicate=tables.findIndex(table=>table.page===candidate.page&&
     (table.fields.every(field=>fields.some(other=>other.label===field.label))||
      fields.every(field=>table.fields.some(other=>other.label===field.label))));
    const table={page:candidate.page,region,caption:candidate.caption,query:candidate.query,fields,footnotes:preview.footnotes??[]};
    if(duplicate<0)tables.push(table);
    else if(fields.length>tables[duplicate].fields.length)tables[duplicate]=table;
   }
   documents.push({fileId,name:file.name,tables,warnings});
  }
  return {documents,guidance:'Assess these field inventories together against the brief. Propose shared measures with exact table/field references, periods, units, reporting scope and semantic caveats. Distinguish amounts from rates and totals from subgroups. Search selectively for missing counterparts. Save selected tables through select_pdf_table using the returned region. The inventory is bounded and does not prove absence.'};
 }
 async selectPdfTable(user,id,{fileId,page,region,headerRow,startRow=1,limit=25,datasetName,save=false,periodUnit=null,geometry=false,wholeRegions=false}){
  const {rows,regions}=await this.pdfLayout(user,id,{fileId,page,geometry});
  if(region!==undefined&&headerRow!==undefined)throw new Fault(400,'Choose a header row or a rectangle');
  if(region===undefined){
   if((save&&headerRow===undefined)||!whole(startRow,1,10000)||!whole(limit,1,40))throw new Fault(400,'Choose a valid row window, header row, or table region');
   const pageRows=rows.filter(row=>row.row>=startRow);
   const periodHeaderRows=rows.filter(({cells})=>{
    if(dateColumns(cells).length>=2)return true;
    const yearCells=cells.filter(cell=>cell.text.trim().split(/\s+/).every(pdfPeriod));
    if(cells.some(cell=>!yearCells.includes(cell)&&cell.text.length>100))return false;
    const years=yearCells.flatMap(cell=>cell.text.trim().split(/\s+/));
    if(years.length<2||(years.length<3&&!years.every(year=>year.length===4)))return false;
    const step=Math.sign(Number(years[1])-Number(years[0]));
    return step!==0&&years.every((year,index)=>!index||(Number(year)-Number(years[index-1]))*step===1);
   })
   .slice(0,20).map(({row,cells})=>{
    const following=rows.filter(item=>item.row>row);
    const dated=dateColumns(cells);
    const yearCells=dated.length>=2?dated:cells.filter(cell=>cell.text.trim().split(/\s+/).every(pdfPeriod));
    const end=Math.max(...yearCells.map(({box:[x,,width]})=>x+width))+34;
    const sample=following.slice(0,3);
    const tableCells=wholeRegions||dated.length>=2?fullPdfTableCells(cells,yearCells,following,end):sample.flatMap(item=>item.cells);
    const included=wholeRegions?following.filter(item=>item.cells.some(cell=>tableCells.includes(cell))).slice(0,15):sample;
    const boxes=[...cells,...tableCells].map(cell=>cell.box).filter(([x])=>x<end);
    const sampleRegion=wholeRegions?pdfCellBounds([...cells,...sample.flatMap(item=>item.cells)].map(cell=>cell.box).filter(([x])=>x<end)):null;
    return {row,region:pdfCellBounds(boxes),...(sampleRegion?{sampleRegion}:{}),followingRows:included.map(item=>
     ({row:item.row,label:item.cells.find(cell=>/[a-z]{2}/i.test(cell.text))?.text??''}))};
   });
   if(headerRow===undefined)return {rows:pageRows.slice(0,limit),nextRow:pageRows[limit]?.row??null,periodHeaderRows,...(geometry?{regions:[...(regions??[]),...alignedPdfRegions(rows)],contextRows:rows}:{}),
    guidance:'Choose a matching headerRow from periodHeaderRows and preview it directly. Verify the actual table rows before saving.'};
   region=periodHeaderRows.find(item=>item.row===headerRow)?.region;
   if(!region)return {datasetSaved:false,assessment:{status:'rejected',reason:'header_not_found'},
    periodHeaderRows,guidance:'Choose a detected headerRow and preview it before saving.'};
  }
  if(!Array.isArray(region)||region.length!==4||!region.every(value=>whole(value,0,1600)))
   throw new Fault(400,'Choose a valid PDF text region');
  const [left,top,width,height]=region;
  const picks=rows.flatMap(({row,cells})=>{
   const columns=cells.filter(({column,box:[x,y,w,h]})=>{
    const inside=column===0?Math.min(x+w,left+width)-Math.max(x,left)>=Math.min(3,w/2):
     x+w/2>=left&&x+w/2<=left+width;
    return inside&&y+h/2>=top&&y+h/2<=top+height;
   }).map(cell=>cell.column);
   return columns.length?[{row,columns}]:[];
  });
  const dated=datedPdfSelection(rows,picks);
  const selection=dated??await this.pdfTextRegion(user,id,{fileId,page,region,...(picks.length?{picks}:{})});
  if(selection.points?.length){
   if(typeof save!=='boolean'||(save&&!validChartName(datasetName)))throw new Fault(400,'Choose a dataset name before saving');
   if(!save)return {datasetSaved:false,region,rows:selection.points,assessment:pdfCaptureAssessment(selection.points),guidance:'Verify the selected values, then repeat with save:true.'};
   const saved=await this.saveCharts(user,id,{fileId,page,textRegion:region,noteRows:selection.noteRows,periodUnit,
    datasets:[{name:datasetName,rows:selection.points}]},{reviewSource:true});
   return {datasetSaved:true,datasets:saved.map(({name,version})=>({name,version}))};
  }
  if(!selection.suggestion)return {datasetSaved:false,selection,assessment:{status:'rejected',reason:'no_readable_table'},
   guidance:'No single readable table was identified. Narrow the rectangle to one table and include complete cells and period headers, or inspect a different page.'};
  const source={fileId,page,...selection.suggestion,noteRows:selection.noteRows};
  if(save)return this.stageChart(user,id,{...source,datasetName,save,periodUnit,textRegion:region});
  try{
   const result=await this.chartDraftPreview(user,id,source);
   return {...result,region,datasetSaved:false,assessment:pdfCaptureAssessment(result.rows),
    guidance:'Verify the metrics and periods, then repeat with save:true if appropriate.'};
  }catch(error){
   if(error.status!==422)throw error;
   return {datasetSaved:false,assessment:{status:'rejected',reason:error.message},guidance:'Try a different candidate region.'};
  }
 }
 async stageChart(user,id,input) {
  const {fileId,page,header,start,end,columns,seriesRows,noteRows,datasetName,sections,save=false,periodUnit=null,textRegion}=input;
  if(typeof save!=='boolean'||(save&&datasetName===undefined&&sections===undefined))throw new Fault(400,'Choose a name before saving the extraction');
  if(periodUnit!==null&&!['year','quarter','month','week','day'].includes(periodUnit))throw new Fault(400,'Choose a valid period unit');
  if(datasetName!==undefined&&!validChartName(datasetName))throw new Fault(400,'Choose a valid dataset name');
  if(sections!==undefined&&(!Array.isArray(sections)||!whole(sections.length,2,15)||datasetName!==undefined||seriesRows!==undefined||
     sections.some(section=>!validChartName(section?.datasetName)||!Array.isArray(section.seriesRows)||!whole(section.seriesRows.length,1,15))||
     new Set(sections.map(section=>section.datasetName)).size!==sections.length))
   throw new Fault(400,'Choose distinct names and source rows for each dataset');
  const chosen=sections?.flatMap(section=>section.seriesRows)??seriesRows;
  const spec={fileId,page,header,start,end,...(columns?{columns}:{}),...(textRegion?{textRegion}:{}),...(chosen?{seriesRows:chosen}:{}),...(noteRows?{noteRows}:{}),
   ...(datasetName?{datasetName}:{}),...(sections?{sections}:{}),periodUnit};
  const preview=await this.chartDraftPreview(user,id,spec);
  if(save){
   if(!preview.rows.some(row=>row.value!==null))throw new Fault(422,'The selected table has no readable values');
   const datasets=sections?sections.map(section=>({name:section.datasetName,
    rows:preview.rows.filter(row=>section.seriesRows.includes(row.sourceRow))})):[{name:datasetName,rows:preview.rows}];
   if(datasets.some(dataset=>!dataset.rows.some(row=>row.value!==null)))throw new Fault(422,'Each saved section needs a readable value');
   const saved=await this.saveCharts(user,id,{fileId,page,noteRows,periodUnit,textRegion,datasets},{reviewSource:true});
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
  const vision=region?await this.visionCache(user,id,{fileId,page,region}):null;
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
     recipe:{format:1,method:parsed.find(item=>item.name===name).points.some(point=>point.method==='vision')?'vision-cache':'pdf-text',
      fileHash:file.original.sha256,page,region:region??null,textRegion:textRegion??null,sourceRows,periodUnit,
      parserVersion:'pdf-table-v1',reviewed:snapshot,...(vision?{model:vision.model,promptVersion:vision.promptVersion}:{})},
     spec:{section:page,columns:[
      {key:'series',type:'text'},{key:'category',type:'text'},{key:'value',type:'number'},
      {key:'method',type:'text'},{key:'quality',type:'text'}]},snapshot};
   });
   await this.writeDatasets(user,id,state,{...state,datasetVersion:version+saved.length-1,datasets:[...retained,...saved]},c);
   return saved.map(({snapshot,...dataset})=>dataset);
  });
 }
 // Accepted edits create a new draft data revision. Published descriptors remain immutable.
 async writeDatasets(user,id,previous,next,c){
  this.analyses?.validateGraph(next.datasets);
  if(previous.dataPolicy?.mode==='snapshot'){
   const changed=new Set(next.datasets.filter(dataset=>{
    const old=previous.datasets.find(item=>item.name===dataset.name);
    return !old||old.version!==dataset.version;
   }).map(dataset=>dataset.name));
   for(const dataset of previous.datasets)if(!next.datasets.some(item=>item.name===dataset.name))changed.add(dataset.name);
   const order=[],visited=new Set();
   const visit=dataset=>{if(visited.has(dataset.name))return;visited.add(dataset.name);
    const inputs=dataset.kind==='analysis'?dataset.recipe.inputs.filter(input=>input.query?.dataset==='uploaded-file').map(input=>input.query.name):dataset.kind==='combined'?dataset.spec.inputs.map(input=>input.dataset):[];
    for(const name of inputs){const input=next.datasets.find(item=>item.name===name);if(input)visit(input)}
    order.push(next.datasets.indexOf(dataset));
   };
   next.datasets.forEach(visit);
   for(const index of order){
    let dataset=next.datasets[index];
    if(['combined','analysis'].includes(dataset.kind)&&!changed.has(dataset.name)&&(dataset.kind==='analysis'?dataset.recipe.inputs.filter(input=>input.query?.dataset==='uploaded-file').map(input=>input.query.name):dataset.spec.inputs.map(input=>input.dataset)).some(name=>changed.has(name))){
     if(dataset.kind==='analysis')dataset=await this.analyses.materialize(user,id,dataset,next,{acceptedOnly:true});
     else if(dataset.comparisonPlan){
      const plan=structuredClone(dataset.comparisonPlan);
      for(const measure of plan.measures)for(const cell of measure.cells)if(!cell.gap)
       cell.version=next.datasets.find(item=>item.name===cell.dataset)?.version;
      dataset=await this.saveComparison(user,id,{name:dataset.name,plan,materialize:true,inventory:next,acceptedOnly:true});
     }else dataset=await this.compose(user,id,{name:dataset.name,expectedVersion:dataset.version,...dataset.spec},
      {materialize:true,inventory:next,acceptedOnly:true});
     dataset={...dataset,version:nextDatasetVersion(next)};
     next.datasetVersion=dataset.version;
     changed.add(dataset.name);
    }
    if(!dataset.snapshot)dataset=await this.replay(user,id,dataset,next);
    next.datasets[index]=dataset;
   }
   next.dataPolicy={...previous.dataPolicy,version:previous.dataPolicy.version+1,capturedAt:new Date().toISOString(),
    datasets:next.datasets,files:next.files};
  }
  await this.store.recordWrite('operation','',artefactFilesKey(id),next,c);
 }
 async verify(user,id,fileId,sha256) {
  const file = this.file(await this.state(user,id),fileId,true);
  await this.scanOriginal(file);
  if(file.source?.kind==='mcp'){if(!this.sourceAccess)throw new Fault(503,'Imported source access verification is unavailable');await this.sourceAccess(user,id,file.source)}
  if(file.original.sha256 !== sha256) throw new Fault(409,'Uploaded source no longer matches its receipt');
 }
 async htmlDocument(user,id,{fileId,section,row=1,page=-1,continuous=false}){
  const file=this.file(await this.state(user,id,'edit'),fileId);
  if(!['html','htm'].includes(file.format))throw new Fault(400,'Choose an HTML source');
  if(!whole(page,-1,10000))throw new Fault(400,'Invalid document position');
  if(this.parsing>=2)throw new Fault(429,'File readers are busy');
  this.parsing++;
  try{
   const sections=await this.content(file);
   if(!whole(section,1,sections.length))throw new Fault(400,'Invalid HTML section');
   let source=sections[section-1];
   if(section>1&&source.label===sections[section-2].label+' (numeric readings)')source=sections[section-2];
   if(!whole(row,1,source.rows.length))throw new Fault(400,'Invalid source row');
   const prose=source.label==='Document text';
   const ordinal=source.label.match(/^Table (\d+)/)?.[1]??'0';
   const result=await parse(await this.objects.get(file.original),'html-document',this.isolated||!!file.source,
    [prose?'':hash(JSON.stringify(source.rows)),ordinal,String(row),continuous===true?'-2':String(page)]);
   await this.state(user,id,'edit');
   return result;
  }finally{this.parsing--}
 }
 async htmlReview(user,id,{fileId,spec,startRow}){
  const file=this.file(await this.state(user,id,'edit'),fileId);
  if(!['html','htm'].includes(file.format))throw new Fault(400,'Choose an HTML source');
  const sections=await this.content(file);
  const result=extractRows(sections,spec,file),section=sections[spec.section-1];
  const start=startRow??Math.max(1,spec.startRow-2);
  if(!whole(start,1,section.rows.length))throw new Fault(400,'Invalid source page');
  const end=Math.min(section.rows.length,start+29);
  const extracted=result.rows.filter(r=>r.source.row>=start&&r.source.row<=end);
  const derived=section.label.endsWith(' (numeric readings)')&&spec.section>1&&
   sections[spec.section-2].label===section.label.slice(0,-' (numeric readings)'.length);
  const source=derived?sections[spec.section-2]:section;
  const coords=new Map(),visible=new Set();
  for(let r=start;r<=end;r++){
   const cells=section.rows[r-1],sourceRow=derived?Number(cells.at(-2)):r;
   if(whole(sourceRow,1,source.rows.length))visible.add(sourceRow);
  }
  if(spec.headerRow&&!derived)visible.add(spec.headerRow);
  if(derived)for(let n=1;n<=Math.min(2,source.rows.length);n++)visible.add(n);
  for(const row of extracted){
   const r=row.source.row,cells=section.rows[r-1];
   const positions={};
   for(const col of spec.columns){
    const sr=derived?Number(cells.at(-2)):col.fromText?.row??r;
    let sc=derived?Number(cells.at(-1)):col.column;
    if(derived&&col.column===1){
     const labelCol=source.rows[sr-1]?.slice(0,sc-1).lastIndexOf(cells[0])??-1;
     if(labelCol>=0)sc=labelCol+1;
    }
    if(!derived&&(spec.delimiter||spec.splitColumns)&&source.rows[sr-1]?.length===1)sc=1;
    if(whole(sr,1,source.rows.length)&&whole(sc,1,256)){positions[col.key]=[sr,sc];visible.add(sr)}
   }
   coords.set(r,positions);
  }
  return {label:source.label,start,end,total:section.rows.length,
   source:[...visible].sort((a,b)=>a-b).map(row=>({row,cells:source.rows[row-1]})),
   rows:extracted.map(row=>({row:row.source.row,values:Object.fromEntries(spec.columns.map(c=>[c.key,row[c.key]])),originals:row.source.corrections,positions:coords.get(row.source.row)}))};
 }
 async suggestRecipe(user,id,{fileId,section}){
  const file=this.file(await this.state(user,id,'edit'),fileId);
  if(!['csv','json','xls','xlsx'].includes(file.format)&&!(['html','htm'].includes(file.format)&&section>1))throw new Fault(400,'Automatic column detection requires a tabular source section');
  const sections=await this.content(file);
  if(!whole(section,1,sections.length))throw new Fault(400,'Choose a source section');
  const rows=sections[section-1].rows;
  return (['html','htm'].includes(file.format)&&datedHtmlRecipe(rows,section))||suggestTabularRecipe(rows,section);
 }
 async suggestDataset(user,id,input){
  const spec=await this.suggestRecipe(user,id,input);
  const preview=await this.configure(user,id,{name:'detected_table',fileId:input.fileId,spec,mode:'snapshot',expectedVersion:0,preview:true});
  return {spec,...preview,datasetSaved:false,guidance:'Check the preview and units, then pass this spec to configure_file_dataset with a stable dataset name. Keep the section and inclusive row bounds unless you confirm different coordinates in the extracted table. Use compose_uploaded_dataset to combine saved extracts.'};
 }
 async configure(user,id,input) {
  if(!inputKeys(input,['artefact','name','fileId','spec','mode','expectedVersion','preview']) ||
     typeof input.name !== 'string' || !/^[a-z][a-z0-9_-]{0,59}$/.test(input.name) ||
     !['live','snapshot'].includes(input.mode) || !whole(input.expectedVersion,0,Number.MAX_SAFE_INTEGER) ||
     (input.preview !== undefined && typeof input.preview !== 'boolean')) throw new Fault(400,'Invalid dataset configuration');
  const initial = await this.state(user,id,'edit');
  const currentVersion = initial.datasets.find(dataset => dataset.name === input.name)?.version ?? 0;
  if(!input.preview && currentVersion !== input.expectedVersion) throw new Fault(409,currentVersion===0?'This dataset name is new. Set expectedVersion to 0 to create it.':'Dataset changed. Reload its saved revision before editing.');
  const file = this.file(initial,input.fileId);
  const result = extractRows(await this.content(file),input.spec,file);
  const {rows,...quality} = result;
  if(input.preview) {
   await this.state(user,id,'edit');
   return {...quality,totalRows:rows.length,rows:boundedPreview(rows)};
  }
  if(result.status === 'needs_review') throw new Fault(409,result.warnings[0]?.issue??'Review the extraction before saving');
  const capturedAt = input.mode === 'snapshot' ? new Date().toISOString() : null;
  const data = capturedAt ? Buffer.from(JSON.stringify(result)) : null;
  if(data?.length > 8 * 1024 * 1024) throw new Fault(413,'Extracted snapshot exceeds 8 MB. Narrow the recipe.');
  const snapshot = data ? await this.objects.put(data,'application/json') : null;
  return this.store.recordTransaction(id,user,async c => {
   const state = await this.state(user,id,'edit',c);
   const prior = state.datasets.find(dataset => dataset.name === input.name);
   if((prior?.version??0) !== input.expectedVersion) throw new Fault(409,'Dataset changed. Reload and try again.');
   if(!prior && state.datasets.length >= 20) throw new Fault(413,'A Spark can hold up to 20 extracted datasets');
   const dataset = {name:input.name,fileId:file.id,spec:input.spec,recipe:{format:1,method:'grid',fileHash:file.original.sha256,parserVersion:'grid-v1'},mode:input.mode,version:nextDatasetVersion(state),capturedAt};
   const datasets = state.datasets.filter(item => item.name !== input.name);
   await this.writeDatasets(user,id,state,{...state,datasetVersion:dataset.version,datasets:[...datasets,{...dataset,snapshot}]},c);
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
   if(state.datasets.some(item=>item.kind==='combined'&&(item.spec.inputs??[]).some(source=>source.dataset===input.name)||item.kind==='analysis'&&item.recipe.inputs.some(source=>source.query?.dataset==='uploaded-file'&&source.query.name===input.name)))
    throw new Fault(409,'Remove dependent combined or analysis datasets before removing this source dataset.');
   await this.writeDatasets(user,id,state,{
    ...state,datasetVersion:nextDatasetVersion(state),datasets:state.datasets.filter(item=>item.name!==input.name)
   },c);
   return {removed:dataset.name};
  });
 }
 async flagDataset(user,id,input){
  const {name,expectedVersion,flagged}=input;
  if(!inputKeys(input,['artefact','name','expectedVersion','flagged'])||typeof name!=='string'||
     !whole(expectedVersion,1,Number.MAX_SAFE_INTEGER)||typeof flagged!=='boolean')
   throw new Fault(400,'Choose a saved dataset version and review status');
  return this.store.recordTransaction(id,user,async c=>{
   const state=await this.state(user,id,'edit',c);
   const current=state.datasets.find(dataset=>dataset.name===name);
   if(!current)throw new Fault(404,'Dataset no longer exists');
   if(current.version!==expectedVersion)throw new Fault(409,'Dataset changed. Reload before changing its review status.');
   const dataset={...current,flagged};
   await this.writeDatasets(user,id,state,{
    ...state,datasets:state.datasets.map(item=>item.name===name?dataset:item)
   },c);
   const {snapshot,...summary}=dataset;
   return summary;
  });
 }
 async extendCombined(user,id,input){
  const {fileId,name,section=1,templateDataset,constants,expectedVersion,proposal,apply=false}=input;
  if(typeof fileId!=='string'||typeof apply!=='boolean'||(name!==undefined&&!validChartName(name))||
     (templateDataset!==undefined&&!validChartName(templateDataset))||
     (constants!==undefined&&(!constants||typeof constants!=='object'||Array.isArray(constants)))||
     (apply&&(!name||!whole(expectedVersion,1,Number.MAX_SAFE_INTEGER)||typeof proposal!=='string')))
   throw new Fault(400,'Choose a file and confirm the proposed target version before applying');
  const state=await this.state(user,id,'edit'),file=this.file(state,fileId);
  if(!['csv','json','xls','xlsx'].includes(file.format)&&!(['html','htm'].includes(file.format)&&section>1))
   return {status:'needs_review',guidance:'This file needs its own extraction first. Review its source, save an extract, then extend the combined dataset using its existing matching fields.'};
  const sections=await this.content(file);
  if(!whole(section,1,sections.length))throw new Fault(400,'Choose a source section');
  const source=sections[section-1].rows;
  const targets=state.datasets.filter(item=>item.kind==='combined'&&(!name||item.name===name));
  if(name&&!targets.length)throw new Fault(404,'Combined dataset unavailable');
  if(name&&targets[0].fileIds.includes(fileId))return {status:'already_added',name,version:targets[0].version};
  if(apply&&targets[0].version!==expectedVersion)throw new Fault(409,'Combined dataset changed. Preview the extension again.');
  const options=targets.flatMap(target=>target.fileIds.includes(fileId)?[]:target.spec.inputs.flatMap(mapping=>{
   const template=state.datasets.find(item=>item.name===mapping.dataset&&!item.kind);
   const original=template?.spec;
   if(!original?.headerRow||!original.columns.every(column=>column.header)||original.splitColumns||original.delimiter||
      (templateDataset&&templateDataset!==target.name&&template.name!==templateDataset))return [];
   const index=source.slice(0,30).findIndex(row=>original.columns.every(column=>String(row[column.column-1]??'').trim()===column.header.trim()));
   if(index<0||index+1>=source.length)return [];
   const spec={...original,section,headerRow:index+1,startRow:index+2,endRow:source.length};
   return [{target,mapping,template,spec}];
  }));
  const distinct=[...new Map(options.map(option=>[JSON.stringify([option.target.name,option.spec,option.mapping.fields??null,option.mapping.constants??null]),option])).values()];
  const choices=distinct.map(({target,template,mapping})=>({name:target.name,version:target.version,templateDataset:template.name,
   keyFields:target.spec.keyFields,constantFields:Object.keys(mapping.constants??{})}));
  if(distinct.length!==1)return {status:'needs_review',choices,guidance:distinct.length
   ?'Ask which target dataset and recipe to use, then preview with its name and templateDataset.'
   :'No compatible header-checked recipe matched. Ask how the new file should map or save a reviewed extract first.'};
  const [{target,mapping,template,spec}]=distinct;
  if(Object.keys(mapping.constants??{}).some(key=>!Object.hasOwn(constants??{},key)))
   return {status:'needs_review',choices,guidance:'Confirm the new file’s identity or scope for the listed constant fields before merging.'};
  const extraction=extractRows(sections,spec,file);
  if(extraction.status!=='ready'||!extraction.rows.length)
   return {status:'needs_review',warnings:extraction.warnings,guidance:'The source contains invalid or missing data. Review the extraction before merging.'};
  const inputName='input_'+hash(JSON.stringify([target.name,fileId,template.name])).slice(0,24);
  const staged={dataset:{name:inputName,fileId,spec,mode:'snapshot',capturedAt:new Date().toISOString()},extraction};
  const added={dataset:inputName,...(mapping.fields?{fields:mapping.fields}:{}),...(constants?{constants}:{})};
  const versions=target.spec.inputs.map(input=>[input.dataset,state.datasets.find(item=>item.name===input.dataset)?.version]);
  const currentProposal=hash(JSON.stringify([fileId,target.name,target.version,versions,template.name,spec,added]));
  if(apply&&proposal!==currentProposal)throw new Fault(409,'The extraction plan changed. Preview the extension again.');
  const result=await this.compose(user,id,{name:target.name,expectedVersion:target.version,keyFields:target.spec.keyFields,
   inputs:[...target.spec.inputs,added]},{staged,preview:!apply,expectedInputs:versions});
  return {...result,templateDataset:template.name,...(!apply?{proposal:currentProposal}:{})};
 }
 async compose(user,id,input,{staged,preview=false,expectedInputs=[],materialize=false,inventory,acceptedOnly=false}={}){
  const {name,expectedVersion=0,keyFields,inputs}=input;
  if(!validChartName(name)||!whole(expectedVersion,0,Number.MAX_SAFE_INTEGER)||!Array.isArray(inputs)||!whole(inputs.length,1,20)||(inputs.length===1&&!inputs[0]?.pivot)||
     !Array.isArray(keyFields)||!whole(keyFields.length,1,6)||keyFields.some(key=>!combinedField(key))||new Set(keyFields).size!==keyFields.length||
     inputs.some(item=>!validChartName(item?.dataset)||item.dataset===name)||new Set(inputs.map(item=>item.dataset)).size!==inputs.length)
   throw new Fault(400,'Choose a name, matching fields and distinct source datasets, or one source with a pivot');
  const state=inventory??await this.state(user,id,materialize?'view':'edit');
  const prior=state.datasets.find(item=>item.name===name);
  if(expectedInputs.some(([source,version])=>state.datasets.find(item=>item.name===source)?.version!==version))
   throw new Fault(409,'A source dataset changed. Preview the extension again.');
  if((prior?.version??0)!==expectedVersion||(prior&&prior.kind!=='combined'))throw new Fault(409,'Dataset changed or name already in use');
  const previous=prior?JSON.parse((await this.objects.get(prior.snapshot)).toString()):null;
  if(prior&&JSON.stringify(prior.spec.keyFields)!==JSON.stringify(keyFields)&&
     previous.rows.some(row=>Object.values(row.cells).some(cell=>cell.decision)))
   throw new Fault(409,'Create a new dataset to change matching fields after review decisions have been saved');
  const rows=new Map(),fileIds=new Set(),columns=new Set(keyFields),numericFields=new Set(),analysisDependencies=[];
  const versions=new Map();
  for(const input of inputs){
   const temporary=staged?.dataset.name===input.dataset;
   const dataset=temporary?staged.dataset:state.datasets.find(item=>item.name===input.dataset&&item.kind!=='combined');
   if(!dataset)throw new Fault(404,'Source dataset unavailable: '+input.dataset);
   if(dataset.kind==='analysis')analysisDependencies.push(dataset.manifest);
   for(const fileId of dataset.kind==='analysis'?dataset.fileIds:[dataset.fileId])fileIds.add(this.file(state,fileId).id);
   if(!temporary)versions.set(dataset.name,dataset.version);
   const defaultColumns=dataset.spec.columns.filter(({key})=>dataset.kind!=='chart'||!['method','quality'].includes(key));
   const pivot=input.pivot;
   const sourceKeys=new Set(defaultColumns.map(c=>c.key));
   if(pivot&&(!inputKeys(pivot,['label','value','columns'])||!sourceKeys.has(pivot.label)||!sourceKeys.has(pivot.value)||
      !pivot.columns||typeof pivot.columns!=='object'||Array.isArray(pivot.columns)||!whole(Object.keys(pivot.columns).length,1,30)||
      Object.entries(pivot.columns).some(([key,label])=>!combinedField(key)||typeof label!=='string'||!label.trim()||label.length>240)||
      new Set(Object.values(pivot.columns)).size!==Object.keys(pivot.columns).length))throw new Fault(400,'Map each pivot output key to a distinct exact source label.');
   const where=input.where??{};
   if(!inputKeys(where,[...sourceKeys])||Object.values(where).some(v=>!combinedValue(v)))throw new Fault(400,'Filter using exact saved field names and values.');
   const fields=input.fields??(pivot?{}:Object.fromEntries(defaultColumns.map(({key})=>[key,key])));
   const constants=input.constants??{};
   if(!fields||Array.isArray(fields)||typeof fields!=='object'||!constants||Array.isArray(constants)||typeof constants!=='object'||
      Object.entries(fields).some(([target,source])=>!combinedField(target)||!dataset.spec.columns.some(column=>column.key===source))||
      Object.entries(constants).some(([key,value])=>!combinedField(key)||!combinedValue(value)||Object.hasOwn(fields,key)))
    throw new Fault(400,'Invalid field mapping for '+input.dataset);
   if(pivot&&Object.keys(pivot.columns).some(key=>Object.hasOwn(fields,key)||Object.hasOwn(constants,key)||keyFields.includes(key)))
    throw new Fault(400,'Pivot measures must be distinct from mapped fields and matching keys.');
   if(dataset.kind==='chart'){
    if(pivot&&!(pivot.label==='series'&&pivot.value==='value'&&(Object.hasOwn(where,'category')||Object.entries(fields).some(([k,v])=>v==='category'&&keyFields.includes(k)))))
     throw new Fault(422,'Pivot chart series using value, and filter or key by category to keep periods distinct.');
    const missingKey=Object.entries(fields).find(([target,source])=>['series','category'].includes(source)&&!keyFields.includes(target));
    if(missingKey)throw new Fault(422,'Include '+missingKey[0]+' as a matching field to keep chart series and periods distinct');
   }
   for(const field of [...Object.keys(fields),...Object.keys(constants),...Object.keys(pivot?.columns??{})])columns.add(field);
   if(columns.size>30)throw new Fault(413,'A combined dataset supports up to 30 fields');
   let offset=0;
   do{
    const page=temporary?{rows:staged.extraction.rows,totalRows:staged.extraction.rows.length,nextOffset:null}:
     await this.query(user,id,{dataset:'uploaded-file',name:dataset.name,offset,limit:100},[materialize&&!acceptedOnly?await this.replay(user,id,dataset,state):dataset],materialize?state:undefined);
    if(page.totalRows>500)throw new Fault(413,'A combined input supports up to 500 rows');
    for(const sourceRow of page.rows){
     if(!Object.entries(where).every(([key,value])=>sourceRow[key]===value))continue;
     const pivotKey=pivot&&Object.keys(pivot.columns).find(key=>pivot.columns[key]===sourceRow[pivot.label]);
     if(pivot&&!pivotKey)continue;
     const mapping=pivotKey?{...fields,[pivotKey]:pivot.value}:fields;
     const values={...constants,...Object.fromEntries(Object.entries(mapping).map(([key,source])=>[key,
      source==='category'&&sourceRow.periodLabel?sourceRow.periodLabel:sourceRow[source]??null]))};
     if(keyFields.some(key=>!combinedValue(values[key])))throw new Fault(422,'Missing matching field in '+input.dataset+' at row '+sourceRow.source?.row);
     const key=JSON.stringify(keyFields.map(field=>values[field]));
     if(!rows.has(key))rows.set(key,{id:hash(key),keys:Object.fromEntries(keyFields.map(field=>[field,values[field]])),cells:{}});
     if(rows.size>2000)throw new Fault(413,'A combined dataset supports up to 2,000 rows');
     const row=rows.get(key);
     for(const [field,value] of Object.entries(values)){
      if(!combinedValue(value))continue;
      const sourceColumn=dataset.spec.columns.find(column=>column.key===mapping[field]);
      if(typeof value==='number'&&mapping[field]&&!keyFields.includes(field))numericFields.add(field);
      const measurement=dataset.kind==='chart'?(mapping[field]==='value'?sourceRow.measurement:null):sourceColumn?.measurement;
      const reported=dataset.kind==='chart'?(mapping[field]==='value'?sourceRow.sourceValue:undefined):
       measurement&&typeof value==='number'?value/measurement.scale:undefined;
      const reading={value,sourceField:mapping[field],measurement,reported,
       label:(mapping[field]==='value'?sourceRow.sourceLabel:undefined)??sourceColumn?.title??sourceColumn?.header??mapping[field],dataset:dataset.name,
       source:{...sourceRow.source,...(dataset.kind!=='chart'&&mapping[field]?{column:sourceColumn?.column}:{})}};
      const evidenceId=hash(JSON.stringify([dataset.name,sourceRow.id,field,value,measurement,sourceRow.source]));
      const cell=row.cells[field]??={accepted:null,readings:[]};
      if(!cell.readings.some(item=>item.id===evidenceId))cell.readings.push({id:evidenceId,...reading});
      if(cell.readings.length>40)throw new Fault(413,'Too many readings for one cell');
     }
    }
    if(page.nextOffset===offset)throw new Fault(413,'Source row exceeds combined dataset size limit');
    offset=page.nextOffset;
   }while(offset!==null);
  }
  if(inputs.length>1&&fileIds.size<2)throw new Fault(400,'Choose extracts from at least two different files');
  const oldRows=new Map((previous?.rows??[]).map(row=>[row.id,row]));
  for(const row of rows.values())for(const [field,cell] of Object.entries(row.cells)){
   const old=oldRows.get(row.id)?.cells[field];
   const signature=reading=>JSON.stringify([reading.value,reading.measurement?.unit,reading.measurement?.currency,
    reading.measurement?.unit==='number'?reading.measurement.sourceUnit?.trim().toLowerCase():undefined]);
   const unified=new Set(cell.readings.map(signature));
   const priorValues=new Set(old?.readings.map(signature)??[]);
   cell.conflict=unified.size>1;
   cell.accepted=cell.readings.some(item=>item.id===old?.accepted)?old.accepted:cell.conflict?null:cell.readings[0].id;
   if(old?.decision&&cell.accepted===old.accepted&&[...unified].every(value=>priorValues.has(value)))cell.decision=old.decision;
  }
  const bytes=Buffer.from(JSON.stringify({rows:[...rows.values()]}));
  if(bytes.length>8*1024*1024)throw new Fault(413,'Combined snapshot exceeds the evidence size limit');
  const summary={name,version:expectedVersion,rows:rows.size,newRows:[...rows.keys()].filter(key=>!oldRows.has(hash(key))).length,
   conflicts:[...rows.values()].reduce((count,row)=>count+Object.values(row.cells).filter(cell=>cell.conflict&&!cell.decision).length,0)};
  if(preview)return {status:'preview',...summary,guidance:'Apply this version if the user requested the extension and the mapping is clear. Conflicts remain reviewable.'};
  const snapshot=await this.objects.put(bytes,'application/json');
  if(materialize)return {...prior,snapshot,analysisDependencies,capturedAt:new Date().toISOString()};
  const inputSnapshot=staged?await this.objects.put(Buffer.from(JSON.stringify(staged.extraction)),'application/json'):null;
  return this.store.recordTransaction(id,user,async c=>{
   const current=await this.state(user,id,'edit',c);
   if((current.datasets.find(item=>item.name===name)?.version??0)!==expectedVersion||
      [...versions].some(([source,version])=>current.datasets.find(item=>item.name===source)?.version!==version))
    throw new Fault(409,'A dataset changed. Reload before combining again.');
   if(staged&&(current.datasets.some(item=>item.name===staged.dataset.name)||!current.files.some(file=>file.id===staged.dataset.fileId)))
    throw new Fault(409,'The uploaded file or its extract changed. Preview again.');
   if(current.datasets.length+Number(!prior)+Number(!!staged)>20)throw new Fault(413,'A Spark can hold up to 20 extracted datasets');
   const inputDataset=staged?{...staged.dataset,version:nextDatasetVersion(current),snapshot:inputSnapshot}:null;
   const dataset={name,kind:'combined',mode:'snapshot',fileIds:[...fileIds],analysisDependencies,version:inputDataset?inputDataset.version+1:nextDatasetVersion(current),
    capturedAt:new Date().toISOString(),spec:{keyFields,inputs,columns:[...columns].map(key=>numericFields.has(key)?{key,type:'number'}:{key})}};
   await this.writeDatasets(user,id,current,{...current,datasetVersion:dataset.version,
    datasets:[...current.datasets.filter(item=>item.name!==name),...(inputDataset?[inputDataset]:[]),{...dataset,snapshot}]},c);
   return staged?{status:'saved',...summary,...dataset,guidance:'Query the same dataset name. Open Review combined data to inspect changes or resolve conflicts.'}:dataset;
  });
 }
 async extractionPlan(user,id,input={}){
  await this.state(user,id,input.action&&input.action!=='inspect'?'edit':'view');
  const key='extraction-plan:'+id;
  if(!input.action||input.action==='inspect'){
   const visible=await this.state(user,id);
   if(!visible.files.length)return null;
   return await this.store.recordRead('operation','',key)??null;
  }
  return this.store.recordTransaction(id,user,async c=>{
   const state=await this.state(user,id,'edit',c);
   const prior=await this.store.recordRead('operation','',key,c);
   if(input.expectedVersion!==(prior?.version??0))throw new Fault(409,'Extraction plan changed. Inspect it before updating.');
   let plan=structuredClone(prior);
   if(input.action==='start'){
    if(typeof input.brief!=='string'||!input.brief.trim()||input.brief.length>3000||
     !validChartName(input.target)||!Array.isArray(input.fields)||!whole(input.fields.length,1,12)||
     input.fields.some(field=>!validChartName(field.id)||typeof field.label!=='string'||!field.label.trim()||field.label.length>160)||
     new Set(input.fields.map(field=>field.id)).size!==input.fields.length||
     !Array.isArray(input.sources)||!whole(input.sources.length,1,50)||new Set(input.sources.map(source=>source.fileId)).size!==input.sources.length||
     input.sources.some(source=>!state.files.some(file=>file.id===source.fileId)||typeof source.subject!=='string'||!source.subject.trim()||source.subject.length>160))
     throw new Fault(400,'Provide a brief, target dataset, distinct fields and uploaded sources with subject labels.');
    plan={brief:input.brief,target:input.target,fields:input.fields.map(({id,label})=>({id,label})),
     sources:input.sources.map(({fileId,subject})=>({fileId,subject})),coverage:input.fields.flatMap(field=>input.sources.map(source=>({
      fieldId:field.id,fileId:source.fileId,status:'not-searched',searches:[],captures:[],reason:null
     })))};
   }else{
    if(!plan)throw new Fault(409,'Start an extraction plan first.');
    const cell=plan.coverage.find(cell=>cell.fieldId===input.fieldId&&cell.fileId===input.fileId);
    if(!cell)throw new Fault(400,'Choose a planned field and source.');
    if(input.action!=='resolve'||!['incompatible','unavailable'].includes(input.status)||
      typeof input.reason!=='string'||!input.reason.trim()||input.reason.length>500)
     throw new Fault(400,'Choose a coverage outcome and explain its evidence.');
    if(!cell.searches.length)throw new Fault(409,'Search for this field before declaring a gap.');
    if(cell.searches.some(search=>search.readable)&&!cell.captures.length)
     throw new Fault(409,'Inspect the readable candidate before resolving this field as unavailable or incompatible.');
    if(input.status==='unavailable'&&cell.captures.some(capture=>capture.saved))throw new Fault(409,'This field has a saved capture. Map it or explain an incompatibility.');
    cell.status=input.status;cell.reason=input.reason;
   }
   plan.version=(prior?.version??0)+1;plan.updatedAt=new Date().toISOString();
   await this.store.recordWrite('operation','',key,plan,c);
   return plan;
  });
 }
 async extractionEvidence(user,id,{fieldId,fileId,search,capture}){
  if(!fieldId)return;
  const key='extraction-plan:'+id;
  return this.store.recordTransaction(id,user,async c=>{
   await this.state(user,id,'edit',c);
   const plan=await this.store.recordRead('operation','',key,c);
   const cell=plan?.coverage.find(cell=>cell.fieldId===fieldId&&cell.fileId===fileId);
   if(!cell)return {recorded:false,guidance:'The optional fieldId does not match an extraction-plan field for this file. The tool result is available. Omit fieldId for standalone acquisition, or inspect plan_file_extraction for valid field IDs.'};
   if(search){
    cell.searches.push(search);cell.searches=cell.searches.slice(-10);
    cell.status='searched';
   }
   if(capture){
    cell.captures.push(capture);cell.captures=cell.captures.slice(-10);
    cell.status=capture.saved?'captured':capture.readable?'candidate':'capture-failed';
   }
   cell.reason=null;plan.version++;plan.updatedAt=new Date().toISOString();
   await this.store.recordWrite('operation','',key,plan,c);
   return plan;
  });
 }
 async saveComparison(user,id,{name='report_comparison',plan,materialize=false,inventory,acceptedOnly=false}){
  if(!validChartName(name))throw new Fault(400,'Choose a valid comparison dataset name');
  const state=inventory??await this.state(user,id,materialize?'view':'edit');
  const prior=state.datasets.find(dataset=>dataset.name===name);
  if(prior&&(!prior.comparison||prior.kind!=='combined'))throw new Fault(409,'Choose another comparison dataset name');
  const extraction=materialize?null:await this.extractionPlan(user,id);
  const previous=prior?JSON.parse((await this.objects.get(prior.snapshot)).toString()):null;
  const rows=[],versions=new Map(),fileIds=new Set();
  for(const measure of plan.measures)for(const cell of measure.cells){
   fileIds.add(cell.fileId);
   const keys={measure:measure.label,period:measure.period,subject:(plan.sourceSubjects??extraction?.sources)?.find(source=>source.fileId===cell.fileId)?.subject??cell.fileId};
   const values={...keys,basis:cell.basis,value:null,display:null,unit:cell.unit??null,currency:cell.currency??null};
   let source={fileId:cell.fileId};
   let measurement,denominatorSource,reported;
   if(!cell.gap){
    const dataset=state.datasets.find(item=>item.name===cell.dataset&&item.version===cell.version&&!item.flagged);
    if(!dataset)throw new Fault(409,'A comparison source changed. Verify the plan again.');
    versions.set(dataset.name,dataset.version);
    const sourceDataset=materialize&&!acceptedOnly?await this.replay(user,id,dataset,state):dataset;
    const page=await this.query(user,id,cell.query,[sourceDataset],acceptedOnly?state:undefined);
    const point=page.rows[0];
    if(!point)throw new Fault(409,'A comparison reading is unavailable. Verify the plan again.');
    Object.assign(values,{value:point.value,display:point.display,unit:point.unit,currency:point.currency});
    source=point.source;denominatorSource=point.denominatorSource;reported=point.sourceValue;
    measurement=point.measurement??{unit:point.unit,currency:point.currency,scale:1,sourceUnit:point.unit};
   }
   const rowId=hash(JSON.stringify(keys));
   rows.push({id:rowId,keys,cells:Object.fromEntries(Object.entries(values).filter(([key])=>!Object.hasOwn(keys,key)).map(([key,value])=>{
    const reading={id:hash(JSON.stringify([rowId,key,value,source])),value,source,dataset:cell.dataset,
     label:cell.series,...(key==='value'?{measurement,reported,denominatorSource,derivation:cell.denominator?{operation:'ratio-percent',numerator:cell.series,denominator:cell.denominator,dataset:cell.dataset,version:cell.version}:null}:{}),basis:cell.basis};
    const old=previous?.rows.find(row=>row.id===rowId)?.cells[key];
    return [key,{accepted:reading.id,conflict:false,readings:[reading],
     ...(old?.decision&&old.accepted===reading.id?{decision:old.decision}:{})}];
   }))});
  }
  const snapshot=await this.objects.put(Buffer.from(JSON.stringify({rows})),'application/json');
  if(materialize)return {...prior,snapshot,comparisonPlan:{...plan,sourceSubjects:plan.sourceSubjects??extraction?.sources},capturedAt:new Date().toISOString()};
  return this.store.recordTransaction(id,user,async c=>{
   const current=await this.state(user,id,'edit',c);
   if((current.datasets.find(dataset=>dataset.name===name)?.version??0)!==(prior?.version??0)||
      [...versions].some(([name,version])=>!current.datasets.some(dataset=>dataset.name===name&&dataset.version===version)))
    throw new Fault(409,'A comparison source changed while saving.');
   if(!prior&&current.datasets.length>=20)throw new Fault(413,'A Spark can hold up to 20 extracted datasets');
   const dataset={name,kind:'combined',comparison:true,mode:'snapshot',version:nextDatasetVersion(current),
    fileIds:[...fileIds],comparisonPlan:{...plan,sourceSubjects:plan.sourceSubjects??extraction?.sources},capturedAt:new Date().toISOString(),spec:{keyFields:['measure','period','subject'],
     inputs:[...versions.keys()].map(dataset=>({dataset})),columns:Object.keys({...rows[0].keys,...rows[0].cells}).map(key=>({key}))},snapshot};
   if(extraction&&extraction.target===name){
    const key='extraction-plan:'+id;
    const latest=await this.store.recordRead('operation','',key,c);
    if(latest?.version!==extraction.version)throw new Fault(409,'Extraction plan changed during save.');
    for(const measure of plan.measures)for(const cell of measure.cells){
     const field=latest.fields.find(field=>field.id===measure.fieldId||field.label===measure.label);
     const coverage=latest.coverage.find(item=>item.fieldId===field?.id&&item.fileId===cell.fileId);
     if(coverage&&!cell.gap){
      coverage.status='mapped';coverage.mapping={dataset:cell.dataset,version:cell.version,series:cell.series,period:measure.period,
       ...(cell.denominator?{denominator:cell.denominator}:{})};
     }
    }
    latest.version++;latest.datasetVersion=dataset.version;latest.updatedAt=dataset.capturedAt;
    await this.store.recordWrite('operation','',key,latest,c);
   }
   await this.writeDatasets(user,id,current,{...current,datasetVersion:dataset.version,
    datasets:[...current.datasets.filter(item=>item.name!==name),dataset]},c);
   const {snapshot:_,...publicDataset}=dataset;
   return publicDataset;
  });
 }
 async reviewCombined(user,id,input){
  const {name,offset=0,limit=15,fileId,conflicts=false,rowId,field,readingId,expectedVersion}=input;
  if(!validChartName(name)||!whole(offset,0,2000)||!whole(limit,1,100)||typeof conflicts!=='boolean')throw new Fault(400,'Choose a combined dataset');
  const state=await this.state(user,id,'edit');
  const dataset=state.datasets.find(item=>item.name===name&&item.kind==='combined');
  if(!dataset)throw new Fault(404,'Combined dataset unavailable');
  for(const source of dataset.fileIds)this.file(state,source);
  const result=JSON.parse((await this.objects.get(dataset.snapshot)).toString());
  if(readingId!==undefined){
   if(dataset.version!==expectedVersion)throw new Fault(409,'Dataset changed. Reload before applying a review decision.');
   const cell=result.rows.find(row=>row.id===rowId)?.cells[field];
   if(!cell?.readings?.some(item=>item.id===readingId))throw new Fault(400,'Choose a reading from this cell');
   cell.accepted=readingId;cell.decision={user,at:new Date().toISOString()};
   const snapshot=await this.objects.put(Buffer.from(JSON.stringify(result)),'application/json');
   return this.store.recordTransaction(id,user,async c=>{
    const current=await this.state(user,id,'edit',c);
    if(current.datasets.find(item=>item.name===name)?.version!==expectedVersion)throw new Fault(409,'Dataset changed. Reload before applying a review decision.');
    const version=nextDatasetVersion(current);
    await this.writeDatasets(user,id,current,{...current,datasetVersion:version,
     datasets:current.datasets.map(item=>item.name===name?{...item,version,snapshot}:item)},c);
    return {version};
   });
  }
  const filtered=result.rows.filter(row=>Object.values(row.cells).some(cell=>
   (!conflicts||(cell.conflict&&!cell.decision))&&(!fileId||cell.readings.some(item=>item.source?.fileId===fileId))));
  const rows=boundedPreview(filtered.slice(offset),limit,512*1024);
  if(!rows.length&&offset<filtered.length)throw new Fault(413,'A row exceeds the review response limit');
  return {name,version:dataset.version,columns:dataset.spec.columns,rows,totalRows:filtered.length,
   nextOffset:offset+rows.length<filtered.length?offset+rows.length:null};
 }
 async upgradeRecipes(user,id,inventory){
  const datasets=[];
  for(const dataset of inventory.datasets){
   const file=inventory.files.find(file=>file.id===dataset.fileId);
   if(dataset.kind==='chart'&&!dataset.recipe&&dataset.textRegion&&file){
    datasets.push({...dataset,recipe:{format:1,method:'pdf-text',fileHash:file.original.sha256,
     page:dataset.spec.section,textRegion:dataset.textRegion,parserVersion:'pdf-table-v1',reviewed:dataset.snapshot}});
   }else datasets.push(dataset);
  }
  for(let index=0;index<datasets.length;index++){
   const dataset=datasets[index];
   if(!dataset.comparison||dataset.comparisonPlan)continue;
   const stored=JSON.parse((await this.objects.get(dataset.snapshot)).toString());
   const measures=new Map(),sourceIds=new Set(),sourceSubjects=new Map();
   let valid=true;
   for(const row of stored.rows){
    const valueCell=row.cells.value,reading=valueCell?.readings.find(reading=>reading.id===valueCell.accepted);
    const fileId=reading?.source?.fileId;
    if(!fileId){valid=false;break}
    sourceIds.add(fileId);sourceSubjects.set(fileId,{fileId,subject:row.keys.subject});
    const key=JSON.stringify([row.keys.measure,row.keys.period]);
    if(!measures.has(key))measures.set(key,{label:row.keys.measure,period:row.keys.period,cells:[]});
    const basis=row.cells.basis?.readings.find(reading=>reading.id===row.cells.basis.accepted)?.value??'Retained reviewed mapping';
    if(reading.value===null){measures.get(key).cells.push({fileId,basis,gap:true});continue}
    const source=datasets.find(source=>source.name===reading.dataset&&source.kind==='chart');
    if(!source||reading.derivation){valid=false;break}
    const snapshot=JSON.parse((await this.objects.get(source.snapshot)).toString());
    const groups=snapshot.series??chartSeries(snapshot.rows);
    const match=groups.find(group=>group.label===reading.label)?.entries.find(point=>
     (snapshot.periodUnit==='year'&&/^\d{2}$/.test(point.period)?'20'+point.period:point.period)===row.keys.period);
    if(match?.value!==reading.value){valid=false;break}
    measures.get(key).cells.push({fileId,basis,dataset:source.name,version:source.version,series:reading.label,
     query:{dataset:'uploaded-file',name:source.name,shape:'comparison',series:reading.label,period:row.keys.period}});
   }
   if(valid&&sourceIds.size>1)datasets[index]={...dataset,comparisonPlan:{sourceIds:[...sourceIds],sourceSubjects:[...sourceSubjects.values()],measures:[...measures.values()]}};
  }
  return {...inventory,datasets};
 }
 replayable(dataset,datasets){
  if(dataset.kind==='analysis')return !!this.analyses&&!!dataset.recipe?.file;
  if(dataset.kind==='combined')return !!dataset.comparisonPlan||!dataset.comparison&&dataset.spec.inputs.every(input=>{
   const source=datasets.find(item=>item.name===input.dataset&&item.kind!=='combined');
   return source&&this.replayable(source,datasets);
  });
  return dataset.kind!=='chart'||!!dataset.recipe||!!dataset.textRegion;
 }
 async replay(user,id,dataset,inventory,{acceptedOnly=false}={}){
  if(dataset.kind==='provisional'){await this.objects.get(dataset.snapshot);return dataset}
  if(!this.replayable(dataset,inventory.datasets))throw new Fault(409,'Review the extraction recipe for '+dataset.name+' before using Live.');
  if(dataset.kind==='analysis')return this.analyses.materialize(user,id,dataset,inventory,{acceptedOnly});
  if(dataset.kind==='combined'&&dataset.spec.inputs.some(input=>inventory.datasets.find(item=>item.name===input.dataset)?.kind==='analysis'))return this.replayDataset(user,id,dataset,inventory,{acceptedOnly});
  const key=hash(JSON.stringify([user,id,acceptedOnly,dataset,inventory.files.map(file=>[file.id,file.original.sha256]),dataset.kind==='combined'?inventory.datasets.map(input=>[input.name,input.version,input.snapshot]):null]));
  if(this.replays.has(key))return this.replays.get(key);
  const pending=this.replayDataset(user,id,dataset,inventory,{acceptedOnly});
  this.replays.set(key,pending);
  try{return await pending}catch(error){this.replays.delete(key);throw error}
  finally{if(this.replays.size>100)this.replays.delete(this.replays.keys().next().value)}
 }
 async replayDataset(user,id,dataset,inventory,{acceptedOnly=false}={}){
  if(dataset.kind==='combined'){
   for(const input of acceptedOnly?[]:dataset.spec.inputs){
    const source=inventory.datasets.find(item=>item.name===input.dataset);
    if(!source)throw new Fault(409,'Missing combined dataset input '+input.dataset);
    await this.replay(user,id,source,inventory);
   }
   if(dataset.comparisonPlan){
    const plan=structuredClone(dataset.comparisonPlan);
    for(const measure of plan.measures)for(const cell of measure.cells){
     if(!cell.gap)cell.version=inventory.datasets.find(input=>input.name===cell.dataset)?.version;
    }
    return this.saveComparison(user,id,{name:dataset.name,plan,materialize:true,inventory,acceptedOnly});
   }
   return this.compose(user,id,{name:dataset.name,expectedVersion:dataset.version,...dataset.spec},{materialize:true,inventory,acceptedOnly});
  }
  const file=this.file(inventory,dataset.fileId);
  if(dataset.recipe?.fileHash&&dataset.recipe.fileHash!==file.original.sha256)
   throw new Fault(409,'The source binding changed. Review the extraction recipe.');
  if(dataset.kind!=='chart'){
   const result=extractRows(await this.content(file),dataset.spec,file);
   if(result.status!=='ready')throw new Fault(422,'Extraction needs review for '+dataset.name);
   return {...dataset,snapshot:await this.objects.put(Buffer.from(JSON.stringify(result)),'application/json')};
  }
  if(dataset.recipe?.method==='vision-cache'){
   await this.objects.get(dataset.recipe.reviewed);
   return dataset;
  }
  const selection=await this.readScope.run(true,()=>this.selectPdfTable(user,id,{
   fileId:dataset.fileId,page:dataset.spec.section,region:dataset.textRegion??dataset.recipe?.textRegion}));
  if(selection.assessment?.status!=='readable')throw new Fault(422,'The saved PDF selection is no longer readable.');
  // Reviewed labels, unit choices and cell edits are the accepted overlay for this immutable file/recipe revision.
  await this.objects.get(dataset.snapshot);
  return dataset;
 }
 async catalogue(user,id,pinned){
  const state=await this.state(user,id);
  const artefact=await this.store.artefact(id);
  const policy=artefact?.releaseId?artefact.uploadedDataPolicy:state.dataPolicy;
  if(policy?.sharing==='personal'&&artefact?.owner&&artefact.owner!==user)return [];
  const datasets=pinned??(policy?.mode==='snapshot'?policy.datasets:state.datasets)??state.datasets;
  const upgraded=await this.upgradeRecipes(user,id,{...state,datasets});
  const catalogue=[];
  for(const dataset of datasets.filter(dataset=>!dataset.flagged)){
   let page;try{page=await this.query(user,id,{dataset:'uploaded-file',name:dataset.name,limit:1},pinned)}catch(error){if(['analysis','combined'].includes(dataset.kind)&&[401,403,404].includes(error.status))continue;throw error}
   const sample=page.rows[0]??{};
   const columns=new Map(dataset.spec.columns.map(column=>[column.key,column]));
   for(const key of Object.keys(sample))if(!columns.has(key))columns.set(key,{key});
   const properties=Object.fromEntries([...columns.values()].map(column=>{
    const value=sample[column.key];
    const inferred=value!==null?typeof value:'string';
    const type=column.type??(dataset.kind==='combined'&&column.key==='value'?'number':
     ['number','boolean','object'].includes(inferred)?inferred:'string');
    return [column.key,{type,...(column.title?{description:column.title}:{})}];
   }));
   const schema={type:'object',properties};

   catalogue.push({id:hash(id+'|'+dataset.name),name:dataset.name,type:'@file:'+dataset.name,origin:dataset.kind??'file',
    schema,schemaVersion:dataset.recipe?.format??1,version:dataset.version,mode:policy?.mode??dataset.mode,
    scope:policy?.sharing??'shared',provisionalEvidence:provisionalSources(dataset,datasets),recordCount:page.totalRows,dataBytes:dataset.snapshot?.bytes??0,
    capturedAt:policy?.capturedAt??dataset.capturedAt,dataRevision:policy?.version??dataset.version,canLive:this.replayable(upgraded.datasets.find(item=>item.name===dataset.name),upgraded.datasets),sources:dataset.fileIds??(dataset.fileId?[dataset.fileId]:[])});
  }
  return catalogue;
 }
 async query(user,id,input,pinned,acceptedInventory,withCellEvidence=false,warningPage=null) {
  const comparison=input?.shape==='comparison';
  const queryError=uploadedQueryError(input);if(queryError)throw new Fault(400,queryError);
  const authorizedState = await this.state(user,id);
  const state=acceptedInventory??authorizedState;
  const artefact=await this.store.artefact(id);
  const policy=artefact?.releaseId?artefact.uploadedDataPolicy:state.dataPolicy;
  if(policy?.sharing==='personal'&&artefact?.owner&&artefact.owner!==user)
   throw new Fault(403,'This Spark’s uploaded datasets are private to its owner.');
  const definitions=pinned??(policy?.mode==='snapshot'?policy.datasets:state.datasets)??state.datasets;
  let dataset = definitions.find(item => item.name === input.name);
  if(!dataset) throw new Fault(404,'Uploaded dataset unavailable in this Spark');
  if(policy?.mode==='live'&&!acceptedInventory)dataset=await this.replay(user,id,dataset,{...state,
   files:artefact?.releaseId?artefact.uploadedFiles??state.files:state.files,datasets:definitions});
  const provisionalEvidence=provisionalSources(dataset,definitions);
  if(dataset.kind==='provisional'){
   if(input.shape)throw new Fault(400,'Provisional datasets return flat rows.');
   const result=JSON.parse((await this.objects.get(dataset.snapshot)).toString()),offset=input.offset??0,rows=boundedPreview(result.rows.slice(offset),input.limit??25,512*1024);
   return {rows,totalRows:result.rows.length,complete:offset===0&&rows.length===result.rows.length,nextOffset:offset+rows.length<result.rows.length?offset+rows.length:null,provenance:{provisionalEvidence,type:'uploaded-file',recipeVersion:dataset.version,dataRevision:policy?.version??dataset.version,dataMode:policy?.mode??'snapshot',capturedAt:dataset.capturedAt,status:'provisional',warnings:result.warnings,columns:dataset.spec.columns}};
  }
  if(dataset.kind==='analysis'){
   if(input.shape)throw new Fault(400,'Analysis datasets return flat rows.');
   await this.analyses.verify(user,id,dataset.manifest,state);
   const result=JSON.parse((await this.objects.get(dataset.snapshot)).toString()),offset=input.offset??0;
   const rows=boundedPreview(result.rows.slice(offset),input.limit??25,512*1024);
   if(!rows.length&&offset<result.rows.length)throw new Fault(413,'Analysis row exceeds the response limit.');
   return {rows,totalRows:result.rows.length,complete:offset===0&&rows.length===result.rows.length,nextOffset:offset+rows.length<result.rows.length?offset+rows.length:null,
    provenance:{provisionalEvidence,type:'python-analysis',recipeVersion:dataset.recipe.version,dataRevision:policy?.version??dataset.version,dataMode:policy?.mode??dataset.mode,
     capturedAt:policy?.capturedAt??dataset.capturedAt,status:'ready',warnings:[],columns:dataset.spec.columns,
     acceptance:{status:dataset.acceptance?.status??'unchecked',passed:dataset.acceptance?.results?.filter(result=>result.passed).length??0,total:dataset.acceptance?.results?.length??0},analysis:{name:dataset.name,version:dataset.recipe.version,path:dataset.recipe.path,runtime:dataset.recipe.runtime,inputNames:dataset.recipe.inputs.map(input=>input.name)}}};
  }
  if(dataset.kind==='combined'){
   if(input.shape)throw new Fault(400,'Combined datasets return flat rows');
   for(const manifest of dataset.analysisDependencies??[])await this.analyses.verify(user,id,manifest,state);
   for(const fileId of dataset.fileIds)this.file(policy?.files&&!acceptedInventory?{...state,files:policy.files}:state,fileId,!!pinned);
   const result=JSON.parse((await this.objects.get(dataset.snapshot)).toString());
   if(!pinned&&!policy&&(await this.state(user,id)).datasets.find(item=>item.name===dataset.name)?.version!==dataset.version)
    throw new Fault(409,'Dataset changed during this read. Reload and try again.');
   const offset=input.offset??0,totalRows=result.rows.length;
   const limit=input.limit??25;
   const selectedRows=result.rows.slice(offset,offset+limit);
   const rows=boundedPreview(selectedRows.map(row=>{
    const accepted={id:row.id,...Object.fromEntries(dataset.spec.columns.map(({key})=>{
     const cell=row.cells[key];return [key,row.keys[key]??cell?.readings.find(item=>item.id===cell.accepted)?.value??null];
    }))};
    if(withCellEvidence){
     accepted.unresolvedFields=Object.keys(row.cells).filter(key=>row.cells[key].conflict&&!row.cells[key].accepted);
     accepted.sourceFileIds=[...new Set(Object.values(row.cells).flatMap(cell=>cell.readings.map(r=>r.source?.fileId)).filter(Boolean))];
     accepted.cellEvidence=Object.fromEntries(Object.entries(row.cells).map(([key,cell])=>{
      const reading=cell.readings.find(item=>item.id===cell.accepted);
      return [key,reading?{fileId:reading.source?.fileId,field:reading.sourceField,measurement:reading.measurement}:null];
     }));
    }
    if(dataset.comparison){
     const valueCell=row.cells.value;
     const reading=valueCell?.readings.find(item=>item.id===valueCell.accepted);
     const measurement={...(reading?.measurement??{unit:accepted.unit,currency:accepted.currency})};
     if(!measurement.currency&&!measurement.sourceUnit?.match(/[$€£¥]/)){
      const symbol=typeof accepted.display==='string'?accepted.display.match(/[$€£¥]/)?.[0]:null;
      if(symbol)measurement.sourceUnit=(measurement.sourceUnit??'')+' '+symbol;
     }
     accepted.display=formatComparisonValue(accepted.value,measurement);
    }
    return accepted;
   }),limit,512*1024);
   if(!rows.length&&offset<totalRows)throw new Fault(413,'A row exceeds the query response limit');
   if(!pinned&&policy?.mode==='live'&&(await this.state(user,id)).datasetVersion!==state.datasetVersion)
    throw new Fault(409,'File datasets changed during this read. Reload and try again.');
   const measurements={};
   for(const row of selectedRows.slice(0,rows.length)){
    const fields={};
    for(const [field,cell] of Object.entries(row.cells)){
     const reading=cell.readings.find(item=>item.id===cell.accepted);
     if(reading?.measurement)fields[field]=reading.measurement;
    }
    if(Object.keys(fields).length)measurements[row.id]=fields;
   }
   return {rows,totalRows,complete:offset===0&&rows.length===totalRows,nextOffset:offset+rows.length<totalRows?offset+rows.length:null,
    provenance:{provisionalEvidence,...(Object.keys(measurements).length?{measurements}:{}),type:'uploaded-file',recipeVersion:dataset.version,dataRevision:policy?.version??dataset.version,dataMode:policy?.mode??'snapshot',capturedAt:policy?.capturedAt??dataset.capturedAt,status:'ready',warnings:[]}};
  }
  const file = this.file(policy?.files&&!acceptedInventory?{...state,files:policy.files}:state,dataset.fileId,!!pinned);
  const result = dataset.snapshot ? JSON.parse((await this.objects.get(dataset.snapshot)).toString()) :
   extractRows(await this.content(file),dataset.spec,file);
  const warningCount=Math.max(result.invalidCells??0,result.warnings?.length??0);
  if(warningPage){
   const {offset,version}=warningPage,limit=8;
   if(!whole(offset,0,2560000)||version!==dataset.version)throw new Fault(409,'Reload the dataset to review its current warnings.');
   let warnings=(result.warnings??[]).slice(offset,offset+limit);
   if(offset+warnings.length<Math.min(offset+limit,warningCount)){
    // Older snapshots retain a bounded sample. Replay their own parsing semantics and recipe.
    warnings=extractRows(await this.content(file),dataset.spec,file,{
     warningOffset:offset,warningLimit:limit,dashIsMissing:result.warningFormat===2
    }).warnings;
   }
   const positions=new Map(result.rows?.map((r,i)=>[r.source?.row,i]));
   return {total:warningCount,warnings:warnings.map(w=>typeof w==='object'&&w?.row?{
    ...w,resultOffset:w.resultOffset??positions.get(w.row),field:w.field??dataset.spec.columns.find(c=>c.column===w.column)?.key
   }:w)};
  }
  const current = await this.state(user,id);
  if(!pinned && !policy && current.datasets.find(item => item.name === input.name)?.version !== dataset.version)
   throw new Fault(409,'Dataset changed during this read. Reload and try again.');
  if(input.shape&&dataset.kind!=='chart')throw new Fault(400,'Series queries require a chart snapshot');
  const periodLabel=period=>result.periodUnit==='year'&&/^\d{2}$/.test(period)?'20'+period:period;
  const series=dataset.kind==='chart'?(result.series??chartSeries(result.rows)).map(group=>({...group,entries:group.entries.map(point=>({
   ...point,periodLabel:periodLabel(point.period)
  }))})):null;
  const entries=comparison?[comparisonReading(series,input)].filter(Boolean):input.shape==='series'?series:result.rows
   ?(series?result.rows.map(point=>({...point,periodLabel:periodLabel(point.category)})):result.rows)
   :series.flatMap(({label,entries})=>entries.map(({period,...point})=>({...point,series:label,category:period})));
  const offset=input.offset??0, rows=boundedPreview(entries.slice(offset),input.limit??25,512*1024);
  if(!pinned&&policy?.mode==='live'&&(await this.state(user,id)).datasetVersion!==state.datasetVersion)
   throw new Fault(409,'File datasets changed during this read. Reload and try again.');
  return {rows,totalRows:entries.length,complete:offset===0&&rows.length===entries.length,nextOffset:offset+rows.length<entries.length?offset+rows.length:null,
   provenance:{provisionalEvidence,type:'uploaded-file',file:describe(file),recipeVersion:dataset.version,dataMode:policy?.mode??dataset.mode,
    capturedAt:policy?.capturedAt??dataset.capturedAt,dataRevision:policy?.version??dataset.version,status:result.status,warnings:result.warnings,warningCount,columns:dataset.spec.columns,
    ...(dataset.kind==='chart'?{footnotes:result.footnotes??[],noteRows:result.noteRows??[],periodUnit:result.periodUnit??null}:{} )}};
 }
}

export function preferredPdfTableRegion(region,regions){
 const [x,y,w,h]=region;
 const grid=regions.find(item=>{
  if(item.signal!=='column-grid')return false;
  const [left,top,width,height]=item.region;
  return Math.abs(left-x)<=16&&Math.abs(top-y)<=16&&Math.abs(top+height-y-h)<=32&&left+width>x+w+12;
 });
 return grid?.region??region;
}

export function pdfTableContext(region,rows){
 const [left,top,width,height]=region,right=left+width,bottom=top+height;
 const lines=rows.flatMap(({cells})=>{
  const enclosed=cells.filter(({box:[x,,w]})=>x>=left-12&&x+w<=right+12);
  if(!enclosed.length)return [];
  const label=enclosed.map(cell=>cell.text.trim()).filter(Boolean).join(' ');
  const box=pdfCellBounds(enclosed.map(cell=>cell.box));
  return box&&label?[{label,box}]:[];
 }).sort((a,b)=>a.box[1]-b.box[1]);
 const caption=lines.filter(({label,box:[x,y,,h]})=>{
  const gap=top-y-h,letters=label.replace(/[^a-z]/gi,'');
  return gap>=-3&&gap<=24&&x<=left+width*0.5&&label.length<=120&&letters.length>=5&&
   (/^(?:table\b|schedule\b|consolidated statements\b)/i.test(label)||
    (letters===letters.toUpperCase()&&label.split(/\s+/).length<=12));
 }).at(-1);
 const notes=[];
 let noteBottom=bottom;
 for(const line of lines){
  const [,y,,h]=line.box;
  if(y<bottom-3)continue;
  if(y-noteBottom>(notes.length?15:38))break;
  if(!/^(?:\([a-z0-9]{1,3}\)|\[[a-z0-9]{1,3}\]|[*†‡]|notes?:|see accompanying notes\b)\s*/i.test(line.label))continue;
  notes.push(line);noteBottom=y+h;
  if(notes.length>=6)break;
 }
 const expanded=pdfCellBounds([region,...(caption?[caption.box]:[]),...notes.map(line=>line.box)]);
 return {region:caption||notes.length?expanded??region:region,captureRegion:region,
  ...(caption?{caption:caption.label}:{}),...(notes.length?{footnotes:notes.map(line=>line.label)}:{})};
}

const pdfTextKey=value=>value.trim().replace(/\s+/g,' ');
const pdfCells=value=>value.trim().split(/\s{2,}/);

const dateColumns=cells=>cells.filter(cell=>/^(?:\d{4}-\d{2}-\d{2}|\d{1,2}([./-])\d{1,2}\1\d{4})$/.test(cell.text?.trim()??''));

// Use the horizontal position of each date to exclude notes and neighbouring tables.
export function datedPdfSelection(rows,picks){
 const chosen=new Map(picks.map(p=>[p.row,new Set(p.columns)]));
 const selected=rows.filter(r=>chosen.has(r.row)).map(r=>({...r,cells:r.cells.filter(c=>chosen.get(r.row).has(c.column))}));
 const headers=selected.filter(r=>dateColumns(r.cells).length>=2);
 if(headers.length!==1)return null;
 const header=headers[0],dates=dateColumns(header.cells);
 if(new Set(dates.map(c=>c.text)).size!==dates.length)return null;
 const center=c=>c.box[0]+c.box[2]/2;
 const spacing=Math.min(...dates.slice(1).map((c,i)=>center(c)-center(dates[i])));
 if(spacing<=0)return null;
 const heading=header.cells.filter(c=>center(c)<center(dates[0])).map(c=>c.text).join(' ');
 const points=[];
 for(const row of selected.filter(r=>r.row>header.row)){
  const label=row.cells.filter(c=>center(c)<center(dates[0])-spacing/2).map(c=>c.text).join(' ').trim();
  if(!label)continue;
  const values=dates.map(date=>row.cells.filter(c=>Math.abs(center(c)-center(date))<spacing/2));
  if(values.some(v=>v.length!==1||!pdfNumber(v[0].text)&&!pdfBlank(v[0].text)))continue;
  const measurement=pdfMeasurement(label,heading);
  if(measurement&&/per share/i.test(label)){measurement.scale=1;measurement.unit='currency-per-share';measurement.sourceUnit=(measurement.currency??'currency')+' per share'}
  for(const [i,cells] of values.entries()){
   const raw=cells[0].text,sourceValue=pdfBlank(raw)?null:Number(raw.replaceAll(',','').replace(/^\((.*)\)$/,'-$1'));
   points.push({series:label,category:dates[i].text,sourcePeriod:dates[i].text,sourceRow:row.row,...(sourceValue===null?{}:{sourceValue}),
    sourceLabel:label,value:sourceValue===null?null:sourceValue*(measurement?.scale??1),method:'text',quality:sourceValue===null?'unresolved':'exact',...(measurement?{measurement}:{})});
  }
 }
 return points.length&&points.length<=150?{points,noteRows:selected.map(r=>r.row)}:null;
}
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

function alignedPdfRegions(rows){
 const groups=[];
 let group=[];
 const numeric=cell=>/^(?:[$£€]\s*)?[-(]?\d[\d,.]*\)?%?$/.test(cell.text.trim());
 const flush=()=>{
  if(group.length>=3){
   const region=pdfCellBounds(group.flatMap(row=>row.cells.map(cell=>cell.box)));
   if(region)groups.push({signal:'aligned-columns',region});
  }
  group=[];
 };
 for(const row of rows){
  const values=row.cells.filter(numeric);
  if(values.length<2||row.cells.every(numeric)){flush();continue}
  const positions=values.map(({box:[x,,width]})=>x+width);
  const top=values[0].box[1],prior=group.at(-1);
  if(prior&&(top-prior.top<2||top-prior.top>55||positions.length!==prior.positions.length||
    positions.some((position,index)=>Math.abs(position-prior.positions[index])>12)))flush();
  group.push({cells:row.cells,positions,top});
 }
 flush();
 return groups.slice(0,12);
}

function pdfCellBounds(boxes){
 if(!boxes.length)return null;
 const left=Math.max(0,Math.floor(Math.min(...boxes.map(box=>box[0])))-2);
 const top=Math.max(0,Math.floor(Math.min(...boxes.map(box=>box[1])))-2);
 const right=Math.min(1600,Math.ceil(Math.max(...boxes.map(([x,,width])=>x+width)))+2);
 const bottom=Math.min(1600,Math.ceil(Math.max(...boxes.map(([,y,,height])=>y+height)))+2);
 return right-left>=8&&bottom-top>=8?[left,top,right-left,bottom-top]:null;
}

function fullPdfTableCells(header,yearCells,rows,end){
 const left=Math.min(...yearCells.map(cell=>cell.box[0]))-12;
 const headerTop=Math.min(...yearCells.map(cell=>cell.box[1]));
 let last=headerTop;
 const seen=[];
 const minimumValues=Math.min(3,yearCells.flatMap(cell=>cell.text.trim().split(/\s+/)).length);
 for(const row of rows.slice(0,50)){
  const cells=row.cells.filter(({box:[x,y]})=>x<end&&y>headerTop);
  if(!cells.length)continue;
  const top=Math.min(...cells.map(cell=>cell.box[1]));
  if(top-last>52)break;
  const values=cells.filter(cell=>cell.box[0]>=left).flatMap(cell=>cell.text.trim().split(/\s+/));
  if(values.length>=2&&values.every(pdfPeriod))break;
  if(values.filter(value=>/^[$£€]?[-\d,.]+%?$/.test(value)).length>=minimumValues)last=Math.max(last,top);
  seen.push(...cells);
 }
 return seen.filter(cell=>cell.box[1]<=last+12);
}

function pdfCaptureAssessment(rows){
 const numericValues=rows.filter(row=>Number.isFinite(row.value)).length;
 return {status:numericValues?'readable':'rejected',numericValues,missingValues:rows.length-numericValues,
  series:[...new Set(rows.map(row=>row.series))],periods:[...new Set(rows.map(row=>row.category))]};
}
export function selectedPdfTable(pageRows,picks){
 const selected=[...new Map(picks.map(pick=>[pick.row,[...new Set(pick.columns)].sort((a,b)=>a-b)])).entries()]
  .sort((a,b)=>a[0]-b[0]).map(([row,picked])=>({row,picked,line:text(pageRows[row-1])}));
 const tables=new Map();
 for(const item of selected){
  const minimum=Math.max(1,item.row-120,Math.min(selected[0].row,item.row-35));
  for(let header=item.row-1;header>=minimum;header--){
   const periods=pdfPeriodCells(text(pageRows[header-1]));
   if(!whole(periods.length,2,30)||!periods.every(period=>pdfPeriod(period.value)))continue;
   const direction=Math.sign(Number(periods.at(-1).value)-Number(periods[0].value));
   if(!direction||!periods.every((period,i)=>!i||(Number(period.value)-Number(periods[i-1].value))*direction>0))continue;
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
  if(exact.length===0&&partial.length===0&&cropped.includes(' ')){
   const clipped=page.flatMap((value,index)=>value.startsWith(cropped)&&value.length>cropped.length&&
    value[cropped.length]!==' '?[index+1]:[]);
   if(clipped.length===1)return {row:clipped[0],text:line,complete:false,clippedRight:true};
  }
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

// Poppler can merge neighboring columns in layout text. Recover complete
// numeric rows from the spatial crop, where adjacent charts have been removed.
export function croppedPdfTable(pageRows,lines){
 lines=lines.map(line=>line.clippedRight?{...line,text:line.text.trimEnd().replace(/\s+\S+$/,'')}:line);
 const headers=lines.flatMap((line,index)=>{
  if(!line.row)return [];
  const trailing=line.text.match(/(?:^|\s)((?:19|20)\d{2}(?:\s+(?:19|20)\d{2})+)\s*$/)?.[1];
  if(!trailing)return [];
  const years=trailing.split(/\s+/),direction=Math.sign(Number(years[1])-Number(years[0]));
  return direction&&years.every((year,i)=>!i||(Number(year)-Number(years[i-1]))*direction>0)?[{index,line,years}]:[];
 });
 if(headers.length!==1)return [];
 const [{index,line,years}]=headers;
 const caption=pageRows.slice(Math.max(0,line.row-5),line.row-1).map(text)
  .findLast(value=>/\bamounts in (?:thousands|millions|billions)\b/i.test(value))??'';
 const statedScale=caption.match(/\b(thousands|millions|billions)\b/i)?.[1].toLowerCase();
 const numeric=/^(?:([$€£])\s*)?(-?\d[\d,]*(?:\.\d+)?)(%)?$/;
 const continuation=/^(?:per\b|attributable to\b|common share\b)/i;
 const width=years.length>2&&lines.slice(index+1).some(item=>{
  if(!item.clippedRight)return false;
  const tokens=item.text.trim().split(/\s+/),remaining=years.length-1;
  return tokens.length>=remaining&&tokens.slice(-remaining).every(token=>numeric.test(token))&&
   !numeric.test(tokens.at(-years.length)??'');
 })?years.length-1:years.length;
 const rows=[];
 const labels=new Set();
 for(let i=index+1;i<lines.length;i++){
  const item=lines[i],tokens=item.text.trim().split(/\s+/);
  const count=width<years.length&&item.clippedRight?width:years.length;
  let firstValue=tokens.length;
  while(firstValue&&numeric.test(tokens[firstValue-1]))firstValue--;
  const values=tokens.slice(firstValue).map(token=>numeric.exec(token));
  const extra=line.clippedRight&&!item.clippedRight?1:0;
  if(values.length<count||values.length>count+extra||!item.row)continue;
  let label=tokens.slice(0,firstValue).join(' ');
  if(!label&&i>index+1){
   const previous=lines[i-1];
   const nearby=previous.row?item.row-previous.row>0&&item.row-previous.row<=2:
    pageRows.slice(Math.max(0,item.row-3),item.row-1).some(row=>pdfTextKey(text(row)).startsWith(pdfTextKey(previous.text)+' '));
   if(!/\d/.test(previous.text)&&nearby){
    const next=lines[i+1],following=next?.row===item.row+1?next.text:text(pageRows[item.row]??[]).trim();
    label=[previous.text,continuation.test(following)?following:''].filter(Boolean).join(' ');
   }
  }
  label=label.replace(/\s+\d{1,2}$/,'').trim();
  if(!/[a-z]/i.test(label)||label.length>120||labels.has(label))return [];
  labels.add(label);
  const unit=values[0][3]??values[0][1]??'';
  if(values.some(value=>(value[3]??value[1]??'')!==unit))return [];
  const perShare=/\bper (?:common )?share\b/i.test(label);
  const scale=unit==='%'||perShare||!statedScale?1:scales[statedScale.slice(0,-1)];
  const method='text',quality='exact';
  const measurement=unit?{unit:unit==='%'?'percent':perShare?'currency-per-share':'currency',
   currency:currencyNames[unit]??null,scale,sourceUnit:[unit,perShare?'per share':scale>1?statedScale:''].filter(Boolean).join(' ')}:undefined;
  rows.push(...values.slice(0,width).map((matched,column)=>{
   const sourceValue=Number(matched[2].replaceAll(',','')),category=years[column];
   return {series:label,category,value:sourceValue*scale,method,quality,sourceRow:item.row,
    sourceLabel:label,sourcePeriod:category,sourceValue,...(measurement?{measurement}:{})};
  }));
 }
 return rows.length>=width*2&&rows.length<=150?rows:[];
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
