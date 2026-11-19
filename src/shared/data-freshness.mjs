// The chosen capture policy and the effective freshness are separate: some
// capabilities remain live even when eligible captures use snapshots.
export function dataFreshnessLabel(policy){
 if(policy?.mode==='mixed'||policy?.mode==='snapshot'&&policy.liveOnly?.length)return 'Mixed';
 return policy?.mode==='snapshot'?'Snapshot':'Live';
}
export function dataFreshnessDescription(policy){
 if(policy?.mode==='snapshot'&&policy.liveOnly?.length)return 'Eligible source data uses snapshots. The capabilities listed below remain live.';
 if(policy?.mode==='mixed')return 'Source groups currently use different freshness settings. Choose a common mode for eligible sources.';
 return policy?.mode==='snapshot'?'Eligible source data uses snapshots.':'Source data is fetched live.';
}
