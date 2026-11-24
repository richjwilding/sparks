// Keep a wide tabular sample out of the model context without changing runtime paging.
export function authoringPage(page,query,maxBytes=20000){
 if(query?.dataset!=='uploaded-file'||!Array.isArray(page?.rows)||page.rows.length<2||query.shape)return page;
 let bytes=0,count=0;
 for(const row of page.rows){const size=Buffer.byteLength(JSON.stringify(row));if(count&&bytes+size>maxBytes)break;bytes+=size;count++}
 if(count===page.rows.length)return page;
 return {...page,rows:page.rows.slice(0,count),complete:false,nextOffset:(query.offset??0)+count,authoringPreview:{bounded:true,returnedRows:count,requestedRows:query.limit??null,guidance:'This authoring sample is byte-bounded. Inspect the schema and a few rows, then load required pages at runtime. Runtime query limits are unchanged. Use nextOffset for further authoring samples only when needed.'}};
}
