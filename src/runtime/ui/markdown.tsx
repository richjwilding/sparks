import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
// Model/source content is text: raw HTML and remote images are never executed or loaded.
export function Markdown({children}:{children:string}){
 return <div className="min-w-0 break-words text-sm leading-relaxed [&_h1]:text-xl [&_h2]:text-lg [&_h3]:text-base [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_p]:my-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1 [&_pre]:overflow-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3 [&_table]:w-full [&_th]:border-b [&_th]:p-2 [&_th]:text-left [&_td]:border-b [&_td]:p-2"><ReactMarkdown skipHtml remarkPlugins={[remarkGfm]} components={{img:()=>null,a:({children,href})=><a href={href} target="_blank" rel="noopener noreferrer" className="underline">{children}</a>,table:({children})=><div className="overflow-x-auto"><table>{children}</table></div>}}>{children}</ReactMarkdown></div>;
}
