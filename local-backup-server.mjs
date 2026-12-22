import {mkdir,readFile,readdir,open,rename} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {randomBytes,randomUUID,createHash,timingSafeEqual} from 'node:crypto';
import {compareClocks} from './src/core.js';
import {unlockedSnapshot,protectedSnapshot} from './src/section-access.js';

const goodId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(id);
const digest=text=>createHash('sha256').update(text).digest('hex');
const failure=(message,status=400)=>Object.assign(new Error(message),{status});
function validate(snapshot){
 if(snapshot?.format!=='lokal-backup'||snapshot.schema!==1||!goodId(snapshot.deviceId)||!['records','files'].every(k=>Array.isArray(snapshot[k])))throw failure('Unsupported backup format.');
 for(const record of snapshot.records)if(!record||typeof record.id!=='string'||typeof record.title!=='string'||typeof record.revision!=='string'||!record.clock||typeof record.clock!=='object')throw failure('The backup contains an invalid record.');
 for(const key of ['revisions','conflicts','settings','tombstones'])if(snapshot[key]!=null&&!Array.isArray(snapshot[key]))throw failure('Invalid backup format.');
 for(const file of snapshot.files)if(!file||typeof file.id!=='string'||typeof file.recordId!=='string')throw failure('The backup contains an invalid file.');
 for(const t of snapshot.tombstones||[])if(typeof t.id!=='string'||!Number.isFinite(Date.parse(t.purgedAt)))throw failure('Invalid permanent deletion data.');
 if(new Set(snapshot.records.map(r=>r.id)).size!==snapshot.records.length)throw failure('The backup contains a duplicate record ID.');
}
function redact(snapshot,tombstones){const ids=new Set(tombstones.map(t=>t.id));return {...snapshot,records:snapshot.records.filter(r=>!ids.has(r.id)),files:snapshot.files.filter(f=>!ids.has(f.id)&&!ids.has(f.recordId)),revisions:(snapshot.revisions||[]).filter(r=>!ids.has(r.recordId)),conflicts:(snapshot.conflicts||[]).filter(c=>!ids.has(c.recordId)),settings:(snapshot.settings||[]).filter(s=>s.id!=='credentials'),tombstones};}
export class LocalBackupRepository{
 constructor(directory){this.directory=resolve(directory);this.tail=Promise.resolve();}
 path(id,previous=false){if(!goodId(id))throw failure('Invalid device ID.');return join(this.directory,`replica-${id}${previous?'.previous':''}.json`);}
 async readJSON(path,fallback=null){try{return JSON.parse(await readFile(path,'utf8'));}catch(error){if(error.code==='ENOENT')return fallback;throw failure('Could not read the local backup. The original is unchanged.',500);}}
 async atomic(path,value){await mkdir(this.directory,{recursive:true});const temporary=path+'.'+randomUUID()+'.tmp',handle=await open(temporary,'wx');try{await handle.writeFile(JSON.stringify(value));await handle.sync();}finally{await handle.close();}await rename(temporary,path);}
 async tombstones(){return await this.readJSON(join(this.directory,'deleted.json'),[]);}
 async read(id,{previous=false}={}){const saved=await this.readJSON(this.path(id,previous));if(!saved)return null;const snapshot=redact(saved.snapshot,await this.tombstones());return {...saved,version:digest(JSON.stringify(snapshot)),snapshot};}
 async list(){let names;try{names=await readdir(this.directory);}catch(error){if(error.code==='ENOENT')return [];throw error;}const copies=[];for(const name of names.filter(n=>/^replica-[a-zA-Z0-9_-]+\.json$/.test(n))){const id=name.slice(8,-5),saved=await this.read(id);if(saved)copies.push({id,savedAt:saved.savedAt,version:saved.version,records:saved.snapshot.records.filter(r=>!r.deletedAt).length,files:saved.snapshot.files.filter(f=>!f.deletedAt).length});}return copies.sort((a,b)=>b.savedAt.localeCompare(a.savedAt));}
 save(id,snapshot,expectedVersion='',pending=false){const work=this.tail.then(()=>this.saveInternal(id,snapshot,expectedVersion,pending));this.tail=work.catch(()=>{});return work;}
 async saveInternal(id,snapshot,expectedVersion,pending){
  validate(snapshot);if(snapshot.deviceId!==id)throw failure('Device IDs do not match.');const prior=await this.read(id);if((prior?.version||'')!==expectedVersion)throw failure('A newer backup exists on this computer. Restore it first. The existing backup is unchanged.',409);
  const existingTombstones=await this.tombstones(),mergedTombstones=[...new Map([...existingTombstones,...(snapshot.tombstones||[])].map(t=>[t.id,t])).values()],incoming=redact(snapshot,mergedTombstones),old=prior?redact(prior.snapshot,mergedTombstones):null;
  const deletedIds=new Set(mergedTombstones.map(t=>t.id));if(snapshot.records.some(r=>!r.deletedAt&&deletedIds.has(r.id))||snapshot.files.some(f=>!f.deletedAt&&(deletedIds.has(f.id)||deletedIds.has(f.recordId))))throw failure('Another copy permanently deleted a record in this window. Merge the copies before saving. Your browser records are intact.',409);
  // While a recovered browser is still waiting for its first Documents unlock,
  // keep protected rows on disk even if the user saves other work first.
  if(pending&&old){
   const keep=protectedSnapshot(old);
   for(const name of ['records','files','revisions','conflicts']){
    const present=new Set(incoming[name].map(row=>row.id));
    incoming[name]=incoming[name].concat(keep[name].filter(row=>!present.has(row.id)));
   }
  }
  if(old){const records=new Map(incoming.records.map(r=>[r.id,r]));for(const r of old.records){const next=records.get(r.id);if(!next)throw failure('Some records in the local backup are missing from this window. Restore them first. The existing backup is unchanged.',409);const order=compareClocks(r.clock,next.clock);const kept=(incoming.conflicts||[]).some(c=>c.recordId===r.id&&(c.local?.revision===r.revision||c.remote?.revision===r.revision));if((order==='after'||order==='concurrent'||order==='equal'&&r.revision!==next.revision)&&!kept)throw failure('This window has older records than the computer. Restore the latest copy first.',409);}
   const files=new Map(incoming.files.map(f=>[f.id,f]));for(const f of old.files){if(!files.has(f.id))throw failure('An incomplete copy cannot replace local files. Restore the latest copy first.',409);const next=files.get(f.id);if(f.data&&!next.data)next.data=f.data;}
  }
  const savedAt=new Date().toISOString(),version=digest(JSON.stringify(incoming)),saved={savedAt,version,snapshot:incoming};
  if(JSON.stringify(existingTombstones)!==JSON.stringify(mergedTombstones)){
   await this.atomic(join(this.directory,'deleted.json'),mergedTombstones);
   for(const copy of await this.list())for(const previous of [false,true]){const path=this.path(copy.id,previous),data=await this.readJSON(path);if(data){const cleaned=redact(data.snapshot,mergedTombstones);await this.atomic(path,{...data,version:digest(JSON.stringify(cleaned)),snapshot:cleaned});}}
  }
  if(prior)await this.atomic(this.path(id,true),{...prior,snapshot:redact(prior.snapshot,mergedTombstones)});
  await this.atomic(this.path(id),saved);const check=await this.read(id);if(!check||check.version!==version)throw failure('Could not verify the local backup.',500);
  return {savedAt,version,records:incoming.records.filter(r=>!r.deletedAt).length,files:incoming.files.filter(f=>!f.deletedAt).length};
 }
}

