import {addDays,today,validDate,inferDate,uid,daysBetween,zonedTimeISO} from './core.js';

export function easterSunday(year){const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),month=Math.floor((h+l-7*m+114)/31),day=(h+l-7*m+114)%31+1;return `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;}
export function nrwHolidays(year){const easter=easterSunday(year);return [
  ['Neujahr',`${year}-01-01`],['Karfreitag',addDays(easter,-2)],['Ostermontag',addDays(easter,1)],['Tag der Arbeit',`${year}-05-01`],['Christi Himmelfahrt',addDays(easter,39)],['Pfingstmontag',addDays(easter,50)],['Fronleichnam',addDays(easter,60)],['Tag der Deutschen Einheit',`${year}-10-03`],['Allerheiligen',`${year}-11-01`],['1. Weihnachtstag',`${year}-12-25`],['2. Weihnachtstag',`${year}-12-26`]
].map(([title,date])=>({id:`nrw-${date}`,type:'holiday',area:'calendar',title,date,category:'holiday',fields:{reminders:[1]},source:'https://recht.nrw.de/lrgv/gesetz/01012000-bekanntmachung-der-neufassung-des-gesetzes-ueber-die-sonn-und-feiertage/'}));}
export function remindersFor(record){if(Array.isArray(record.fields?.reminders))return record.fields.reminders.filter(n=>Number.isFinite(n)&&n>=0);return record.type==='holiday'?[1]:record.type==='birthday'?[14,1]:[7,3,1];}
export function eventDate(record,year){let date=record.due || record.date;if(record.type==='birthday'&&validDate(date)){date=`${year}${date.slice(4)}`;if(!validDate(date))date=`${year}-02-28`;}return date;}
export function calendarEvents(records,year){const events=records.filter(r=>!r.deletedAt&&r.status!=='cancelled'&&((['event','birthday'].includes(r.type))||(['task','shopping','application'].includes(r.type)&&r.due))).flatMap(r=>{
  if(r.type==='birthday')return [year-1,year,year+1].map(y=>({...r,eventDate:eventDate(r,y),occurrence:`${r.id}:${y}`}));
  return [{...r,eventDate:eventDate(r,year),occurrence:r.id}];
});return [...events,...nrwHolidays(year).map(r=>({...r,eventDate:r.date,occurrence:r.id}))].filter(e=>validDate(e.eventDate)).sort((a,b)=>a.eventDate.localeCompare(b.eventDate));}
export function reminderCards(records,date=today()){
  const read=new Set(records.filter(r=>r.type==='reminder-read'&&!r.deletedAt).map(r=>r.fields?.key));
  return calendarEvents(records,+date.slice(0,4)).filter(r=>!['done','cancelled'].includes(r.status)).flatMap(r=>{
    const distance=daysBetween(date,r.eventDate);if(distance<0 && !['task','shopping'].includes(r.type))return [];if(distance>30)return [];
    const due=remindersFor(r).map(days=>({days,trigger:addDays(r.eventDate,-days)})).filter(x=>x.trigger<=date).sort((a,b)=>b.trigger.localeCompare(a.trigger))[0];
    if(!due)return [];const key=`${r.occurrence}${r.fields?.earlierDate?":"+r.eventDate:""}:${due.days}`;const snooze=records.find(x=>x.type==='reminder-snooze'&&x.fields?.key===key&&!x.deletedAt);
    if(read.has(key)||snooze?.due>date)return [];return [{...r,key,trigger:due.trigger,distance}];
  }).sort((a,b)=>a.eventDate.localeCompare(b.eventDate));
}
export function icsEscape(value){return String(value || '').replaceAll('\\','\\\\').replaceAll('\n','\\n').replaceAll(';','\\;').replaceAll(',','\\,');}
function fold(line){const out=[];let chunk='',bytes=0;for(const char of line){const n=new TextEncoder().encode(char).length;if(bytes+n>73){out.push(chunk);chunk=' '+char;bytes=1+n;}else{chunk+=char;bytes+=n;}}out.push(chunk);return out.join('\r\n');}
export function buildICS(records,{year=+today().slice(0,4),includeHolidays=true}={}){
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Lokal//Personal Calendar//TR','CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:Lokal'];
  const stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z/,'Z');
  const base=records.filter(r=>!r.deletedAt&&!['done','cancelled'].includes(r.status)&&(['event','birthday'].includes(r.type)||(['task','shopping','application'].includes(r.type)&&r.due)));
  if(includeHolidays)base.push(...nrwHolidays(year));
  for(const r of base){const date=r.type==='birthday'?eventDate(r,year):(r.due||r.date);if(!validDate(date))continue;
    lines.push('BEGIN:VEVENT',`UID:${icsEscape(r.id)}@lokal.local`,`DTSTAMP:${stamp}`);
    if(r.fields?.time&&r.type!=='birthday'&&r.type!=='holiday'){const iso=zonedTimeISO(date,r.fields.time);const end=new Date(Date.parse(iso)+(Number(r.fields.durationMinutes)||60)*60000).toISOString();const compact=s=>s.replace(/[-:]/g,'').replace(/\.\d+Z/,'Z');lines.push(`DTSTART:${compact(iso)}`,`DTEND:${compact(end)}`);}
    else lines.push(`DTSTART;VALUE=DATE:${date.replaceAll('-','')}`,`DTEND;VALUE=DATE:${addDays(date,1).replaceAll('-','')}`);
    lines.push(`SUMMARY:${icsEscape(r.title)}`,`DESCRIPTION:${icsEscape([r.body,r.nextStep].filter(Boolean).join('\n'))}`);
    if(r.type==='birthday')lines.push('RRULE:FREQ=YEARLY');
    for(const offset of remindersFor(r)){lines.push('BEGIN:VALARM',`TRIGGER:-P${offset}D`,'ACTION:DISPLAY',`DESCRIPTION:${icsEscape(r.title)}`,'END:VALARM');}
    lines.push('END:VEVENT');
  }lines.push('END:VCALENDAR');return lines.map(fold).join('\r\n')+'\r\n';
}
export function quickCapture(text,kind='task'){const due=inferDate(text);return {id:uid(),title:text.trim(),type:kind,area:'calendar',due:due||'',status:'open',body:'',fields:{}};}
