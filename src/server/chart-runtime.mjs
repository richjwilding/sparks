import {readFile} from 'node:fs/promises';
// Historical sources without an engine stamp used the Recharts contract.
export async function chartRuntime(revision){return revision.runtime??JSON.parse(await readFile('dist/runtime/'+(revision.toolchain?.chartEngine==='tanstack-v1'?'manifest.json':'legacy-manifest.json'),'utf8'))}
