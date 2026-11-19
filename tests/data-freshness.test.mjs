import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dataFreshnessLabel,dataFreshnessDescription} from '../src/shared/data-freshness.mjs';
test('snapshot with live-only sources is visibly mixed without changing capture policy',()=>{
 const policy={mode:'snapshot',liveOnly:['Exa web search']};assert.equal(dataFreshnessLabel(policy),'Mixed');assert.match(dataFreshnessDescription(policy),/remain live/);assert.equal(policy.mode,'snapshot');
 assert.equal(dataFreshnessLabel({mode:'snapshot',liveOnly:[]}), 'Snapshot');assert.equal(dataFreshnessLabel({mode:'live',liveOnly:['Exa']}),'Live');assert.equal(dataFreshnessLabel({mode:'mixed'}),'Mixed');assert.match(dataFreshnessDescription({mode:'mixed'}),/different freshness/);
});
