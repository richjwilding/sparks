export function activitySequence<S extends {id:string;order?:number},N extends {id:string;order?:number}>(notes:N[],steps:S[]):{key:string;steps:S[];note?:N}[];
