export const EXA_SEARCH_TYPES=[
 {id:'auto',label:'Auto',description:'General search; balanced default.'},
 {id:'lite',label:'Lite',description:'Lower-cost, low-latency search using cached content.'},
 {id:'deep-lite',label:'Deep lite',description:'Lightweight research and synthesis.'},
 {id:'deep',label:'Deep',description:'Multi-step research; slower and potentially more expensive.'},
 {id:'neural',label:'Neural',description:'Embedding-based search (compatibility mode).',legacy:true},
 {id:'fast',label:'Fast',description:'Legacy low-latency mode; Lite is preferred.',legacy:true},
 {id:'instant',label:'Instant',description:'Legacy real-time mode; Lite is preferred.',legacy:true},
 {id:'deep-reasoning',label:'Deep reasoning',description:'Legacy reasoning-intensive mode; Deep is preferred.',legacy:true}
];
