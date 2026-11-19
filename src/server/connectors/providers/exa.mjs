import {exaSettings} from '../../source-settings.mjs';
import {EXA_SEARCH_TYPES} from '../../../shared/search-types.mjs';
export const exaCatalog={id:'exa',label:'Exa web search',provider:'exa',version:'api-search-v1',tools:EXA_SEARCH_TYPES.map(t=>({name:t.id,label:t.label+' search',effect:'read',schemaHash:'exa-search-v1:'+t.id}))};
// Preserve the pre-registry service's access for existing admitted users once.
// Future members and future search modes require explicit admin approval.
export async function migrateExaPolicy(admin){const s=await admin.state();if(s.connectors.exa)return;const users=(await admin.store.principalList()).filter(p=>p.active!==false&&!s.disabledUsers.includes(p.id)&&admin.isMember(p)).map(p=>p.id),actor=s.administrators.find(id=>users.includes(id));if(!actor)return;await admin.update(actor,{action:'connector',connectorId:'exa',enabled:true,tools:exaCatalog.tools.map(t=>t.name),users,tenantIds:[],expectedVersion:s.version,requestId:'exa-policy-migration-v1'});await admin.recordAudit(actor,'exa','migrate-service-policy')}
export async function validateExaSelection(registry,user,value){const settings=exaSettings(value);if(!settings.enabled)return;for(const mode of settings.searchTypes)await registry.access(user,'exa',mode)}
