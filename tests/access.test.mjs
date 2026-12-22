import test from 'node:test';
import assert from 'node:assert/strict';
import {sectionState} from '../src/section-access.js';
import {activeSession,verifyAccess} from '../access-server.mjs';
import {mockEnv} from './hosting-mock.mjs';
import {community} from '../hosting/community.mjs';

const sample=()=>({
  records:[
    {id:'p',type:'project',title:'Private project',area:'projects',fields:{sourceCanvasId:'idea'}},
    {id:'task',type:'task',parentId:'p',area:'calendar',due:'2026-12-17'},
    {id:'drawing',type:'canvas',parentId:'p',area:'projects'},
    {id:'idea',type:'canvas',area:'projects'},
    {id:'folder',type:'folder',area:'archive'},
    {id:'old',type:'note',parentId:'folder',deletedAt:'2026-12-17'},
    {id:'normal',type:'course',area:'courses'}
  ],
  files:[{recordId:'task'},{recordId:'folder'},{recordId:'normal'}],
  deletedFiles:[{recordId:'old'}],
  conflicts:[{recordId:'task',remote:{area:'calendar',parentId:'p'}}]
});

test('Documents stay hidden and private projects stay visible on mixed screens until the user unlocks them',()=>{
  const raw=sample(),before=structuredClone(raw);
  for(const name of ['home','memory','search','trash','devices','settings','area','canvases','canvas']){
    const route={name,q:'Private',id:name==='canvas'?'idea':'calendar'};
    const {required,data}=sectionState(raw,route,false);
    assert.equal(required,'');
    assert.deepEqual(data.records.map(r=>r.id),['p','task','drawing','idea','normal']);
    assert.deepEqual(data.files,[{recordId:'task'},{recordId:'normal'}]);
    assert.deepEqual(data.deletedFiles,[]);
    assert.deepEqual(data.conflicts,raw.conflicts);
    assert.equal(data.protectedHidden,['memory','search','trash','devices'].includes(name));
    assert.deepEqual(sectionState(raw,route,true).data,before);
  }
  assert.deepEqual(raw,before);
});

test('Nested records, deleted items, boards and folders inherit the required password prompt',()=>{
  const raw=sample();
  for(const [name,id,area] of [
    ['area','projects',''],['record','task',''],['canvas','drawing',''],
    ['area','archive','archive'],['record','old','archive'],['archive','folder','archive'],
    ['canvas','idea',''],['record','normal','']
  ])assert.equal(sectionState(raw,{name,id},false).required,area);
  const project=sectionState(raw,{name:'record',id:'p'},false).data;
  assert.ok(project.files.some(f=>f.recordId==='task'));
  assert.ok(!project.records.some(r=>r.id==='folder'));
});

test('Idle expiry is exactly 15 minutes after the last activity, not the last automatic refresh',async t=>{
  t.mock.timers.enable({apis:['Date'],now:100000});
  const env=mockEnv();
  try{
    const call=(body,token='')=>community(new Request('https://demo.example/community'+(body?'/access':''),{
      method:body?'POST':'GET',headers:{Origin:'https://demo.example','Content-Type':'application/json',
        'oai-authenticated-user-id':'member','oai-authenticated-user-email':'a@example.com','X-Lokal-Actor':'member','X-Lokal-Access':token},
      body:body?JSON.stringify(body):undefined
    }),env);
    const {token}=await (await call({action:'create',salt:'a'.repeat(32),proof:'b'.repeat(64),scope:'app'})).json();
    t.mock.timers.tick(14*60000);
    assert.equal((await call({action:'touch'},token)).status,200);
    t.mock.timers.tick(15*60000-1);
    assert.equal((await call(null,token)).status,200);
    t.mock.timers.tick(1);
    const expired=await call(null,token);
    assert.equal(expired.status,401);
    assert.equal(expired.headers.get('X-Lokal-Locked'),'1');
    assert.equal((await call({action:'touch'},token)).status,401);
  }finally{env.db.close();}
});

test('Only salted verifiers and token digests reach storage, and a lock ends the session',async()=>{
  let login,entry;
  const repository={
    create:(actor,salt,verifier)=>{login={actor,salt,verifier};},
    password:()=>login,
    session:(actor,key)=>entry?.key===key?entry:null,
    issue:(actor,key,scope,expires)=>{entry={actor,key,scope,expires};},
    end:(actor,key)=>{if(entry?.key===key)entry=null;}
  };
  const form={action:'create',salt:'a'.repeat(32),proof:'b'.repeat(64),scope:'app'};
  const [status,{token}]=await verifyAccess(repository,'test','',form);
  assert.equal(status,200);
  assert.notEqual(login.verifier,form.proof);
  assert.notEqual(entry.key,token);
  assert.equal((await activeSession(repository,'test',token)).scope,'app');
  assert.equal((await verifyAccess(repository,'test',token,{action:'end'}))[0],200);
  assert.equal(await activeSession(repository,'test',token),null);
});

test('Different device timeouts coexist for the same owner and survive touch',async t=>{
 t.mock.timers.enable({apis:['Date'],now:5000});
 const env=mockEnv();
 try {
  const call=(body,token='')=>community(new Request('https://demo.example/community/access',{
    method:'POST',headers:{Origin:'https://demo.example','Content-Type':'application/json','oai-authenticated-user-id':'member','X-Lokal-Actor':'member','X-Lokal-Access':token},body:JSON.stringify(body)
  }),env);
  const form={action:'create',salt:'a'.repeat(32),proof:'b'.repeat(64),scope:'archive'};
  const sessions=[];
  for(const minutes of [5,15,30,60,0]){
   const {token}=await (await call({...form,minutes})).json();
   sessions.push(token);
  }
  assert.equal((await call({...form,minutes:-5})).status,400);
  t.mock.timers.tick(1000);
  for(const token of sessions)assert.equal((await call({action:'touch'},token)).status,200);
  t.mock.timers.tick(5*60000);
  assert.equal((await call({action:'touch'},sessions[0])).status,401);
  t.mock.timers.tick(10*60000);
  assert.equal((await call({action:'touch'},sessions[1])).status,401);
  assert.equal((await call({action:'touch'},sessions[2])).status,200);
  t.mock.timers.tick(30*60000);
  assert.equal((await call({action:'touch'},sessions[2])).status,401);
  assert.equal((await call({action:'touch'},sessions[3])).status,200);
  t.mock.timers.tick(48*60*60000);
  assert.equal((await call({action:'touch'},sessions[4])).status,200);
 }finally{env.db.close();}
});
test('Startup backup excludes private names, contents, previous versions and detached files',async()=>{
 const {unlockedSnapshot}=await import('../src/section-access.js');
 const data=sample();
 data.files.push({recordId:'old',data:'secret'},{recordId:'unknown',data:'secret'});
 data.revisions=[{recordId:'old',title:'secret'}];
 data.settings=[{id:'secret'}];data.conflicts=[{recordId:'old',local:{title:'secret'}}];
 const {snapshot,deferred}=unlockedSnapshot(data);
 assert.equal(deferred,true);
 assert.ok(!JSON.stringify(snapshot).includes('secret'));
 assert.equal(snapshot.files.length,2);
  const {protectedSnapshot}=await import('../src/section-access.js');
  const rest=protectedSnapshot(data);
  for(const name of ['records','files','revisions','conflicts']){
    assert.equal(rest[name].length+snapshot[name].length,data[name].length);
    assert.ok(rest[name].every(row=>!snapshot[name].includes(row)));
  }
});
