import {openStorage} from '../src/server/storage/open.mjs';
import {backup,restore} from '../src/server/storage/backup.mjs';
const action=process.argv[2],path=process.argv[3];if(!['backup','restore'].includes(action)||!path)throw Error('Usage: STORAGE_BACKEND=postgres node scripts/storage-backup.mjs backup|restore DIRECTORY');
const storage=await openStorage();if(storage.store.kind!=='postgres')throw Error('PostgreSQL mode is required');
try{console.log(JSON.stringify(await(action==='backup'?backup:restore)(storage.store,path)))}finally{await storage.close()}
