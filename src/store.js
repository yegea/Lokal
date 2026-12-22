import {preferences,prefix} from './account.js';
import {uid,compareClocks,wouldCycle} from './core.js';
import {expiredTrash} from './analytics.js';
const DB_NAME=prefix+'lokal-personal-space';
const STORES=['records','files','settings','revisions','conflicts','tombstones'];
let database,writeTail=Promise.resolve();const pendingWrites=new Set();
export const deviceId=(()=>{let id=preferences.getItem('lokal-device');if(!id){id=uid();preferences.setItem('lokal-device',id);}return id;})();
export async function openStore(){
  database=await new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,2);r.onupgradeneeded=()=>{for(const name of STORES)if(!r.result.objectStoreNames.contains(name))r.result.createObjectStore(name,{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('Close the other tab and retry.'));});
  database.onversionchange=()=>database.close();return database;
}
function transaction(stores,mode,work){const result=new Promise((resolve,reject)=>{const tx=database.transaction(stores,mode);let result;tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error || new Error('Could not save.'));try{result=work(tx);}catch(error){tx.abort();reject(error);}});if(mode==='readwrite'){pendingWrites.add(result);result.then(()=>pendingWrites.delete(result),()=>pendingWrites.delete(result));}return result;}
export async function waitForWrites(){for(;;){const tail=writeTail;await tail;await Promise.all([...pendingWrites]);if(tail===writeTail&&!pendingWrites.size)return;}}
function request(store,method,...args){return new Promise((resolve,reject)=>{const tx=database.transaction(store,'readonly');const r=tx.objectStore(store)[method](...args);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export const get=(store,id)=>request(store,'get',id);
export const all=store=>request(store,'getAll');
export async function putSetting(id,value){await transaction(['settings'],'readwrite',tx=>tx.objectStore('settings').put({id,value}));}
export function saveRecord(input){const result=writeTail.then(()=>saveRecordInternal(input));writeTail=result.catch(()=>{});return result;}
async function saveRecordInternal(input){
  const old=input.id?await get('records',input.id):null;
  if(old&&input.revision&&input.revision!==old.revision){
    const base=await get('revisions',input.revision);if(!base)throw new Error('Updated elsewhere. Reopen to review your saved draft.');
    const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),merged={...old};
    for(const key of Object.keys(input).filter(k=>!['id','clock','revision','createdAt','updatedAt','deviceId','fields'].includes(k))){if(same(input[key],base[key]))continue;if(!same(old[key],base[key])&&!same(old[key],input[key]))throw new Error('Conflicting edits. Compare the saved draft to the current record.');merged[key]=input[key];}
    merged.fields={...old.fields};for(const key of Object.keys(input.fields||{})){if(same(input.fields[key],base.fields?.[key]))continue;if(!same(old.fields?.[key],base.fields?.[key])&&!same(old.fields?.[key],input.fields[key]))throw new Error('Field changed elsewhere. Review the current record.');merged.fields[key]=input.fields[key];}input=merged;
  }
  const record={...old,...input,id:input.id || uid(),createdAt:old?.createdAt || input.createdAt || new Date().toISOString(),updatedAt:new Date().toISOString(),revision:uid(),deviceId,
    clock:{...(old?.clock || {}),[deviceId]:(old?.clock?.[deviceId] || 0)+1}};
  if(!record.title?.trim())throw new Error('Enter a title.');
  validateRecord(record);
  if(wouldCycle(record.id,record.parentId,await all('records')))throw new Error('A page cannot be nested inside itself.');
  await transaction(['records','revisions'],'readwrite',tx=>{if(old)tx.objectStore('revisions').put({...old,id:old.revision,recordId:old.id});tx.objectStore('records').put(record);});
  dispatchEvent(new Event('lokal:change'));return record;
}
export async function saveFile(file){await transaction(['files'],'readwrite',tx=>tx.objectStore('files').put(file));dispatchEvent(new Event('lokal:change'));return file;}
export async function removeLocalFile(id){const file=await get('files',id);if(file){delete file.blob;file.localCopyRemoved=true;await saveFile(file);}}
export async function getState(){const [records,files,settings,conflicts]=await Promise.all(['records','files','settings','conflicts'].map(all));return {records,files:files.filter(f=>!f.deletedAt),deletedFiles:files.filter(f=>f.deletedAt),settings:Object.fromEntries(settings.map(s=>[s.id,s.value])),conflicts};}
function validateRecord(r){
  if(!r || typeof r.id!=='string'||r.id.length>200||typeof r.title!=='string'||!r.title.trim()||typeof r.type!=='string'||!r.clock||typeof r.clock!=='object'||Array.isArray(r.clock)||typeof r.revision!=='string'||!Number.isFinite(Date.parse(r.updatedAt))||!Number.isFinite(Date.parse(r.createdAt)))throw new Error('Invalid backup record.');
  for(const [key,value]of Object.entries(r.clock))if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||['__proto__','constructor','prototype'].includes(key))throw new Error('Invalid revision.');
  if(r.fields && (typeof r.fields!=='object'||Array.isArray(r.fields)))throw new Error('Invalid field.');
  const graph=r.fields?.canvas;
  if(graph){
    const validId=id=>typeof id==='string'&&/^[\w-]{1,200}$/.test(id);
    if(!Array.isArray(graph.nodes)||!Array.isArray(graph.edges)||!graph.view||![graph.view.x,graph.view.y,graph.view.scale].every(Number.isFinite)||graph.view.scale<=0)throw new Error('Invalid board data.');
    const ids=new Set(graph.nodes.map(n=>n?.id));
    if(ids.size!==graph.nodes.length||graph.nodes.some(n=>!n||!validId(n.id)||typeof n.text!=='string'||!Number.isFinite(n.x)||!Number.isFinite(n.y))||graph.edges.some(edge=>!edge||!validId(edge.id)||!ids.has(edge.from)||!ids.has(edge.to)||(edge.label!=null&&typeof edge.label!=='string')))throw new Error('Invalid node or link.');
  }
}
const toBase64=buffer=>{let s='';const b=new Uint8Array(buffer);for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s);};
export async function exportBackup(mode='full'){
  await waitForWrites();
  const records=await all('records'), files=await all('files');
  const packed=[];for(const file of files){const copy={...file};delete copy.blob;delete copy.localCopyRemoved;if(file.blob && (mode==='full'||file.pinnedForPhone))copy.data=toBase64(await file.blob.arrayBuffer());packed.push(copy);}
  return {format:'lokal-backup',schema:1,createdAt:new Date().toISOString(),deviceId,mode,records,files:packed,revisions:await all('revisions'),tombstones:await all('tombstones'),settings:(await all('settings')).filter(s=>!['credentials'].includes(s.id)),conflicts:await all('conflicts')};
}
export async function importBackup(backup,{notify=true}={}){
  if(backup?.format!=='lokal-backup'||backup.schema!==1||!Array.isArray(backup.records)||!Array.isArray(backup.files))throw new Error('Unsupported Lokal backup.');
  const known=await all('records'),byId=new Map(known.map(r=>[r.id,r]));
  const tombstones=[...await all('tombstones'),...(backup.tombstones||[])];for(const t of tombstones)if(!t||typeof t.id!=='string'||!Number.isFinite(Date.parse(t.purgedAt)))throw Error('Invalid deletion record.');
  for(const t of backup.tombstones||[])if(byId.has(t.id)&&!byId.get(t.id).deletedAt)throw Error('This transfer removes a record still active here. Review and move to trash first · '+byId.get(t.id).title);
  const purged=new Set(tombstones.map(t=>t.id));
  for(const t of backup.tombstones||[])if(t.kind==='file'){const file=await get('files',t.id);if(file&&!file.deletedAt)throw Error('This transfer removes a file still active here. Review first · '+file.name);}
  backup={...backup,records:backup.records.filter(r=>!purged.has(r.id)),files:backup.files.filter(f=>!purged.has(f.recordId)&&!purged.has(f.id)),revisions:(backup.revisions||[]).filter(r=>!purged.has(r.recordId)),conflicts:(backup.conflicts||[]).filter(c=>!purged.has(c.recordId))};
  for(const r of backup.records)validateRecord(r);
  for(const r of backup.revisions||[]){validateRecord(r);if(typeof r.recordId!=='string')throw new Error('Invalid history.');}
  if(new Set(backup.records.map(r=>r.id)).size!==backup.records.length)throw new Error('Duplicate record ID in backup.');
  const proposals=[], conflicts=[];let unchanged=0;
  for(const remote of backup.records){const local=byId.get(remote.id);if(!local){proposals.push(remote);continue;}const order=compareClocks(local.clock,remote.clock);
    if(order==='before')proposals.push(remote);
    else if(order==='concurrent'||(order==='equal'&&local.revision!==remote.revision))conflicts.push({id:`${remote.id}:${remote.revision}`,recordId:remote.id,local,remote,createdAt:new Date().toISOString()});
    else unchanged++;
  }
  const merged=[...known.filter(r=>!proposals.some(p=>p.id===r.id)),...proposals];for(const r of merged)if(wouldCycle(r.id,r.parentId,merged))throw new Error('Circular folder reference. Import cancelled.');
  const packed=[];for(const file of backup.files){if(!file||typeof file.id!=='string'||typeof file.name!=='string')throw new Error('Invalid file entry.');const local=await get('files',file.id);
  if(backup.mode==='device'&&local){
   if(local.recordId!==file.recordId||local.size!==file.size||local.name!==file.name)throw Error('Different attachment with the same ID. Check the original file · '+file.name);
   if(local.blob||local.deletedAt)continue;
  }
  const copy={...local,...file};delete copy.data;if(typeof file.data==='string'){const binary=atob(file.data);const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));if(file.size!=null&&bytes.byteLength!==file.size)throw new Error(`File size mismatch · ${file.name}`);copy.blob=new Blob([bytes],{type:file.mime});delete copy.localCopyRemoved;}packed.push(copy);}
  await transaction(['records','files','conflicts','settings','revisions','tombstones'],'readwrite',tx=>{
    for(const t of tombstones)tx.objectStore('tombstones').put(t);
    for(const record of proposals){const old=byId.get(record.id);if(old)tx.objectStore('revisions').put({...old,id:old.revision,recordId:old.id});tx.objectStore('records').put(record);}
    for(const file of packed)tx.objectStore('files').put(file);
    for(const conflict of conflicts)tx.objectStore('conflicts').put(conflict);
    for(const old of backup.conflicts || [])if(old?.id&&old?.local&&old?.remote)tx.objectStore('conflicts').put(old);
    for(const revision of backup.revisions||[])tx.objectStore('revisions').put(revision);
    // Device preferences and account configuration are intentionally not overwritten by another device.
  });if((backup.tombstones||[]).length){await purgeRecords(backup.tombstones.map(t=>t.id));await purgeFiles(backup.tombstones.filter(t=>t.kind==='file').map(t=>t.id));}if(notify)dispatchEvent(new Event('lokal:change'));return {imported:proposals.length,conflicts:conflicts.length,unchanged};
}
export async function resolveConflict(id,choice){const conflict=await get('conflicts',id);if(!conflict)return;const current=await get('records',conflict.recordId);const selected=choice==='remote'?conflict.remote:current;
  const clock={...current.clock};for(const[k,v]of Object.entries(conflict.remote.clock))clock[k]=Math.max(clock[k]||0,v);clock[deviceId]=(clock[deviceId]||0)+1;
  const result={...selected,clock,revision:uid(),updatedAt:new Date().toISOString(),deviceId};
  await transaction(['records','conflicts','revisions'],'readwrite',tx=>{tx.objectStore('revisions').put({...current,id:current.revision,recordId:current.id});tx.objectStore('revisions').put({...conflict.remote,id:conflict.remote.revision,recordId:conflict.remote.id});tx.objectStore('records').put(result);tx.objectStore('conflicts').delete(id);});dispatchEvent(new Event('lokal:change'));
}
export async function trashRecords(ids){const records=await all('records'),selected=new Set(ids);let changed=true;while(changed){changed=false;for(const r of records)if(selected.has(r.parentId)&&!selected.has(r.id)){selected.add(r.id);changed=true;}}const at=new Date().toISOString();for(const r of records.filter(r=>selected.has(r.id)&&!r.deletedAt))await saveRecord({...r,deletedAt:at});for(const f of (await all('files')).filter(f=>selected.has(f.recordId)&&!f.deletedAt))await saveFile({...f,deletedAt:at});return selected.size;}
export async function restoreRecord(id){const records=await all('records'),root=records.find(r=>r.id===id);if(!root?.deletedAt)return;const selected=new Set([id]);let changed=true;while(changed){changed=false;for(const r of records)if(selected.has(r.parentId)&&r.deletedAt===root.deletedAt&&!selected.has(r.id)){selected.add(r.id);changed=true;}}for(const r of records.filter(r=>selected.has(r.id)))await saveRecord({...r,deletedAt:null});for(const f of (await all('files')).filter(f=>selected.has(f.recordId)&&f.deletedAt===root.deletedAt))await saveFile({...f,deletedAt:null});}
export async function purgeRecords(ids){
 await writeTail;const selected=new Set(ids),records=(await all('records')).filter(r=>selected.has(r.id)&&r.deletedAt),remove=new Set(records.map(r=>r.id)),files=(await all('files')).filter(f=>remove.has(f.recordId)),revisions=(await all('revisions')).filter(r=>remove.has(r.recordId)),conflicts=(await all('conflicts')).filter(r=>remove.has(r.recordId));
 await transaction(['records','files','revisions','conflicts','tombstones'],'readwrite',tx=>{for(const r of records){tx.objectStore('tombstones').put({id:r.id,purgedAt:new Date().toISOString(),clock:r.clock});tx.objectStore('records').delete(r.id);}for(const r of files)tx.objectStore('files').delete(r.id);for(const r of revisions)tx.objectStore('revisions').delete(r.id);for(const r of conflicts)tx.objectStore('conflicts').delete(r.id);});
 for(const id of remove){preferences.removeItem('lokal-draft:'+id);preferences.removeItem('lokal-research:'+id);preferences.removeItem('lokal-list-draft:'+id);}if(remove.size)dispatchEvent(new Event('lokal:change'));return remove.size;
}
export async function trashFiles(ids){for(const id of ids){const file=await get('files',id);if(file&&!file.deletedAt)await saveFile({...file,deletedAt:new Date().toISOString()});}}
export async function restoreFile(id){const file=await get('files',id);if(file)await saveFile({...file,deletedAt:null});}
export async function purgeFiles(ids){const selected=new Set(ids),files=(await all('files')).filter(f=>selected.has(f.id)&&f.deletedAt);await transaction(['files','tombstones'],'readwrite',tx=>{for(const f of files){tx.objectStore('files').delete(f.id);tx.objectStore('tombstones').put({id:f.id,kind:'file',purgedAt:new Date().toISOString()});}});if(files.length)dispatchEvent(new Event('lokal:change'));return files.length;}
export async function purgeExpiredTrash(now=Date.now()){const records=await purgeRecords((await all('records')).filter(r=>expiredTrash(r,now)).map(r=>r.id));return records+await purgeFiles((await all('files')).filter(f=>expiredTrash(f,now)).map(f=>f.id));}

// Commit a reviewed board draft together. The original board is read-only here.
export async function insertProject(entries,board){
 await waitForWrites();
 const now=new Date().toISOString();
 const created=entries.map(r=>({...r,createdAt:now,updatedAt:now,deviceId,revision:uid(),clock:{[deviceId]:1}}));
 for(const r of created)validateRecord(r);
 let stale=false;
 try{
  await transaction(['records'],'readwrite',tx=>{
   const records=tx.objectStore('records'),req=records.get(board.id);
   req.onsuccess=()=>{
    if(!req.result||req.result.deletedAt||req.result.revision!==board.revision){stale=true;tx.abort();return;}
    for(const entry of created)records.add(entry);
   };
  });
 }catch(error){if(stale)throw Error('The board changed. Review a new draft.');throw error;}
 dispatchEvent(new Event('lokal:change'));
}
