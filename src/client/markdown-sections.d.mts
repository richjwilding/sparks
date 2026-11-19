export type MarkdownSection={title?:string;body:string;children:MarkdownSection[]};
export function markdownSections(text:string):MarkdownSection;
