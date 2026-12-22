import test from 'node:test';
import assert from 'node:assert/strict';
import {mockEnv} from './hosting-mock.mjs';
import {community} from '../hosting/community.mjs';
import {selectProject,parseGrants} from '../src/share-data.js';
import {treeLevels,arrangeTree,vacantSpot} from '../src/tree-layout.js';

test('Private sharing excludes course, salary, decisions, notes and unselected project data',()=>{
 const rows=['course','salary','application','note','decision','task','journal','milestone'].map(type=>({type,id:type,area:'projects',title:type,body:'private',parentId:'p',fields:{secret:'hidden'}}));
 rows.push({id:'job',area:'work',type:'task',parentId:'p'});
 const project={type:'project',title:'Test',id:'p',area:'projects',fields:{token:'hidden'}};
 const safe=selectProject(project,rows,new Set(['course','salary','application','note','decision','task','milestone','job']));
 assert.deepEqual(safe.items.map(i=>i.type),['task','milestone']);
 assert.doesNotMatch(JSON.stringify(safe),/private|hidden|token|job/);
 assert.throws(()=>selectProject(rows[0],rows,new Set()));
 assert.throws(()=>parseGrants('me@test.org owner'));assert.throws(()=>parseGrants('x@example.org, X@example.org'));
});
test('Tree layout keeps cross-links, isolated nodes, cycles, and avoids overlaps',()=>{
 const nodes='abcdefg'.split('').map(id=>({id})),edges=['ab','ac','bd','cd','ef','fe'].map(x=>({from:x[0],to:x[1]}));
 assert.equal(treeLevels(nodes,edges).levels.size,7);
 arrangeTree(nodes,edges,new Map([['a',380]]));assert.ok(nodes[1].y-nodes[0].y>380);
 assert.equal(new Set(nodes.map(x=>x.x+'/'+x.y)).size,7);assert.equal(edges.length,6);
 const {x,y}=nodes[0];assert.notEqual(vacantSpot(nodes,x,y).x,x);
});
function fixture(){
 const env=mockEnv(),origin='https://private.example';
 const direct=async(user,path='',data,headers={})=>{
  const res=await community(new Request(origin+'/community'+path,{method:data?'POST':'GET',headers:{
   ...(user?{'oai-authenticated-user-id':user,'oai-authenticated-user-email':user+'@example.com','X-Lokal-Actor':user}:{}),Origin:origin,
   'Content-Type':'application/json',...headers},body:data?(typeof data==='string'?data:JSON.stringify(data)):undefined}),env);
  return [res.status,res.headers.get('content-type').includes('json')?await res.json():await res.text()];
 };
 const tokens=new Map(), sections=new Map();
 const call=async(user,path='',data,headers={})=>{
  if(!user)return direct(user,path,data,headers);
  if(!tokens.has(user)){
   const [status,login]=await direct(user,'/access',{action:'create',salt:'a'.repeat(32),proof:'b'.repeat(64),scope:'combined'});
   assert.equal(status,200);
   tokens.set(user,login.token);
  }
  const view=sections.get(path.split('/')[1])||'combined';
  const reply=await direct(user,path,data,{'X-Lokal-Access':tokens.get(user),'X-Lokal-View':view,...headers});
  if(reply[0]===201)sections.set(reply[1].id,data.kind==='project'?'projects':'archive');
  return reply;
 };
 return {call,direct,env};
}
test('Only signed-in permitted members can open a space. Roles, conflict protection and revocation work together',async()=>{
 const {call,env}=fixture();const input={kind:'project',title:'Lab',items:[],grants:parseGrants('bob@example.com editor, sam@example.com viewer, ann@example.com contributor')};
 assert.equal((await call(null))[0],401);assert.equal((await call('a','',input,{Origin:'https://unrelated.example'}))[0],403);
 assert.equal((await call('a','',{...input,kind:'work'}))[0],400);
 const [ok,space]=await call('a','',input);assert.equal(ok,201);const path='/'+space.id;
 assert.equal((await call('other',path))[0],404);assert.deepEqual((await call('other'))[1].spaces,[]);
 assert.equal((await call('bob'))[1].spaces.length,1);assert.equal((await call('bob',path))[1].grants,undefined);
 const add={action:'add',item:{type:'task',title:'Test'},version:1};
 assert.equal((await call('sam',path,add))[0],403);
 assert.equal((await call('ann',path,add))[0],200);
 assert.equal((await call('bob',path,add))[0],409);
 const {items}= (await call('a',path))[1];assert.equal(items.length,1);
 const toggle={action:'toggle',id:items[0].id,version:2};
 assert.equal((await call('ann',path,toggle))[0],403);assert.equal((await call('bob',path,toggle))[0],200);
 assert.ok((await call('a',path))[1].items[0].done);
 assert.equal((await call('bob',path,{action:'access',grants:[],audience:'editor',version:3}))[0],403);
 assert.equal((await call('a',path,{action:'access',grants:[],version:3}))[0],200);
 assert.equal((await call('bob',path))[0],404);
 assert.equal((await call('a',path,{action:'access',grants:[],audience:'editor',version:4}))[0],200);
 assert.equal((await call('member',path))[1].role,'editor');
 assert.equal((await call('member',path,null,{'X-Lokal-Actor':'a'}))[0],403);
 env.db.close();
});
test('Shared file uploads support versions, owner removal and restricted downloads',async()=>{
 const {call,env}=fixture(),path='/'+(await call('amy','',{title:'Shared docs',kind:'documents',items:[],grants:parseGrants('ann@example.com contributor, bob@example.com viewer')}))[1].id;
 const headers={'Content-Type':'application/octet-stream','X-Lokal-Version':'1','X-Lokal-Name':encodeURIComponent('Über.pdf')};
 assert.equal((await call('bob',path+'/files','data',headers))[0],403);
 assert.equal((await call('ann',path+'/files','data',headers))[0],200);
 const entry=(await call('bob',path))[1].items[0],file=path+'/files/'+entry.id;
 assert.equal(entry.title,'Über.pdf');assert.equal((await call('bob',file))[1],'data');
 assert.equal((await call('other',file))[0],404);
 assert.equal((await call('amy',path+'/files','more',{...headers,'X-Lokal-Version':'2'}))[0],200);
 assert.equal(env.objects.size,2);
 assert.equal((await call('amy',path,{action:'remove',id:entry.id,version:3}))[0],200);
 assert.equal(env.objects.size,1);assert.equal((await call('amy',file))[0],404);
 env.db.close();
});

