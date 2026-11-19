import {Store} from '../store.mjs';
import {configuration,TransientCache,ObjectStore,Sessions} from './services.mjs';
import {PostgresStore} from './postgres-store.mjs';
export async function openStorage(){
 if((process.env.STORAGE_BACKEND??'file')==='file')return {store:new Store(process.env.STATE_DIR??'.phase0'),sessions:new Sessions(),cache:null,objects:null,async close(){await this.store.close()}};
 if(process.env.STORAGE_BACKEND!=='postgres')throw Error('Unknown storage backend');
 const config=await configuration(),cache=new TransientCache(config.redis.url,config.namespace??'builder:');await cache.connect();const objects=new ObjectStore(config.s3,cache);const store=new PostgresStore(config.postgres,objects);
 try{await store.init()}catch(e){await store.pool.end();objects.close();await cache.close();throw e}
 return {store,sessions:new Sessions(cache,store),cache,objects,async close(){await store.close();await cache.close();objects.close()}};
}
