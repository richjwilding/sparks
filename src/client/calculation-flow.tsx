import React,{useId,useState} from 'react';
export function CalculationStep({number,title,children,badge,action,className=''}:{number:number;title:string;children:React.ReactNode;badge?:React.ReactNode;action?:React.ReactNode;className?:string}){
 return <article className={'calculation-step '+className}><span className="calculation-step-marker" aria-hidden="true">{number}</span><div className="calculation-step-content"><header><h3>{title}</h3>{badge&&<span className="calculation-step-badge">{badge}</span>}{action}</header>{children}</div></article>;
}

export function ExplanationSkeleton(){return <div className="explanation-skeleton" role="status" aria-label="Preparing explanation"><span/><span/><span/></div>}
export function CalculationDetails({sections}:{sections:{label:string;content:React.ReactNode}[]}){
 const [open,setOpen]=useState<number|null>(null),id=useId();
 return <div className="calculation-details"><div className="calculation-detail-badges">{sections.map((section,index)=><button type="button" key={section.label} aria-expanded={open===index} aria-controls={id} onClick={()=>setOpen(open===index?null:index)}>{section.label}</button>)}</div>{open!==null&&<div id={id} className="calculation-detail-panel" role="region" aria-label={sections[open].label}>{sections[open].content}</div>}</div>;
}
