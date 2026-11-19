const experiment='exp-[a-f0-9-]{36}';
const draft=new RegExp('^(dashboard|calculator|table|technology|timeline|knowledge|'+experiment+')$');
export function workspaceTarget(search){const id=new URLSearchParams(search).get('artefact');return id&&draft.test(id)?id:null}
export function validSparkReturn(path){return typeof path==='string'&&(path==='/auth/provider-test'||new RegExp('^/\\?spark='+experiment+'$').test(path)||new RegExp('^/\\?artefact=(dashboard|calculator|table|technology|timeline|knowledge|'+experiment+')$').test(path))}
export function workspaceLogin(loginUrl,search){const id=workspaceTarget(search);return id?loginUrl+(loginUrl.includes('?')?'&':'?')+'returnTo='+encodeURIComponent('/?artefact='+id):loginUrl}
