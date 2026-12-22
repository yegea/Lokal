// Isolated Windows update integration test. Generates a disposable signing
// identity and two releases. No private keys or normal Edge profile are read.
import {spawn} from 'node:child_process';
import {generateKeyPairSync} from 'node:crypto';
import {mkdir,mkdtemp,writeFile,readFile,copyFile,rename} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {strict as assert} from 'node:assert';
import {makeRelease,collectFiles} from './publish-windows.mjs';
import {feedName,inspectRelease} from './windows-updates.mjs';

const home=await mkdtemp(resolve('.local/family-qa-'));
const profile=join(home,'profile');
const drive=join(home,'Drive şü');
const feed=join(drive,feedName);
const address='http://127.0.0.1:4278/';
const pair=generateKeyPairSync('ed25519');
const files=await collectFiles();
const version=JSON.parse(await readFile('package.json')).version;
function testBuild(ver) {
  return makeRelease(ver,files.map(([name,raw])=>{
    if (name!=='package.json') return [name,raw];
    const pkg=JSON.parse(Buffer.from(raw,'base64'));
    return [name,Buffer.from(JSON.stringify({...pkg,version:ver})).toString('base64')];
  }),pair.privateKey);
}
await mkdir(drive);
await mkdir(join(home,'scripts'));
await mkdir(join(home,'.local','updates'),{recursive:true});
for (const name of ['windows-host.mjs','windows-updates.mjs']) await copyFile(join('scripts',name),join(home,'scripts',name));
await writeFile(join(home,'lokal-release.pub'),pair.publicKey.export({format:'pem',type:'spki'}));
const legacy=process.argv.includes('--from-054');
const baseline=legacy?'0.5.4':'0.4.99';
let initial=testBuild(baseline);
if(legacy) {
  const prior=inspectRelease(await readFile(join('outputs/windows',baseline,feedName)),await readFile('.local/windows-publisher/lokal-release.pub'));
  assert.equal(prior.version,baseline);
  initial=makeRelease(baseline,[...prior.data].map(([key,bytes])=>[key,bytes.toString('base64')]),pair.privateKey);
}
await writeFile(join(home,'Lokal-Windows.base'),initial);
await copyFile(join(home,'Lokal-Windows.base'),feed);
await writeFile(join(home,'.local','updates','source.txt'),feed);
const server=spawn(process.execPath,[join(home,'scripts','windows-host.mjs')],{
  env:{...process.env,PORT:'4278',LOKAL_TEST:'1'},windowsHide:true,stdio:['ignore','pipe','inherit']});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