test('Shared folder colours are editable, validated and retained on rename',async()=>{
 const {call,env}=fixture();
 const path='/'+(await call('sam','',{title:'Shared documents',kind:'documents',items:[],grants:[]}))[1].id;
 const item={type:'folder',title:'Scans',colour:'Sky'};
 assert.equal((await call('sam',path,{action:'add',version:1,item}))[0],200);
 const first=(await call('sam',path))[1].items[0];
 assert.equal(first.colour,'Sky');
 const edit={action:'edit',id:first.id,version:2};
 assert.equal((await call('sam',path,{...edit,item:{...item,colour:'unknown'}}))[0],400);
 assert.equal((await call('sam',path,{...edit,item:{title:'Receipts'}}))[0],200);
 assert.equal((await call('sam',path))[1].items[0].colour,'Sky');
 assert.equal((await call('sam',path,{...edit,version:3,item:{...item,colour:'Sage'}}))[0],200);
 assert.equal((await call('sam',path))[1].items[0].colour,'Sage');
 env.db.close();
});


test('A personal grant authorizes exactly one locked space. Downloads require that grant and current membership',async()=>{
 const {env,direct}=fixture();
 try{
  const open=async user=>(await direct(user,'/access',{action:'open',scope:'combined'}))[1].token;
  const form={action:'create',salt:'1'.repeat(32),proof:'2'.repeat(64),scope:'app'};
  const use=(token,view='')=>({'X-Lokal-Access':token,'X-Lokal-View':view});
  assert.equal((await direct('a'))[0],401);
  const a=await open('a'),b=await open('b');
  assert.deepEqual((await direct('a','/access'))[1],{salt:null});
  const create={kind:'project',title:'Private',locked:true,items:[],grants:parseGrants('b@example.com editor')};
  const make=async kind=>(await direct('a','',{...create,kind},use(a)))[1].id;
  const first=await make('project'),second=await make('documents');
  const scope='space:'+first, path='/'+first;
  const list=(await direct('b','',null,use(b)))[1].spaces;
  assert.equal(list.length,2);
  assert.ok(list.every(s=>s.locked&&!s.title&&!s.items&&!s.grants));
  assert.equal((await direct('a',path,null,use(a,scope)))[0],423);
  assert.equal((await direct('b',path,null,use(a,scope)))[0],401);
  assert.equal((await direct('other',path,null,use(await open('other'),scope)))[0],404);
  const token=(await direct('a','/access',{...form,scope}))[1].token;
  assert.equal((await direct('a','/access',{...form,salt:'3'.repeat(32)}))[0],409);
  assert.equal((await direct('a','/access',{...form,action:'unlock',proof:'4'.repeat(64)}))[0],403);
  const grant=use(token,scope);
  assert.equal((await direct('a',path,null,grant))[0],200);
  assert.equal((await direct('a','/'+second,null,use(token,'space:'+second)))[0],423);
  assert.equal((await direct('a',path+'/files','attachment',{...grant,'Content-Type':'application/octet-stream','X-Lokal-Version':'1','X-Lokal-Name':'test.pdf'}))[0],200);
  const item=(await direct('a',path,null,grant))[1].items[0];
  const file=path+'/files/'+item.id;
  assert.equal((await direct('b',file,null,use(b,scope)))[0],423);
  const otherGrant=use((await direct('b','/access',{...form,scope,proof:'9'.repeat(64)}))[1].token,scope);
  assert.equal((await direct('b',file,null,otherGrant))[1],'attachment');
  const update={action:'access',grants:[],version:2,locked:false};
  assert.equal((await direct('b',path,update,otherGrant))[0],403);
  assert.equal((await direct('a',path,update,grant))[0],200);
  assert.equal((await direct('b',file,null,otherGrant))[0],404);
  assert.equal((await direct('a',file,null,use(a)))[1],'attachment');
  const relock={...update,version:3,locked:true};
  assert.equal((await direct('a',path,relock,use(a)))[0],200);
  assert.equal((await direct('a',file,null,use(a)))[0],423);
  env.db.exec('UPDATE lokal_sessions SET expires=0');
  assert.equal((await direct('a','/access',{action:'touch'},grant))[0],401);
  assert.equal((await direct('a',path,null,grant))[0],401);
 }finally{env.db.close();}
});

test('Existing spaces retain protection without any data, file or membership migration',async()=>{
 const {env,direct}=fixture();
 try {
  const {token}=(await direct('a','/access',{action:'open'}))[1];
  const base={'X-Lokal-Access':token};
  for(const kind of ['project','documents','shopping','tasks','calendar']){
   const {id}=(await direct('a','',{title:'Original',kind,items:[],grants:[]},base))[1];
   assert.equal((await direct('a','/'+id,null,base))[0],200);
   env.db.prepare("UPDATE shared_spaces SET payload=json_remove(payload,'$.locked') WHERE id=?").run(id);
   const privateArea=['project','documents'].includes(kind);
   assert.equal((await direct('a','/'+id,null,base))[0],privateArea?423:200);
   const s=(await direct('a','',null,base))[1].spaces.find(s=>s.id===id);
   assert.equal(s.locked,privateArea);
   assert.equal(s.title,privateArea?undefined:'Original');
  }
 }finally{env.db.close();}
});
