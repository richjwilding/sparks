type Step={id:string;title:string;inputs:string[]};
type Definition={inputs:string[];steps:Step[];output:string};

// Each card follows one branch back to its actual dependencies. Where the
// output brings several branches together, show that assembly as its own card.
export function preparationFlows(definition:Definition,requestedStep?:string){
 const paths=new Map<string,Set<string>>();
 for(const step of definition.steps){
  const path=new Set<string>();
  for(const input of step.inputs)for(const prior of paths.get(input)??[])path.add(prior);
  path.add(step.id);paths.set(step.id,path);
 }
 const output=definition.steps.find(step=>step.id===definition.output);
 if(!output)return [];
 const inputs=output.inputs.filter(id=>paths.has(id));
 const branches=inputs.filter(id=>!inputs.some(other=>other!==id&&paths.get(other)?.has(id)));
 function card(target:Step,ids:Set<string>){
  const steps=definition.steps.filter(step=>ids.has(step.id));
  return {target,steps,inputs:[...new Set(steps.flatMap(step=>step.inputs).filter(input=>!ids.has(input)))]};
 }
 const flows=branches.length<2?[card(output,paths.get(output.id)!)]:[...definition.steps.filter(step=>branches.includes(step.id)).map(step=>card(step,paths.get(step.id)!)),card(output,new Set([output.id]))];
 const requested=definition.steps.find(step=>step.id===requestedStep);
 if(requested&&!flows.some(flow=>flow.target.id===requested.id))flows.push(card(requested,paths.get(requested.id)!));
 return flows;
}
