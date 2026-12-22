import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {projectCodeView} from '../src/project-context.js';
import {contextRecordId,planMinihubUpdate,refreshMinihub} from '../src/minihub-update.js';

const initial=()=>({id:'project-one',type:'project',title:'Kendi Minihub başlığım',date:'2026-10-01',body:'Eski kaynak özeti',nextStep:'Eski sonraki adım',createdAt:'2026-10-01T09:00:00Z',fields:{sourceMinihub:true,custom:'Korunacak alan'}});
const context=()=>({version:'one',asOf:'2026-11-21',body:'Güncel kaynak özeti',nextStep:'Kart modelini doğrula',legacyDefaults:{body:'Eski kaynak özeti',nextStep:'Eski sonraki adım'},snapshot:{summary:'Yazılım hazır; donanım bekliyor.'},legacyStages:['Önceki öneri'],attachments:[],entries:[{key:'diary',type:'milestone',title:'Günlük tamamlandı',body:'Kaynakta doğrulandı',status:'done',fields:{order:1,criterion:'Örnek kayıt'}},{key:'hardware',type:'milestone',title:'Donanım kurulumu',body:'Henüz yapılmadı',status:'open',fields:{order:2}},{key:'archive',type:'page',title:'Kod arşivi'},{key:'note',type:'journal',title:'Kaynak notu',parentKey:'archive'}]});

test('Project imports use stable IDs and avoid duplicate records',async()=>{
 const source=context(),project=initial(),first=await planMinihubUpdate(source,project,[project]);assert.equal(first.records.length,4);assert.equal(first.project.title,project.title);assert.equal(first.project.date,'2026-10-01');assert.equal(first.project.createdAt,project.createdAt);assert.equal(first.project.fields.custom,'Korunacak alan');assert.equal(first.project.nextStep,source.nextStep);assert.equal(first.records.find(r=>r.fields.contextKey==='hardware').status,'open');
 const second=await planMinihubUpdate(source,first.project,[first.project,...first.records]);assert.equal(second.records.length,0);assert.equal(second.changed,false);assert.equal(await contextRecordId(project.id,'diary'),first.records[0].id);assert.notEqual(await contextRecordId('another-project','diary'),first.records[0].id);
});

test('Updated sources preserve user text, markers, dates and custom fields',async()=>{
 const source=context(),project=initial(),first=await planMinihubUpdate(source,project,[project]);const diary=first.records.find(r=>r.fields.contextKey==='diary');diary.title='Kendi başlığım';diary.body='Kendi açıklamam';diary.status='open';diary.date='2026-10-20';diary.fields.criterion='Kendi kabul koşulum';diary.fields.extra='Özel not';
 first.project.body='Düzelttiğim proje notu';first.project.nextStep='Kendi sonraki adımım';source.version='two';source.entries[0].body='Yeni kaynak açıklaması';source.entries[0].fields.criterion='Yeni kaynak koşulu';source.entries[0].fields.order=10;
 const next=await planMinihubUpdate(source,first.project,[first.project,...first.records]),saved=next.records.find(r=>r.id===diary.id);assert.equal(saved.title,diary.title);assert.equal(saved.body,diary.body);assert.equal(saved.status,'open');assert.equal(saved.date,'2026-10-20');assert.equal(saved.fields.criterion,diary.fields.criterion);assert.equal(saved.fields.extra,'Özel not');assert.equal(saved.fields.order,10);assert.equal(next.project.body,first.project.body);assert.equal(next.project.nextStep,first.project.nextStep);
});

test('Cleared project notes and next steps remain empty',async()=>{
 const source=context(),project=initial();project.body='';project.nextStep='';project.fields.stage='';const result=await planMinihubUpdate(source,project,[project]);assert.equal(result.project.body,'');assert.equal(result.project.nextStep,'');assert.equal(result.project.fields.stage,'');
});

