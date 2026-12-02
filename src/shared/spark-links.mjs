const experiment='exp-[a-f0-9-]{36}';
const sharedChat=new RegExp('^'+experiment+'$');
export function originalChatTarget(search){const id=new URLSearchParams(search).get('originalChat');return id&&sharedChat.test(id)?id:null}
const draft=new RegExp('^(dashboard|calculator|table|technology|timeline|knowledge|'+experiment+')$');
export function workspaceTarget(search){const id=new URLSearchParams(search).get('artefact');return id&&draft.test(id)?id:null}
export function validSparkReturn(path){return typeof path==='string'&&(path==='/auth/provider-test'||new RegExp('^/\\?originalChat='+experiment+'$').test(path)||new RegExp('^/\\?spark='+experiment+'$').test(path)||new RegExp('^/\\?artefact=(dashboard|calculator|table|technology|timeline|knowledge|'+experiment+')$').test(path))}
export function workspaceLogin(loginUrl,search){const shared=originalChatTarget(search),id=shared??workspaceTarget(search);return id?loginUrl+(loginUrl.includes('?')?'&':'?')+'returnTo='+encodeURIComponent('/?'+(shared?'originalChat':'artefact')+'='+id):loginUrl}
