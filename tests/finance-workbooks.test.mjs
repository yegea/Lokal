import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createServer} from 'node:http';
import {FinanceWorkbookRepository,createFinanceWorkbookHandler} from '../finance-workbooks-server.mjs';
const folder=async()=>{await mkdir('.local',{recursive:true});return mkdtemp(resolve('.local','finance-test-'));};
const fakeBook=Buffer.from('PK\x03\x04synthetic-workbook-only-for-tests');

test('Excel reopens the same workbook and preserves external edits',async()=>{
 const directory=await folder(),opened=[],repo=new FinanceWorkbookRepository(directory,{launch:async path=>opened.push(path)}),book=await repo.import('Kasım.xlsx',fakeBook);
 await repo.open(book.id);const path=opened[0],changed=Buffer.concat([fakeBook,Buffer.from('-excel-edit')]);await writeFile(path,changed);await repo.open(book.id);assert.equal(opened[1],path);assert.deepEqual((await repo.read(book.id)).bytes,changed);const reopened=new FinanceWorkbookRepository(directory);assert.equal((await reopened.list()).length,1);assert.equal((await reopened.list())[0].size,changed.length);assert.deepEqual(await readFile(path),changed);
});

test('Identical workbooks are deduplicated and changed files preserve the original',async()=>{
 const repo=new FinanceWorkbookRepository(await folder()),first=await repo.import('Finans.xlsx',fakeBook),again=await repo.import('Finans.xlsx',fakeBook);assert.equal(first.id,again.id);assert.equal(again.reused,true);const different=await repo.import('Finans.xlsx',Buffer.concat([fakeBook,Buffer.from('second')]));assert.notEqual(first.id,different.id);assert.equal((await repo.list()).length,2);assert.deepEqual((await repo.read(first.id)).bytes,fakeBook);
});

test('Concurrent requests open one Excel session and failed opens allow retries',async()=>{
 let finish,launches=0,fail=false;
 const repo=new FinanceWorkbookRepository(await folder(),{launch:async()=>{launches++;if(fail)throw Error('Excel busy');await new Promise(resolve=>{finish=resolve;});}}),book=await repo.import('Finans.xlsx',fakeBook);
 const first=repo.open(book.id),second=repo.open(book.id);assert.equal(first,second);
 while(!finish)await new Promise(resolve=>setTimeout(resolve,5));assert.equal(launches,1);finish();await Promise.all([first,second]);assert.equal(repo.opening.size,0);
 fail=true;await assert.rejects(repo.open(book.id),/Excel busy/);assert.equal(repo.opening.size,0);
 fail=false;finish=null;const retry=repo.open(book.id);while(!finish)await new Promise(resolve=>setTimeout(resolve,5));finish();await retry;assert.equal(launches,3);assert.deepEqual((await repo.read(book.id)).bytes,fakeBook);
});

test('Invalid catalogs, file types and paths preserve existing workbooks',async()=>{
 const directory=await folder(),repo=new FinanceWorkbookRepository(directory),first=await repo.import('Finans.xlsx',fakeBook);await assert.rejects(repo.import('run.ps1',fakeBook),/\.xlsx/);await assert.rejects(repo.import('wrong.xlsx',Buffer.from('not-a-workbook')),/valid/);await assert.rejects(repo.read('../private'),/workbook ID/);assert.deepEqual((await repo.read(first.id)).bytes,fakeBook);await writeFile(join(directory,'index.json'),'not-json');await assert.rejects(repo.import('New.xlsx',fakeBook),/workbook list/);
});

test('Workbook access rejects other origins and missing sessions',async()=>{
 let launches=0;const handler=createFinanceWorkbookHandler({directory:await folder(),launch:async()=>{launches++;}}),server=createServer((req,res)=>handler(req,res,new URL(req.url,'http://localhost')));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 try{
  assert.equal((await fetch(origin+'/api/finance-workbooks/session',{headers:{Origin:'https://example.org'}})).status,403);assert.equal((await fetch(origin+'/api/finance-workbooks')).status,403);const {token}=await(await fetch(origin+'/api/finance-workbooks/session')).json(),headers={'X-Lokal-Workbook-Token':token,'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','X-Workbook-Name':encodeURIComponent('Kalıcı finans.xlsx')};
  const imported=await(await fetch(origin+'/api/finance-workbooks',{method:'POST',headers,body:fakeBook})).json();assert(imported.id);const list=await(await fetch(origin+'/api/finance-workbooks',{headers})).json();assert.equal(list.books.length,1);assert(!JSON.stringify(list).includes('directory'));
  assert.equal((await fetch(origin+'/api/finance-workbooks/'+imported.id+'/open',{method:'POST',headers:{...headers,Origin:'https://example.org'}})).status,403);assert.equal(launches,0);assert.equal((await fetch(origin+'/api/finance-workbooks/'+imported.id+'/open',{method:'POST',headers})).status,200);assert.equal(launches,1);assert.deepEqual(Buffer.from(await(await fetch(origin+'/api/finance-workbooks/'+imported.id,{headers})).arrayBuffer()),fakeBook);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
