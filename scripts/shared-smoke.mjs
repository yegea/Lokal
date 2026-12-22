import http from 'node:http';
import worker from '../.local/site/dist/server/index.js';
import {mockEnv} from '../tests/hosting-mock.mjs';
// Exercise the packaged Worker locally with an isolated identity, D1 and R2 stand-ins.
const preview=process.argv.includes('--preview'),portNumber=preview?4233:4231;
const env=mockEnv(),origin='http://127.0.0.1:'+portNumber;
const server=http.createServer(async(req,res)=>{
 try{
 if(req.headers.host!==new URL(origin).host){res.writeHead(400).end();return;}
 // A pre-lock installation would otherwise serve its previous, passwordless app module.
 if(req.url==='/test-previous'){
  res.writeHead(200,{'Content-Type':'text/html'}).end('<script>navigator.serviceWorker.register("/sw.js?previous").then(()=>navigator.serviceWorker.ready).then(()=>location.replace("/#/shared"))</script>');
  return;
 }
 if(req.url==='/sw.js?previous'){
  res.writeHead(200,{'Content-Type':'text/javascript'}).end("self.onfetch=event=>{if(new URL(event.request.url).pathname==='/src/app.js')event.respondWith(new Response('throw Error()',{headers:{'Content-Type':'text/javascript'}}))}");
  return;
 }
 const data=await worker.fetch(new Request(origin+req.url,{method:req.method,headers:{...req.headers,'oai-authenticated-user-id':'local-preview','oai-authenticated-user-email':'preview@example.org'},...(['GET','HEAD'].includes(req.method)?{}:{body:req,duplex:'half'})}),env);
 let body=Buffer.from(await data.arrayBuffer());if(req.url==='/src/account.js')body=Buffer.from(body.toString('utf8').replace(/export const isHosted=.*?;/,'export const isHosted=true;'));res.writeHead(data.status,Object.fromEntries(data.headers));res.end(body);
 }catch(err){res.writeHead(500).end('Preview failed');}
});
import {spawn} from 'node:child_process';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const directory=resolve('.local');await mkdir(directory,{recursive:true});
await new Promise(r=>server.listen(portNumber,"127.0.0.1",r));
if(preview){console.log(origin);await new Promise(()=>{});}
const chrome=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const profile=resolve('.local/shared-test-'+Date.now());
const browser=spawn(chrome,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--remote-debugging-port=0','http://127.0.0.1:4231/test-previous'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
let log='';browser.stderr.on('data',d=>log+=d);browser.stdout.on('data',d=>log+=d);
const pause=ms=>new Promise(r=>setTimeout(r,ms));let socket,summary='No test result was returned.';
try{
 let port;for(let i=0;i<100;i++){try{port=(await readFile(resolve(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{}await pause(100);}
 if(!port)throw Error('Could not start the test browser.');const pages=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();const target=pages.find(p=>p.type==='page');socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j;});let seq=0;const pending=new Map();socket.onmessage=event=>{const data=JSON.parse(event.data);if(data.id){pending.get(data.id)?.(data);pending.delete(data.id);}};
 const send=(method,params={})=>new Promise(resolve=>{const id=++seq;pending.set(id,resolve);socket.send(JSON.stringify({id,method,params}));});

 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 const run=async fn=>{
  const r=await send('Runtime.evaluate',{expression:'('+fn+')()',returnByValue:true,awaitPromise:true});
  if(r.result?.exceptionDetails)throw Error(r.result.exceptionDetails.exception?.description);
  return r.result.result.value;
 };
 await pause(700);
 for(let i=0;i<80;i++){
  try{if(await run(()=>!!document.querySelector('[data-action="room-create"]')))break;}catch{}
  await pause(120);
 }
 if(!await run(()=>navigator.serviceWorker.controller?.scriptURL.endsWith('access=2')&&!document.querySelector('#access-form')&&!!document.querySelector('[data-action="room-create"]')))throw Error('Legacy client upgrade failed');
 console.log('Legacy browser upgraded before displaying records.');
 const first=await send('Page.captureScreenshot',{format:'png'});
 await writeFile(resolve(directory,'lock-preview.png'),Buffer.from(first.result.data,'base64'));
 const test=await run(async()=>{
  const q=s=>document.querySelector(s),wait=async(s)=>{for(let i=0;i<75;i++){if(q(s))return q(s);await new Promise(r=>setTimeout(r,80));}throw Error(s+' '+document.body.innerText.slice(-370));};
  const action=async(k,t='')=>(await wait('[data-action="room-'+k+'"]'+(t?'[data-id="'+t+'"]':''))).click();
  async function submit(data){const form=await wait('dialog[open] #simple-form');for(const [name,value] of Object.entries(data)){const field=form.elements[name];if(field.type==='checkbox')field.checked=value;else field.value=value;field.dispatchEvent(new Event('change',{bubbles:true}));}form.requestSubmit();await new Promise(r=>setTimeout(r,250));}
  async function unlock(){
   const form=await wait('#access-form');
   if(document.documentElement.scrollWidth>390)throw Error('Lock overflow');
   form.elements.password.value='Test-only account';
   if(form.elements.confirm)form.elements.confirm.value=form.elements.password.value;
   form.requestSubmit();
  }
  await action('create');await submit({title:'Workspace demo',kind:'project'});
  await wait('[data-action="room-access"]');
  if(q('#access-form'))throw Error('New projects should start unlocked');
  await action('access');await submit({locked:true});await unlock();
  await wait('.space-lock-label');
  await action('access');
  if(!q('#simple-form').elements.locked.checked)throw Error('The saved lock is not checked');
  await submit({locked:false});
  await wait('[data-action="room-access"]');
  if(q('.space-lock-label')||q('#access-form'))throw Error('Owner could not disable the lock');
  await action('add','journal');await submit({title:'Tested housing',note:'Ready for review',next:'Check weights'});
  await action('add','task');await submit({title:'Build frame'});
  await action('toggle');await wait('.done-title');if(!document.body.innerText.includes('Ready for review'))throw Error('Missing diary');
  location.hash='#/shared';
  await action('create');await submit({title:'Team files',kind:'documents',locked:true});await unlock();
  await action('add','folder');await submit({title:'Team notes',colour:'Lilac'});
  await wait('.space-list .folder-shape.c3');await action('folder');
  if(!q('#shared-folder')?.value)throw Error('Folder filter failed');
  const click=HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click=function(){if(this.type!=='file')return click.call(this);const data=new DataTransfer();data.items.add(new File(['hello team'],'demo.txt',{type:'text/plain'}));this.files=data.files;this.dispatchEvent(new Event('change'));};
  await action('upload');await submit({});HTMLInputElement.prototype.click=click;
  await wait('[data-action="room-download"]');
  const download=HTMLAnchorElement.prototype.click;let saved;HTMLAnchorElement.prototype.click=function(){saved=fetch(this.href).then(r=>r.text());};
  await action('download');await new Promise(r=>setTimeout(r,250));HTMLAnchorElement.prototype.click=download;
  if((await saved)!=='hello team')throw Error('Download failed');
  if(!q('#shared-folder')?.value||!q('.folder-shape.c3'))throw Error('Lost folder after upload');
  const clock=Date.now;
  try {
   Date.now=()=>clock()+16*60000;window.dispatchEvent(new Event('focus'));
   if(!q('#lokal-lock[open]')||getComputedStyle(q('main')).visibility!=='hidden')throw Error('Shared space still visible');
  } finally {Date.now=clock;}
  await unlock();
  for(let i=0;i<80&&q('#access-form');i++)await new Promise(r=>setTimeout(r,50));
  if(!q('#shared-folder')?.value||q('#access-form'))throw Error('Shared folder lost on unlock');
  const width=document.documentElement.scrollWidth;if(width>390)throw Error('Horizontal overflow');
  const savedLink=location.hash;
  location.hash='#/shared';
  await wait('.space-tile .space-lock-label');
  if(document.body.innerText.includes('Team files'))throw Error('Protected title in the list');
  location.hash=savedLink;
  await wait('#access-form');
  if(!q('#lock-title').innerText.includes('this shared space')||q('[data-action="room-download"]'))throw Error('Reentry not locked');
  q('#lock-cancel').click();
  await wait('.space-tile .space-lock-label');
  location.hash='#/devices';
  (await wait('#offline-member')).click();await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('No service worker')),15000))]);
  return {project:true,task:true,diary:true,folder:true,download:true,docWidth:width,trusted:!!localStorage.getItem('lokal-offline-owner')};
 });
 console.log(test);
 async function profilePreview(name){
  await pause(120);
  if(await run(()=>document.documentElement.scrollWidth>innerWidth+1||document.querySelector('#editor').scrollWidth>document.querySelector('#editor').clientWidth+1))throw Error('Profile overflow · '+name);
  const shot=await send('Page.captureScreenshot',{format:'png'});
  await writeFile(resolve(directory,'radar-'+name+'.png'),Buffer.from(shot.result.data,'base64'));
 }
 await run(()=>{location.hash='#/area/work?tab=radar';});await pause(320);
 await run(()=>{
  const q=s=>document.querySelector(s);
  q('[data-action="radar-new"]').click();
 });
 await pause(150);
 await run(()=>{
  const q=s=>document.querySelector(s),fill=(name,value)=>{const input=q('#radar-profile [name='+name+']');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));};
  fill('name','Student roles in Aachen');
  q('[data-value="Werkstudent"]').click();q('[data-value="Praktikum"]').click();
  fill('location','Aachen');q('[data-rp="add"][data-key="location"]').click();
  q('[data-value="50"]').click();q('[data-value="Hybrid"]').click();
 });
 await profilePreview('choices-mobile');
 await run(()=>{document.querySelector('.rp-next').click();});
 await run(()=>{
  const input=document.querySelector('[name="skills"]');
  input.value='Python, Excel, SolidWorks, Embedded Systems, English, CAD, phyton';
  input.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-rp="add"][data-key="skills"]').click();
  const levels=document.querySelectorAll('[data-level]');
  for(const [i,v] of [[0,'required'],[3,'interests']]){
   const sel=document.querySelector('[data-level="'+i+'"]');sel.value=v;sel.dispatchEvent(new Event('change',{bubbles:true}));
  }
 });
 await profilePreview('skills-mobile');
 await send('Emulation.setDeviceMetricsOverride',{width:1300,height:940,deviceScaleFactor:1,mobile:false});
 await profilePreview('skills-pc');
 await run(()=>{document.querySelector('[data-rp="fix"]').click();document.querySelector('.rp-next').click();});
 await profilePreview('review-pc');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await profilePreview('review-mobile');
 await run(()=>{document.querySelector('[data-rp="close"]').click();location.hash='#/devices';});
 await pause(300);
 console.log('PASS Job Radar phone and desktop');
 await send('Network.enable');await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await send('Page.reload'); await pause(1500);
 if(!await run(()=>document.querySelector('h1')?.innerText==='My devices'&&!document.querySelector('#access-form')))throw Error('Offline startup failed');
 await run(()=>location.hash='#/area/archive');await pause(400);
 await run(()=>{
  const form=document.querySelector('#access-form');
  if(!form||form.elements.confirm)throw Error('Missing offline password check');
  form.elements.password.value='Test-only account';
  form.requestSubmit();
 });
 await pause(900);
 if(!await run(()=>!!document.querySelector('.doc-search')&&!document.querySelector('#access-form')))throw Error('Offline documents failed');console.log('PASS offline startup and Documents');
}catch(e){console.error(e.message||e);process.exitCode=1;}finally{socket?.close();browser.kill();server.close();server.closeAllConnections();}
