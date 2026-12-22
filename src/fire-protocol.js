import {validDate,zonedTimeISO,today} from './core.js';
export const FIRE_CATEGORIES={work:'Work',courses:'Courses',finance:'Finance',health:'Health',personal:'Personal',other:'Other'};
export function fireNoticeItems(records,date=today()){
 return records.filter(r=>!r.deletedAt&&r.type==='mail-review'&&r.fields?.fireSource&&r.fields.reviewState==='review'&&!r.fields.noticeReadAt&&(!r.fields.noticeSnoozedUntil||r.fields.noticeSnoozedUntil<=date)).map(record=>{const dates=(record.fields.fireReminders||[]).map(r=>r.date).filter(validDate).sort();return {record,due:dates[0]||'',important:record.fields.firePriority==='high'};}).sort((a,b)=>Number(!!b.due&&b.due<=date)-Number(!!a.due&&a.due<=date)||Number(b.important)-Number(a.important)||(a.due||'9999').localeCompare(b.due||'9999')||b.record.createdAt.localeCompare(a.record.createdAt));
}
export const fireIdOK=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(value);
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
function text(value,name,max=1000,optional=false){if(optional&&value==null)return '';if(typeof value!=='string'||value.length>max||(!optional&&!value.trim()))throw Error('Invalid Fire field '+name+'.');return value;}
function instant(value,name){text(value,name,50);if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!validDate(value.slice(0,10))||+value.slice(11,13)>23||+value.slice(14,16)>59||+value.slice(17,19)>59||!Number.isFinite(Date.parse(value)))throw Error('Time zone required in Fire field '+name+'.');return new Date(value).toISOString();}
export function validateFirePacket(input){
 if(new TextEncoder().encode(JSON.stringify(input)).byteLength>2*1024*1024)throw Error('Fire packet exceeds 2 MB.');
 if(!object(input)||input.format!=='lokal-fire-scan'||input.schema!==1||!fireIdOK(input.runId)||!fireIdOK(input.deviceId))throw Error('Unsupported Fire packet.');
 const account=text(input.account,'Gmail account',254).trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account))throw Error('Gmail account required.');
 if(!object(input.window)||typeof input.window.complete!=='boolean')throw Error('Missing scan window.');
 const since=instant(input.window.since,'start'),through=instant(input.window.through,'end');if(since>through)throw Error('Invalid scan date order.');
 if(!Array.isArray(input.messages)||input.messages.length>1000)throw Error('Fire packet limited to 1,000 relevant messages.');
 const messages=input.messages.map(mail=>{
  if(!object(mail))throw Error('Invalid Fire message.');const raw=text(mail.id,'message ID',200).replace(/^gmail:/,'');if(!/^[a-zA-Z0-9._:-]+$/.test(raw))throw Error('Invalid Gmail message ID.');
  const date=instant(mail.date,'message date');if(date<since||date>through)throw Error('Message outside scan window.');
  const body=text(mail.body,'message body',20000),evidence=text(mail.evidence,'source excerpt',1500,true),status=mail.status??null;
  const scope=mail.scope??'application',priority=mail.priority??'normal',category=mail.category??(scope==='application'?'work':'other');
  if(!['application','general'].includes(scope)||!['normal','high'].includes(priority)||!Object.hasOwn(FIRE_CATEGORIES,category))throw Error('Invalid message scope, priority or category.');
  if(status!==null&&!['received','interview','offer','rejected'].includes(status))throw Error('Invalid application status.');
  if((status||scope==='general')&&(!evidence||!body.includes(evidence)))throw Error('Include an exact source excerpt for status or general suggestions.');
  let url=text(mail.url,'message URL',1200,true);if(url){const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.hostname!=='mail.google.com'||!parsed.pathname.startsWith('/mail/'))throw Error('Source must point to a Gmail message.');}
  const applicationId=mail.applicationId==null?null:text(mail.applicationId,'application ID',200),applicationRevision=text(mail.applicationRevision,'application revision',200,true);
  if(applicationId&&!applicationRevision)throw Error('Matched application requires its original revision.');
  if(scope==='general'&&(applicationId||status))throw Error('General alerts cannot change application status.');
  if(!Array.isArray(mail.reminders??[])||(mail.reminders??[]).length>10)throw Error('Invalid reminders.');
  const reminders=(mail.reminders??[]).map(reminder=>{
   if(!object(reminder)||!fireIdOK(reminder.id)||!['task','event'].includes(reminder.kind)||!validDate(reminder.date))throw Error('Invalid reminder ID, type or date.');
   const time=text(reminder.time,'reminder time',5,true),quote=text(reminder.evidence,'date source',1500);if(reminder.timeZone&&reminder.timeZone!=='Europe/Berlin')throw Error('Convert reminder date and time to Berlin time.');if(!body.includes(quote))throw Error('Reminder evidence missing from message.');
   if(time)zonedTimeISO(reminder.date,time,'Europe/Berlin');
   return {id:reminder.id,kind:reminder.kind,title:text(reminder.title,'reminder title',300),date:reminder.date,time,timeZone:'Europe/Berlin',evidence:quote};
  });
  if(new Set(reminders.map(r=>r.id)).size!==reminders.length)throw Error('Duplicate reminder ID.');
  const threadId=text(mail.threadId,'thread',200,true),prior=text(mail.supersedesMailId,'prior message',200,true).replace(/^gmail:/,''),change=text(mail.change,'change',12,true);
  if(!['','cancel','move'].includes(change)||[threadId,prior].some(x=>x&&!/^[a-zA-Z0-9._:-]+$/.test(x))||prior===raw)throw Error('Invalid Fire conversation reference.');
  if(change&&(!evidence||!body.includes(evidence)))throw Error('Missing change evidence.');
  if(mail.requestedDocuments!=null&&(!Array.isArray(mail.requestedDocuments)||mail.requestedDocuments.length>15))throw Error('Invalid document list.');
  const requestedDocuments=(mail.requestedDocuments||[]).map(v=>text(v,'document',150));
  return {id:'gmail:'+raw,threadId,supersedesMailId:prior?'gmail:'+prior:'',change,requestedDocuments,provider:'gmail',account,date,from:text(mail.from,'sender',500),subject:text(mail.subject,'subject',500),body,url,scope,priority,category,applicationId,applicationRevision,status,evidence,reason:text(mail.reason,'analysis summary',2000),reminders};
 });
 if(new Set(messages.map(mail=>mail.id)).size!==messages.length)throw Error('Duplicate Fire message.');
 const scanScope=input.scanScope??'applications';if(!['applications','all-important'].includes(scanScope))throw Error('Invalid Fire scope.');if(scanScope==='applications'&&messages.some(m=>m.scope==='general'))throw Error('General alerts require a broader scan scope.');
 return {format:'lokal-fire-scan',schema:1,runId:input.runId,deviceId:input.deviceId,account,scanScope,window:{since,through,complete:input.window.complete},summary:text(input.summary,'session summary',4000,true),messages};
}
export function projectFireContext(input){
 if(!object(input)||!fireIdOK(input.deviceId)||!Array.isArray(input.applications)||input.applications.length>10000)throw Error('Invalid Fire context.');
 return {format:'lokal-fire-context',schema:1,deviceId:input.deviceId,exportedAt:instant(input.exportedAt,'context date'),applications:input.applications.map(app=>({id:text(app.id,'application ID',200),revision:text(app.revision,'application revision',200),title:text(app.title,'application title',500),company:text(app.company,'company',500,true),position:text(app.position,'position',500,true),status:text(app.status,'status',100,true)}))};
}
