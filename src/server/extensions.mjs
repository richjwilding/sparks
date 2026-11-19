import {configurePrimarySource} from './primary-source.mjs';
import {canonical} from '../worker/record-schemas.mjs';
import {runtimeQueryPlans} from './runtime-query-plans.mjs';
import {pathToFileURL} from 'node:url';
import {extensionConfiguration} from './extension-config.mjs';
import {DataGateway,Fault,scopeFor} from './data.mjs';
import {IdentityBase,boundedJson,digest,validateJwt,seal,unseal} from './identity.mjs';
import {normalizeEmail} from './identity-email.mjs';
import {IdentityAccounts} from './identity-accounts.mjs';
import {validSparkReturn} from '../shared/spark-links.mjs';
import {openWalk,nextWalk} from './live-continuations.mjs';
import {extractionScope} from './source-scope.mjs';
import {validateQueries,tableQuery} from './knowledge-query-contract.mjs';
export const extensionHost=Object.freeze({contractVersion:1,canonical,runtimeQueryPlans,DataGateway,Fault,scopeFor,IdentityBase,boundedJson,digest,validateJwt,seal,unseal,normalizeEmail,IdentityAccounts,validSparkReturn,openWalk,nextWalk,extractionScope,validateQueries,tableQuery});
export async function loadExtensions(configuration=extensionConfiguration()){
 const installed=new Map(),connectors=[];let knowledge=null;
 for(const definition of configuration.extensions){
  const module=await import(pathToFileURL(definition.entrypoint).href);if(typeof module.register!=='function')throw Error('Extension must export register(host)');
  const extension=await module.register(extensionHost);
  if(!extension||extension.contractVersion!==1||extension.id!==definition.id||typeof extension.version!=='string'||installed.has(extension.id))throw Error('Invalid extension registration');
  for(const connector of extension.connectors??[]){if(!connector||typeof connector.id!=='string'||typeof connector.configure!=='function'||connectors.some(c=>c.id===connector.id))throw Error('Invalid or duplicate connector factory');connectors.push(connector)}
  if(extension.knowledge){if(knowledge)throw Error('Only one legacy knowledge binding can be installed');for(const k of ['provider','Gateway','Discovery','Binding','LegacyIdentity','legacyConfiguration','bindingConfiguration'])if(typeof extension.knowledge[k]!=='function')throw Error('Incomplete knowledge compatibility binding');knowledge=extension.knowledge}
  installed.set(extension.id,extension);
 }
 configurePrimarySource(knowledge);
 return {installed,knowledge,connectors};
}
