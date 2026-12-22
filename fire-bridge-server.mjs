import {publishPreferences,inbox as radarInbox} from './scripts/radar.mjs';
import {mkdir,readFile,readdir,writeFile,rename,open,unlink} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {randomUUID,randomBytes,timingSafeEqual} from 'node:crypto';
import {fireIdOK,validateFirePacket,projectFireContext} from './src/fire-protocol.js';
const failure=(message,status=400)=>Object.assign(Error(message),{status});
export class FireBridgeRepository{
 constructor(directory){this.directory=resolve(directory);this.tail=Promise.resolve();}
 async read(path,fallback=null){try{return JSON.parse(await readFile(path,'utf8'));}catch(error){if(error.code==='ENOENT')return fallback;throw failure('Could not read the Fire file. Existing records are unchanged.',500);}}
 async atomic(path,value){await mkdir(this.directory,{recursive:true});const temporary=path+'.'+randomUUID()+'.tmp';await writeFile(temporary,JSON.stringify(value));await rename(temporary,path);}
 saveContext(input){const next=this.tail.then(async()=>{const value=projectFireContext(input);const path=join(this.directory,'context-'+value.deviceId+'.json'),old=await this.read(path);if(old&&old.exportedAt>value.exportedAt)throw failure('Rejected an older Fire context.',409);await this.atomic(path,value);return {saved:true};});this.tail=next.catch(()=>{});return next;}
 async contexts(){let names;try{names=await readdir(this.directory);}catch(error){if(error.code==='ENOENT')return [];throw error;}const out=[];for(const name of names.filter(name=>/^context-[\w-]+\.json$/.test(name)))out.push(projectFireContext(await this.read(join(this.directory,name))));return out;}
 enqueue(input){const next=this.tail.then(()=>this.enqueueInternal(input));this.tail=next.catch(()=>{});return next;}
 async enqueueInternal(input){
  const packet=validateFirePacket(input);await mkdir(this.directory,{recursive:true});const path=join(this.directory,'run-'+packet.runId+'.json'),lockPath=path+'.lock';let lock;
  for(let attempt=0;attempt<100;attempt++){try{lock=await open(lockPath,'wx');break;}catch(error){if(error.code!=='EEXIST')throw error;await new Promise(resolve=>setTimeout(resolve,10));}}
  if(!lock)throw failure('Another process is saving the Fire session. Retry the same report.',409);
  try{const old=await this.read(path);if(old){if(JSON.stringify(validateFirePacket(old))!==JSON.stringify(packet))throw failure('This Fire session already has different content. The original report is intact.',409);return {queued:true,reused:true,runId:packet.runId};}await this.atomic(path,packet);return {queued:true,reused:false,runId:packet.runId};}finally{await lock.close();await unlink(lockPath);}
 }
 async packets(deviceId,{pending=true}={}){if(!fireIdOK(deviceId))throw failure('Invalid device.');let names;try{names=await readdir(this.directory);}catch(error){if(error.code==='ENOENT')return [];throw error;}const out=[];for(const name of names.filter(name=>/^run-[\w-]+\.json$/.test(name))){const packet=validateFirePacket(await this.read(join(this.directory,name)));if(packet.deviceId===deviceId&&(!pending||!await this.read(join(this.directory,'ack-'+packet.runId+'.json'))))out.push(packet);}return out.sort((a,b)=>a.window.through.localeCompare(b.window.through));}
 async acknowledge(deviceId,runId){if(!fireIdOK(runId))throw failure('Invalid Fire session.');const packet=await this.read(join(this.directory,'run-'+runId+'.json'));if(!packet||packet.deviceId!==deviceId)throw failure('No Fire report was found for this device.',404);await this.atomic(join(this.directory,'ack-'+runId+'.json'),{deviceId,runId,at:new Date().toISOString()});return {acknowledged:true};}
 async context(deviceId){const contexts=await this.contexts();let chosen=deviceId?contexts.find(c=>c.deviceId===deviceId):contexts.length===1?contexts[0]:null;if(!chosen)throw failure(contexts.length>1?'Multiple workspaces exist. Use --device to select a device ID.':'Open Work & finance → Scan reports in Lokal first to prepare application context.');const lastScans={},lastGeneralScans={};for(const packet of await this.packets(chosen.deviceId,{pending:false}))if(packet.window.complete){lastScans[packet.account]=packet.window.through;if(packet.scanScope==='all-important')lastGeneralScans[packet.account]=packet.window.through;}return {...chosen,lastScans,lastGeneralScans,schedule:{time:'18:00',timeZone:'Europe/Berlin',configured:false},notice:'This file does not configure Fire, Gmail or a schedule.'};}
}
export function createFireBridgeHandler({directory}){
 const repo=new FireBridgeRepository(directory),token=randomBytes(32).toString('hex');
 return async(req,res,url)=>{const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};try{
  const origin=new URL((req.socket.encrypted?'https://':'http://')+req.headers.host);
  if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||!['127.0.0.1','localhost','[::1]'].includes(origin.hostname)||(req.headers.origin&&new URL(req.headers.origin).origin!==origin.origin)||(req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site'])))throw failure('A Fire request from another page was blocked.',403);
  if(url.pathname==='/api/fire/session'&&req.method==='GET')return send(200,{token});
  const received=Buffer.from(String(req.headers['x-lokal-fire-token']||''));if(received.length!==token.length||!timingSafeEqual(received,Buffer.from(token)))throw failure('Reconnect to Fire.',403);
  const radar=url.pathname.match(/^\/api\/fire\/radar\/([\w-]{1,160})$/);
  if(radar&&req.method==='GET')return send(200,{packets:await radarInbox(directory,radar[1])});
  if(radar&&req.method==='PUT'){
   let body='';req.setEncoding('utf8');for await(const chunk of req){body+=chunk;if(body.length>800000)throw failure('Profile data too large.',413);}
   const data=JSON.parse(body);if(data.deviceId!==radar[1])throw failure('Invalid device.');
   return send(200,await publishPreferences(directory,data));
  }
  let match=url.pathname.match(/^\/api\/fire\/(context|inbox)\/([\w-]{1,160})$/);
  if(match?.[1]==='inbox'&&req.method==='GET')return send(200,{packets:await repo.packets(match[2])});
  if(match?.[1]==='context'&&req.method==='PUT'){let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>2*1024*1024)throw failure('Fire context is too large.',413);}let input;try{input=JSON.parse(text);}catch{throw failure('Could not read the Fire context.');}if(input.deviceId!==match[2])throw failure('Device IDs do not match.');return send(200,await repo.saveContext(input));}
  match=url.pathname.match(/^\/api\/fire\/ack\/([\w-]{1,160})\/([\w-]{1,160})$/);if(match&&req.method==='POST')return send(200,await repo.acknowledge(match[1],match[2]));
  throw failure('Fire action not found.',404);
 }catch(error){send(error.status||400,{error:error.status===500?'Could not read the Fire file.':error.message});}};
}
