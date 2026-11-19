import {organisationTool} from './xero-organisation.mjs';
import {postedBankTransactionsTool,supplierCreditNotesTool,supplierBillsTool} from './xero-posted.mjs';
import {pagedXeroTool} from './xero-paging.mjs';
import {reconciledSpendTool} from './xero-spend.mjs';
import {pinTenant} from './pin-tenant.mjs';
// Provider shim only: tenant pinning and the reviewed read-only tool surface.
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
const root=dirname(createRequire(import.meta.url).resolve('@xeroapi/xero-mcp-server'));
const {xeroClient}=await import(pathToFileURL(join(root,'clients/xero-client.js')));
const selected=process.env.XERO_SELECTED_TENANT;
if(!selected)throw Error('An explicitly selected organisation is required');
pinTenant(xeroClient,selected);
const {ListTools}=await import(pathToFileURL(join(root,'tools/list/index.js')));
const allowed=new Set(['list-accounts','list-invoices','list-payments','list-profit-and-loss','list-report-balance-sheet']);
const server=new McpServer({name:'sparks-xero-readonly',version:'0.0.17'});
for(const make of ListTools){const t=pagedXeroTool(make(),xeroClient);if(allowed.has(t.name))server.tool(t.name,t.description,t.schema,t.handler)}
const spend=reconciledSpendTool(xeroClient);server.tool(spend.name,spend.description,spend.schema,spend.handler);
for(const make of [organisationTool,postedBankTransactionsTool,supplierCreditNotesTool,supplierBillsTool]){const t=make(xeroClient);server.tool(t.name,t.description,t.schema,t.handler)}
await server.connect(new StdioServerTransport());
