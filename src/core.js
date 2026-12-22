export const AREAS = [
  { id:'work', name:'Work, career & finance', short:'Work & finance', icon:'briefcase', color:'mint', description:'Applications, employment and finances.' },
  { id:'projects', name:'Projects', short:'Projects', icon:'layers', color:'lavender', description:'Track each step from idea to completion.' },
  { id:'courses', name:'Courses', short:'Courses', icon:'book', color:'peach', description:'Topics, resources and open questions.' },
  { id:'growth', name:'Personal growth & languages', short:'Explore & learn', icon:'spark', color:'lemon', description:'Explore new topics and practise your skills.' },
  { id:'health', name:'Fitness, health & nutrition', short:'Fitness & health', icon:'heart', color:'rose', description:'Track small changes over time.' },
  { id:'archive', name:'My file archive', short:'Documents', icon:'folder', color:'blue', description:'Keep your documents and notes in order.' },
  { id:'calendar', name:'Calendar & reminders', short:'Calendar & lists', icon:'calendar', color:'mint', description:'Upcoming events, tasks and shopping.' }
];
export const MARKERS = { '!!':'Very important', '!':'Important', '?':'I have a question', '??':'I need help understanding this', '!?':'Revisit later' };
export const APP_STATUSES = { saved:'Saved', draft:'Preparing', sent:'Sent', received:'Application received', waiting:'Awaiting a reply', interview:'Interview', offer:'Offer', rejected:'Rejected', withdrawn:'Withdrawn' };
export const STAGES = ['Idea', 'Research', 'Planning', 'First version', 'Testing', 'Development', 'Completed'];
export const uid = () => globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const normalize = value => String(value ?? '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('ı','i').replaceAll('ş','s').replaceAll('ğ','g');
export const number = value => value === '' || value == null ? null : Number(String(value).replace(',','.'));
export const formatNumber = (n, digits=0) => n == null || !Number.isFinite(n) ? '—' : n.toLocaleString('en-GB', {maximumFractionDigits:digits});
export const currency = n => new Intl.NumberFormat('en-GB',{style:'currency',currency:'EUR'}).format(n || 0);
export function today(timeZone='Europe/Berlin', date=new Date()) {
  const p = new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  return `${p.find(x=>x.type==='year').value}-${p.find(x=>x.type==='month').value}-${p.find(x=>x.type==='day').value}`;
}
export function validDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(Date.parse(s+'T12:00:00Z')) && new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s; }
export function addDays(s, days) { const d=new Date(s+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+days); return d.toISOString().slice(0,10); }
export function daysBetween(a,b) { return Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000); }
export function weekStart(s) { const day=new Date(s+'T12:00:00Z').getUTCDay(); return addDays(s,-((day+6)%7)); }
export function dateLabel(s, options={}) { if(!validDate(s)) return s || 'No date'; return new Date(s+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',...options,timeZone:'UTC'}); }
export function breadcrumb(record, records) {
  const parts=[]; const visited=new Set(); let r=record;
  while(r && !visited.has(r.id)){ visited.add(r.id); parts.unshift(r.title || 'Untitled'); r=records.find(x=>x.id===r.parentId); }
  return parts.join(' › ');
}
export function searchRecord(record, query, files=[]) {
  const haystack=[record.title,record.body,record.nextStep,...Object.values(record.fields || {}),...files.filter(f=>f.recordId===record.id).flatMap(f=>[f.name,f.text])].join('\n');
  const words=normalize(query).match(/"[^"]+"|\S+/g)?.map(x=>x.replaceAll('"','')) || [];
  if(!words.every(x=>normalize(haystack).includes(x)))return null;
  const index=normalize(haystack).indexOf(words[0] || '');
  return haystack.slice(Math.max(0,index-65),index+180).trim();
}
export function energyBalance(entry) {
  const baseline=number(entry.baseline); const cardio=number(entry.cardio) ?? 0;
  const low=number(entry.intakeLow); const high=number(entry.intakeHigh);
  if (baseline==null || low==null || !Number.isFinite(baseline) || !Number.isFinite(low) || !Number.isFinite(cardio) || baseline<0 || low<0 || cardio<0 || (high!=null && (!Number.isFinite(high)||high<low)))return null;
  return { min:high==null?null:baseline+cardio-high, max:baseline+cardio-low, expenditure:baseline+cardio, intakeLow:low, intakeHigh:high, cardio };
}
export function weeklySummary(records,start) {
  const end=addDays(start,6); const rows=records.filter(r=>!r.deletedAt && r.type==='health' && r.date>=start && r.date<=end);
  const duplicateDates=[...new Set(rows.filter(r=>rows.filter(x=>x.date===r.date).length>1).map(r=>r.date))];
  const unique=rows.filter(r=>!duplicateDates.includes(r.date));
  const balances=unique.map(r=>energyBalance(r.fields || {})).filter(Boolean);
  const intakes=unique.map(r=>({low:number(r.fields?.intakeLow),high:number(r.fields?.intakeHigh)})).filter(i=>i.low!=null&&Number.isFinite(i.low)&&i.low>=0&&(i.high==null||Number.isFinite(i.high)&&i.high>=i.low));
  const weights=unique.map(r=>number(r.fields?.weight)).filter(n=>n!=null && n>0 && Number.isFinite(n));
  const cardios=unique.map(r=>number(r.fields?.cardio)).filter(n=>n!=null&&Number.isFinite(n)&&n>=0);
  const expenditures=unique.map(r=>({baseline:number(r.fields?.baseline),cardio:number(r.fields?.cardio)??0})).filter(x=>x.baseline!=null&&Number.isFinite(x.baseline)&&x.baseline>=0&&Number.isFinite(x.cardio)&&x.cardio>=0).map(x=>x.baseline+x.cardio);
  const sum=key=>balances.reduce((n,b)=>n+(b[key] || 0),0);
  return {start,end,rows:rows.map(r=>structuredClone(r)),duplicateDates,recordedDays:new Set(rows.map(r=>r.date)).size,calorieDays:balances.length,intakeDays:intakes.length,expenditureDays:expenditures.length,cardioDays:cardios.length,weightDays:weights.length,averageWeight:weights.length?weights.reduce((a,b)=>a+b,0)/weights.length:null,
    balanceMin:balances.length && balances.every(b=>b.min!=null)?sum('min'):null,balanceMax:balances.length?sum('max'):null,
    intakeLow:intakes.length?intakes.reduce((s,i)=>s+i.low,0):null,intakeHigh:intakes.length&&intakes.every(i=>i.high!=null)?intakes.reduce((s,i)=>s+i.high,0):null,
    expenditure:expenditures.length?expenditures.reduce((a,b)=>a+b,0):null,cardio:cardios.length?cardios.reduce((a,b)=>a+b,0):null};
}
export function compareClocks(a={},b={}) { let less=false,more=false; for(const k of new Set([...Object.keys(a),...Object.keys(b)])){if((a[k]||0)<(b[k]||0))less=true;if((a[k]||0)>(b[k]||0))more=true;}return less&&more?'concurrent':less?'before':more?'after':'equal'; }
export function wouldCycle(id,parentId,records) { const visited=new Set([id]);let parent=parentId;while(parent){if(visited.has(parent))return true;visited.add(parent);parent=records.find(x=>x.id===parent)?.parentId;}return false; }
export function inferDate(text, base=today()) {
  const iso=text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/); if(iso && validDate(iso[0]))return iso[0];
  const numeric=text.match(/\b(\d{1,2})[./](\d{1,2})(?:[./](20\d{2}))?\b/);
  const months=['ocak','subat','mart','nisan','mayis','haziran','temmuz','agustos','eylul','ekim','kasim','aralik','january','february','march','april','may','june','july','august','september','october','november','december'];
  const named=normalize(text).match(new RegExp(`\\b(\\d{1,2})\\s+(${months.join('|')})(?:\\s+(20\\d{2}))?\\b`));
  let day,month,year;
  if(numeric){day=+numeric[1];month=+numeric[2];year=numeric[3];}
  else if(named){day=+named[1];month=months.indexOf(named[2])%12+1;year=named[3];}
  else if(/\b(?:yarin|tomorrow)\b/.test(normalize(text)))return addDays(base,1);
  else if(/\b(?:bugun|today)\b/.test(normalize(text)))return base;
  else return null;
  let result=`${year || base.slice(0,4)}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
  if(!validDate(result))return null;
  if(!year && result<base)result=`${+base.slice(0,4)+1}${result.slice(4)}`;
  return validDate(result)?result:null;
}
export function progress(records,parentId) {
  const children=records.filter(r=>!r.deletedAt&&!r.fields?.minihubPreviousPlan&&r.parentId===parentId&&['task','topic','milestone'].includes(r.type));
  return {total:children.length,done:children.filter(r=>r.status==='done').length,questions:children.filter(r=>r.markers?.some(m=>['?','??','!?'].includes(m))).length};
}
export function bytes(n){if(!n)return '0 B'; const units=['B','KB','MB','GB'];const i=Math.min(3,Math.floor(Math.log(n)/Math.log(1024)));return `${formatNumber(n/1024**i,i?1:0)} ${units[i]}`;}
export function safeUrl(url){try{const u=new URL(url);return ['http:','https:'].includes(u.protocol)?u.href:null;}catch{return null;}}
export function zonedTimeISO(date,time,timeZone='Europe/Berlin'){
 if(!validDate(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new Error('Choose a valid date and time.');
 const [year,month,day]=date.split('-').map(Number),[hour,minute]=time.split(':').map(Number);const desired=Date.UTC(year,month-1,day,hour,minute);let guess=desired;
 const formatter=new Intl.DateTimeFormat('en-GB',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 for(let i=0;i<5;i++){const p=Object.fromEntries(formatter.formatToParts(new Date(guess)).map(x=>[x.type,x.value]));const represented=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);if(represented===desired)return new Date(guess).toISOString();guess+=desired-represented;}
 throw new Error('This time does not exist when the clocks change. Choose another time.');
}
