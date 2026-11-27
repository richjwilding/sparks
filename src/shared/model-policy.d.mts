type Model={provider:string;id:string;vendor?:string};
export function publisher(model:Model):string;
export function permits(policy:Record<string,string[]>,model:Model):boolean;
export function requiresReasoning(task:string):boolean;