let socket,browser;
try {
  await new Promise((ok,fail)=>{server.once('exit',()=>fail(Error('Server startup')));server.stdout.once('data',ok);});
  assert.equal((await fetch(address+'api/windows-updates')).status,401);
  assert.equal((await fetch(address+'.local/updates/source.txt')).status,404);
  const chrome=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  browser=spawn(chrome,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--remote-debugging-port=0',address+'#/settings'],{windowsHide:true,stdio:'ignore'});
  let port;
  for(let i=0;i<100&&!port;i++){try{port=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];}catch{await pause(100);}}
  const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{socket.onopen=ok;socket.onerror=fail;});
  let seq=0;
  const pending=new Map();
  socket.onmessage=event=>{const data=JSON.parse(event.data);pending.get(data.id)?.(data.result);pending.delete(data.id);};
  const send=(method,params={})=>new Promise(ok=>{const id=++seq;pending.set(id,ok);socket.send(JSON.stringify({id,method,params}));});
  async function run(fn) {
    const reply=await send('Runtime.evaluate',{expression:'('+fn+')()',returnByValue:true,awaitPromise:true});
    if (reply.exceptionDetails) throw Error(reply.exceptionDetails.exception?.description||'Browser error');
    return reply.result?.value;
  }
  async function until(fn){
    for(let i=0;i<100;i++){
      if(await run(fn).catch(()=>false))return;
      await pause(120);
    }
    throw Error('Timed out '+fn+' '+await run(()=>document.body.innerText.slice(0,320)));
  }
  async function unlock(first) {
    if(!first||!legacy){
      await until(()=>document.querySelector('#windows-update-status')?.textContent.includes('Last checked'));
      assert.equal(await run(()=>!!document.querySelector('#access-form')),false);
      await run(()=>location.hash='#/area/archive');
    }
    await until(()=>!!document.querySelector('#access-form'));
    const created=await run(()=>{
      const f=document.querySelector('#access-form');
      f.elements.password.value='sample-test-only';
      const first=!!f.elements.confirm;
      if(first) f.elements.confirm.value=f.elements.password.value;
      f.requestSubmit();
      return first;
    });
    assert.equal(created,first);
    if(!first||!legacy){
      await until(()=>!!document.querySelector('.doc-search'));
      await run(()=>location.hash='#/settings');
    }
    await until(()=>document.querySelector('#windows-update-status')?.textContent.includes('Last checked'));
    await until(()=>!!navigator.serviceWorker.controller);
  }
  async function reopen(){
    await send('Page.navigate',{url:'about:blank'});
    await pause(450);
    await send('Page.navigate',{url:address+'#/settings'});
    await unlock(false);
  }
  await unlock(true);
  assert.equal(await run(()=>document.documentElement.dataset.windowsVersion),baseline);
  const id=await run(async()=>{
    const store=await import('./src/store.js');
    const record=await store.saveRecord({area:'work',type:'note',title:'Keep across updates'});
    const doc=await store.saveRecord({area:'archive',type:'file',title:'Keep this document'});
    const project=await store.saveRecord({area:'projects',type:'project',title:'Keep this project'});
    await store.saveFile({id:'test-doc',name:'test.txt',recordId:doc.id,blob:new Blob(['keep test document'])});
    await store.saveFile({id:'test-extra',name:'project.txt',recordId:project.id,blob:new Blob(['keep project file'])});
    return [record.id,doc.id,doc.createdAt,project.id,project.createdAt];
  });
  assert.ok(id);
  await writeFile(feed,testBuild(version));
  await run(()=>document.querySelector('[data-action="check-updates"]').click());
  await until(()=>document.querySelector('#windows-update-status')?.textContent.includes('is ready'));
  assert.equal(await run(()=>document.documentElement.dataset.windowsVersion),baseline);
  console.log('PASS New version staged. Existing session, test note and attachment retained.');
  await reopen();
  assert.equal(await run(()=>document.documentElement.dataset.windowsVersion),version);
  assert.equal(await run(()=>navigator.serviceWorker.controller.scriptURL.split('windows=')[1]),version);
  const data=await run(async()=>{
    const store=await import('./src/store.js');
    const rows=await store.all('records'),byTitle=t=>rows.find(r=>r.title===t);
    const doc=byTitle('Keep this document'),project=byTitle('Keep this project');
    const attachment=await store.get('files','test-extra');
    return [await (await store.get('files','test-doc')).blob.text(),await attachment.blob.text(),attachment.recordId,
      [byTitle('Keep across updates')?.id,doc.id,doc.createdAt,project.id,project.createdAt]];
  });
  assert.deepEqual(data,['keep test document','keep project file',id[3],id]);
  console.log('PASS New Windows release loaded with old password, record, file and new service worker.');
  await rename(feed,feed+'.offline');
  await reopen();
  assert.equal(await run(()=>document.documentElement.dataset.windowsVersion),version);
  assert.match(await run(()=>document.querySelector('#windows-update-status').textContent),/unavailable/);
  console.log('PASS Missing drive leaves the working release available.');
  await writeFile(feed,testBuild('999.1.0'));
  await reopen();
  assert.equal(await run(()=>document.documentElement.dataset.windowsVersion),'999.1.0');
  assert.equal(await run(()=>navigator.serviceWorker.controller.scriptURL.split('windows=')[1]),'999.1.0');
  console.log('PASS New release picked up on startup without clicking an update button.');
} finally { socket?.close();browser?.kill();server.kill(); }
