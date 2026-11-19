export function extractionScope(row,scope){
 if(!scope)return true;
 if(row.source!=='slack')return false;
 const channel=row.channelId??/^slack__(.+?)__/.exec(row.documentId??'')?.[1];
 if(scope.channelIds?.length&&!scope.channelIds.includes(channel))return false;
 if(scope.dateFrom||scope.dateTo){const date=Date.parse(row.date);if(!Number.isFinite(date))throw Error('A source message has no usable date; cannot enforce the requested date scope');if(scope.dateFrom&&date<Date.parse(scope.dateFrom)||scope.dateTo&&date>=Date.parse(scope.dateTo))return false}
 return true;
}
