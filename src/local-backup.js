import {protectedSnapshot} from './section-access.js';
import {localFetch,currentSection,screenLocked} from './access.js';
import * as store from './store.js';
let token='',available=false,lastProblem='',copies=[],version='',savedAt=null,tail=Promise.resolve();
let deferred=false;
export async function recoverDocuments(){
 if(!available||!deferred)return;
 const scope=currentSection();
 try{
  await tail;
  const data=await api('snapshots/'+store.deviceId);
  if(screenLocked()||currentSection()!==scope)throw Error('Reopen Documents to finish recovery.');
  if(version!==data.version)throw Error('A newer Windows copy is available. Review it in Settings & data.');
  await mergeSnapshot(protectedSnapshot(data.snapshot),false);
  deferred=false;
  lastProblem='';
 }catch(error){lastProblem=error.message;throw error;}
}
export function localBackupStatus(){return {available,lastProblem,copies:[...copies],savedAt};}
async function api(path,options={}){const response=await localFetch('/api/local-backup/'+path,{...options,cache:'no-store',headers:{'Content-Type':'application/json','X-Lokal-Token':token,...options.headers}});let data;try{data=await response.json();}catch{throw Error('Computer storage connection pending.');}if(!response.ok)throw Object.assign(Error(data.error||'Windows backup incomplete.'),{status:response.status});return data;}
export async function refreshLocalCopies(){if(!available)return [];copies=(await api('snapshots')).copies;return copies;}
export async function initializeLocalBackup(){
 if(!['127.0.0.1','localhost','[::1]'].includes(location.hostname))return;
 try{const session=await localFetch('/api/local-backup/session',{cache:'no-store'});if(!session.ok)return;token=(await session.json()).token;if(!token)return;available=true;await refreshLocalCopies();const own=copies.find(c=>c.id===store.deviceId);if(own){const data=await api('snapshots/'+store.deviceId+'?open=1');version=data.version;savedAt=data.savedAt;deferred=data.deferred;await mergeSnapshot(data.snapshot);}}
 catch(error){lastProblem=error.message;}
}
async function mergeSnapshot(snapshot,notify=true){const local=await store.exportBackup('full'),localFiles=new Map(local.files.map(f=>[f.id,f]));snapshot={...snapshot,files:snapshot.files.map(f=>{const current=localFiles.get(f.id);return current?{...f,...current,...(!current.data&&f.data?{data:f.data}:{})}:f;})};await store.importBackup(snapshot,{notify});}
export async function restoreLocalCopy(id){if(!available)throw Error('Windows backup offline.');const data=await api('snapshots/'+encodeURIComponent(id));await mergeSnapshot(data.snapshot);if(id===store.deviceId){version=data.version;deferred=false;}lastProblem='';return data;}
export function saveLocalBackup(){const result=tail.then(async()=>{if(!available)return {available:false};try{const own=copies.find(c=>c.id===store.deviceId);if(own&&!version)version=own.version;const snapshot=await store.exportBackup('full'),result=await api('snapshots/'+store.deviceId,{method:'PUT',body:JSON.stringify({snapshot,expectedVersion:version,pending:deferred})});version=result.version;savedAt=result.savedAt;lastProblem='';await refreshLocalCopies();return {available:true,...result};}catch(error){lastProblem=error.message;throw error;}});tail=result.catch(()=>{});return result;}
