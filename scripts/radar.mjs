import {mkdir,readFile,writeFile,rename,readdir,open,unlink,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';
import {SubscriptionAI} from '../subscription-ai.mjs';
import {researchRequest,makeReport,validateProfile} from '../src/radar-core.js';
import {today} from '../src/core.js';
const valid=s=>typeof s==='string'&&/^[\w-]{1,160}$/.test(s);
const defaultDir=resolve(process.env.LOKAL_WINDOWS_HOME || fileURLToPath(new URL('..',import.meta.url)),'.local/fire');
const safeNames=async dir=>readdir(dir).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
const load=async file=>JSON.parse(await readFile(file,'utf8'));
async function save(file,data){
 const temp=file+'.'+randomUUID()+'.tmp';
 await writeFile(temp,JSON.stringify(data),{flag:'wx',mode:0o600});await rename(temp,file);
}
export function normalizePreferences(data){
 if(!valid(data.deviceId)||!Array.isArray(data.profiles)||data.profiles.length>30)throw Error('Invalid device or profile list.');
 const profiles=data.profiles.map(p=>{
  if(!valid(p.id)||!valid(p.revision))throw Error('Invalid profile.');
  return {id:p.id,revision:p.revision,fields:validateProfile(p.fields)};
 });
 return {deviceId:data.deviceId,profiles};
}
export async function publishPreferences(directory,data){
 const value=normalizePreferences(data);
 await mkdir(directory,{recursive:true});
 await save(join(directory,'radar-settings-'+value.deviceId+'.json'),value);
 return {count:value.profiles.length};
}
export async function inbox(directory,device){
 if(!valid(device))throw Error('Invalid device.');
 const out=[];
 for(const file of (await safeNames(directory)).filter(x=>/^radar-output-[a-f0-9]{64}\.json$/.test(x)).sort()){
  const packet=await load(join(directory,file));if(packet.deviceId===device)out.push(packet);
 }
 return out;
}
export async function runDaily(directory=defaultDir,provider=new SubscriptionAI(),day=today(),onlyDevice=null){
 const result={ready:0,failed:0,skipped:0};
 for(const file of (await safeNames(directory)).filter(x=>/^radar-settings-[\w-]+\.json$/.test(x))){
  const preferences=normalizePreferences(await load(join(directory,file)));
  const {deviceId}=preferences;
  if(onlyDevice&&onlyDevice!==deviceId)continue;
  for(const p of preferences.profiles){
   const key=createHash('sha256').update(JSON.stringify([deviceId,p.id,p.revision,day])).digest('hex');
   const dest=join(directory,'radar-output-'+key+'.json'),lock=dest+'.lock';
   if(await stat(dest).catch(()=>null)){result.skipped++;continue;}
   const stale=await stat(lock).catch(()=>null);if(stale&&Date.now()-stale.mtimeMs>1800000)await unlink(lock).catch(()=>{});
   const handle=await open(lock,'wx').catch(err=>{if(err.code!=='EEXIST')throw err;});
   if(!handle){result.skipped++;continue;}
   try{
    if(await stat(dest).catch(()=>null)){result.skipped++;continue;}
    const current=normalizePreferences(await load(join(directory,file)));
    if(!current.profiles.some(x=>x.id===p.id&&x.revision===p.revision)){result.skipped++;continue;}
    const input=researchRequest(p.fields,day),response=await provider.run(input);
    const part=response.output.flatMap(o=>o.content||[]).find(v=>v.type==='output_text');
    const report=makeReport(p.fields,JSON.parse(part.text),part.annotations||[],day);
    await save(dest,{id:'radar-'+key,deviceId,profileId:p.id,revision:p.revision,report});
    result.ready++;
   }catch{result.failed++;}
   finally{await handle.close();await unlink(lock).catch(()=>{});}
  }
 }
 return result;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 if(process.argv[2]!=='daily')throw Error('Use radar.mjs daily');
 const result=await runDaily();console.log(JSON.stringify(result));if(result.failed)process.exitCode=1;
}
