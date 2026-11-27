import React,{useState} from 'react';

export function DataCoverage({state}:{state:any}){
 if(!state?.plan)return null;
 const coverage=state.coverage??[];
 return <section className="acquisition-panel" aria-label="Data coverage">
  <details><summary>{coverage.length?'Data coverage · '+coverage.filter((r:any)=>r.status==='covered').length+' of '+coverage.length+' linked':'Data plan'}</summary>
   <p>{state.plan.intent}</p>
   {coverage.length>0&&<ul>{coverage.map((item:any)=><li key={item.id}>{item.label} · {item.binding?'Linked to '+item.binding.dataset:'Awaiting evidence'}{item.soleSourceReason&&<p>{item.soleSourceReason}</p>}{item.shortlist?.length>0&&<ol>{item.shortlist.map((candidate:any)=><li key={candidate.url}><a href={candidate.url} target="_blank" rel="noopener noreferrer">{new URL(candidate.url).hostname}</a> · {candidate.reason}{candidate.assessment&&<details><summary>{candidate.assessment.fit} · {candidate.assessment.finding}</summary><small>Section {candidate.assessment.section}, row {candidate.assessment.row}</small><blockquote>{candidate.assessment.sample}</blockquote></details>}</li>)}</ol>}</li>)}</ul>}
   <ul>{state.plan.sources.map((source:any)=><li key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer">{source.url}</a></li>)}</ul>
   <small>Each link identifies a saved dataset revision with matching source rows. Review meanings, units and periods in Datasets.</small>
  </details>
 </section>;
}

export function AcquisitionPanel({state,disabled,onDecision}:{state:any;disabled:boolean;onDecision:(proposal:any,action:'approve'|'decline')=>void}){
 const [scales,setScales]=useState<Record<string,Record<string,number>>>({});
 if(!state?.proposals?.length)return null;
 return <section className="acquisition-panel" aria-label="Provisional data decisions">
  {state.proposals.map((proposal:any)=><article key={proposal.id} className="provisional-approval" aria-label={'Review provisional data '+proposal.name}>
   <h3>Use provisional search data?</h3><p>{proposal.reason}</p>
   <p>These readings come from search excerpts. The original documents have not been verified. Approval applies only to the values shown here. The saved dataset follows this Spark’s sharing and snapshot settings.</p>
   <div className="provisional-table"><table><thead><tr>{proposal.fields.map((field:any)=><th key={field.key}>{field.title}{field.measurement&&<select aria-label={'Scale for '+field.key+' in '+proposal.name} value={scales[proposal.id]?.[field.key]??field.measurement.scale} onChange={event=>setScales(previous=>({...previous,[proposal.id]:{...previous[proposal.id],[field.key]:Number(event.target.value)}}))}>{[[1,'Ones'],[1000,'Thousands'],[1000000,'Millions'],[1000000000,'Billions']].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>}</th>)}</tr></thead><tbody>{proposal.rows.map((row:any)=><tr key={row.id}>{proposal.fields.map((field:any)=>{
    const evidence=row.source.evidence[field.key];return <td key={field.key}><strong>{typeof evidence.sourceValue==='number'?evidence.sourceValue.toLocaleString('en-GB',{maximumFractionDigits:6}):String(evidence.sourceValue)}</strong>{evidence.kind==='proposed-label'&&<small>Proposed label · check source identity</small>}{field.measurement&&<small> {field.measurement.currency??''} × {(scales[proposal.id]?.[field.key]??field.measurement.scale).toLocaleString()} · {field.measurement.sourceUnit}</small>}<details><summary>Evidence</summary><blockquote>{evidence.quote}</blockquote><details><summary>Search context</summary><p>{evidence.excerpt}</p></details><a href={evidence.url} target="_blank" rel="noopener noreferrer">{evidence.title||evidence.url}</a><small>Search captured {new Date(evidence.observedAt).toLocaleString()}</small></details></td>;
   })}</tr>)}</tbody></table></div>
   <div className="provisional-actions"><button type="button" disabled={disabled} onClick={()=>onDecision({...proposal,scales:scales[proposal.id]??{}},'approve')}>Use provisional data</button><button type="button" disabled={disabled} onClick={()=>onDecision(proposal,'decline')}>Keep looking for originals</button></div>
  </article>)}
 </section>;
}
