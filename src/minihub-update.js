import {localFetch} from './access.js';
import {validDate} from './core.js';
import {prepareFile} from './extract.js';

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=['title','body','status','date','nextStep'];
const baseline=record=>({...Object.fromEntries(keys.filter(key=>record[key]!==undefined).map(key=>[key,record[key]])),fields:structuredClone(record.fields||{})});
export async function contextRecordId(projectId,key){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(projectId+'\n'+key));return 'minihub-'+Array.from(new Uint8Array(bytes)).slice(0,16).map(x=>x.toString(16).padStart(2,'0')).join('');}
export async function loadMinihubUpdate(){const response=await localFetch(new URL('../local-context/minihub',import.meta.url),{cache:'no-store'});if(!response.ok)throw Error('Project update unavailable on this computer.');return response.json();}

export async function planMinihubUpdate(context,project,records,tombstones=[]){
 if(!context?.version||!validDate(context.asOf)||!Array.isArray(context.entries)||!context.snapshot||!Array.isArray(context.attachments))throw Error('Invalid project format.');
 if(!project?.fields?.sourceMinihub||project.deletedAt)return null;
 const byId=new Map(records.map(record=>[record.id,record])),deleted=new Set(tombstones.map(item=>item.id)),ids=new Map();
 for(const entry of context.entries){if(!/^[a-z0-9-]+$/.test(entry.key)||!['milestone','task','journal','decision','experiment','page','link','canvas'].includes(entry.type)||!entry.title?.trim())throw Error('Invalid project record.');if(ids.has(entry.key))throw Error('Duplicate project record.');ids.set(entry.key,await contextRecordId(project.id,entry.key));}
 const entries=new Map(context.entries.map(entry=>[entry.key,entry])),blocked=new Set([...deleted,...records.filter(record=>record.deletedAt).map(record=>record.id)]);
 for(const entry of context.entries){const seen=new Set();let key=entry.key;while(key){if(seen.has(key))throw Error('Circular project reference.');seen.add(key);const ancestor=entries.get(key);if(!ancestor)throw Error('Missing project parent record.');key=ancestor.parentKey;}}
 let added=true;while(added){added=false;for(const entry of context.entries)if(entry.parentKey&&blocked.has(ids.get(entry.parentKey))&&!blocked.has(ids.get(entry.key))){blocked.add(ids.get(entry.key));added=true;}}
 const proposals=[];
 for(const entry of context.entries){
  const id=ids.get(entry.key);if(blocked.has(id))continue;const old=byId.get(id);
  const parentId=entry.parentKey?ids.get(entry.parentKey):project.id;if(!parentId)throw Error('Missing project parent record.');
  const desired={type:entry.type,area:'projects',parentId,title:entry.title,body:entry.body||'',date:entry.date||context.asOf,...(entry.status?{status:entry.status}:{}),...(entry.nextStep?{nextStep:entry.nextStep}:{}),fields:{...entry.fields,contextPlan:'current'}};
  const base=baseline(desired),next=old?structuredClone(old):{...desired,id};
  if(old){
   const prior=old.fields?.contextBaseline;
   if(prior){for(const key of keys)if(key in desired&&same(old[key],prior[key]))next[key]=desired[key];for(const[key,value]of Object.entries(desired.fields))if(same(old.fields?.[key],prior.fields?.[key]))next.fields[key]=value;}
  }
  next.fields={...next.fields,contextKey:entry.key,contextVersion:context.version,importedContext:true,contextBaseline:base};
  if(!old||!same(next,old))proposals.push(next);
 }
 // Older suggested stages remain available. Only untouched seed entries move to the old-plan group.
 for(const old of records.filter(record=>record.parentId===project.id&&record.type==='milestone'&&!record.deletedAt&&!record.fields?.contextKey)){
  if((context.legacyStages||[]).includes(old.title)&&['Suggested earlier. Confirm progress manually.','Önceki konuşmada önerilmiş aşama. Tamamlanma durumu kullanıcı tarafından doğrulanacak.'].includes(old.body)&&old.status==='open'&&!old.date&&!old.nextStep&&!old.markers?.length&&!old.fieldDefinitions?.length&&['Define acceptance criteria and current status.','Kabul koşulunu ve mevcut durumu belirle.'].includes(old.fields?.criterion)&&old.fields?.order===context.legacyStages.indexOf(old.title)+1&&!old.fields?.minihubPreviousPlan)proposals.push({...old,fields:{...old.fields,minihubPreviousPlan:true}});
 }
 const files=[];
 for(const attachment of context.attachments){
  if(!/^[a-zA-Z0-9._-]+$/.test(attachment.name)||!/^\w[\w.-]*$/.test(attachment.key)||!/^[a-f0-9]{64}$/.test(attachment.sha256)||!ids.has(attachment.parentKey))throw Error('Invalid project source file.');
  const id=await contextRecordId(project.id,'file-'+context.version+'-'+attachment.key),recordId=ids.get(attachment.parentKey);
  if(!blocked.has(id)&&!blocked.has(recordId))files.push({...attachment,id,recordId});
 }
 const next=structuredClone(project),oldBase=project.fields?.minihubProjectBaseline||context.legacyDefaults||{};
 for(const key of ['body','nextStep'])if(project[key]===undefined||same(project[key],oldBase[key]))next[key]=context[key];
 const archiveFiles=Object.fromEntries(files.map(file=>[file.name,file.id]));
 next.fields={...next.fields,minihubContext:{...context.snapshot,version:context.version,asOf:context.asOf,files:archiveFiles},minihubProjectBaseline:{body:context.body,nextStep:context.nextStep},minihubContextVersion:context.version};
 return {records:proposals,project:next,files,changed:proposals.length>0||!same(next,project)};
}

export async function refreshMinihub(store,{context,projectId,force=false}={}){
 context ||= await loadMinihubUpdate();if(!context.version)return {updated:0,files:0};
 const records=await store.all('records'),projects=records.filter(record=>record.type==='project'&&record.fields?.sourceMinihub&&!record.deletedAt&&(!projectId||record.id===projectId)),tombstones=await store.all('tombstones');let updated=0,fileCount=0;
 for(const project of projects){
  if(!force&&project.fields.minihubContextVersion===context.version)continue;
  const plan=await planMinihubUpdate(context,project,records,tombstones);if(!plan)continue;
  const prepared=[];
  // Download and verify every missing source before changing the project records.
  for(const file of plan.files){
   if(await store.get('files',file.id))continue;
   const response=await localFetch(new URL('../local-context/minihub/files/'+encodeURIComponent(file.name),import.meta.url),{cache:'no-store'});if(!response.ok)throw Error('Could not load project source · '+file.name);
   const bytes=await response.arrayBuffer(),digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');if(digest!==file.sha256)throw Error('Could not verify project source · '+file.name);
   const packed=await prepareFile(new File([bytes],file.name,{type:file.mime||'application/octet-stream'}),file.recordId);
   prepared.push({...packed,id:file.id,contextVersion:context.version,sourceDate:context.asOf,sha256:file.sha256});
  }
  for(const record of plan.records)await store.saveRecord(record);
  for(const file of prepared){await store.saveFile(file);fileCount++;}
  if(plan.changed)await store.saveRecord(plan.project);
  updated++;
 }
 return {updated,files:fileCount};
}
