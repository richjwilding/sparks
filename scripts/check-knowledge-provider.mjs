import {spawnSync} from 'node:child_process';
if(spawnSync('openssl',['version'],{stdio:'ignore'}).status!==0)
 throw Error('Knowledge-provider acceptance requires OpenSSL for a disposable HTTPS certificate. Install OpenSSL, then rerun npm run test:knowledge.');
const result=spawnSync(process.execPath,['--test','tests/knowledge-provider.test.mjs'],
 {stdio:'inherit',env:{...process.env,SPARKS_EXTENSIONS_CONFIG:'none'}});
if(result.error)throw result.error;
process.exitCode=result.status??1;
