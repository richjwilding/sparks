import {createHash} from 'node:crypto';
import {canonical,schemaHash} from '../../worker/record-schemas.mjs';
export const remoteToolHash=tool=>schemaHash(tool.inputSchema);
import {Fault} from '../data.mjs';
export const inventoryKey=id=>'connector-inventory:'+id;
export function remoteCatalog(provider,tools=[]){const approved=tools.filter(t=>provider.readTools.includes(t.name));if(approved.some(t=>!t.inputSchema||Buffer.byteLength(JSON.stringify(t.inputSchema))>64000)||new Set(approved.map(t=>t.name)).size!==approved.length)throw new Fault(502,'Invalid reviewed remote tool inventory');const rows=approved.map(t=>({name:t.name,label:t.name.replaceAll('_',' '),effect:'read',schemaHash:remoteToolHash(t),inputSchema:t.inputSchema}));return{id:provider.id,label:provider.label,provider:provider.id,version:provider.version+':'+createHash('sha256').update(canonical(rows)).digest('hex').slice(0,16),tools:rows}}
