import {Fault} from './data.mjs';
export async function openTurnStream({res,store,sessions,session,user,artefact,id,bus,onClose=()=>{}}){
 const initial=await store.getTurn(id);if(!initial||initial.user!==user||initial.artefact!==artefact)throw new Fault(404,'Turn unavailable');await store.authorize(user,artefact);
 res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store','X-Accel-Buffering':'no','X-Content-Type-Options':'nosniff'});res.flushHeaders();
 let closed=false,running=false,again=false,last='',heartbeat=Date.now();
 const stop=()=>{if(closed)return;closed=true;clearInterval(timer);bus.off(id,pump);onClose();res.end()};
 const pump=async()=>{
  if(closed)return;if(running){again=true;return}running=true;
  try{
   const authenticated=await sessions.get(session);if(!authenticated||authenticated.user!==user)throw Error('Session expired');await store.authorize(user,artefact);
   const turn=await store.getTurn(id);if(!turn||turn.user!==user||turn.artefact!==artefact)throw Error('Turn unavailable');
   if(closed||res.destroyed||res.writableEnded)return;
   const data=JSON.stringify({id:turn.id,status:turn.status,started:turn.started,durationMs:turn.durationMs,error:typeof turn.error==='string'?turn.error.slice(0,2000):undefined,progress:turn.progress??null,buildPlan:turn.checkpoint?.buildPlan??turn.events?.findLast(e=>e.type==='build-plan')?.plan,phase:turn.events?.filter(e=>e.type==='activity').at(-1)?.text?.slice(0,160)});
   if(res.writableLength>1024*1024){stop();return}
   if(data!==last){res.write('event: progress\ndata: '+data+'\n\n');last=data;heartbeat=Date.now()}else if(Date.now()-heartbeat>15000){res.write(': heartbeat\n\n');heartbeat=Date.now()}
   if(!['running','queued'].includes(turn.status))stop();
  }catch{if(!closed)res.write('event: unavailable\ndata: {}\n\n');stop()}
  finally{running=false;if(again&&!closed){again=false;void pump()}}
 };
 const timer=setInterval(()=>void pump(),1000);timer.unref();bus.on(id,pump);res.on('close',stop);res.on('error',stop);await pump();return stop;
}
