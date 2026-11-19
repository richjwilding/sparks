// Compatibility entry points; provider schemas live in the installed source.
import {sourceFeature} from './primary-source.mjs';
export const validateQueries=(...args)=>sourceFeature('validateQueries')(...args);
export const tableQuery=(...args)=>sourceFeature('tableQuery')(...args);
