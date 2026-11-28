import React,{useEffect,useState} from 'react';
export type ScanReceipt={status:string;provider?:string;engine?:string;database?:string;databaseAt?:string;scannedAt?:string};
export function FileScanBadge({scan}:{scan?:ScanReceipt}){
 const passed=scan?.status==='passed';
 const details=passed?`ClamAV ${scan.engine??''} · Signature database ${scan.database??'unknown'} · Scanned ${scan.scannedAt?new Date(scan.scannedAt).toLocaleString():'time unavailable'}. No configured detection fired; this is not a guarantee the file is safe.`:'No malware scan has been performed. Successful parsing is not a malware check.';
 return <span className="file-scan-badge" data-status={passed?'passed':'not-performed'} title={details}>{passed?'Scan passed':'Not scanned'}</span>;
}
export function FileSecurityPanel({admin=false}:{admin?:boolean}){
 const [data,setData]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[age,setAge]=useState(72),[timeout,setTimeoutSeconds]=useState(30);
 const path=admin?'/api/admin/file-security':'/api/file-security';
 async function load(input?:unknown){
  setBusy(true);setError('');
  try{
   const response=await fetch(path,input?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}:undefined),value=await response.json();
   if(!response.ok)throw Error(value.error??'Could not check file security');
   setData(value);setAge(value.policy.maxAgeHours);setTimeoutSeconds(value.policy.timeoutMs/1000);
   if(input)setNotice('File security policy saved.');
  }catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}
 }
 useEffect(()=>{void load()},[path]);
 return <section className={'file-security-panel'+(admin?' file-security-settings':'')} aria-label="File security">
  <div className="file-security-status"><strong>{!data?'Checking file protection…':data.state==='active'?'Malware scanning active':data.state==='blocked'?'File processing blocked':'Malware scanning not configured'}</strong><button type="button" disabled={busy} onClick={()=>void load()} aria-label="Refresh file security">Refresh</button></div>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {data&&<><p>{data.state==='active'?`ClamAV ${data.engine} · Signatures ${data.database} · Released ${new Date(data.databaseAt).toLocaleString()}${data.publisherConfirmed?' · Confirmed current by publisher':''}`:data.state==='blocked'?data.reason:'Files are not checked for malware. Ask the deployment operator to connect a scanner.'}</p>
   {!admin&&data.enabled&&<small>Uploads are scanned before extraction. Scan details are available on each file.</small>}
   {admin&&<><p>All uploaded and downloaded files must pass scanning before extraction. Scanner failures block processing. A passed scan does not prevent prompt injection or guarantee a file is safe.</p><form onSubmit={event=>{event.preventDefault();void load({expectedVersion:data.policy.version,maxAgeHours:age,timeoutSeconds:timeout})}}>
    <label>Verify latest version after <span><input aria-label="Maximum signature age in hours" type="number" min={1} max={168} required value={age} disabled={busy||!data.enabled} onChange={e=>setAge(Number(e.target.value))}/> hours</span></label>
    <label>Scan timeout <span><input aria-label="Scan timeout in seconds" type="number" min={1} max={60} required value={timeout} disabled={busy||!data.enabled} onChange={e=>setTimeoutSeconds(Number(e.target.value))}/> seconds</span></label>
    <button disabled={busy||!data.enabled} type="submit">Save file security policy</button>
   </form><p className="admin-help">Installation, private scanner connection and update scheduling are managed by the deployment operator. The local installer checks signatures hourly; other installations must configure their updater. Engine upgrades are separate. This panel cannot install software, redirect file contents to another scanner or disable protection.</p></>}
  </>}
 </section>;
}
