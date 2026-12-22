import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createServer} from 'node:http';
import {validateFirePacket,projectFireContext,fireNoticeItems} from '../src/fire-protocol.js';
import {FireBridgeRepository,createFireBridgeHandler} from '../fire-bridge-server.mjs';
const folder=async()=>{await mkdir('.local',{recursive:true});return mkdtemp(resolve('.local','fire-test-'));};
const packet=(overrides={})=>({format:'lokal-fire-scan',schema:1,runId:'test-run',deviceId:'test-device',account:'person@example.com',window:{since:'2026-12-01T00:00:00Z',through:'2026-12-10T18:00:00+01:00',complete:true},messages:[{id:'sample1',date:'2026-12-10T15:00:00Z',from:'jobs@example.com',subject:'Interview',body:'We invite you to an interview on 15 December 2026 at 10:00 CET.',status:'interview',evidence:'We invite you to an interview',reason:'Açık görüşme daveti',applicationId:'app-one',applicationRevision:'revision-one',reminders:[{id:'interview',kind:'event',title:'Görüşme',date:'2026-12-15',time:'10:00',evidence:'15 December 2026 at 10:00 CET'}]}],...overrides});
const context=(overrides={})=>({deviceId:'test-device',exportedAt:'2026-12-10T17:00:00Z',applications:[{id:'app-one',revision:'revision-one',title:'Örnek başvuru',company:'Örnek',position:'Engineer',status:'sent',secret:'must-not-leak'}],credentials:'must-not-leak',...overrides});

test('General notices require evidence and cannot change job applications',()=>{
 const input=packet({scanScope:'all-important'});Object.assign(input.messages[0],{scope:'general',category:'finance',priority:'high',applicationId:null,applicationRevision:'',status:null});
 const value=validateFirePacket(input);assert.equal(value.messages[0].scope,'general');assert.equal(value.messages[0].category,'finance');assert.equal(value.scanScope,'all-important');assert.deepEqual(validateFirePacket(value),value);
 const noEvidence=structuredClone(input);noEvidence.messages[0].evidence='';assert.throws(()=>validateFirePacket(noEvidence),/excerpt|evidence/i);
 const status=structuredClone(input);status.messages[0].status='interview';assert.throws(()=>validateFirePacket(status),/cannot change/i);
 const category=structuredClone(input);category.messages[0].category='constructor';assert.throws(()=>validateFirePacket(category),/category/i);
 assert.throws(()=>validateFirePacket({...input,scanScope:'applications'}),/broader/i);
});
test('Today prioritizes due notices and hides read, deferred, applied or deleted ones',()=>{
 const notice=(id,fields={})=>({id,type:'mail-review',createdAt:'2026-12-10T12:00:00Z',fields:{fireSource:true,reviewState:'review',...fields}});
 const records=[notice('normal'),notice('important',{firePriority:'high'}),notice('today',{fireReminders:[{date:'2026-12-10'}]}),notice('read',{noticeReadAt:'2026-12-10T12:00:00Z'}),notice('snooze',{noticeSnoozedUntil:'2026-12-11'}),notice('applied',{reviewState:'applied'}),{...notice('deleted'),deletedAt:'2026-12-10T12:00:00Z'}];
 assert.deepEqual(fireNoticeItems(records,'2026-12-10').map(x=>x.record.id),['today','important','normal']);assert(fireNoticeItems(records,'2026-12-11').some(x=>x.record.id==='snooze'));
});