export function createLocalBackupHandler({directory}){
 const repository=new LocalBackupRepository(directory),token=randomBytes(32).toString('hex');
 const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});res.end(JSON.stringify(value));};
 return async(req,res,url)=>{
  try{
   if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))throw failure('The local backup service is unavailable.',403);
   const address=new URL('http://'+req.headers.host);if(!['127.0.0.1','localhost','[::1]'].includes(address.hostname))throw failure('Invalid local address.',403);
   if(req.headers.origin&&new URL(req.headers.origin).host!==address.host)throw failure('A backup request from another page was blocked.',403);
   if(req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site']))throw failure('A backup request from another page was blocked.',403);
   if(url.pathname==='/api/local-backup/session'&&req.method==='GET')return json(res,200,{token});
   const supplied=Buffer.from(String(req.headers['x-lokal-token']||''));if(supplied.length!==token.length||!timingSafeEqual(supplied,Buffer.from(token)))throw failure('Reconnect to the local backup service.',403);
   if(url.pathname==='/api/local-backup/snapshots'&&req.method==='GET')return json(res,200,{copies:await repository.list()});
   const match=url.pathname.match(/^\/api\/local-backup\/snapshots\/([a-zA-Z0-9_-]{1,160})$/);if(!match)throw failure('Not found.',404);
   if(req.method==='GET'){
    const saved=await repository.read(match[1]);
    if(saved && url.searchParams.get('open')==='1')return json(res,200,{version:saved.version,savedAt:saved.savedAt,...unlockedSnapshot(saved.snapshot)});
    return json(res,saved?200:404,saved||{error:'This window has no local backup yet.'});
   }
   if(req.method!=='PUT')throw failure('Unsupported operation.',405);if(!String(req.headers['content-type']).startsWith('application/json'))throw failure('Backups must use JSON.',415);
   const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>256*1024*1024)throw failure('The local backup exceeds 256 MB. Your browser records are intact. Export a separate backup with files.',413);chunks.push(chunk);}let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw failure('Could not read the backup.');}
   return json(res,200,await repository.save(match[1],body.snapshot,body.expectedVersion||'',body.pending===true));
  }catch(error){json(res,error.status||500,{error:error.status?error.message:'Could not write a local backup. Your browser records are intact.'});}
 };
}
