import {normalize,esc as e} from './core.js';

const subject=x=>normalize(x||'').replace(/^(?:(?:re|aw|fwd|wg|yanit)\s*:\s*)+/,'').trim();
const address=x=>normalize(x||'').match(/[a-z0-9._%+-]+@[a-z0-9.-]+/)?.[0];
export function relatedMail(review,rows){
 const f=review.fields,mail=f.mail;
 if(!mail?.account)return [];
 return rows.filter(r=>{
  const g=r.fields,prior=g?.mail;
  if(r.deletedAt||r.type!=='mail-review'||r.id===review.id||!g?.fireSource||!prior||prior.account!==mail.account)return false;
  return !!((mail.threadId&&prior.threadId===mail.threadId)||(mail.supersedesMailId&&prior.id===mail.supersedesMailId)||(f.applicationId&&g.applicationId===f.applicationId)||
   (address(mail.from)&&address(prior.from)===address(mail.from)&&subject(mail.subject)&&subject(mail.subject)===subject(prior.subject)));
 }).sort((a,b)=>b.fields.mail.date.localeCompare(a.fields.mail.date));
}
export function eventCandidates(review,rows){
 const mail=review.fields.mail;
 const prior=relatedMail(review,rows).filter(r=>r.fields.mail.date<mail.date);
 const ids=new Set(prior.map(x=>x.fields.mail.id));
 return rows.filter(r=>!r.deletedAt&&['event','task'].includes(r.type)&&r.fields?.fireSource&&!['cancelled','done'].includes(r.status)&&ids.has(r.fields.sourceMail)&&(!r.fields.sourceAccount||r.fields.sourceAccount===mail.account)&&(!r.fields.sourceReviewId||prior.some(x=>x.id===r.fields.sourceReviewId)));
}
export function followChange(review){
 const m=review.fields.mail;
 if(m.change)return m.change;
 const text=normalize(m.subject+' '+(review.fields.evidence||m.body||''));
 return /cancelled|canceled|abgesagt|entfallt|storniert|iptal/.test(text)?'cancel':/reschedul|verschob|verlegt|terminanderung|new date|ertelen/.test(text)?'move':'';
}
const terms=[
 ['CV',['lebenslauf','cv','resume','ozgecmis']],
 ['Transcript',['transcript','notenspiegel','leistungsnachweis','not dokumu']],
 ['Enrolment certificate',['immatrikulation','enrolment','enrollment','studienbescheinigung','ogrenci belgesi']],
 ['Cover letter',['anschreiben','motivation','cover letter','onyazi']],
 ['Certificate',['zeugnis','certificate','sertifika','diploma']]
];
export function documentMatches(review,files){
 const m=review.fields.mail,body=normalize(m.subject+' '+m.body);
 const found=terms.filter(([,a])=>a.some(x=>body.includes(x))).map(([name])=>name);
 const list=[...new Set([...(m.requestedDocuments||[]),...found])];
 return list.map(name=>{
  const q=normalize(name),aliases=terms.find(([label,a])=>normalize(label)===q||a.some(x=>q.includes(x)))?.[1]||[q];
  return {name,matches:files.filter(x=>!x.deletedAt&&aliases.some(t=>normalize(x.name).replace(/[_-]/g,' ').includes(t))).slice(0,4)};
 });
}
export function followupPanel(review,state){
 if(!review.fields?.mail)return '';
 const docs=documentMatches(review,state.files),related=relatedMail(review,state.records),events=eventCandidates(review,state.records);
 return `<section class="followup">
 ${related.length?`<details><summary>Related messages · ${related.length}</summary>${related.map(r=>`<a class="resume-card" href="#/record/${encodeURIComponent(r.id)}">${e(r.date)} · ${e(r.title)}</a>`).join('')}</details>`:''}
 ${events.length?`<p>Check existing reminders before ${followChange(review)==='cancel'?'cancelling':'adding or moving'} an event.</p>`:''}
 ${docs.length?`<div class="form-section">Possible documents</div>${docs.map(d=>`<p>${e(d.name)} · ${d.matches.map(f=>`<button class="btn" data-action="open-file" data-id="${e(f.id)}">${e(f.name)}</button>`).join('')||'No matching file'}</p>`).join('')}`:''}
 ${review.fields.explanationTr?`<details><summary>Turkish explanation</summary><p class="body-text" lang="tr">${e(review.fields.explanationTr)}</p></details>`:`<button class="btn" data-action="explain-tr" data-id="${e(review.id)}">Explain in Turkish</button>`}
 </section>`;
}
export function addChangeFields(fields,review,rows){
 const candidates=eventCandidates(review,rows),change=followChange(review);
 const option=r=>[r.id,r.title+' · '+(r.due||r.date)+' '+(r.fields.time||'')];
 for(const [i,suggestion] of review.fields.fireReminders.entries()){
  const same=candidates.filter(r=>r.type===suggestion.kind);
  if(!same.length)continue;
  const exact=same.filter(x=>x.fields.sourceMail===review.fields.mail.supersedesMailId);
  const target=change==='move'&&review.fields.fireReminders.length===1?(exact.length===1?exact[0]:same.length===1?same[0]:null):null;
  fields.push({name:'move'+i,label:'Apply “'+suggestion.title+'” to',type:'select',value:target?.id||'',options:[['','Create a new entry'],...same.map(option)],help:'Updating an existing entry changes its date and time. Its notes and history stay intact.'});
 }
 if(candidates.length)fields.push({name:'cancelExisting',label:change==='cancel'?'Possible cancellation · select to confirm':'Retire an outdated reminder (optional)',type:'select',options:[['','Keep current reminders'],...candidates.map(option)]});
 return candidates;
}
export function rescheduled(previous,review,suggestion){
 const m=review.fields.mail;
 return {...previous,status:suggestion?previous.status:'cancelled',...(suggestion?{due:suggestion.date,date:suggestion.date}:{}),fields:{...previous.fields,
  ...(suggestion?{time:suggestion.time,timeZone:'Europe/Berlin',sourceReminderDate:suggestion.date,sourceReminderTime:suggestion.time}:{}),
  sourceReviewId:review.id,sourceAccount:m.account,sourceMail:m.id,sourceUrl:m.url,sourceEvidence:suggestion?.evidence||review.fields.evidence,
  earlierDate:previous.due||previous.date,earlierTime:previous.fields.time||'',previousSource:previous.fields.sourceMail}};
}
