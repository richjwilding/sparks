import {compile} from 'tailwindcss';
import {Scanner} from '@tailwindcss/oxide';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const root=require.resolve('tailwindcss/package.json').replace(/package\.json$/,'');
const base=readFileSync(root+'theme.css','utf8')+'\n@layer base, components, utilities;\n@layer base {\n'+readFileSync(root+'preflight.css','utf8')+'\n}\n'+readFileSync(new URL('../runtime/theme.css',import.meta.url),'utf8')+'\n@tailwind utilities;';
const ui=new URL('../runtime/ui/',import.meta.url);
const components=readdirSync(ui).filter(f=>/\.tsx$/.test(f)).map(f=>readFileSync(new URL(f,ui),'utf8')).join('\n');
export async function artefactStyles(source){
 // No filesystem scanning, generated imports or network access: only submitted TSX and trusted components.
 const scanner=new Scanner({sources:[]});const candidates=scanner.scanFiles([{content:source+'\n'+components,extension:'tsx'}]);
 const css=(await compile(base)).build(candidates);if(Buffer.byteLength(css)>200000)throw Error('Generated styles exceed 200 KB');return css;
}
