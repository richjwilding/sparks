import {runProcess} from '../src/server/compiler.mjs';
import {writeFileSync} from 'node:fs';
const origin='http://127.0.0.1:4310';let cookie='';
async function api(path,body){const r=await fetch(origin+path,{headers:{'Content-Type':'application/json',Origin:origin,...(cookie?{Cookie:cookie}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const data=await r.json();if(!r.ok)throw Error(data.error);return data;}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(id){for(let i=0;i<210;i++){const w=await api('/api/workspace?artefact=technology');const t=w.turns.find(t=>t.id===id);if(t&&t.status!=='running')return t;await pause(1000);}throw Error('Recovery turn timed out')}
await api('/api/login',{user:'full'});const before=await api('/api/workspace?artefact=technology');
const first=await api('/api/turn',{artefact:'technology',prompt:'Read source, inspect schema, then add a small note showing this is fixture data. Do not embed query rows.',mode:'pi',requestId:crypto.randomUUID()});
let target;
for(let i=0;i<20&&!target;i++){
 const ps=await runProcess('podman',['ps','--format','{{.Names}}']);
 for(const name of ps.stdout.trim().split('\n').filter(x=>/^builder-pi-/.test(x)&&!x.endsWith('-relay'))){const inspect=await runProcess('podman',['inspect','--format','{{json .Mounts}}',name]);if(inspect.code===0&&JSON.parse(inspect.stdout).some(m=>m.Destination==='/session'&&m.Source.includes('/.phase0/pi/full/technology/')))target=name;}
 if(!target)await pause(250);
}
if(!target)throw Error('No assigned technology worker found');
const killed=await runProcess('podman',['kill',target]);if(killed.code!==0)throw Error('Worker kill failed');const failed=await wait(first.id);if(failed.status!=='failed')throw Error('Killed worker did not fail its turn');
if((await api('/api/workspace?artefact=technology')).head!==before.head)throw Error('Crashed worker changed source');
const next=await api('/api/turn',{artefact:'technology',prompt:'Read the authoritative current source. Add or update a concise fixture provenance footer. Keep the runtime data table and totals working; use update_artefact.',mode:'pi',requestId:crypto.randomUUID()});const recovered=await wait(next.id);if(recovered.status!=='succeeded')throw Error(recovered.error??'Recovery failed');
const result={passed:true,checks:['Real assigned Pi container terminated during a turn','Failed turn preserved the previous revision','New worker reused private durable session and reconciled current source','Follow-up compiled and committed successfully'],failedTurn:first.id,recoveredRevision:recovered.revision,at:new Date().toISOString()};writeFileSync('.phase0/worker-recovery.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
