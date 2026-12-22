import {spawn} from 'node:child_process';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {existsSync} from 'node:fs';
const hasMinihub=existsSync(resolve('data/minihub-context.json'));
const directory=resolve('.local');await mkdir(directory,{recursive:true});
const server=spawn(process.execPath,['server.mjs'],{cwd:resolve('.'),env:{...process.env,PORT:'4191',LOKAL_TEST:'1'},windowsHide:true,stdio:['ignore','pipe','pipe']});
let serverLog='';server.stdout.on('data',d=>serverLog+=d);server.stderr.on('data',d=>serverLog+=d);
for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:4191/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
const chrome=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const profile=resolve('.local/browser-test-'+Date.now());
const browser=spawn(chrome,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-background-networking','--user-data-dir='+profile,'--remote-debugging-port=0','http://127.0.0.1:4191/tests/browser.html'+(hasMinihub?'':'?clean=1')],{windowsHide:true,stdio:['ignore','pipe','pipe']});
let log='';browser.stderr.on('data',d=>log+=d);browser.stdout.on('data',d=>log+=d);
const pause=ms=>new Promise(r=>setTimeout(r,ms));let socket,summary='No test result was returned.';
try{
 let port;for(let i=0;i<100;i++){try{port=(await readFile(resolve(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];break;}catch{}await pause(100);}
 if(!port)throw Error('Could not start the test browser.');const pages=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();const target=pages.find(p=>p.type==='page');socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j;});let seq=0;const pending=new Map();socket.onmessage=event=>{const data=JSON.parse(event.data);if(data.id){pending.get(data.id)?.(data);pending.delete(data.id);}};
 const send=(method,params={})=>new Promise(resolve=>{const id=++seq;pending.set(id,resolve);socket.send(JSON.stringify({id,method,params}));});
 for(let i=0;i<270;i++){const r=await send('Runtime.evaluate',{expression:'document.querySelector("#result")?.textContent',returnByValue:true});summary=r.result?.result?.value||'';if(/^(SUCCESS|FAILED)/.test(summary))break;await pause(300);}
 const dom=await send('Runtime.evaluate',{expression:'document.documentElement.outerHTML',returnByValue:true});await writeFile(resolve(directory,'browser-result.html'),dom.result?.result?.value||'');
 if(summary.startsWith('SUCCESS')){
  await send('Runtime.evaluate',{expression:`document.querySelector('#result').style.display='none';const f=document.querySelector('#frame');f.style.cssText='width:100%;height:100vh;border:0';f.contentWindow.location.hash='#/';f.contentDocument.querySelector('#toasts').replaceChildren();`});
  await send('Emulation.setDeviceMetricsOverride',{width:1360,height:960,deviceScaleFactor:1,mobile:false});await pause(500);
  const desktop=await send('Page.captureScreenshot',{format:'png'});await writeFile(resolve(directory,'desktop-preview.png'),Buffer.from(desktop.result.data,'base64'));
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await pause(500);
  const mobile=await send('Page.captureScreenshot',{format:'png'});await writeFile(resolve(directory,'mobile-preview.png'),Buffer.from(mobile.result.data,'base64'));
  const minihubResult=await send('Runtime.evaluate',{expression:'document.body.dataset.minihubId',returnByValue:true});const minihubId=minihubResult.result?.result?.value;
  const boardId=(await send('Runtime.evaluate',{expression:'document.body.dataset.boardId',returnByValue:true})).result.result.value;
  for(const [name,hash,width,height] of [['library','#/area/archive',1400,920],['board','#/canvas/'+boardId,1400,920],['radar','#/area/work?tab=radar',390,844],['minihub','#/record/'+minihubId,1480,1100],['minihub-mobile','#/record/'+minihubId,390,844],['finance','#/area/work?tab=finance&month=2026-11',1360,960],['health','#/area/health?tab=insights&period=year&anchor=2026-11-14',1360,1000],['notepad-mobile','#/area/calendar?tab=shopping',390,844]]){if(name.startsWith('minihub')&&!hasMinihub)continue;await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await send('Runtime.evaluate',{expression:JSON.stringify(hash)+"&& (document.querySelector('#frame').contentWindow.location.hash="+JSON.stringify(hash)+")"});await pause(650);const screenshot=await send('Page.captureScreenshot',{format:'png'});await writeFile(resolve(directory,name+'-preview.png'),Buffer.from(screenshot.result.data,'base64'));}
  await send('Network.enable');await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await send('Runtime.evaluate',{expression:`document.querySelector('#frame').src='/';`});await pause(1000);
  const offline=await send('Runtime.evaluate',{expression:`document.querySelector('#frame').contentDocument.querySelector('h1')?.textContent`,returnByValue:true});
  if(offline.result?.result?.value!=='Today')throw Error('Could not reopen the app offline.');summary+='\nPASS Offline restart';
 }
}catch(error){summary='FAILED\n'+summary+'\n'+error.message;}
finally{socket?.close();browser.kill();server.kill();await writeFile(resolve(directory,'browser-log.txt'),log+'\n'+serverLog);}
console.log(summary);if(!summary.startsWith('SUCCESS')){console.log('See .local/browser-log.txt for details.');process.exit(1);}
