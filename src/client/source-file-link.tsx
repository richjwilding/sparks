import React from 'react';

export function SourceFileLink({name,url}:{name:string;url?:string}){
 let href:string|undefined;
 if(url){
  try{const parsed=new URL(url);if(['http:','https:'].includes(parsed.protocol))href=parsed.href}catch{}
 }
 return href?<a href={href} target="_blank" rel="noopener noreferrer" title={href}>{name}</a>:<>{name}</>;
}
