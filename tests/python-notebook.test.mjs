import test from 'node:test';
import assert from 'node:assert/strict';
import {notebookCells,validateNotebook} from '../src/server/python-notebook.mjs';
test('notebook partitions cover the full source and combine libraries and adjacent operations',()=>{
 const source='import pandas as pd\nfrom statistics import median\n\ndef analyse(inputs, parameters):\n    rows = inputs["data"]\n    values = [r["value"] for r in rows]\n\n    return [{"value": median(values)}]\n';
 const steps=[{line:1,endLine:1,label:'Load library',kind:'setup'},{line:2,endLine:2,label:'Load library',kind:'setup'},{line:5,endLine:5,label:'Set rows',kind:'transform'},{line:6,endLine:6,label:'Set values',kind:'transform'},{line:8,endLine:8,label:'Return output',kind:'return'}];
 const cells=notebookCells(source,steps);assert.equal(cells.length,3);assert.equal(cells[0].title,'Load libraries: pandas, statistics');assert.equal(cells[1].line,3);assert.equal(cells[1].endLine,6);assert.equal(cells.at(-1).endLine,source.split('\n').length);
 const covered=cells.flatMap(cell=>Array.from({length:cell.endLine-cell.line+1},(_,i)=>cell.line+i));assert.deepEqual(covered,Array.from({length:source.split('\n').length},(_,i)=>i+1));
 const result=validateNotebook({summary:'Summarise the saved values.',sections:[{title:'Libraries',text:'Prepare the libraries.',cells:['b1']},{title:'Calculate the middle value',text:'Read each value and return its median.',cells:['b2','b3']}]},cells);assert.equal(result.sections[0].title,cells[0].title);assert.equal(result.sections[1].endLine,cells[2].endLine);
});
test('annotations cannot hide, duplicate or reorder code cells',()=>{
 const cells=[{id:'b1',kind:'libraries',title:'Load libraries: statistics',line:1,endLine:2},{id:'b2',kind:'logic',line:3,endLine:5}];
 const base={summary:'Calculate a result.',sections:[{title:'Libraries',text:'Load statistics.',cells:['b1']},{title:'Calculate',text:'Calculate the result.',cells:['b2']}]};
 for(const ids of [[['b1']], [['b2'],['b1']], [['b1'],['b1','b2']], [['b1','b2']]])assert.throws(()=>validateNotebook({...base,sections:ids.map(cells=>({title:'A stage',text:'A short annotation.',cells}))},cells),{status:422});
 assert.equal(validateNotebook(base,cells).sections.length,2);
});
