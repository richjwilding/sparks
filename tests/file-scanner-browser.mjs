import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';import {writeFile,mkdir} from 'node:fs/promises';
// Run explicitly against a local fixture app and a caller-owned test Spark.
const origin=process.env.FILE_SCANNER_TEST_ORIGIN??'http://127.0.0.1:4366',id=process.env.FILE_SCANNER_TEST_ARTEFACT;
const url=new URL(origin);
if(!id||!['127.0.0.1','localhost'].includes(url.hostname)||url.protocol!=='http:')throw Error('Set FILE_SCANNER_TEST_ARTEFACT and a local HTTP FILE_SCANNER_TEST_ORIGIN');
await mkdir('.phase0/file-scanning',{recursive:true});
const browser=await chromium.launch();
const eicar='WDVPIVAlQEFQWzRcUFpYNTQoUF4pN0NDKTd9JEVJQ0FSLVNUQU5EQVJELUFOVElWSVJVUy1URVNULUZJTEUhJEgrSCo=';
try{
 const c=await browser.newContext(),page=await c.newPage();await c.request.post(origin+'/api/login',{data:{user:'full'},headers:{origin}});
 const state=await (await c.request.get(origin+'/api/state')).json();assert.equal(state.identityMode,'fixture');
 const initial=await (await c.request.get(origin+'/api/artefact-files?artefact='+id)).json();
 await page.goto(origin+'/?artefact='+id);await page.getByRole('button',{name:'Check sources',exact:true}).click();await page.getByRole('button',{name:'Files',exact:true}).click();
 await page.getByText('Malware scanning active',{exact:true}).waitFor();
 const transfer=await page.evaluateHandle(base64=>{const d=new DataTransfer();d.items.add(new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],'drop-antivirus-test.csv',{type:'text/csv'}));return d},eicar);
 await page.locator('.chat').dispatchEvent('drop',{dataTransfer:transfer});
 const alert=page.getByRole('alert');await alert.filter({hasText:'drop-antivirus-test.csv — File rejected by the malware scanner. No content was extracted.'}).waitFor();
 await page.screenshot({path:'.phase0/file-scanning/drop-rejected.png'});
 await page.getByLabel('Choose Spark files').setInputFiles({name:'picker-antivirus-test.csv',mimeType:'text/csv',buffer:Buffer.from(eicar,'base64')});
 await alert.filter({hasText:'picker-antivirus-test.csv — File rejected by the malware scanner. No content was extracted.'}).waitFor();
 const after=await (await c.request.get(origin+'/api/artefact-files?artefact='+id)).json();assert.equal(after.files.length,initial.files.length);assert.ok(!after.files.some(f=>f.name.includes('antivirus-test')));
 await writeFile('.phase0/file-scanning/upload-failures.json',JSON.stringify({dragDropVisibleFailure:true,pickerVisibleFailure:true,rejectedFilesNotAttached:true,message:'File rejected by the malware scanner. No content was extracted.'},null,2));
 console.log('Actual drag/drop and file-picker rejection messages verified; rejected files not attached.');
}finally{await browser.close()}
