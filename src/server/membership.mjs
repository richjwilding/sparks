// Membership is platform policy. Migrated accounts retain their original
// principal metadata; the active provider owns an explicit, verified ID mapping.
export function workspaceMember(config,p){if(!config)return true;if(!p||p.active===false)return false;const mapped=config.userSubjects&&Object.hasOwn(config.userSubjects,p.id),subject=mapped?config.userSubjects[p.id]:p.issuer===config.issuer?p.subject:null;return typeof subject==='string'&&Object.hasOwn(config.members,subject)&&!!config.members[subject]}
