import test from 'node:test';
import assert from 'node:assert/strict';
import {energyBalance,weeklySummary,inferDate,weekStart,addDays,compareClocks,searchRecord,wouldCycle,validDate,normalize,progress,today,zonedTimeISO} from '../src/core.js';
import {nrwHolidays,remindersFor,reminderCards,buildICS} from '../src/calendar.js';
import {classifyMail,reportDiff} from '../src/mail.js';
import {routeToNode,hiddenNodes} from '../src/canvas.js';

test('Energy intervals add cardio once to base expenditure',()=>{
 assert.deepEqual(energyBalance({baseline:2000,cardio:200,intakeLow:2000,intakeHigh:2200}),{min:0,max:200,expenditure:2200,intakeLow:2000,intakeHigh:2200,cardio:200});
 assert.equal(energyBalance({baseline:2000,intakeLow:2400,intakeHigh:null}).min,null);
 assert.equal(energyBalance({baseline:2000,intakeLow:2400,intakeHigh:null}).max,-400);
 assert.equal(energyBalance({baseline:2000,intakeLow:2200,intakeHigh:1800}),null);
 assert.equal(energyBalance({baseline:'',intakeLow:1800,intakeHigh:2000}),null);
});
test('Missing days stay unknown and intake survives missing expenditure',()=>{
 const rows=[{type:'health',date:'2026-11-09',fields:{weight:80,intakeLow:2000,intakeHigh:2200,baseline:2000,cardio:200}},{type:'health',date:'2026-11-11',fields:{weight:82,intakeLow:1800,intakeHigh:2000}}];
 const s=weeklySummary(rows,'2026-11-09');assert.equal(s.recordedDays,2);assert.equal(s.calorieDays,1);assert.equal(s.averageWeight,81);assert.equal(s.intakeLow,3800);assert.equal(s.intakeHigh,4200);assert.equal(s.balanceMin,0);assert.equal(s.balanceMax,200);
});
test('Reports flag open intervals and duplicate daily records',()=>{
 const row={type:'health',date:'2026-11-09',fields:{intakeLow:2400,baseline:2000}};assert.equal(weeklySummary([row],'2026-11-09').balanceMin,null);
 const s=weeklySummary([row,{...row,id:'other'}],'2026-11-09');assert.deepEqual(s.duplicateDates,['2026-11-09']);assert.equal(s.calorieDays,0);assert.equal(s.recordedDays,1);
});
test('Cardio and expenditure keep their own coverage without intake',()=>{const summary=weeklySummary([{type:'health',date:'2026-11-09',fields:{cardio:200,baseline:2000}},{type:'health',date:'2026-11-10',fields:{intakeLow:2400}}],'2026-11-09');assert.equal(summary.cardio,200);assert.equal(summary.cardioDays,1);assert.equal(summary.expenditure,2200);assert.equal(summary.expenditureDays,1);assert.equal(summary.intakeLow,2400);assert.equal(summary.intakeHigh,null);assert.equal(summary.calorieDays,0);});
test('Turkish dates, year boundaries and invalid days',()=>{
 assert.equal(inferDate('20 Aralık belgeleri gönder','2026-11-13'),'2026-12-20');assert.equal(inferDate('yarın ekmek al','2026-12-31'),'2027-01-01');assert.equal(inferDate('01.02 evrak','2026-11-13'),'2027-02-01');assert.equal(inferDate('31.02.2026 yanlış','2026-11-13'),null);assert.equal(inferDate('bu cuma bir iş','2026-11-13'),null);assert.equal(validDate('2026-02-29'),false);
 assert.equal(weekStart('2026-11-15'),'2026-11-09');assert.equal(addDays('2026-12-31',1),'2027-01-01');
});
test('Berlin calendar day stays correct across UTC midnight',()=>{assert.equal(today('Europe/Berlin',new Date('2026-11-13T23:30:00Z')),'2026-11-14');});
test('Timed calendar exports observe Berlin daylight saving time',()=>{assert.equal(zonedTimeISO('2026-12-20','14:00'),'2026-12-20T13:00:00.000Z');assert.equal(zonedTimeISO('2026-07-20','14:00'),'2026-07-20T12:00:00.000Z');assert.throws(()=>zonedTimeISO('2026-03-29','02:30'));const ics=buildICS([{id:'time',type:'event',title:'Görüşme',date:'2026-12-20',fields:{time:'14:00'}}],{year:2026,includeHolidays:false});assert.match(ics,/DTSTART:20261220T130000Z/);assert.match(ics,/DTEND:20261220T140000Z/);});
test('NRW holidays include movable dates across years',()=>{
 const hs=nrwHolidays(2026);assert.equal(hs.length,11);assert.equal(hs.find(x=>x.title==='Karfreitag').date,'2026-04-03');assert.equal(hs.find(x=>x.title==='Fronleichnam').date,'2026-06-04');assert.equal(nrwHolidays(2027).find(x=>x.title==='Ostermontag').date,'2027-03-29');
});
test('Reading an early birthday reminder keeps the later one',()=>{
 const birthday={id:'b',type:'birthday',date:'1995-11-27',title:'Doğum günü'};assert.deepEqual(remindersFor(birthday),[14,1]);
 let cards=reminderCards([birthday],'2026-11-13');assert.equal(cards[0].key,'b:2026:14');const read={type:'reminder-read',fields:{key:'b:2026:14'}};assert.equal(reminderCards([birthday,read],'2026-11-14').length,0);assert.equal(reminderCards([birthday,read],'2026-11-26')[0].key,'b:2026:1');
});
test('Completed tasks stop reminders and ICS preserves alarms and escaping',()=>{
 const task={id:'t',type:'task',due:'2026-11-14',title:'Belge; özel, başlık\nyeni',status:'done'};assert.equal(reminderCards([task],'2026-11-13').filter(x=>x.id==='t').length,0);
 const text=buildICS([{...task,status:'open'},{id:'b',type:'birthday',date:'2000-02-29',title:'Kişi'}],{year:2026,includeHolidays:false});assert.match(text,/TRIGGER:-P14D/);assert.match(text,/RRULE:FREQ=YEARLY/);assert.match(text,/DTSTART;VALUE=DATE:20260228/);assert.match(text,/Belge\\; özel\\, başlık\\nyeni/);
});
test('Version vectors identify independent edits',()=>{assert.equal(compareClocks({a:1},{a:2}),'before');assert.equal(compareClocks({a:2},{a:1,b:1}),'concurrent');assert.equal(compareClocks({a:2},{a:2}),'equal');});
test('Folders reject cycles and search matches Turkish text and file contents',()=>{
 const records=[{id:'a',parentId:'b'},{id:'b'}];assert.equal(wouldCycle('b','a',records),true);assert.equal(wouldCycle('c','a',records),false);
 assert.notEqual(searchRecord({id:'r',title:'Not',fields:{}},'"sigorta hesabı"',[{recordId:'r',text:'Bu sigorta hesabı önemlidir.'}]),null);assert.equal(normalize('IŞIK'),'isik');
});
test('Completing a topic keeps its open questions',()=>{assert.deepEqual(progress([{id:'t',type:'topic',parentId:'c',status:'done',markers:['!!','?']}],'c'),{total:1,done:1,questions:1});});
test('Project progress excludes the previous plan in cards and details',()=>{const records=[{id:'old',type:'milestone',parentId:'p',status:'open',fields:{minihubPreviousPlan:true}},{id:'done',type:'milestone',parentId:'p',status:'done'},{id:'next',type:'milestone',parentId:'p',status:'open'}];assert.deepEqual(progress(records,'p'),{total:2,done:1,questions:0});});
test('Receipt confirmations do not imply acceptance and ambiguous matches stay open',()=>{
 const app={id:'a',fields:{company:'Example GmbH',position:'Software Engineer'}};const mail={id:'m',from:'jobs@example.com',subject:'Example GmbH Software Engineer application received',body:'We confirm your application was received.'};assert.equal(classifyMail(mail,[app]).status,'received');assert.equal(classifyMail(mail,[app,{...app,id:'b'}]).applicationId,null);assert.equal(classifyMail({...mail,body:'we regret to inform you that we will not proceed'},[app]).status,'rejected');
 assert.equal(reportDiff([{mail:{id:'m'},status:'received'}],[{mail:{id:'m'},status:'received'}]).length,0);
});
test('Idea boards trace ancestors and terminate on folded branches',()=>{
 const nodes=[{id:'a',collapsed:true},{id:'b'},{id:'c'}],edges=[{from:'a',to:'b'},{from:'b',to:'c'},{from:'c',to:'a'}];assert.equal(routeToNode(nodes,edges,'c').size,3);assert.equal(hiddenNodes(nodes,edges).has('b'),true);
});
