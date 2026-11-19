import {readFile} from 'node:fs/promises';
// Univer 1.5.0 eagerly opens IndexedDB during module import, which rejects in an
// opaque-origin iframe even when the DI storage service is overridden. Keep its
// optional UI preferences in memory; durable workbook data goes through Sparks.
// This exact, pinned replacement fails closed if the upstream implementation changes.
export const workbookSandboxStorage={name:'workbook-sandbox-storage',setup(build){build.onLoad({filter:/@univerjs\/ui\/lib\/es\/index\.js$/},async({path})=>{const source=await readFile(path,'utf8'),needle='const browserStorage = createDriver();';if(source.split(needle).length!==2)throw Error('Review the Univer sandbox storage adapter for this version');return {loader:'js',contents:source.replace(needle,`const browserStorage = new class {
 constructor(){this.values=new Map()}
 async getItem(key){return this.values.get(key)??null}
 async setItem(key,value){this.values.set(key,value);return value}
 async removeItem(key){this.values.delete(key)}
 async clear(){this.values.clear()}
 async key(index){return [...this.values.keys()][index]??null}
 async keys(){return [...this.values.keys()]}
 async iterate(fn){let index=0;for(const [key,value]of this.values){const result=fn(value,key,++index);if(result!==undefined)return result}}
}();`)}})}};
