export function failureMessage(reason='',{previewUpdated=false}={}){
 if(previewUpdated){
  const explanation=/schema.*incompatible|schema version cannot change|migration.*saved records/i.test(reason)?'Pi couldn’t apply that attempt because it would have changed the format of your saved data.':/permission|Principal unavailable/i.test(reason)?'Pi couldn’t apply that attempt because its access check failed.':/Draft changed|candidate.*preserved/i.test(reason)?'Pi couldn’t apply that attempt because another update changed the Spark.':'Pi couldn’t complete that attempt.';
  return explanation+' A separate update is now applied to the preview.';
 }
 if(/Model output token limit reached/i.test(reason))return 'The model reached its response-length limit before completing the update. Your preview is unchanged.';
 if(/Pi turn exceeded .* second budget/i.test(reason))return 'This build reached its time limit before completing the update. Your preview is unchanged.';
 if(/^This update is incomplete:/.test(reason))return reason;
 if(/schema.*incompatible|schema version cannot change|migration.*saved records/i.test(reason))return 'I couldn’t apply this update because it would change the format of your saved data. Your current Spark and saved data are unchanged.';
 if(/Draft changed|candidate.*preserved/i.test(reason))return 'Another update changed the Spark while I was working. Your latest preview is safe; refresh and try again.';
 if(/permission|Principal unavailable/i.test(reason))return 'I couldn’t apply this request because your access has changed. Your preview is unchanged.';
 return 'I couldn’t complete that request. Your preview is unchanged.';
}
