import * as oidc from 'openid-client';
import {randomBytes} from 'node:crypto';
import {IdentityBase,digest,unseal,boundedJson} from './identity.mjs';
import {verifiedOidcEmail} from './identity-email.mjs';
import {validSparkReturn} from '../shared/spark-links.mjs';
import {Fault} from './data.mjs';
import {oidcSettings} from './oidc-settings.mjs';
export function identitySessionKey(c){return digest(JSON.stringify([c.adapter??'cc-brain-legacy',c.providerId??'cc-brain-legacy',c.issuer,c.clientId,c.generation??1,c.deploymentEpoch??0]))}
export function validIdentitySession(c,s){return c.adapter==='oidc'?s.identityProvider===identitySessionKey(c):!s.identityProvider||s.identityProvider===identitySessionKey(c)}
export class OidcIdentity extends IdentityBase {
 constructor(config,...args){super(oidcSettings(config),...args);this.provider=null;this.stateCookie='builder_oauth'}
 async providerConfiguration(){
  if(!this.provider)this.provider=this.discover().catch(e=>{this.provider=null;throw e});return this.provider;
 }
 async discover(){
  const config=this.config;
  const approved=(value)=>{const u=new URL(value);if(u.username||u.password||!config.endpointOrigins.includes(u.origin)||u.protocol!=='https:'&&!(config.testOnly&&u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)))throw new Fault(503,'Sign-in provider endpoint is outside its approved origin policy');return u};
  const fetcher=async(input,options={})=>{approved(input);const response=await this.fetcher(input,{...options,redirect:'error',signal:options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(12000)]):AbortSignal.timeout(12000)});const data=await boundedJson(response,128000);return new Response(JSON.stringify(data),{status:response.status,headers:response.headers})};
  try{
   const auth=config.clientAuthMethod==='none'?oidc.None():config.clientAuthMethod==='client_secret_basic'?oidc.ClientSecretBasic(config.clientSecret):oidc.ClientSecretPost(config.clientSecret);
   const result=await oidc.discovery(new URL(config.issuer),config.clientId,{id_token_signed_response_alg:config.idTokenSigningAlg},auth,{[oidc.customFetch]:fetcher,execute:[oidc.enableNonRepudiationChecks,...(config.testOnly?[oidc.allowInsecureRequests]:[])]});
   const metadata=result.serverMetadata();for(const key of ['authorization_endpoint','token_endpoint','jwks_uri']){if(!metadata[key])throw Error('Missing endpoint');approved(metadata[key])}return result;
  }catch(e){if(e instanceof Fault)throw e;throw new Fault(503,'Sign-in provider discovery is unavailable or invalid')}
 }
 async start(res,returnTo,context){
  if(returnTo!==undefined&&!validSparkReturn(returnTo))throw new Fault(400,'Invalid sign-in return path');const provider=await this.providerConfiguration(),state=randomBytes(32).toString('hex'),binding=randomBytes(32).toString('hex'),nonce=oidc.randomNonce(),verifier=oidc.randomPKCECodeVerifier(),redirect=this.origin+(this.config.callbackPath??'/oauth/callback');
  await this.put('oauth-state',digest(state),{binding:digest(binding),nonce,verifier,redirect,returnTo,provider:identitySessionKey(this.config),context,expires:Date.now()+300000});
  const url=oidc.buildAuthorizationUrl(provider,{redirect_uri:redirect,response_type:'code',scope:'openid profile email',state,nonce,code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256'});res.writeHead(303,{Location:url.href,'Set-Cookie':this.cookie(this.stateCookie,binding),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});res.end();
 }
 async verifyCallback(req,url){
  const state=url.searchParams.get('state'),binding=new RegExp('(?:^|;\\s*)'+this.stateCookie+'=([a-f0-9]{64})').exec(req.headers.cookie??'')?.[1];if(!state||!/^[a-f0-9]{64}$/.test(state)||!binding||url.searchParams.getAll('state').length!==1||url.searchParams.getAll('code').length!==1)throw new Fault(400,'Sign-in expired; please start again');
  const encrypted=await this.takeState(digest(state));if(!encrypted)throw new Fault(400,'Sign-in expired or already used');let pending;try{pending=unseal(this.config.encryptionKey,encrypted)}catch{throw new Fault(400,'Sign-in configuration changed; please start again')}
  if(pending.expires<Date.now()||pending.binding!==digest(binding)||pending.provider!==identitySessionKey(this.config)||url.origin!==this.origin||url.pathname!==new URL(pending.redirect).pathname||!url.searchParams.get('code')||url.searchParams.get('code').length>4096||url.searchParams.has('error'))throw new Fault(400,'Sign-in could not be completed; please start again');
  let claims;try{const tokens=await oidc.authorizationCodeGrant(await this.providerConfiguration(),url,{pkceCodeVerifier:pending.verifier,expectedState:state,expectedNonce:pending.nonce,idTokenExpected:true});claims=tokens.claims()}catch{throw new Fault(401,'Sign-in verification failed; please sign in again')}
  return {claims,pending};
 }
 async callback(req,res,url){
  const {claims,pending}=await this.verifyCallback(req,url);
  const member=Object.hasOwn(this.config.members,claims.sub)?this.config.members[claims.sub]:null;if(!member)throw new Fault(403,'Your account has not been granted access to this workspace');
  const principal=await this.accounts.accept({providerId:this.config.providerId,issuer:claims.iss,subject:claims.sub,label:member.label??(typeof claims.name==='string'?claims.name:claims.sub),verifiedEmail:verifiedOidcEmail(claims),member});
  const previous=/(?:^|;\s*)builder_session=([a-f0-9]+)/.exec(req.headers.cookie??'')?.[1];if(previous)await this.sessions.delete(previous);const session=await this.sessions.create(principal.id,{oidc:true,identityProvider:identitySessionKey(this.config),identityEpoch:this.config.deploymentEpoch??0,authenticatedAt:Date.now()}),owned=(await this.store.artefactList()).filter(a=>a.owner===principal.id&&!a.deletedAt).sort((a,b)=>(b.created??'').localeCompare(a.created??''))[0];res.writeHead(303,{Location:pending.returnTo??(owned?'/?artefact='+owned.id:'/'),'Set-Cookie':[this.cookie('builder_session',session.id,28800),this.cookie(this.stateCookie,'',0)],'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});res.end();
 }
 // Platform logout neither deletes nor revokes independent source credentials.
 async disconnect(){}
 async token(){throw new Fault(409,'Connect this data source separately in Connections')}
}

