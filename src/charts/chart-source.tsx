import React,{useEffect,useState} from 'react';
import {Dialog,DialogContent,DialogDescription,DialogTitle,DialogTrigger} from '../runtime/ui/dialog';

type Row=Record<string,unknown>;
type Page={rows:Row[];nextOffset:number|null;totalRows:number;provenance?:{file?:{name?:string};columns?:{key:string;title?:string}[];dataMode?:string}};
export type SourceReader=(name:string,offset:number)=>Promise<Page>;
const pageSize=25;

function DatasetRows({name,read}:{name:string;read:SourceReader}){
 const [offsets,setOffsets]=useState([0]),[page,setPage]=useState<Page|null>(null),[error,setError]=useState('');
 const offset=offsets[offsets.length-1];
 useEffect(()=>{
  let current=true;setPage(null);setError('');
  read(name,offset).then(result=>{if(current)setPage(result)},e=>{if(current)setError(String(e.message??e))});
  return ()=>{current=false};
 },[name,read,offset]);
 if(error)return <p role="alert">{error}</p>;
 if(!page)return <p role="status">Opening dataset…</p>;
 const declared=page.provenance?.columns;
 const columns=declared?.length?declared:Array.from(new Set(page.rows.flatMap(Object.keys))).filter(key=>key!=='source'&&page.rows.some(row=>row[key]!=null&&typeof row[key]!=='object')).map(key=>({key,title:key}));
 return <><p>{[page.provenance?.file?.name,page.provenance?.dataMode].filter(Boolean).join(' · ')}</p>
  <Rows rows={page.rows} columns={columns}/>
  <nav aria-label="Source rows"><button disabled={offsets.length===1} onClick={()=>setOffsets(offsets.slice(0,-1))}>Previous</button> {page.rows.length?offset+1:0}–{offset+page.rows.length} of {page.totalRows} <button disabled={page.nextOffset==null||page.nextOffset<=offset} onClick={()=>setOffsets([...offsets,page.nextOffset!])}>Next</button></nav></>;
}
function Rows({rows,columns}:{rows:Row[];columns:{key:string;title?:string}[]}){
 if(!rows.length)return <p>No rows</p>;
 const cell:React.CSSProperties={textAlign:'left',padding:'5px 10px',borderBottom:'1px solid #dce4df',whiteSpace:'nowrap'};
 return <div style={{overflow:'auto'}}><table style={{borderCollapse:'collapse',fontVariantNumeric:'tabular-nums'}}><thead><tr>{columns.map(c=><th key={c.key} scope="col" style={cell}>{c.title||c.key}</th>)}</tr></thead>
 <tbody>{rows.map((row,i)=><tr key={i}>{columns.map(c=><td key={c.key} style={cell}>{String(row[c.key]??'—')}</td>)}</tr>)}</tbody></table></div>;
}
export function ChartSource({names,read,review,label,data,columns}:{names:string[];read?:SourceReader;review?:(name:string)=>void;label:string;data:Row[];columns:{key:string;title?:string}[]}){
 const [open,setOpen]=useState(false),[selected,setSelected]=useState(''),[offset,setOffset]=useState(0);
 const source=names.includes(selected)?selected:names[0];
 const heading=source?'Data source':'Plotted values';
 return <Dialog open={open} onOpenChange={next=>{setOpen(next);if(next){setSelected('');setOffset(0)}}}>
  <DialogTrigger asChild><button data-chart-datasets={JSON.stringify(names)} type="button" style={{background:'transparent',border:0,padding:'4px 0',color:'#386650',textDecoration:'underline',textUnderlineOffset:3,fontSize:12}}>{source?(names.length===1?'View source · '+source:'View '+names.length+' data sources'):'View plotted values'}</button></DialogTrigger>
  {open&&<DialogContent style={{position:'fixed',inset:'0 0 0 auto',transform:'none',translate:'none',animation:'none',boxSizing:'border-box',width:'min(560px,96vw)',maxWidth:'none',height:'100%',overflow:'auto',display:'block',background:'white',color:'#20382d',padding:24,zIndex:100}}>
  <DialogTitle>{heading}</DialogTitle><DialogDescription>{label}</DialogDescription>
  {source&&read?<>{names.length>1?<label>Dataset <select value={source} onChange={e=>setSelected(e.target.value)}>{names.map(name=><option key={name}>{name}</option>)}</select></label>:<h3>{source}</h3>}{review&&<button type="button" onClick={()=>{setOpen(false);review(source)}}>Review dataset</button>}<DatasetRows key={source} name={source} read={read}/></>:<><Rows rows={data.slice(offset,offset+pageSize)} columns={columns}/>{data.length>pageSize&&<nav aria-label="Plotted rows"><button disabled={!offset} onClick={()=>setOffset(offset-pageSize)}>Previous</button> {offset+1}–{Math.min(offset+pageSize,data.length)} of {data.length} <button disabled={offset+pageSize>=data.length} onClick={()=>setOffset(offset+pageSize)}>Next</button></nav>}</>}
  </DialogContent>}
 </Dialog>;
}
