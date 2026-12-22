import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {mkdir,readFile,writeFile,mkdtemp,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {coreFiles, feedName, WindowsUpdates, inspectRelease} from '../scripts/windows-updates.mjs';
import {makeRelease,collectFiles} from '../scripts/publish-windows.mjs';
import {windowsServer} from '../scripts/windows-host.mjs';

const key=generateKeyPairSync('ed25519');
const pem=key.publicKey.export({format:'pem',type:'spki'});
function bundle(version,options={}) {
  const files=new Map(coreFiles.map(path=>[path,'test']));
  files.set('package.json',JSON.stringify({name:'lokal-personal-space',version,type:'module'}));
  files.set('sw.js',"const SHELL=['./src/boot.js'];");
  for (const name of ['app','boot','features']) files.set('src/'+name+'.js','export {};');
  files.set('server.mjs',options.server || `export function handler(req,res) { res.end('${version}'); }`);
  if(options.path) files.set(options.path,'bad');
  return makeRelease(version,Array.from(files,([k,v])=>[k,Buffer.from(v).toString('base64')]),options.key||key.privateKey);
}

async function setup(readSource) {
  const home=await mkdtemp(join(tmpdir(),'lokal-windows-'));
  const folder=join(home,'local drive ä');
  await mkdir(folder);
  const source=join(folder,feedName);
  await writeFile(join(home,'lokal-release.pub'),pem);
  await writeFile(join(home,'Lokal-Windows.base'),bundle('0.5.4'));
  const manager=new WindowsUpdates(home,readSource);
  await manager.start();
  await writeFile(join(manager.dir,'source.txt'),source);
  return {home,manager,source};
}

test('Windows feed only contains release files and rejects untrusted, incomplete or unsafe input',async()=>{
 const files=await collectFiles();
 const version=JSON.parse(await readFile('package.json')).version;
 const payload=makeRelease(version,files,key.privateKey);
 const {data}=inspectRelease(payload,pem);
 assert.equal(data.has('scripts/publish-windows.mjs'),false);
 assert.equal(data.has('src/app.js'),true);
 for (const name of data.keys()) assert.doesNotMatch(name,/(^\.|^data|dpapi|xlsx|\.env|private|\.pub|updates\.mjs|\.log)/);
 assert.throws(()=>inspectRelease(payload.subarray(0,-1),pem));
 assert.throws(()=>inspectRelease(bundle('0.5.5',{key:generateKeyPairSync('ed25519').privateKey}),pem));
 for(const path of ['../test.js','.local/lock/access.json','src/../file.js','src/App.js','src/NUL.txt','assets\\a.js','src/x.js:stream','data/context.json']) {
   assert.throws(()=>inspectRelease(bundle('0.5.5',{path}),pem));
 }
});
test('A complete update survives restart, retains personal directories and never switches an open window',async()=>{
 const {home,manager,source}=await setup();
 const paths=['lock','finance-workbooks','user-data','fire'];
 for(const d of paths) {
   await mkdir(join(home,'.local',d));
   await writeFile(join(home,'.local',d,'sentinel'),'private '+d);
 }
 await writeFile(source,bundle('0.5.10'));
 await manager.check();
 assert.equal(manager.status().state,'current');
 assert.equal(manager.current.version,'0.5.4');
 assert.equal(manager.status().next,'0.5.10');
 assert.equal(manager.activate().version,'0.5.10');
 const reboot=new WindowsUpdates(home);
 assert.equal((await reboot.start()).version,'0.5.10');
 await writeFile(source,bundle('0.5.9'));
 await reboot.check();
 assert.equal(reboot.state,'older');
 assert.equal(reboot.activate().version,'0.5.10');
 await writeFile(source,bundle('0.5.10',{server:'export function handler(){}'}));
 await reboot.check();
 assert.equal(reboot.state,'rejected');
 assert.equal(reboot.activate().version,'0.5.10');
 assert.deepEqual(await readdir(join(home,'local drive ä')),[feedName]);
 for(const d of paths) assert.equal(await readFile(join(home,'.local',d,'sentinel'),'utf8'),'private '+d);
});
test('Missing cloud, bad signature or broken starter keeps last version. Corruption falls back to previous signed version',async()=>{
 const {home,manager,source}=await setup();
 await manager.check();
 assert.equal(manager.state,'unavailable');
 await writeFile(source,Buffer.from('corrupt'));
 await manager.check();
 assert.equal(manager.state,'rejected');
 await writeFile(source,bundle('0.5.5',{server:'throw Error("broken");'}));
 await manager.check();
 assert.equal(manager.state,'rejected');
 assert.equal(manager.activate().version,'0.5.4');
 for(const v of ['0.6.1','0.6.2']) {
   await writeFile(source,bundle(v));
   await manager.check();
   assert.equal(manager.activate().version,v);
 }
 await writeFile(join(manager.dir,manager.current.digest+'.bundle'),'damaged');
 const copy=new WindowsUpdates(home);
 assert.equal((await copy.start()).version,'0.6.1');
 assert.equal(copy.status().fallback,true);
 await copy.check();
 assert.equal(copy.activate().version,'0.6.2');
});
test('Only one read for simultaneous checks and offline launch with no update source',async()=>{
 let runs=0;
 const {manager}=await setup(async()=>{runs++;return bundle('1.0.0');});
 await Promise.all([manager.check(),manager.check(),manager.check()]);
 assert.equal(runs,1);
 assert.equal(manager.status().next,'1.0.0');
 await writeFile(join(manager.dir,'source.txt'),'');
 await manager.check();
 assert.equal(manager.state,'disconnected');
 assert.equal(manager.activate().version,'1.0.0');
});
test('Loopback host changes version between windows, leaves active sessions alone and rejects other origins',async t=>{
 let version='0.5.4';
 const {manager}=await setup(async()=>bundle(version));
 const server=windowsServer(manager,0);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>{server.closeAllConnections();server.close();});
 const url='http://127.0.0.1:'+server.address().port;
 assert.equal((await fetch(url,{headers:{Origin:'https://example.org'}})).status,403);
 assert.equal(await (await fetch(url)).text(),'0.5.4');
 const stream=await fetch(url+'/windows-session',{headers:{Accept:'text/event-stream'}});
 version='0.6.0';
 await manager.check();
 assert.equal(await (await fetch(url)).text(),'0.5.4');
 await stream.body.cancel();
 await new Promise(resolve=>setTimeout(resolve,140));
 assert.equal(await (await fetch(url)).text(),'0.6.0');
});
