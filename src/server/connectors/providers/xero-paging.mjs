import {z} from 'zod';
export const DEFAULT_PAGE_SIZE=200;
export const pageSizeSchema=z.number().int().min(1).max(1000).optional().describe('Records per page; defaults to 200. Keep unchanged throughout a pagination sequence.');
export const pagedTools=new Set(['list-invoices','list-payments','list-reconciled-spend','list-posted-bank-transactions','list-supplier-credit-notes','list-supplier-bills']);
export const legacyPagingSchemas={
 'list-invoices':['8d29edfd61634288469a1fda1c61659035a3678435b3417108cbad4a1376a387'],
 'list-payments':['703f118acc83660edcb3d571f8345e91918ba38b1fd2389ce05d5c37a2096f38'],
 'list-reconciled-spend':['09f45f8a793370bb6064d9746aab212d7f506e0a9f3ed5e903fe9fcfc67c4514']
};
// Retain the pinned upstream formatters. Override only the SDK page-size slot.
export function pagedXeroTool(tool,client){
 const config=({'list-invoices':{method:'getInvoices',slot:13,field:'invoices'},'list-payments':{method:'getPayments',slot:5,field:'payments'}})[tool.name];if(!config)return tool;
 let tail=Promise.resolve();
 return {...tool,schema:{...tool.schema,pageSize:pageSizeSchema},description:tool.description.replace(/if 10 invoices are returned\./,'if the response has another page.')+' Page size defaults to 200 (optional pageSize 1–1000). Use response pagination metadata: nextPage, pageSize and count. Keep pageSize and filters stable; never assume 10 records per page.',handler:args=>{
  const run=tail.catch(()=>{}).then(async()=>{const pageSize=args.pageSize??DEFAULT_PAGE_SIZE;if(!Number.isInteger(pageSize)||pageSize<1||pageSize>1000)return{isError:true,content:[{type:'text',text:'pageSize must be an integer from 1 to 1000.'}]};const api=client.accountingApi,original=api[config.method];let count;
   api[config.method]=async function(...params){params[config.slot]=pageSize;const r=await original.apply(this,params);count=r.body[config.field]?.length??0;return r};
   try{const {pageSize:_,...input}=args,result=await tool.handler(input);return count===undefined?result:{...result,structuredContent:{...result.structuredContent,pagination:{page:args.page??1,pageSize,count,nextPage:count===pageSize?(args.page??1)+1:null}}}}finally{api[config.method]=original}
  });tail=run;return run;
 }};
}
