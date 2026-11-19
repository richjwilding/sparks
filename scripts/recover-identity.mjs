import {loadExtensions} from '../src/server/extensions.mjs';
// Run with the deployment's existing private environment. No secrets or content
// are printed; recovery never recreates roles or changes source credentials.
import {identityConfiguration} from '../src/server/identity.mjs';
import {adminConfiguration} from '../src/server/platform-admin.mjs';
import {openStorage} from '../src/server/storage/open.mjs';
import {Fault} from '../src/server/data.mjs';
import {IDENTITY_POLICY_KEY,recoverOperatorIdentity} from '../src/server/identity-administration.mjs';
async function main(){
 const args=process.argv.slice(2),status=args.length===1&&args[0]==='--status',restore=args.length===3&&args[0]==='--restore-operator'&&args[1]==='--expected-version'&&/^\d+$/.test(args[2]);
 if(!status&&!restore)throw new Fault(400,'Use --status or --restore-operator --expected-version N');
 if(process.env.STORAGE_BACKEND!=='postgres'||process.env.IDENTITY_MODE!=='oidc')throw new Fault(400,'Recovery requires the deployment PostgreSQL and real identity configuration');
 const operatorConfig=await identityConfiguration({legacyConfiguration:(await loadExtensions()).knowledge?.legacyConfiguration}),adminConfig=await adminConfiguration(),storage=await openStorage();
 try{if(status){const s=await storage.store.recordRead('operation','',IDENTITY_POLICY_KEY);console.log(JSON.stringify({version:s?.version??0,epoch:s?.epoch??0,activeOverride:!!s?.active,workActive:await storage.store.identityWorkActive()}));}else console.log(JSON.stringify(await recoverOperatorIdentity({store:storage.store,operatorConfig,adminConfig,expectedVersion:Number(args[2])})));}finally{await storage.close()}
}
main().catch(e=>{console.error(e instanceof Fault?e.message:'Identity recovery could not complete; check the private configuration, vault key and database availability.');process.exitCode=1});
