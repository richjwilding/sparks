import {test} from 'node:test';
import assert from 'node:assert/strict';
import {organisationTool} from '../src/server/connectors/providers/xero-organisation.mjs';
import {postedRecord} from '../src/server/connectors/providers/xero-posted.mjs';
test('organisation metadata is pinned, minimal and validates arguments before dispatch',async()=>{
 let reads=0,tenant;const client={tenantId:'approved',authenticate:async()=>{},accountingApi:{getOrganisations:async t=>{reads++;tenant=t;return{body:{organisations:[{organisationID:'approved',name:'Sample',baseCurrency:'USD',taxNumber:'not returned'},{organisationID:'other',baseCurrency:'GBP'}]}}}}};
 const tool=organisationTool(client),r=await tool.handler({});assert.equal(tenant,'approved');assert.deepEqual(JSON.parse(r.content[0].text),{organisationID:'approved',name:'Sample',baseCurrency:'USD'});assert.equal((await tool.handler({tenantId:'other'})).isError,true);assert.equal(reads,1);
 client.accountingApi.getOrganisations=async()=>({body:{organisations:[{organisationID:'other',baseCurrency:'USD'}]}});assert.equal((await tool.handler({})).isError,true);
 client.accountingApi.getOrganisations=async()=>({body:{organisations:[{organisationID:'approved'}]}});assert.equal((await tool.handler({})).isError,true);
});
test('foreign posted expenses retain historical rates, native signed allocations and tax basis for base-currency conversion',()=>{
 for(const [kind,type,currencyCode,currencyRate,sign] of [['bill','ACCPAY','GBP',0.8,1],['bank','RECEIVE','EUR',0.9,-1],['credit','ACCPAYCREDIT','GBP',0.8,-1]]){
  const r=postedRecord({type,currencyCode,currencyRate,status:'AUTHORISED',lineAmountTypes:'Inclusive',subTotal:80,totalTax:16,total:96,lineItems:[{accountCode:'622',lineAmount:96,taxAmount:16}]},kind);
  assert.equal(r.currencyCode,currencyCode);assert.equal(r.currencyRate,currencyRate);assert.equal(r.signedNetAmount,80*sign);assert.equal(r.lineItems[0].signedNetAmount,80*sign);assert.equal(r.signedGrossAmount,96*sign);
 }
 const r=postedRecord({type:'ACCPAY',currencyCode:'EUR',subTotal:80,lineItems:[]},'bill');assert.equal(r.currencyRate,undefined,'missing rates must not be invented');
});
