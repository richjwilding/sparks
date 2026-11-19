import {Fault} from '../data.mjs';

export class UnconnectedSourceGateway {
 schema(){return {datasets:[],defaultDataset:null,noData:true,sourceUnavailable:true,notice:'No primary data connector is configured. Use Spark input and resident records, or an enabled connector.'}}
 async query(){throw new Fault(503,'This data source is not connected; configure it in Connections')}
 async get(){throw new Fault(503,'This data source is not connected; configure it in Connections')}
}
