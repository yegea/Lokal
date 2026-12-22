import test from 'node:test';
import assert from 'node:assert/strict';
import {boardDraft,boardRecords,recall,dailyBriefing,followUpDays,resumeStep} from '../src/insights.js';
import {seal,unseal,selectiveTransfer} from '../src/transfer.js';
import {relatedMail,eventCandidates,followChange,documentMatches,rescheduled} from '../src/followup.js';
import {calendarEvents,reminderCards} from '../src/calendar.js';
import {validateFirePacket} from '../src/fire-protocol.js';
import {inferDate} from '../src/core.js';
import {fieldHTML,SCHEMAS} from '../src/forms.js';

const day='2026-12-14';
const application={id:'a',type:'application',date:'2026-11-30',status:'sent',title:'Student role',fields:{}};
test('Briefing respects snoozing, ignores completed work and counts distinct training days',()=>{
 const rows=[application,{id:'t',type:'task',due:day},{type:'task',status:'done',due:day},{type:'shopping',status:'cancelled',due:day},
 {type:'project',id:'p',date:'2026-10-10'},{type:'project',id:'p2',date:'2026-10-10'},{type:'journal',parentId:'p2',date:day},
 {type:'mail-review',fields:{fireSource:true,reviewState:'review',noticeSnoozedUntil:'2026-12-15'}},
 ...[day,day,'2026-12-13'].map(date=>({date,type:'health',fields:{trained:true}}))];
 const result=dailyBriefing(rows,day);
 assert.equal(result.workouts,1);assert.equal(result.alerts,0);
 assert.deepEqual(result.items.map(x=>x.record.id),['t','a','p']);
 assert.equal(followUpDays(application,[application],day),14);
 assert.equal(followUpDays(application,[{type:'mail-review',fields:{applicationId:'a',reviewState:'review'}}],day),0);
});
test('Memory is bilingual, groups by currency and calendar month and excludes old rows and transfers',()=>{
 const expenses=[['Gider',10.2,'EUR','2026-10-01'],['Expense',3.3,'EUR',day],['Transfer',50,'EUR',day],['Gider',99,'EUR','2026-09-30'],['Gider',35,'USD',day]].map(([kind,amount,currency,date],i)=>({id:''+i,type:'transaction',date,fields:{kind,amount,currency,category:'Rent'}}));
 const answer=recall(expenses,'Son 3 ay en çok hangi kategoriye harcadım?',day);
 assert.match(answer.summary,/13\.50/);assert.match(answer.summary,/USD · Rent leads with 35\.00/);
 assert.equal(answer.sources.length,3);assert.deepEqual(answer,recall(expenses,'Top spending in the last 3 months',day));
});
test('Memory cites decisions, unresolved prior term questions and saved next steps',()=>{
 const p={id:'p',title:'Luna',type:'project',updatedAt:'2026-11-11',nextStep:'Old'};
 const decision={type:'decision',parentId:'p',title:'Sensor',fields:{reason:'Low power'}};
 const entry={type:'journal',parentId:'p',nextStep:'Review',createdAt:'2026-11-12',date:'2026-11-12'};
 const rows=[p,decision,entry];
 assert.deepEqual(recall(rows,'Luna neden seçtim?',day).sources,[decision]);
 assert.match(recall(rows,'Luna nerede kalmıştım?',day).summary,/Review/);
 assert.equal(resumeStep({...p,updatedAt:'2026-11-13'},rows),'Old');
 const courses=['2026-04-01','2026-10-01'].map((semesterStart,id)=>({type:'course',id:'course'+id,fields:{semesterStart}}));
 const topics=courses.map(c=>({type:'topic',area:'courses',markers:['??'],parentId:c.id}));
 assert.deepEqual(recall([...courses,...topics],'Geçen dönem hangi konuları anlamadım?',day).sources,[topics[0]]);
});
test('Board draft is editable, cycle-safe and traces labeled edges without changing the source',()=>{
 const board={id:'b',revision:'v',title:'Lab',fields:{canvas:{nodes:['Plan','Build','Parts','Materials','How?'].map((text,id)=>({id,text})),edges:[{from:0,to:1,label:'why'},{from:1,to:2},{from:2,to:1},{from:0,to:3},{from:1,to:4}]}}};
 const copy=structuredClone(board),draft=boardDraft(board);assert.match(draft.context,/why/);
 assert.equal(draft.questions,'How?');assert.equal(draft.materials,'Materials');
 let count=0;const [project,...items]=boardRecords(board,{...draft,tasks:'Check'},()=>String(++count));
 assert.equal(project.fields.sourceCanvasId,'b');assert.equal(project.nextStep,'Check');
 assert.ok(items.every(r=>r.parentId===project.id));assert.deepEqual(copy,board);
 assert.throws(()=>boardDraft({fields:{}}),/idea/);
});
test('Fire restricts suggestions to the same account and preserves the original notes and ID',()=>{
 const m={account:'test@example.com',date:'2026-12-01',id:'gmail:1',threadId:'t',subject:'Interview',body:'Bring CV'};
 const prev={id:'prev',type:'mail-review',fields:{fireSource:true,mail:m}};
 const review={id:'new',type:'mail-review',fields:{fireSource:true,mail:{...m,date:'2026-12-02',id:'gmail:2',subject:'Verschoben'}}};
 const other={...prev,id:'third',fields:{...prev.fields,mail:{...m,account:'other@example.com'}}};
 const event={type:'event',id:'e',date:'2026-12-15',due:'2026-12-15',title:'My appointment',body:'Saved notes',fields:{sourceMail:m.id,sourceAccount:m.account,fireSource:true,reminders:[1]}};
 const rows=[event,prev,review,other];
 assert.deepEqual(relatedMail(review,rows),[prev]);assert.deepEqual(eventCandidates(review,rows),[event]);assert.equal(followChange(review),'move');
 const next=rescheduled(event,review,{date:'2026-12-16',time:'10:00'});
 assert.equal(next.body,event.body);assert.equal(next.id,'e');assert.equal(next.due,'2026-12-16');
 assert.equal(reminderCards([next,{type:'reminder-read',fields:{key:'e:1'}}],'2026-12-15').filter(x=>x.id==='e').length,1);
 assert.ok(!calendarEvents([rescheduled(event,review,null)],2026).some(r=>r.id==='e'));
 assert.equal(documentMatches(review,[{name:'Lebenslauf.pdf'},{name:'CV2',deletedAt:day}])[0].matches.length,1);
});
test('Fire change metadata requires quoted evidence and validates linked mail and document IDs',()=>{
 const packet={format:'lokal-fire-scan',schema:1,account:'test@example.org',runId:'run',deviceId:'dev',window:{since:'2026-12-01T10:00:00Z',through:'2026-12-01T12:00:00Z',complete:true},messages:[{id:'later',threadId:'same',supersedesMailId:'old',change:'move',reason:'new date',date:'2026-12-01T11:00:00Z',from:'hr',subject:'Test',body:'A new date',evidence:'new date',requestedDocuments:['CV']}]};
 const result=validateFirePacket(packet);assert.equal(result.messages[0].supersedesMailId,'gmail:old');assert.deepEqual(validateFirePacket(result),result);
 packet.messages[0].evidence='';assert.throws(()=>validateFirePacket(packet),/evidence/);
});
test('Encrypted transfer preserves selected files only, rejects tampering and wrong passwords',async()=>{
 const payload=selectiveTransfer({format:'lokal-backup',schema:1,records:[{title:'Secret title'}],settings:[{id:'login'}],files:[{id:'skip',text:'indexed'},{id:'keep',data:'AA==',pinnedForPhone:true}]});
 const pass='A private test phrase',file=await seal(payload,pass);
 assert.ok(!(await file.text()).includes('Secret title'));assert.deepEqual(await unseal(file,pass),payload);
 assert.deepEqual(payload.files.map(f=>f.id),['keep']);assert.deepEqual(payload.settings,[]);
 await assert.rejects(unseal(file,'a wrong passphrase'),/Incorrect/);
 const arr=new Uint8Array(await file.arrayBuffer());arr[arr.length-1]^=1;
 await assert.rejects(unseal(new Blob([arr]),pass),/damaged/);
});
test('English UI keeps old field values and supports Turkish and English dates',()=>{
 assert.match(fieldHTML(SCHEMAS.project[1],'Araştırma'),/value="Araştırma" selected>Research/);
 assert.match(fieldHTML(SCHEMAS.transaction[0],'Gider'),/value="Gider" selected>Expense/);
 assert.equal(inferDate('20 December',day),inferDate('20 Aralık',day));assert.equal(inferDate('tomorrow',day),'2026-12-15');
});