test('Source refresh respects deleted records and their descendants',async()=>{
 const source=context(),project=initial(),first=await planMinihubUpdate(source,project,[project]),archive=first.records.find(r=>r.fields.contextKey==='archive'),diary=first.records[0];archive.deletedAt='2026-11-21T08:00:00Z';
 const next=await planMinihubUpdate(source,first.project,[first.project,...first.records],[{id:diary.id,purgedAt:'2026-11-21T08:00:00Z'}]);assert(!next.records.some(r=>[archive.id,diary.id].includes(r.id)));assert(!next.records.some(r=>r.fields.contextKey==='note'));assert.equal(await planMinihubUpdate(source,{...project,deletedAt:'2026-11-21'},[project]),null);
});

test('Previous suggestions survive and completed phases remain in the current plan',async()=>{
 const source=context(),project=initial(),legacy={id:'legacy',type:'milestone',parentId:project.id,title:'Önceki öneri',status:'open',body:'Önceki konuşmada önerilmiş aşama. Tamamlanma durumu kullanıcı tarafından doğrulanacak.',fields:{order:1,criterion:'Kabul koşulunu ve mevcut durumu belirle.'}};
 const plan=await planMinihubUpdate(source,project,[project,legacy]);assert.equal(plan.records.find(r=>r.id===legacy.id).fields.minihubPreviousPlan,true);assert.equal(plan.records.find(r=>r.id===legacy.id).body,legacy.body);
 legacy.status='done';assert(!(await planMinihubUpdate(source,project,[project,legacy])).records.some(r=>r.id===legacy.id));
});

test('Invalid sources, duplicate keys and folder cycles fail before planning',async()=>{
 const source=context(),project=initial();source.entries.push({...source.entries[0]});await assert.rejects(planMinihubUpdate(source,project,[project]),/Duplicate/i);source.entries.pop();source.entries[2].parentKey='note';await assert.rejects(planMinihubUpdate(source,project,[project]),/Circular/i);source.entries[2].parentKey='missing';await assert.rejects(planMinihubUpdate(source,project,[project]),/parent/i);
});

test('Corrupt source files preserve the project version and existing records',async()=>{
 const source=context(),project=initial();source.attachments=[{key:'code',name:'main.py',parentKey:'archive',sha256:'a'.repeat(64)}];let writes=0;const store={all:async name=>name==='records'?[project]:[],get:async()=>null,saveRecord:async()=>{writes++;},saveFile:async()=>{writes++;}};
 const original=globalThis.fetch;globalThis.fetch=async()=>new Response('different bytes');try{await assert.rejects(refreshMinihub(store,{context:source}),/verify/i);assert.equal(writes,0);}finally{globalThis.fetch=original;}
});

const localPackage=new URL('../data/minihub-context.json',import.meta.url);
test('An optional local bundle verifies its attachment hashes and import plan',{
 skip:existsSync(localPackage)?false:'Optional local project bundle not installed.'
},async()=>{
 const source=JSON.parse(await readFile(localPackage,'utf8'));
 assert.match(source.asOf,/^\d{4}-\d{2}-\d{2}$/);
 assert(Array.isArray(source.entries)&&Array.isArray(source.attachments));
 for(const file of source.attachments){
  assert.match(file.name,/^[a-zA-Z0-9._-]+$/);
  const bytes=await readFile(new URL('../data/minihub-files/'+file.name,import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256);
 }
 const project=initial(),plan=await planMinihubUpdate(source,project,[project]);
 assert.equal(plan.records.length,source.entries.length);
 assert.equal(plan.files.length,source.attachments.length);
});

test('Project archives show only the files supplied by the active project',()=>{
 const snapshot={asOf:'2026-03-01',modules:[{name:'example.py',state:'Working'}],files:{'example.py':'one','Notes & plans.txt':'two'}};
 const html=projectCodeView({fields:{minihubContext:snapshot}},{files:[{id:'one'},{id:'two'},{id:'other'}]});
 assert.equal((html.match(/data-action="open-file"/g)||[]).length,2);
 assert.equal((html.match(/example\.py/g)||[]).length,1);
 assert.match(html,/Notes &amp; plans\.txt/);
 assert(!html.includes('data-id="other"'));
 assert.equal(projectCodeView({fields:{}},{files:[]}), '');
});
