import {z} from 'zod';

// Small, read-only metadata contract. Never infer base currency from a report label,
// the user's locale, a bank account currency, or the first invoice on a page.
export function organisationTool(client){return{
 name:'list-organisations',schema:{},
 description:'Read the explicitly pinned Xero organisation metadata: organisationID, name and baseCurrency. This returns only the selected organisation, not every connected tenant. Use baseCurrency with the stored document currencyRate before aggregating different invoice, credit-note or posted bank currencies. CurrencyRate is document-currency units per one base-currency unit; divide signed document amounts by that rate. Base-currency entries need no FX rate. Missing/invalid foreign rates must remain visibly unresolved, never treated as 1 or replaced by current market rates. These are document-date conversions, not settlement FX or a full ledger report.',
 handler:async args=>{if(!z.object({}).strict().safeParse(args).success)return{isError:true,content:[{type:'text',text:'Organisation metadata takes no arguments.'}]};try{
  await client.authenticate();const r=await client.accountingApi.getOrganisations(client.tenantId),rows=r.body.organisations??[];
  const selected=rows.filter(o=>o.organisationID===client.tenantId);
  if(selected.length!==1||!/^[A-Z]{3}$/.test(selected[0].baseCurrency??''))throw Error('Invalid selected organisation metadata');
  const o=selected[0];return{content:[{type:'text',text:JSON.stringify({organisationID:o.organisationID,name:o.name,baseCurrency:o.baseCurrency})}]};
 }catch(error){const status=error?.response?.statusCode;return{isError:true,content:[{type:'text',text:status===429?'Xero rate limit reached; retry later.':status===401||status===403?'Xero denied this organisation metadata read; check source consent and organisation permissions.':'Could not read selected organisation metadata from Xero.'}]}}
 }};}
