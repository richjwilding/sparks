import {AsyncLocalStorage} from 'node:async_hooks';
import {Fault} from './data.mjs';
export const identityRequests=new AsyncLocalStorage();
export function checkIdentityEpoch(epoch){const context=identityRequests.getStore();if(context&&context.epoch!==epoch)throw new Fault(401,'Sign-in configuration changed; sign in again')}
