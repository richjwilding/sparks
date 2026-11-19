const titles={
 'inspect-artefacts':'Spark catalogue inspected','inspect-history':'Spark history inspected','inspect-source':'Spark source inspected','inspect-database':'Spark database inspected',
 'oauth-application':'OAuth application configured','service-credentials':'Service key updated','source-connected':'Source connected','source-disconnected':'Source disconnected','source-organisation':'Source organisation selected','review-tool-inventory':'Connector tools reviewed','migrate-source-application':'Source application migrated','migrate-service-policy':'Service access migrated',
 'bootstrap-admin':'Initial administrator assigned','user-access':'User access changed','connector-policy':'Connector policy updated',
 save:'Sign-in draft saved',discover:'Sign-in provider checked',verify:'Sign-in identity verified',activate:'Sign-in provider activated',rollback:'Sign-in provider rolled back','recover-operator':'Operator sign-in restored'
};
export const auditTitle=action=>titles[action]??String(action??'Unknown event').replaceAll('-',' ');
export const auditCategory=(action,origin)=>origin==='authentication'?'authentication':String(action??'').startsWith('inspect-')?'inspection':['user-access','bootstrap-admin'].includes(action)?'users':'connectors';
