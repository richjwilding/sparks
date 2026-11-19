import {identityLinkKey} from './identity-accounts.mjs';
// Operator-owned configuration only. Discovered URLs are constrained to these
// reviewed origins; metadata cannot redirect token/JWKS requests elsewhere.
export function oidcSettings(c){
 const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
 if(!plain(c)||c.adapter!=='oidc'||!/^[-a-zA-Z0-9_]{1,80}$/.test(c.providerId??'')||typeof c.clientId!=='string'||!c.clientId||!c.clientId.trim()||typeof c.label!=='string'||!c.label.trim()||c.label.length>80||!/^[a-f0-9]{64}$/.test(c.encryptionKey??'')||!plain(c.members))throw Error('Incomplete OIDC identity configuration');
 const url=value=>{const u=new URL(value);if(u.username||u.password||u.hash||u.search||(u.protocol!=='https:'&&!(c.testOnly===true&&u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname))))throw Error('OIDC endpoints require approved HTTPS origins');return u};
 if(c.generation!==undefined&&(!Number.isSafeInteger(c.generation)||c.generation<1))throw Error('Invalid identity provider generation');
 const issuer=url(c.issuer);if(c.callbackPath!==undefined&&!/^\/oauth\/[a-zA-Z0-9_/-]+$/.test(c.callbackPath))throw Error('Invalid OIDC callback path');
 const method=c.clientAuthMethod??'client_secret_post';if(!['client_secret_post','client_secret_basic','none'].includes(method)||method!=='none'&&(typeof c.clientSecret!=='string'||!c.clientSecret))throw Error('Unsupported OIDC client authentication');
 const origins=c.endpointOrigins??[issuer.origin];if(!Array.isArray(origins)||!origins.length||origins.length>10||origins.some(x=>typeof x!=='string'||url(x).origin!==x)||!origins.includes(issuer.origin))throw Error('Invalid OIDC endpoint origin policy');
 const alg=c.idTokenSigningAlg??'RS256';if(!['RS256','PS256','ES256','EdDSA'].includes(alg))throw Error('Unsupported OIDC ID-token signature algorithm');
 if(Object.values(c.members).some(m=>m!==false&&(!plain(m)||typeof m.editor!=='boolean'||m.artefacts!==undefined&&(!Array.isArray(m.artefacts)||m.artefacts.some(a=>typeof a!=='string')))))throw Error('Invalid platform membership configuration');
 return {...c,clientAuthMethod:method,idTokenSigningAlg:alg,endpointOrigins:origins};
}

export async function assertOidcActivation(store,config,adminConfig){
 if(config?.adapter!=='oidc')return;
 if(!/^[a-f0-9]{64}$/.test(adminConfig.vaultKey??''))throw Error('Independent identity requires a separately configured connector vault key; preserve the existing key when migrating');
 // Provider replacement needs an explicit verified mapping workflow. Until it
 // is implemented, refuse to strand existing accounts or the last administrator.
 for(const p of await store.principalList()){
  if(!p.issuer)continue;
  const mapped=config.userSubjects&&Object.hasOwn(config.userSubjects,p.id),subject=mapped?config.userSubjects[p.id]:p.subject;
  if(p.issuer!==config.issuer&&!mapped){if(config.migrationVersion===1&&config.userSubjects)continue;throw Error('Existing identity accounts require an explicit provider migration before activation')}
  if(!Object.hasOwn(config.members,subject)||!config.members[subject])continue;
  const link=await store.recordRead('operation','',identityLinkKey({providerId:config.providerId,issuer:config.issuer,subject}));
  if(link?.version!==1||link.userId!==p.id)throw Error('Existing identity accounts need verified provider links before activation');
 }
 const policy=await store.recordRead('operation','','platform-policy-v1');
 if(policy?.administrators?.length){const people=await store.principalList();if(!people.some(p=>policy.administrators.includes(p.id)&&!policy.disabledUsers?.includes(p.id)&&(Object.hasOwn(config.userSubjects??{},p.id)?!!config.members[config.userSubjects[p.id]]:p.issuer===config.issuer&&Object.hasOwn(config.members,p.subject)&&config.members[p.subject])))throw Error('Identity activation would remove the last administrator; operator migration is required')}
}