test('Fire checks message IDs, dates, source quotes and German local time',()=>{
 const result=validateFirePacket(packet());assert.equal(result.messages[0].id,'gmail:sample1');assert.equal(result.window.through,'2026-12-10T17:00:00.000Z');assert.equal(result.messages[0].reminders[0].timeZone,'Europe/Berlin');assert.deepEqual(validateFirePacket(result),result);
 const bad=packet();bad.messages[0].evidence='invented';assert.throws(()=>validateFirePacket(bad),/excerpt|evidence/i);
 const badDate=packet();badDate.messages[0].date='2026-12-11T00:00:00Z';assert.throws(()=>validateFirePacket(badDate),/outside scan/i);
 const badStatus=packet();badStatus.messages[0].status='accepted';assert.throws(()=>validateFirePacket(badStatus),/status/i);
 const missingRevision=packet();delete missingRevision.messages[0].applicationRevision;assert.throws(()=>validateFirePacket(missingRevision),/revision/i);
 const rollover=packet();rollover.messages[0].date='2026-02-30T12:00:00Z';assert.throws(()=>validateFirePacket(rollover),/date/i);
});
test('Fire rejects invalid dates, DST gaps, external links, oversized reports and duplicates',()=>{
 const bad=packet();bad.messages[0].reminders[0].date='2026-02-30';assert.throws(()=>validateFirePacket(bad),/date/i);
 const dst=packet();dst.messages[0].reminders[0].date='2026-03-29';dst.messages[0].reminders[0].time='02:30';assert.throws(()=>validateFirePacket(dst),/time/i);
 const foreign=packet();foreign.messages[0].url='https://evil.example/mail/';assert.throws(()=>validateFirePacket(foreign),/Gmail/);
 const duplicate=packet();duplicate.messages.push(structuredClone(duplicate.messages[0]));assert.throws(()=>validateFirePacket(duplicate),/Duplicate/i);
 assert.throws(()=>validateFirePacket(packet({summary:'a'.repeat(2100000)})),/2 MB/);
});
test('Fire context contains only application matching details',()=>{
 const result=projectFireContext(context());assert.equal(result.applications[0].company,'Örnek');assert(!JSON.stringify(result).includes('must-not-leak'));assert(!('credentials'in result));
 assert.throws(()=>projectFireContext(context({deviceId:'../wrong'})),/Invalid Fire context/);
});
test('Concurrent Fire deliveries preserve the original report',async()=>{
 const directory=await folder(),a=new FireBridgeRepository(directory),b=new FireBridgeRepository(directory);
 const results=await Promise.all([a.enqueue(packet()),b.enqueue(packet())]);assert.equal(results.filter(r=>!r.reused).length,1);assert.equal((await a.packets('test-device')).length,1);
 await assert.rejects(b.enqueue(packet({summary:'different'})),/original report is intact/);
 assert.equal((await a.packets('test-device'))[0].summary,'');assert.equal((await a.packets('other-device')).length,0);
});
test('Legacy reports and application scans preserve the general mail cursor',async()=>{
 const directory=await folder(),repo=new FireBridgeRepository(directory),old=validateFirePacket(packet());delete old.scanScope;for(const message of old.messages)for(const key of ['scope','priority','category'])delete message[key];await writeFile(join(directory,'run-test-run.json'),JSON.stringify(old));
 assert.equal((await repo.enqueue(packet())).reused,true);await repo.saveContext(context());assert.deepEqual((await repo.context()).lastGeneralScans,{});
 await repo.enqueue(packet({runId:'all-mail',scanScope:'all-important',window:{since:'2026-12-01T00:00:00Z',through:'2026-12-11T17:00:00Z',complete:true}}));assert.equal((await repo.context()).lastGeneralScans['person@example.com'],'2026-12-11T17:00:00.000Z');
});
test('Incomplete runs leave the cursor unchanged and delivery requires acknowledgment',async()=>{
 const repo=new FireBridgeRepository(await folder());await repo.saveContext(context());await repo.enqueue(packet());await repo.enqueue(packet({runId:'partial',window:{since:'2026-12-10T17:00:00Z',through:'2026-12-11T17:00:00Z',complete:false},messages:[]}));
 assert.equal((await repo.context()).lastScans['person@example.com'],'2026-12-10T17:00:00.000Z');assert.equal((await repo.context()).schedule.configured,false);
 await assert.rejects(repo.acknowledge('other-device','test-run'),/No Fire report was found/);await repo.acknowledge('test-device','test-run');assert.equal((await repo.packets('test-device')).length,1);assert.equal((await repo.packets('test-device',{pending:false})).length,2);
});
test('Multiple browser contexts require selection and older contexts cannot replace new ones',async()=>{
 const repo=new FireBridgeRepository(await folder());await repo.saveContext(context());await assert.rejects(repo.saveContext(context({exportedAt:'2026-11-01T17:00:00Z'})),/older Fire context/);
 await repo.saveContext(context({deviceId:'other-device'}));await assert.rejects(repo.context(),/--device/);assert.equal((await repo.context('test-device')).applications[0].revision,'revision-one');
});
test('Corrupt Fire reports and contexts surface errors',async()=>{
 const directory=await folder(),repo=new FireBridgeRepository(directory);await repo.enqueue(packet());const path=join(directory,'run-test-run.json');await writeFile(path,'broken');await assert.rejects(repo.enqueue(packet()),/Could not read/);assert.equal(await readFile(path,'utf8'),'broken');await assert.rejects(repo.packets('test-device'),/Could not read/);
});
test('The Fire API checks the local origin and session for every request',async()=>{
 const directory=await folder(),repo=new FireBridgeRepository(directory);await repo.enqueue(packet());const handler=createFireBridgeHandler({directory}),server=createServer((req,res)=>handler(req,res,new URL(req.url,'http://localhost')));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 try{
  assert.equal((await fetch(origin+'/api/fire/session',{headers:{Origin:'https://example.org'}})).status,403);assert.equal((await fetch(origin+'/api/fire/inbox/test-device')).status,403);
  const {token}=await(await fetch(origin+'/api/fire/session')).json(),headers={'X-Lokal-Fire-Token':token,'Content-Type':'application/json'};
  assert.equal((await fetch(origin+'/api/fire/context/test-device',{method:'PUT',headers,body:JSON.stringify(context())})).status,200);
  const result=await(await fetch(origin+'/api/fire/inbox/test-device',{headers})).json();assert.equal(result.packets.length,1);
  assert.equal((await fetch(origin+'/api/fire/ack/test-device/test-run',{method:'POST',headers:{...headers,Origin:'https://example.org'}})).status,403);assert.equal((await repo.packets('test-device')).length,1);
  assert.equal((await fetch(origin+'/api/fire/ack/test-device/test-run',{method:'POST',headers})).status,200);assert.equal((await repo.packets('test-device')).length,0);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
