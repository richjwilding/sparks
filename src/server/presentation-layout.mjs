import {Fault} from './data.mjs';
export class PresentationLayoutError extends Fault{
 constructor(diagnostics){super(422,'The text needs more room; the prepared layout can be repaired.');this.code='PRESENTATION_LAYOUT';this.diagnostics=validateLayoutDiagnostics(diagnostics)}
}
export function validateLayoutDiagnostics(value){
 if(value?.version!==1||value.status!=='needs_repair'||!Number.isSafeInteger(value.totalIssues)||value.totalIssues<1||!Array.isArray(value.issues)||!value.issues.length||value.issues.length>10000||value.totalIssues<value.issues.length)throw Error('Invalid layout diagnostics');
 const issues=value.issues.map(i=>{
  if(!['TEXT_OVERFLOW','UNSUPPORTED_TYPOGRAPHY'].includes(i.code)||typeof i.name!=='string'||i.name.length>160||typeof i.message!=='string'||i.message.length>1000||!Number.isSafeInteger(i.objectId)||i.objectId<1)throw Error('Invalid layout issue');
  if(i.cell&&(!Number.isSafeInteger(i.cell.row)||!Number.isSafeInteger(i.cell.column)||i.cell.row<0||i.cell.column<0||i.cell.row>1000||i.cell.column>1000))throw Error('Invalid table diagnostic');
  const out={...(i.cell?{cell:{row:i.cell.row,column:i.cell.column}}:{}),code:i.code,name:i.name,objectId:i.objectId,message:i.message,provisionalIds:i.provisionalIds===true};
  if(typeof i.slideId==='string'&&i.slideId.length<=100)out.slideId=i.slideId;if(Number.isInteger(i.slideIndex)&&i.slideIndex>=0&&i.slideIndex<30)out.slideIndex=i.slideIndex;
  if(typeof i.inputPath==='string'&&/^(plan\/slides\/\d+|actions\/\d+\/content)\/elements\/\d+$/.test(i.inputPath))out.inputPath=i.inputPath;
  for(const k of ['availableWidth','availableHeight','requiredWidth','requiredHeight','requestedFontSize','minimumFontSize','wrappedLines'])if(i[k]!==undefined){if(typeof i[k]!=='number'||!Number.isFinite(i[k])||i[k]<0||i[k]>1000000)throw Error('Invalid layout measurement');out[k]=i[k]}
  return out;
 });return {version:1,status:'needs_repair',totalIssues:value.totalIssues,truncated:value.totalIssues>issues.length,issues};
}
