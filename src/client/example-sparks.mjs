// Examples are the shipped synthetic demos, not every parentless workspace.
const examples=new Set(['dashboard','calculator','table','technology','timeline']);
export function isExampleSpark(spark){return !spark.owner&&!spark.sourceArtefact&&examples.has(spark.id)}
