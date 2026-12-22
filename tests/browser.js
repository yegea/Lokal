const frame=document.querySelector('#frame'),output=document.querySelector('#result');
const results=[],errors=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn,message,timeout=10000){const start=Date.now();while(Date.now()-start<timeout){try{const result=fn();if(result)return result;}catch{}await sleep(40);}throw new Error(message);}
const doc=()=>frame.contentDocument;
function assert(condition,message){if(!condition)throw new Error(message);}
const testPassword='Lokal synthetic test only!';
function unlockTestGate(root,password=testPassword){
 const form=root.querySelector('#access-form');
 if(!form||form.dataset.testSubmitted)return;
 form.dataset.testSubmitted='1';
 form.elements.password.value=password;
 if(form.elements.confirm)form.elements.confirm.value=password;
 form.requestSubmit();
}
async function settle(){
 if(!doc().querySelector('#access-form'))return;
 await waitFor(()=>!doc().querySelector('#access-form'),'Parola penceresi kapanmadı');
 await sleep(120);
}
async function click(selector){const el=await waitFor(()=>doc().querySelector(selector),'Öğe bulunamadı: '+selector);el.click();await sleep(80);await settle();}
function fill(name,value){const el=doc().querySelector(`[name="${name}"]`);if(!el)throw new Error('Alan bulunamadı: '+name);if(el.type==='checkbox')el.checked=!!value;else el.value=value;el.dispatchEvent(new frame.contentWindow.Event('input',{bubbles:true}));}
async function submit(){const el=doc().querySelector('#editor form');el.requestSubmit();await waitFor(()=>!doc().querySelector('#editor').open,'Form kapanmadı: '+doc().querySelector('#form-error')?.textContent);await sleep(140);await settle();}
async function route(hash){frame.contentWindow.location.hash=hash;await sleep(150);await settle();}
async function check(name,fn){try{await fn();results.push('PASS '+name);}catch(error){results.push('FAIL '+name+': '+error.message);throw error;}finally{output.textContent=results.join('\n');}}
function pdf(words='Lokal searchable PDF document'){const content='BT /F1 14 Tf 60 730 Td ('+words+') Tj ET';const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${content.length} >>\nstream\n${content}\nendstream`];let result='%PDF-1.4\n',offsets=[0];objects.forEach((o,i)=>{offsets.push(result.length);result+=`${i+1} 0 obj\n${o}\nendobj\n`;});const xref=result.length;result+=`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n ').join('\n')}\ntrailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n${xref}\n%%EOF`;return new File([result],'test.pdf',{type:'application/pdf'});}
try{
 assert(location.port==='4191','Run only in the isolated test profile');
 const legacy=await new Promise((resolve,reject)=>{const request=indexedDB.open('lokal-personal-space',1);request.onupgradeneeded=()=>{for(const name of ['records','files','settings','revisions','conflicts'])request.result.createObjectStore(name,{keyPath:'id'});};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
 await new Promise((resolve,reject)=>{const tx=legacy.transaction('records','readwrite');tx.objectStore('records').put({id:'migration-note',type:'note',area:'projects',title:'Eski sürümden kalan not',body:'Korunması gereken kayıt',fields:{},clock:{legacy:1},revision:'legacy-version',createdAt:'2026-11-13T12:00:00Z',updatedAt:'2026-11-13T12:00:00Z'});tx.oncomplete=resolve;tx.onerror=reject;});legacy.close();frame.src='/';
 await waitFor(()=>doc()?.querySelector('h1')?.textContent==='Today','Uygulama açılmadı');
 frame.contentWindow.addEventListener('error',e=>errors.push(e.message));
 const {startAccess,localFetch}=await import('../src/access.js');
 await startAccess();
 await check('Startup is unlocked and the first protected visit creates a personal password',async()=>{
  assert((await fetch('/api/local-backup/session')).status===401,'Public backup endpoint');
  assert(!doc().querySelector('#access-form'),'Startup asked for credentials');
  await route('#/area/projects');
  assert(!doc().querySelector('#access-form'),'Personal project gate');
  frame.contentWindow.location.hash='#/area/archive';
  const form=await waitFor(()=>doc().querySelector('#access-form'),'No password creation dialog');
  assert(form.elements.confirm,'Missing confirmation');
  form.elements.password.value=testPassword;form.elements.confirm.value='different';form.requestSubmit();
  assert(doc().querySelector('#lock-error').textContent,'Hatalı onay kabul edildi');
  unlockTestGate(doc());await settle();
  await waitFor(()=>doc().querySelector('.doc-search'),'Archive failed');
 });
 await check('The idle lock preserves the open form after incorrect input and cancellation',async()=>{
  await click('[data-action="add-root"]');fill('title','Keep this draft');
  const win=frame.contentWindow,now=win.Date.now;
  function advance(ms){win.Date.now=()=>now()+ms;win.dispatchEvent(new win.Event('focus'));}
  advance(14*60000);
  assert(!doc().querySelector('#lokal-lock'),'Erken kilit');
  advance(15*60000+100);
  win.Date.now=now;
  const lock=doc().querySelector('#lokal-lock');
  assert(lock?.open&&!doc().querySelector('#lock-cancel').hidden,'Kilit uygulanmadı');
  assert(win.getComputedStyle(doc().querySelector('#editor')).visibility==='hidden','Form görünüyor');
  unlockTestGate(doc(),'Incorrect credential');
  await waitFor(()=>doc().querySelector('#lock-error')?.textContent.includes('Incorrect'),'Yanlış parola reddedilmedi');
  await waitFor(()=>!doc().querySelector('#access-form [type=submit]').disabled,'Tekrar deneme kapalı');
  delete doc().querySelector('#access-form').dataset.testSubmitted;
  unlockTestGate(doc());await settle();
  assert(doc().querySelector('#editor[open] [name=title]')?.value==='Keep this draft','Lost form');
  await click('#editor [data-action="close-dialog"]');
 });
 await check('Leaving a section locks it again, including direct links and cancellations',async()=>{
  const move=async hash=>{frame.contentWindow.location.hash=hash;await waitFor(()=>doc().querySelector('#lokal-lock[open]'),'Bölüm kilidi yok');};
  await route('#/area/projects');
  await route('#/record/migration-note');
  assert(doc().querySelector('#main').textContent.includes('Korunması gereken kayıt'),'Bağlı kayıt açılmadı');
  await route('#/');
  const store=await import('../src/store.js');await store.openStore();
  const r=await store.saveRecord({type:'note',title:'Private archive title',area:'archive',body:'Personal text',fields:{}});
  await move('#/record/'+r.id);
  assert(!doc().querySelector('#main').textContent.includes('Personal text'),'Doğrudan bağlantı kilidi atladı');
  doc().querySelector('#lock-cancel').click();await waitFor(()=>frame.contentWindow.location.hash==='#/','İptal başarısız');
  await move('#/area/archive');
  assert(doc().querySelector('#lock-title').textContent.includes('Documents'),'Wrong scope');
  doc().querySelector('#lock-cancel').click();await waitFor(()=>frame.contentWindow.location.hash==='#/','İptal başarısız');
  await sleep(100);
 });
 await check('In-app arrows return to a locked section and preserve forward history',async()=>{
  await route('#/area/health');
  frame.contentWindow.location.hash='#/area/archive';
  await waitFor(()=>doc().querySelector('#access-form'),'No archive access prompt');
  unlockTestGate(doc());await settle();
  await route('#/area/courses');
  doc().querySelector('[data-travel="-1"]').click();
  await waitFor(()=>doc().querySelector('#access-form'),'Back bypassed the archive password');
  unlockTestGate(doc());await settle();
  assert(!doc().querySelector('[data-travel="1"]').disabled,'Forward unavailable');
  await click('[data-travel="1"]');
  await waitFor(()=>frame.contentWindow.location.hash==='#/area/courses','Forward route incorrect');
  await route('#/');
  assert(doc().querySelector('[data-travel="1"]').disabled,'New route did not clear old history');
 });
 await check('Device lock selector, five minutes, cancel, Off, and re-entry',async()=>{
   const win=frame.contentWindow,now=win.Date.now;
   for(const value of ['5','0']){
     await route('#/settings');
     const picker=doc().querySelector('#lock-minutes');
     assert(picker&&picker.options.length===5,'Timeout selector missing');
     picker.value=value;picker.dispatchEvent(new win.Event('change',{bubbles:true}));
     win.location.hash='#/area/archive';await waitFor(()=>doc().querySelector('#access-form'),'Archive prompt');
     unlockTestGate(doc());await settle();
     try{win.Date.now=()=>now()+120*60000;win.dispatchEvent(new win.Event('focus'));}
     finally{win.Date.now=now;}
     if(value==='5'){
       assert(doc().querySelector('#lokal-lock')?.open,'Idle did not lock');
       doc().querySelector('#lock-cancel').click();
       await waitFor(()=>doc().querySelector('h1')?.textContent==='Today','Cancel did not return home');
       assert(!doc().body.innerText.includes('Private archive title'),'Hidden archive leaked');
     }else{
       assert(!doc().querySelector('#access-form'),'Off still locks');
       await route('#/');
       win.location.hash='#/area/archive';await waitFor(()=>doc().querySelector('#access-form'),'Off removed re-entry check');
       doc().querySelector('#lock-cancel').click();await sleep(150);
     }
   }
 });
 await check('Deleted documents, cancelled backups and project files stay in their own areas',async()=>{
   const storage=await import('../src/store.js'),win=frame.contentWindow;
   const secret=await storage.saveRecord({type:'file',title:'Private trash example',area:'archive',fields:{}});
   await storage.trashRecords([secret.id]);
   await route('#/trash');
   assert(!doc().body.innerText.includes(secret.title),'Private trash exposed');
   doc().querySelector('[data-action="show-protected"]').click();
   await waitFor(()=>doc().querySelector('#access-form'),'Trash was not gated');
   unlockTestGate(doc());await settle();
   assert(doc().body.innerText.includes(secret.title),'Missing private trash after unlock');
   await route('#/settings');
   let downloads=0;
   const save=win.HTMLAnchorElement.prototype.click;
   win.HTMLAnchorElement.prototype.click=function(){downloads++;};
   try{
     doc().querySelector('[data-action="export-full"]').click();
     await waitFor(()=>doc().querySelector('#access-form'),'No backup challenge');
     doc().querySelector('#lock-cancel').click();await sleep(100);
     assert(!downloads,'Cancelled backup was downloaded');
   }finally{win.HTMLAnchorElement.prototype.click=save;}
   await storage.saveFile({id:'project-only-sample',recordId:'migration-note',name:'sample-project.txt',mime:'text/plain',text:'Public project file',size:5,blob:new Blob(['hello'])});
   await route('#/record/migration-note');
   const attachment=doc().querySelector('[data-action="open-file"][data-id="project-only-sample"]');
   assert(attachment,'Project file missing');
   attachment.click();
   await waitFor(()=>doc().querySelector('#editor[open]')?.textContent.includes('Public project file'),'Project preview failed');
   assert(!doc().querySelector('#access-form'),'Project attachment wrongly prompted');
   await click('#editor [data-action="close-dialog"]');await route('#/');
  });
 setInterval(()=>{if(doc())unlockTestGate(doc());},25);
 await check('Storage upgrades preserve existing records',async()=>{const storage=await import('../src/store.js');await storage.openStore();assert((await storage.get('records','migration-note')).body==='Korunması gereken kayıt','Eski kayıt kayboldu');assert(Array.isArray((await storage.exportBackup()).tombstones),'Yeni silme alanı oluşmadı');});
 await check('Seven built-in areas and Today',async()=>{assert(doc().querySelectorAll('.area-card').length===7,'Alan sayısı farklı');assert(doc().body.textContent.includes('Pick up where you left off'),'Dönüş özeti yok');});
 await check('Create and persist a custom area',async()=>{await click('[data-action="add-root"]');fill('title','Kendi özel alanım');fill('body','Özel notlar');await submit();await waitFor(()=>doc().querySelector('h1')?.textContent==='Kendi özel alanım','Ana başlık açılmadı');assert(doc().querySelector('.sidebar').textContent.includes('Kendi özel alanım'),'Gezinmeye eklenmedi');});
 await check('Reopen a custom area and add a subpage',async()=>{const link=[...doc().querySelectorAll('.sidebar a')].find(a=>a.textContent==='Kendi özel alanım');await route(link.hash);assert(doc().querySelector('h1').textContent==='Kendi özel alanım','Ana başlık açılamadı');assert(doc().querySelector('.body-text').textContent.includes('Özel notlar'),'Ana başlık içeriği görünmüyor');await click('.page-head [data-action="add"]');await click('[data-action="add-type"][data-type="page"]');fill('title','Özel alt bölüm');await submit();const storage=await import('../src/store.js');await storage.openStore();const records=await storage.all('records');const parent=records.find(r=>r.title==='Kendi özel alanım');assert(records.find(r=>r.title==='Özel alt bölüm')?.parentId===parent.id,'Alt bölüm üst başlığa bağlanmadı');});
 let courseId;
 await check('Create a course',async()=>{await route('#/area/courses');await click('[data-type="course"]');fill('title','Höma 3');fill('fields.semesterStart','2026-10-12');fill('fields.studyWeek','3');await submit();courseId=frame.contentWindow.location.hash.split('/')[2];await waitFor(()=>doc().querySelector('h1')?.textContent==='Höma 3','Ders görünmedi');});
 await check('Completed topics support multiple markers and a custom field',async()=>{await click('[data-type="topic"]');fill('title','Diferansiyel denklemler');fill('fields.week','3');fill('fields.question','İlk adımı neden seçiyoruz?');doc().querySelector('[name="markers"][value="!!"]').checked=true;doc().querySelector('[name="markers"][value="?"]').checked=true;fill('done',true);await click('[data-action="add-custom-field"]');doc().querySelector('#new-field-label').value='Kendi kaynağım';await click('[data-action="confirm-custom-field"]');const custom=doc().querySelector('[name^="fields.custom_"]');custom.value='Kitap 2';custom.dispatchEvent(new Event('input',{bubbles:true}));await submit();assert(doc().body.textContent.includes('Diferansiyel denklemler'),'Konu eklenmedi');assert(doc().body.textContent.includes('1/1'),'Tamamlanma yansımadı');assert(doc().querySelectorAll('.marker').length>=2,'İşaretler kayboldu');});
 await check('Study records survive reopening',async()=>{const before=frame.contentWindow.location.href;frame.src=before;await waitFor(()=>doc()?.querySelector('h1')?.textContent==='Höma 3','Tekrar açılamadı');assert(doc().body.textContent.includes('Diferansiyel denklemler'),'Yerel kayıt kayboldu');});
 await check('Extract PDF text and search the archive',async()=>{const extract=await import('../src/extract.js');const result=await extract.extractText(pdf());assert(result.text.includes('Lokal searchable PDF document'),'PDF metni çıkarılamadı: '+result.indexStatus);const storage=await import('../src/store.js');await storage.openStore();const r=await storage.saveRecord({type:'file',area:'archive',title:'PDF belge',fields:{},body:''});await storage.saveFile({id:'pdf-test',recordId:r.id,name:'test.pdf',mime:'application/pdf',size:pdf().size,blob:pdf(),...result});frame.contentWindow.dispatchEvent(new Event('lokal:change'));await sleep(150);await route('#/search?q='+encodeURIComponent('searchable PDF'));assert(!doc().querySelector('.search-result'),'Arşiv kilitsiz görünüyor');await click('[data-action="show-protected"]');assert(doc().querySelector('.search-result'),'Belge içeriği aramada bulunmadı');});
 await check('Save a health entry and a weekly report',async()=>{await route('#/area/health');await click('[data-type="health"]');fill('date','2026-11-09');fill('fields.weight','82.5');fill('fields.baseline','2000');fill('fields.cardio','200');fill('fields.intakeLow','2000');fill('fields.intakeHigh','2200');await submit();assert(doc().body.textContent.includes('0 – 200'),'Aralık sonucu yok');await click('[data-action="weekly-report"]');fill('date','2026-11-09');await submit();await waitFor(()=>doc().querySelector('#editor').open,'Rapor açılmadı');assert(doc().querySelector('#editor').textContent.includes('1/7 days'),'Rapor kapsamı yanlış');await click('[data-action="close-dialog"]');});
 await check('Detect a task date and display it on the calendar',async()=>{await route('#/area/calendar?tab=tasks');const input=doc().querySelector('#quick-list textarea');input.value='20 Aralık 2026 belgeleri gönder';doc().querySelector('#quick-list').requestSubmit();await waitFor(()=>[...doc().querySelectorAll('.line-title')].some(x=>x.value.includes('belgeleri gönder')),'Satır eklenmedi');const datedRow=[...doc().querySelectorAll('.notepad-line')].find(row=>row.querySelector('.line-title')?.value.includes('belgeleri gönder'));assert(datedRow.querySelector('[data-list-date]').value==='2026-12-20','Tarih algılanmadı');await route('#/area/calendar?month=2026-12');assert(doc().body.textContent.includes('20 Aralık 2026 belgeleri gönder'),'Takvime yansımadı');});
 let canvasId;
 await check('Idea boards support directed links, zoom and undo',async()=>{await route('#/canvases');await click('[data-type="canvas"]');fill('title','Test düşünce ağacı');await submit();canvasId=frame.contentWindow.location.hash.split('/')[2];document.body.dataset.boardId=canvasId;await click('[data-canvas="add"]');fill('text','İlk düşünce');await submit();await waitFor(()=>doc().querySelectorAll('.idea-node').length===1,'Kutu yok');await click('.idea-node');await click('[data-canvas="child"]');fill('text','İkinci düşünce');fill('reason','Bu yüzden');await submit();await waitFor(()=>doc().querySelectorAll('.idea-node').length===2,'Alt kutu yok');assert(doc().querySelector('.edges').textContent.includes('Bu yüzden'),'Bağlantı açıklaması yok');await click('[data-canvas="plus"]');assert(doc().querySelector('#canvas-zoom').textContent==='120%','Yakınlaşma çalışmadı');await click('[data-canvas="undo"]');assert(doc().querySelectorAll('.idea-node').length===1,'Geri alma çalışmadı');await click('[data-canvas="redo"]');assert(doc().querySelectorAll('.idea-node').length===2,'Yeniden yap çalışmadı');});
 await check('Backup and conflict protection',async()=>{await route('#/settings');const storage=await import('../src/store.js');await storage.openStore();const backup=await storage.exportBackup('full');assert(backup.files.some(f=>f.id==='pdf-test'&&f.data),'Dosyalı yedek eksik');const remote=structuredClone(backup);const r=remote.records.find(r=>r.type==='course');r.clock={remote:1};r.revision='remote-version';r.body='Diğer cihazdaki düzenleme';const merged=await storage.importBackup(remote);assert(merged.conflicts>0,'Bağımsız değişiklik sessizce ezildi');assert((await storage.get('records',r.id)).body!=='Diğer cihazdaki düzenleme','Yerel veri üzerine yazıldı');});
 await check('Concurrent edits on one device preserve history',async()=>{const storage=await import('../src/store.js');const base=await storage.saveRecord({type:'note',area:'projects',title:'Ortak kayıt',body:'İlk metin',fields:{}});await storage.saveRecord({...base,title:'Yeni başlık'});const merged=await storage.saveRecord({...base,body:'Yeni metin'});assert(merged.title==='Yeni başlık'&&merged.body==='Yeni metin','Bağımsız alan değişikliği kayboldu');let rejected=false;try{await storage.saveRecord({...base,body:'Çakışan metin'});}catch{rejected=true;}assert(rejected,'Çakışan metin sessizce ezildi');assert((await storage.exportBackup()).revisions.length>0,'Geçmiş yedeğe girmedi');});
 await check('Scan application mail and update status without duplicates',async()=>{await route('#/area/work');await click('[data-type="application"]');fill('title','Example GmbH — Software Engineer');fill('fields.company','Example GmbH');fill('fields.position','Software Engineer');fill('status','sent');await submit();const message=JSON.stringify([{id:'mail-unique-1',from:'jobs@example.com',subject:'Example GmbH Software Engineer application received',body:'We confirm your application was received.',date:'2026-11-13T10:00:00Z'}]);await click('[data-action="scan-mail"]');fill('email',message);doc().querySelector('#simple-form').requestSubmit();await waitFor(()=>doc().querySelector('#dialog-title')?.textContent==='Session report','Tarama raporu yok');assert(doc().querySelector('#editor').textContent.includes('1 matches updated'),'Açık başvuru sonucu uygulanmadı');await click('[data-action="close-dialog"]');await click('[data-action="scan-mail"]');fill('email',message);doc().querySelector('#simple-form').requestSubmit();await waitFor(()=>doc().querySelector('#dialog-title')?.textContent==='Session report','İkinci rapor yok');assert(doc().querySelector('#editor').textContent.includes('0 new messages'),'Aynı e-posta tekrar işlendi');await click('[data-action="close-dialog"]');});
 await check('Research notes autosave and AI feedback requires review',async()=>{await route('#/settings');fill('aiProvider','api');doc().querySelector('[name="aiProvider"]').dispatchEvent(new frame.contentWindow.Event('change',{bubbles:true}));fill('apiKey','test-only-not-real-key');doc().querySelector('#connection-form').requestSubmit();await sleep(150);let calls=0;const original=frame.contentWindow.fetch;frame.contentWindow.fetch=async(url,options)=>{if(String(url).startsWith('https://api.openai.com/')){calls++;return new Response(JSON.stringify({status:'completed',output:[{content:[{type:'output_text',text:'Kaynakları karşılaştırman iyi. Açıklamanı bir örnekle güçlendirebilirsin.',annotations:[]}]}]}),{status:200,headers:{'Content-Type':'application/json'}});}return original.call(frame.contentWindow,url,options);};await route('#/area/growth');await click('[data-type="research"]');fill('title','Bir kültürü yemekleri nasıl anlatır?');await submit();const notes=doc().querySelector('#research-notes');notes.value='Orijinal araştırma notum.';notes.dispatchEvent(new Event('input',{bubbles:true}));await sleep(1100);assert(calls===0,'Not yazarken gereksiz analiz çağrıldı');await click('[data-action="ai-review"]');doc().querySelector('#simple-form').requestSubmit();await waitFor(()=>doc().body.textContent.includes('Açıklamanı bir örnekle'),'Geri bildirim kaydedilmedi');assert(doc().querySelector('#research-notes').value==='Orijinal araştırma notum.','Orijinal not değişti');assert(calls===1,'Analiz birden fazla çağrıldı');const storage=await import('../src/store.js');assert(!JSON.stringify(await storage.exportBackup()).includes('test-only-not-real-key'),'Anahtar yedeğe girdi');frame.contentWindow.fetch=original;});
 await check('Notepad marks, text styling, multiline entry and Trash',async()=>{await route('#/area/calendar?tab=shopping');const input=doc().querySelector('#quick-list textarea');input.value='Ekmek\nSüt';doc().querySelector('#quick-list').requestSubmit();await waitFor(()=>doc().querySelectorAll('.notepad-line').length===2,'İki satır eklenmedi');const id=doc().querySelector('[data-action="cycle-list-state"]').dataset.id;await click('[data-action="cycle-list-state"]');await click('[data-action="cycle-list-state"]');const storage=await import('../src/store.js');assert((await storage.get('records',id)).status==='partial','Yarım artı kaydedilmedi');const font=doc().querySelector('#notepad-style [name="font"]');font.value='mono';doc().querySelector('#notepad-style').requestSubmit();await sleep(180);assert((await storage.getState()).settings['notepad:shopping'].font==='mono','Yazı ayarı saklanmadı');doc().querySelector('.select-record').checked=true;await click('[data-action="trash-selection"]');await waitFor(()=>doc().querySelectorAll('.notepad-line').length===1,'Seçili satır silinmedi');await route('#/trash');assert(doc().body.textContent.includes('30 days'),'Çöp süresi açıklanmıyor');await click('[data-action="restore"]');await route('#/area/calendar?tab=shopping');assert(doc().querySelectorAll('.notepad-line').length===2,'Geri getirme çalışmadı');});
 await check('Monthly finances support quick expenses and separate currencies',async()=>{const storage=await import('../src/store.js');await storage.saveRecord({type:'salary',area:'work',title:'Kasım maaşı',date:'2026-11-01',fields:{net:1500,currency:'EUR'}});await route('#/area/work?tab=finance&month=2026-11');const form=doc().querySelector('#quick-finance');form.elements.title.value='Haftalık market';form.elements.category.value='Market';form.elements.amount.value='50.20';form.elements.date.value='2026-11-14';form.requestSubmit();await waitFor(()=>doc().body.textContent.includes('Haftalık market'),'Gider eklenmedi');assert(doc().body.textContent.includes('1,449.80 EUR'),'Aylık kalan doğru değil');});
 await check('Annual health chart distinguishes training days and missing months',async()=>{const storage=await import('../src/store.js');const r=(await storage.all('records')).find(r=>r.type==='health');await storage.saveRecord({...r,fields:{...r.fields,trained:true}});await route('#/area/health?tab=insights&period=year&anchor=2026-11-14&metric=weight');assert(doc().querySelector('.insight-chart'),'Grafik çizilmedi');assert(doc().querySelectorAll('.data-table tbody tr').length===12,'Aylık karşılaştırma eksik');assert(doc().body.textContent.includes('1 days recorded'),'Spor kapsamı eksik');});
 await check('Workout notepad and reviewed photo import',async()=>{const storage=await import('../src/store.js');const r=await storage.saveRecord({type:'program',area:'health',title:'Test spor programım',fields:{}});await route('#/record/'+r.id);await click('[data-action="edit-program-list"]');fill('text','# Pazartesi\nSquat | 3 | 10 | Kontrollü');doc().querySelector('#simple-form').requestSubmit();await waitFor(()=>doc().querySelector('.workout-line'),'Defter listesi yok');assert(doc().body.textContent.includes('Squat'),'Hareket saklanmadı');const blob=new Blob([new Uint8Array([137,80,78,71])],{type:'image/png'});await storage.saveFile({id:'program-photo',recordId:r.id,name:'program.png',mime:'image/png',size:blob.size,blob});frame.contentWindow.dispatchEvent(new Event('lokal:change'));await sleep(120);const original=frame.contentWindow.fetch;let imageSent=false;frame.contentWindow.fetch=async(url,options)=>{if(String(url).startsWith('https://api.openai.com/')){const request=JSON.parse(options.body);imageSent=request.input[0].content.some(c=>c.type==='input_image');return new Response(JSON.stringify({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({days:[{label:'Salı',exercises:[{name:'Row',sets:'3',reps:'12',notes:null}]}],uncertainties:['Son satır okunamadı']})}]}]}),{headers:{'Content-Type':'application/json'}});}return original.call(frame.contentWindow,url,options);};await click('[data-action="program-from-photo"]');doc().querySelector('#simple-form').requestSubmit();await waitFor(()=>doc().querySelector('[name="text"]'),'Fotoğraf önizlemesi yok');assert(imageSent,'Görsel API girdisine eklenmedi');assert(!(await storage.get('records',r.id)).fields.schedule.some(d=>d.label==='Salı'),'Liste kullanıcı kaydetmeden değişti');doc().querySelector('#simple-form').requestSubmit();await waitFor(()=>doc().body.textContent.includes('Row'),'Onaylı program saklanmadı');frame.contentWindow.fetch=original;});
 await check('Permanent deletion removes history and prevents recovery from old backups',async()=>{const storage=await import('../src/store.js');const r=await storage.saveRecord({type:'note',area:'archive',title:'Silinecek özel kayıt',fields:{},body:'Gizli içerik'});await storage.saveRecord({...r,body:'Yeni gizli içerik'});const blob=new Blob(['private']);await storage.saveFile({id:'trash-file',recordId:r.id,name:'private.txt',mime:'text/plain',size:blob.size,blob});const old=await storage.exportBackup();await storage.trashRecords([r.id]);await storage.purgeRecords([r.id]);const after=await storage.exportBackup();assert(!JSON.stringify(after).includes('Gizli içerik'),'Kalıcı silmede geçmiş kaldı');assert(!after.files.some(f=>f.id==='trash-file'),'Dosya kaldı');await storage.importBackup(old);assert(!(await storage.get('records',r.id)),'Eski yedek silineni geri getirdi');const expired=await storage.saveRecord({type:'note',area:'projects',title:'Süresi doldu',fields:{},deletedAt:'2020-01-01T12:00:00Z'});await storage.purgeExpiredTrash();assert(!(await storage.get('records',expired.id)),'Süresi dolan çöp temizlenmedi');});
 await check('Trash, restore and permanently delete individual files',async()=>{const storage=await import('../src/store.js');const r=await storage.saveRecord({type:'note',area:'archive',title:'Dosyalı not',fields:{}});const blob=new Blob(['bir belge']);await storage.saveFile({id:'standalone-trash-file',recordId:r.id,name:'belge.txt',mime:'text/plain',size:blob.size,blob});await storage.trashFiles(['standalone-trash-file']);assert((await storage.getState()).deletedFiles.some(f=>f.id==='standalone-trash-file'),'Dosya çöp kutusunda değil');await storage.restoreFile('standalone-trash-file');assert((await storage.getState()).files.some(f=>f.id==='standalone-trash-file'),'Dosya geri gelmedi');await storage.trashFiles(['standalone-trash-file']);await storage.purgeFiles(['standalone-trash-file']);assert(!(await storage.get('files','standalone-trash-file')),'Dosya kalıcı silinmedi');assert(await storage.get('records',r.id),'Bağlı not yanlışlıkla silindi');});
 await check('An unconfigured desktop build has no external workspace links',async()=>{
  const {siteOrigin}=await import('../src/account.js');
  if(siteOrigin)return;
  await route('#/devices');
  assert(doc().body.textContent.includes('No phone address is configured'),'Expected local setup help');
  await route('#/shared');
  assert(doc().body.textContent.includes('Connect a private workspace'),'Missing shared setup guide');
  assert(!doc().querySelector('a[href$="/#/shared"][target="_blank"]'),'External workspace link present');
  await route('#/area/projects');
 });
 const cleanInstall=new URLSearchParams(location.search).has('clean');
 if(cleanInstall){
  await check('A clean installation contains no private project data',async()=>{
   const storage=await import('../src/store.js');
   assert(!(await storage.all('records')).some(r=>r.fields?.sourceMinihub),'Private project visible on a clean installation');
   assert((await localFetch('/local-context/minihub',{method:'HEAD'})).status===404,'Private bundle endpoint is reachable');
  });
 }else await check('Imported projects have a separate workspace and roadmap',async()=>{const storage=await import('../src/store.js');const project=(await storage.all('records')).find(r=>r.type==='project'&&r.fields?.sourceMinihub);assert(project,'Missing imported project');document.body.dataset.minihubId=project.id;await route('#/record/'+project.id);assert(doc().querySelector('.technical-space'),'Koyu çalışma alanı açılmadı');assert(doc().querySelector('.tech-rail'),'Yol haritası görünmüyor');await route('#/record/'+project.id+'?tab=photos');assert(doc().querySelector('[data-action="project-photo"]'),'Fotoğraf günlüğü yok');await route('#/record/'+project.id+'?tab=plan');assert(doc().querySelectorAll('.tech-plan-row').length>0,'Aşamalar kayboldu');frame.style.width='390px';assert(doc().documentElement.scrollWidth<=frame.contentWindow.innerWidth+2,'Project view overflows on mobile');await route('#/area/health');assert(!doc().querySelector('.technical-space'),'Tema diğer bölüme taştı');});
 await check('Notepad, finances and charts fit a narrow screen',async()=>{frame.style.width='390px';for(const path of ['#/area/calendar?tab=shopping','#/area/work?tab=finance','#/area/health?tab=insights']){await route(path);assert(doc().documentElement.scrollWidth<=frame.contentWindow.innerWidth+2,'Ekran taşıyor: '+path);}});
 await check('New projects open in a dark workspace under their own title',async()=>{frame.style.width='1200px';await route('#/area/projects');await click('.page-head [data-action="add"]');await click('[data-action="add-type"][data-type="project"]');fill('title','Yeni araştırma projem');fill('body','Güncellemede korunacak proje notu');await submit();assert(doc().querySelector('.technical-space'),'Yeni proje eski arayüzde açıldı');assert(doc().querySelector('.tech-brand-name').textContent==='Yeni araştırma projem','Yeni projeye Minihub adı yazıldı');});
 await check('Quick entry drafts survive navigation',async()=>{await route('#/area/calendar?tab=shopping');const input=doc().querySelector('#quick-list textarea');input.value='Henüz Enter basılmamış taslak';input.dispatchEvent(new frame.contentWindow.Event('input',{bubbles:true}));await route('#/');await route('#/area/calendar?tab=shopping');assert(doc().querySelector('#quick-list textarea').value==='Henüz Enter basılmamış taslak','Hızlı giriş taslağı kayboldu');doc().querySelector('#quick-list textarea').value='';doc().querySelector('#quick-list textarea').dispatchEvent(new frame.contentWindow.Event('input',{bubbles:true}));});
 await check('Save verifies pending list rows and the Windows copy',async()=>{await route('#/area/calendar?tab=shopping');const input=doc().querySelector('#quick-list textarea');input.value='Kaydet ile eklenen satır';input.dispatchEvent(new frame.contentWindow.Event('input',{bubbles:true}));await click('.topbar [data-action="save-all"]');await waitFor(()=>doc().querySelector('#save-status')?.textContent.startsWith('Saved'),'Kaydet sonucu doğrulanmadı');const storage=await import('../src/store.js');const backup=await storage.exportBackup();assert(backup.records.some(r=>r.title==='Kaydet ile eklenen satır'),'Bekleyen satır kaydedilmedi');assert(!JSON.stringify(backup).includes(testPassword),'Parola yedeğe girdi');const session=await(await localFetch('/api/local-backup/session')).json();assert((await localFetch('/api/local-backup/snapshots/'+storage.deviceId,{headers:{'X-Lokal-Token':session.token}})).status===423,'Private snapshot without password');const saved=await(await localFetch('/api/local-backup/snapshots/'+storage.deviceId+'?open=1',{headers:{'X-Lokal-Token':session.token}})).json();assert(!JSON.stringify(saved.snapshot).includes('Private archive title'),'Protected backup exposed');assert(saved.snapshot.records.some(r=>r.title==='Kaydet ile eklenen satır'),'Windows dosyasına kayıt düşmedi');assert(!JSON.stringify(saved).includes('test-only-not-real-key'),'API anahtarı bilgisayar kopyasına girdi');});
 await check('Save preserves pending research notes and cleared text',async()=>{const storage=await import('../src/store.js');const research=(await storage.all('records')).find(r=>r.type==='research');await route('#/record/'+research.id);let input=doc().querySelector('#research-notes');input.value='Kaydet düğmesiyle korunan araştırma';input.dispatchEvent(new frame.contentWindow.Event('input',{bubbles:true}));await click('.topbar [data-action="save-all"]');await waitFor(()=>doc().querySelector('#save-status')?.textContent.startsWith('Saved'),'Araştırma kaydı tamamlanmadı');assert((await storage.get('records',research.id)).body==='Kaydet düğmesiyle korunan araştırma','Not doğrulanmadı');input=doc().querySelector('#research-notes');input.value='';input.dispatchEvent(new frame.contentWindow.Event('input',{bubbles:true}));await click('.topbar [data-action="save-all"]');await waitFor(()=>doc().querySelector('#save-status')?.textContent.startsWith('Saved'),'Boşaltılan not kaydedilmedi');assert((await storage.get('records',research.id)).body==='','Eski taslak geri geldi');});
 await check('Save immediately flushes board edits',async()=>{const storage=await import('../src/store.js');const canvas=(await storage.all('records')).find(r=>r.type==='canvas');await route('#/canvas/'+canvas.id);await click('[data-canvas="add"]');fill('text','Kaydet ile güvenceye alınan fikir');await submit();await click('.topbar [data-action="save-all"]');await waitFor(()=>doc().querySelector('#save-status')?.textContent.startsWith('Saved'),'Pano kaydı doğrulanmadı');assert((await storage.get('records',canvas.id)).fields.canvas.nodes.some(n=>n.text==='Kaydet ile güvenceye alınan fikir'),'Bekleyen pano kaydı yazılmadı');});
 await check('Windows backup failures remain visible and browser data survives',async()=>{await route('#/area/calendar?tab=shopping');const original=frame.contentWindow.fetch;frame.contentWindow.fetch=async(url,options)=>{if(String(url).startsWith('/api/local-backup/snapshots/')&&options?.method==='PUT')return new Response(JSON.stringify({error:'Deneme: bilgisayara yazılamadı'}),{status:500,headers:{'Content-Type':'application/json'}});return original.call(frame.contentWindow,url,options);};const input=doc().querySelector('#quick-list textarea');input.value='Kopya hatasında korunacak satır';input.dispatchEvent(new frame.contentWindow.Event('input',{bubbles:true}));await click('.topbar [data-action="save-all"]');await waitFor(()=>doc().querySelector('#save-status')?.textContent.includes('Windows backup incomplete'),'Kopya hatası açıklanmadı');const storage=await import('../src/store.js');assert((await storage.all('records')).some(r=>r.title==='Kopya hatasında korunacak satır'),'Tarayıcı kaydı kayboldu');frame.contentWindow.fetch=original;await click('.topbar [data-action="save-all"]');await waitFor(()=>doc().querySelector('#save-status')?.textContent.startsWith('Saved'),'Kopya tekrar kaydedilemedi');});
 await check('Windows restores an empty test browser profile',async()=>{assert(location.port==='4191','Veri kaybı simülasyonu yalnızca test sunucusunda çalışır');const storage=await import('../src/store.js');const sentinel=await storage.saveRecord({type:'note',area:'projects',title:'Windows kurtarma denemesi',body:'Kalıcı olarak korunacak metin',fields:{}});await storage.saveFile({id:'empty-recovery-file',recordId:sentinel.id,name:'bos.txt',mime:'text/plain',size:0,blob:new Blob([])});await route('#/');await click('.topbar [data-action="save-all"]');await waitFor(()=>doc().querySelector('#save-status')?.textContent.startsWith('Saved'),'Kurtarma kopyası hazırlanmadı');const backup=await storage.exportBackup();await new Promise((resolve,reject)=>{const request=indexedDB.open('lokal-personal-space',2);request.onerror=reject;request.onsuccess=()=>{const db=request.result,tx=db.transaction(['records','files','revisions','settings','conflicts','tombstones'],'readwrite');for(const name of tx.objectStoreNames)tx.objectStore(name).clear();tx.oncomplete=()=>{db.close();resolve();};tx.onerror=reject;};});const previousDocument=doc();frame.src='/';await waitFor(()=>doc()!==previousDocument&&doc()?.querySelector('h1')?.textContent==='Today','Kurtarma sonrası uygulama açılmadı');const restored=await storage.get('records',sentinel.id);assert(restored?.body==='Kalıcı olarak korunacak metin','Windows kopyası geri gelmedi');const file=await storage.get('files','empty-recovery-file');assert(file?.blob?.size===0,'Boş dosya geri gelmedi');
  const secret=backup.records.find(r=>r.title==='Private archive title');
  assert(secret&&!await storage.get('records',secret.id),'Belge kilit açılmadan geri yüklendi');
  await click('.topbar [data-action="save-all"]');
  await waitFor(()=>doc().querySelector('#save-status')?.textContent.startsWith('Saved ·'),'Kilitli belgeler ilk kaydı engelledi');
  frame.contentWindow.location.hash='#/area/archive';
  await waitFor(()=>doc().querySelector('#access-form'),'Belge geri yükleme parolası gelmedi');
  unlockTestGate(doc());await settle();
  await waitFor(()=>doc().querySelector('.doc-search'),'Belge bölümü yüklenemedi');
  const recovered=await storage.get('records',secret.id);
  assert(recovered?.body===secret.body&&recovered?.createdAt===secret.createdAt,'Korumalı belge geri gelmedi');
  assert((await storage.all('records')).length>=backup.records.length,'Diğer kayıtlar kayboldu');
  await route('#/');
});
 await check('Local AI handles insufficient balance and produces sourced news',async()=>{
  const storage=await import('../src/store.js'),project=(await storage.all('records')).find(r=>r.type==='project'&&r.title==='Yeni araştırma projem');
  await route('#/settings');await click('[data-action="disconnect"]');fill('aiProvider','api');doc().querySelector('[name="aiProvider"]').dispatchEvent(new frame.contentWindow.Event('change',{bubbles:true}));
  const original=frame.contentWindow.fetch;let sessions=0,requests=0;
  frame.contentWindow.fetch=async(url,options)=>{
   if(String(url).startsWith('/api/local-ai/session')){sessions++;return Response.json({provider:'api',configured:true,token:(sessions===1?'a':'b').repeat(64)});}
   if(String(url)==='/api/local-ai/responses'){
    requests++;assert(!options.headers.Authorization,'Gizli anahtar tarayıcıya verildi');const body=JSON.parse(options.body);assert(body.web===true,'Kaynak araması istenmedi');assert(body.model==='gpt-6-luna','Model değişti');
    if(requests===1)return Response.json({error:{message:'OpenAI API bakiyesi yetersiz.',code:'insufficient_quota'}},{status:402});
    if(requests===2)return Response.json({error:{message:'Oturum yenilenmeli.',code:'session_expired'}},{status:403});
    assert(options.headers['X-Lokal-AI-Token']==='b'.repeat(64),'Yeni yerel oturum kullanılmadı');
    return Response.json({status:'completed',output:[{content:[{type:'output_text',text:'Deneme haber raporu: yeni bulgu ve uygulanabilecek fikir.',annotations:[{type:'url_citation',url:'https://example.org/research',title:'Deneme kaynağı'}]}]}]});
   }
   if(String(url).startsWith('https://api.openai.com/'))throw Error('Bilgisayar anahtarıyla doğrudan tarayıcı isteği yapıldı');
   return original.call(frame.contentWindow,url,options);
  };
  try{
   await click('[data-action="refresh-ai"]');assert(doc().querySelector('#connection-status').textContent.includes('configured on this PC'),'Yerel bağlantı gösterilmiyor');assert(requests===0,'Bağlantıyı açmak analiz başlattı');
   const before=(await storage.all('records')).filter(r=>r.type==='news-report').length;
   await route('#/record/'+project.id+'?tab=research');await click('[data-action="project-research"]');fill('focus','Deneme teknolojisinde yeni gelişmeler');doc().querySelector('#simple-form').requestSubmit();await waitFor(()=>doc().querySelector('#toasts').textContent.includes('API bakiyesi yetersiz'),'Bakiye hatası gösterilmedi');assert((await storage.all('records')).filter(r=>r.type==='news-report').length===before,'Başarısız istek rapor olarak kaydedildi');
   await click('[data-action="project-research"]');fill('focus','Deneme teknolojisinde yeni gelişmeler');doc().querySelector('#simple-form').requestSubmit();
   await waitFor(()=>doc().body.textContent.includes('Deneme haber raporu'),'Araştırma raporu görünmedi');const report=(await storage.all('records')).find(r=>r.type==='news-report'&&r.parentId===project.id);assert(report.fields.sources[0].url==='https://example.org/research','Kaynak saklanmadı');assert(sessions>=2&&requests===3,'Oturum/istek sayısı: '+sessions+'/'+requests);assert(!JSON.stringify(await storage.exportBackup()).includes('b'.repeat(64)),'Yerel oturum yedeğe girdi');
  }finally{frame.contentWindow.fetch=original;await route('#/settings');await click('[data-action="disconnect"]');}
 });
 await check('Subscription research stops at usage limits without API fallback',async()=>{
  const storage=await import('../src/store.js'),project=(await storage.all('records')).find(r=>r.type==='project'&&r.title==='Yeni araştırma projem');let calls=0;const original=frame.contentWindow.fetch;
  frame.contentWindow.fetch=async(url,options)=>{
   if(String(url).startsWith('/api/local-ai/session')){assert(String(url).includes('provider=subscription'),'Abonelik seçilmedi');return Response.json({provider:'subscription',configured:true,token:'c'.repeat(64)});}
   if(String(url)==='/api/local-ai/responses'){calls++;assert(JSON.parse(options.body).provider==='subscription','API’ye geçildi');assert(!options.headers.Authorization,'Tarayıcıda gizli anahtar var');if(calls===1)return Response.json({error:{message:'ChatGPT/Codex kullanım sınırına ulaşıldı. API’ye geçilmedi.',code:'subscription_limit'}},{status:429});return Response.json({status:'completed',output:[{content:[{type:'output_text',text:'Abonelikten kaynaklı araştırma raporu.',annotations:[{type:'url_citation',url:'https://example.org/subscription-source',title:'Abonelik araştırma kaynağı'}]}]}]});}
   if(String(url).startsWith('https://api.openai.com/'))throw Error('Abonelik yerine ücretli API çağrıldı');return original.call(frame.contentWindow,url,options);
  };
  try{
   await route('#/settings');fill('aiProvider','subscription');doc().querySelector('[name="aiProvider"]').dispatchEvent(new frame.contentWindow.Event('change',{bubbles:true}));assert(doc().querySelector('[name="apiKey"]').disabled,'Abonelikte API anahtarı açık');doc().querySelector('#connection-form').requestSubmit();await waitFor(()=>doc().querySelector('#connection-status').textContent.includes('ChatGPT subscription connected'),'Abonelik bağlanmadı');assert(calls===0,'Bağlanırken analiz yapıldı');
   const before=(await storage.all('records')).filter(r=>r.type==='news-report').length;await route('#/record/'+project.id+'?tab=research');await click('[data-action="project-research"]');assert(doc().querySelector('#editor').textContent.includes('subscription limits'),'İşlemde abonelik bilgisi yok');doc().querySelector('#simple-form').requestSubmit();await waitFor(()=>doc().querySelector('#toasts').textContent.includes('kullanım sınırına ulaşıldı'),'Limit açıklanmadı');assert((await storage.all('records')).filter(r=>r.type==='news-report').length===before,'Limitte sahte rapor oluştu');assert(calls===1,'Limitte tekrar çağrı yapıldı');
   await click('[data-action="project-research"]');doc().querySelector('#simple-form').requestSubmit();await waitFor(()=>doc().body.textContent.includes('Abonelikten kaynaklı araştırma raporu'),'Abonelik raporu gösterilmedi');const report=(await storage.all('records')).find(r=>r.body==='Abonelikten kaynaklı araştırma raporu.');assert(report.fields.provider==='subscription','Rapor yöntemi yanlış');assert(report.fields.model==='Default Codex model','API modeli yazıldı');assert(report.fields.sources.length===1,'Kaynak eksik');assert(calls===2,'Beklenmeyen çağrı');
  }finally{frame.contentWindow.fetch=original;await route('#/settings');await click('[data-action="disconnect"]');}
 });
 if(!cleanInstall)await check('Imported projects show code, open work and source files',async()=>{
  const storage=await import('../src/store.js'),records=await storage.all('records');
  const project=records.find(r=>r.type==='project'&&r.fields?.sourceMinihub);
  assert(project.fields.minihubContextVersion,'Source update missing');
  const linked=records.filter(r=>r.parentId===project.id&&r.fields?.contextKey);
  assert(linked.some(r=>r.type==='milestone'),'No imported milestones');
  await route('#/record/'+project.id);
  assert(doc().body.textContent.includes('Project status'),'Source status missing');
  await route('#/record/'+project.id+'?tab=code');
  assert(doc().querySelectorAll('.tech-module-table tbody tr').length===project.fields.minihubContext.modules.length,'Module list incomplete');
 });
 if(!cleanInstall)await check('Project refresh preserves notes and avoids duplicates',async()=>{
  const storage=await import('../src/store.js'),records=await storage.all('records');
  const project=records.find(r=>r.type==='project'&&r.fields?.sourceMinihub);
  const entry=records.find(r=>r.parentId===project.id&&r.fields?.contextKey&&r.type==='milestone');
  await storage.saveRecord({...entry,body:'My progress note',status:'open',date:'2026-10-20'});
  await storage.saveRecord({...project,body:'Personal project note',nextStep:'Review my next task'});
  await route('#/record/'+project.id);
  await click('[data-action="refresh-minihub"]');
  await waitFor(()=>doc().querySelector('#toasts').textContent.includes('Project sources checked'),'Refresh incomplete');
  const kept=await storage.get('records',entry.id),root=await storage.get('records',project.id);
  assert(kept.body==='My progress note'&&kept.status==='open'&&kept.date==='2026-10-20','Entry edits lost');
  assert(root.body==='Personal project note'&&root.nextStep==='Review my next task','Project edits lost');
  assert((await storage.all('records')).length===records.length,'Duplicate source entries');
  const previous=doc();frame.contentWindow.location.reload();
  await waitFor(()=>doc()!==previous&&doc()?.querySelector('.technical-space'),'Could not reopen project');
  assert((await storage.get('records',entry.id)).body==='My progress note','Edits lost on reload');
  assert(doc().body.textContent.includes('Review my next task'),'Next step lost');
 });
 await check('Excel opens the same file and includes it in a full backup',async()=>{
  const module=await import('../src/finance-workbooks.js');await module.initializeFinanceWorkbooks();const fake=new File(['PK\x03\x04synthetic-browser-workbook'],'Test finans tablosu.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),first=await module.importFinanceWorkbook(fake),second=await module.importFinanceWorkbook(fake);assert(first.id===second.id&&second.reused,'Aynı dosya çoğaltıldı');const copies=await module.exportFinanceWorkbooks();assert(copies.length===1&&copies[0].name===fake.name,'Excel tam yedeğe eklenmedi');assert(atob(copies[0].data)==='PK\x03\x04synthetic-browser-workbook','Excel yedek içeriği değişti');await module.restoreFinanceWorkbooks(copies);assert(module.financeWorkbookStatus().books.length===1,'Yedek geri gelince dosya çoğaltıldı');
  await route('#/area/work?tab=finance&month=2026-11');await click('[data-action="finance-workbooks-refresh"]');await waitFor(()=>doc().querySelector('.finance-workbooks').textContent.includes(fake.name),'Excel dosyası listede yok');const original=frame.contentWindow.fetch,paths=[];frame.contentWindow.fetch=async(url,options)=>{if(String(url).endsWith('/'+first.id+'/open')){paths.push(String(url));return Response.json({opened:true,id:first.id});}return original.call(frame.contentWindow,url,options);};
  try{await click('[data-action="finance-workbook-open"]');await click('[data-action="finance-workbook-open"]');assert(paths.length===2&&paths[0]===paths[1],'Her açılışta başka dosya seçildi');}finally{frame.contentWindow.fetch=original;}
  const previous=doc();frame.contentWindow.location.reload();await waitFor(()=>doc()!==previous&&doc()?.querySelector('.finance-workbooks')?.textContent.includes(fake.name),'Yeniden açınca Excel listesi kayboldu');frame.style.width='390px';await sleep(100);assert(doc().documentElement.scrollWidth<=frame.contentWindow.innerWidth+2,'Excel listesi telefonda taşıyor');frame.style.width='1200px';
 });

 await check('Board to reviewed project preserves the original and links it in both directions',async()=>{
  const before=JSON.stringify((await (await import('../src/store.js')).get('records',canvasId)).fields.canvas);
  await route('#/canvas/'+canvasId);
  await click('[data-action="build-project"]');
  await waitFor(()=>doc().querySelector('#simple-form'),'No project preview');
  if(doc().querySelector('#simple-form [name="ai"]')){doc().querySelector('#simple-form').requestSubmit();await sleep(100);}
  assert(doc().querySelector('[name="context"]').value.includes('Bu yüzden'),'Edge label missing');
  fill('title','Sensor prototype');fill('milestones','Design\nVerify');fill('tasks','Check power');fill('materials','Cable');fill('questions','Which standard?');await submit();
  await waitFor(()=>doc().querySelector('.tech-brand-name')?.textContent==='Sensor prototype','Project not created');
  const storage=await import('../src/store.js'),records=await storage.all('records'),project=records.find(r=>r.title==='Sensor prototype');
  assert(project.fields.sourceCanvasId===canvasId&&records.filter(x=>x.parentId===project.id).length===5,'Missing project links');
  assert(JSON.stringify((await storage.get('records',canvasId)).fields.canvas)===before,'Lost original board');
  await route('#/record/'+project.id+'?tab=research');assert(doc().body.textContent.includes('Which standard?'),'No research question');
  await route('#/record/'+project.id+'?tab=journal');
 });
 await check('Diary entries persist, resuming a project uses the latest next step',async()=>{
  await click('[data-type="journal"]');fill('title','Prototype notes');fill('fields.minutes','37');fill('body','Tested three connections');fill('fields.blockers','Adapter missing');fill('nextStep','Try cable B');await submit();
  assert(doc().querySelector('.diary-entry')?.textContent.includes('Adapter missing'),'Blocker unavailable');
  const old=doc();frame.contentWindow.location.reload();await waitFor(()=>doc()!==old&&doc().querySelector('.diary-entry'),'Diary did not reopen');
  assert(doc().querySelector('.diary-entry').textContent.includes('37 min'),'Minutes missing');
  await click('.tech-tabs a');assert(doc().querySelector('.focus-strip').textContent.includes('Try cable B'),'Next step lost');
  await route('#/memory');fill('question','Sensor prototype nerede kalmıştım?');doc().querySelector('#memory-form').requestSubmit();
  await waitFor(()=>doc().querySelector('.answer')?.textContent.includes('Try cable B'),'Missing memory answer');
  assert(doc().querySelectorAll('.memory .resume-card').length>=2,'No evidence links');
 });
 await check('Encrypted transfer imports only chosen attachments and repeated import is idempotent',async()=>{
  const storage=await import('../src/store.js'),{seal,unseal,selectiveTransfer}=await import('../src/transfer.js');
  const r=await storage.saveRecord({title:'Phone import',area:'archive',type:'file',fields:{}});
  const sample=new File(['a phone attachment'],'data.txt',{type:'text/plain'});
  const data={id:'transfer-1',recordId:r.id,name:sample.name,size:sample.size,mime:sample.type,pinnedForPhone:true,data:btoa(await sample.text())};
  const pack=selectiveTransfer({format:'lokal-backup',schema:1,records:[r],files:[data,{...data,id:'transfer-2',pinnedForPhone:false}]});
  const encrypted=await seal(pack,'test-only-passphrase');
  for(let i=0;i<2;i++)await storage.importBackup(await unseal(encrypted,'test-only-passphrase'));
  assert((await storage.get('files',data.id)).blob.size===sample.size&&!await storage.get('files','transfer-2'),'File selection lost');
  const conflicts=await storage.all('conflicts');for(const c of conflicts){assert(c.remote.revision==='remote-version','Unexpected conflict');await storage.resolveConflict(c.id,'local');}await sleep(200);
  await route('#/devices');frame.style.width='390px';await sleep(150);
  assert(doc().documentElement.scrollWidth<=frame.contentWindow.innerWidth+2,'Device panel overflows');
  await click('[data-action="device-export"]');fill('pass','temporary test passphrase');fill('again','temporary test passphrase');doc().querySelector('#simple-form').requestSubmit();
  await waitFor(()=>doc().querySelector('#download-transfer'),'Encrypted file not ready');
  await click('[data-action="close-dialog"]');frame.style.width='1200px';
 });

 await check('Folder colours, internal filename search, favouriting, and phone layout',async()=>{
  await route('#/area/archive');await click('.library [data-type="folder"]');fill('title','Contracts');fill('fields.colour','Lilac');await submit();
  const storage=await import('../src/store.js'),r=(await storage.all('records')).find(x=>x.title==='Contracts');
  const file=await storage.saveRecord({title:'lease.pdf',area:'archive',type:'file',parentId:r.id,fields:{}});
  await storage.saveFile({id:'contract-sample',recordId:file.id,name:'lease.pdf',mime:'application/pdf',size:0,blob:new Blob([]),text:'Budget item'});
  await route('#/area/archive');await waitFor(()=>doc().querySelector('.folder-shape.c3'),'Folder colour missing');
  const search=doc().querySelector('#library-search');search.value='lease.pdf';search.dispatchEvent(new frame.contentWindow.Event('input',{bubbles:true}));
  assert(doc().querySelector('.doc-file')?.textContent.includes('Contracts'),'Path missing');await click('[data-id="contract-sample"][data-action="lib-star"]');
  await route('#/area/archive?tab=stars');assert(doc().querySelector('.doc-file')?.textContent.includes('lease.pdf'),'Favourite missing');
  frame.style.width='390px';await route('#/area/archive');assert(doc().documentElement.scrollWidth<=frame.contentWindow.innerWidth+2,'Documents overflow');
  frame.style.width='1200px';
 });
 await check('Board arrangement can be undone and the selected node accepts a new branch',async()=>{
  await route('#/canvas/'+canvasId);
  const old=doc().querySelector('.idea-node').style.left;await click('[data-canvas="arrange"]');await click('[data-canvas="undo"]');
  assert(doc().querySelector('.idea-node').style.left===old,'Original layout lost');await click('.node-add');fill('text','Branch 2');await submit();
  assert(doc().querySelector('.nodes').textContent.includes('Branch 2'),'New branch missing');
 });
 await check('Profile editor reviews spelling, imports CV locally and preserves edited tags',async()=>{
  const q=sel=>doc().querySelector(sel);
  await route('#/area/work?tab=radar');await click('[data-action="radar-new"]');
  fill('name','Aachen search');
  await click('[data-value="Werkstudent"]');await click('[data-value="HiWi"]');
  fill('location','Aachen');await click('[data-key=location][data-rp=add]');
  await click('[data-rp=radius][data-value="50"]');await click('[data-value="Hybrid"]');
  await click('.rp-next');
  fill('skills','piton');assert(q('.rp-suggest [data-value=Python]'),'Live spelling missing');
  q('[name=skills]').dispatchEvent(new frame.contentWindow.KeyboardEvent('keydown',{bubbles:true,key:'Enter'}));
  await click('[data-rp=fix]');
  assert(q('.rp-tag strong').textContent==='Python','Spelling choice lost');
  q('[data-level]').value='required';q('[data-level]').dispatchEvent(new frame.contentWindow.Event('change',{bubbles:true}));
  const dt=new DataTransfer();
  dt.items.add(new File(['PRIVATE_CV_33 \nPython, MATLAB, C++, Microsoft Excel, Excel, Arduino'],'skills.txt',{type:'text/plain'}));
  q('#rp-cv').files=dt.files;q('#rp-cv').dispatchEvent(new frame.contentWindow.Event('change',{bubbles:true}));
  await waitFor(()=>q('.rp-cv-status')?.textContent.includes('Added 4'),'CV skills were not deduplicated');
  assert(q('[data-level]').value==='required','CV overwrote a user priority');
  async function importSample(file,skill){
   const data=new DataTransfer();data.items.add(file);
   q('#rp-cv').files=data.files;q('#rp-cv').dispatchEvent(new frame.contentWindow.Event('change',{bubbles:true}));
   await waitFor(()=>[...doc().querySelectorAll('[data-items=skills] strong')].some(s=>s.textContent===skill),'Import missing '+skill);
  }
  await importSample(pdf('PRIVATE_CV_33 ESP32, PCB'),'ESP32');
  // A tiny compressed word/document.xml containing only a test marker and three skills.
  const xmlZip=Uint8Array.from(atob('UEsDBBQAAAAIAGEYkV3kV14SlgAAAK8AAAARAAAAd29yZC9kb2N1bWVudC54bWxEzs0KwjAQBOBXCT2XbrHgIdSCFBHRg394LbGJbaCbDUkk9e0l9eDlm8swTB25pP6NygQ242Q8j5tsDMFyAN+PCoUvyCoz4/QihyL4gtwAkZy0jnrlvTYDTrAqyzWg0CZr6sifJD8pbcIlQnO+Hh7b+65rH11VsdvllLOjboXM2V6HGlIl6Rbt4m8G/hebLwAAAP//AwBQSwECFAAUAAAACABhGJFd5FdeEpYAAACvAAAAEQAAAAAAAAAAAAAAAAAAAAAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAEAAQA/AAAAxQAAAAAA'),b=>b.charCodeAt(0));
  await importSample(new File([xmlZip],'test.docx'),'KiCad');
  await click('[aria-label="Remove Arduino"]');
  fill('skills','Piton');await click('[data-key=skills][data-rp=add]');await click('[data-rp=keep]');
  await click('[data-rp=back]');assert(q('[data-value="50"]').getAttribute('aria-pressed')==='true','Radius lost');
  await click('.rp-next');await click('[data-rp=close]');
  assert(!JSON.stringify(localStorage).includes('PRIVATE_CV_33'),'Stored the original CV');
  await click('[data-action="radar-new"]');
  assert(q('.rp-resume')&&q('.rp-tag strong').textContent==='Python','Draft not restored');
  await click('.rp-next');
  assert(q('.rp-review').textContent.includes('50 km')&&q('.rp-review').textContent.includes('No preference'),'Missing review criteria');
  assert(!q('[name=daily]').checked,'New daily search was enabled by default');
  await submit();
  const storage=await import('../src/store.js'),item=(await storage.all('records')).find(r=>r.title==='Aachen search');
  assert(item.fields.required==='Python'&&item.fields.preferred.includes('C++')&&!item.fields.preferred.includes('Arduino')&&item.fields.modes==='Hybrid','Saved criteria altered');
  assert(!JSON.stringify(await storage.exportBackup()).includes('PRIVATE_CV_33'),'CV text leaked into records');
  await click('[data-action="radar-edit"]');assert(q('[data-value="HiWi"]').getAttribute('aria-pressed')==='true','Edit missing roles');
  await click('.rp-next');assert(!q('.rp-spelling')&&q('[aria-label="Remove Piton"]'),'Custom spelling lost');
  await click('[data-rp=close]');
 });
 await check('Disabling a profile from global Trash removes its scheduled search',async()=>{
  const original=frame.contentWindow.fetch,counts=[];
  try{
   frame.contentWindow.fetch=async(url,opt)=>{
    if(String(url).startsWith('/api/fire/radar/')&&opt?.method==='PUT')counts.push(JSON.parse(opt.body).profiles.length);
    return original.call(frame.contentWindow,url,opt);
   };
   await route('#/area/work?tab=radar');await click('[data-action="radar-new"]');
   fill('name','Scheduled test');fill('roles','physics');await click('[data-rp=step][data-i="2"]');fill('urls','https://example.org/jobs');fill('daily',true);await submit();
   await waitFor(()=>counts.at(-1)===1,'Daily settings missing');
   const storage=await import('../src/store.js'),test=(await storage.all('records')).find(r=>r.title==='Scheduled test');
   await storage.trashRecords([test.id]);
   frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('lokal:change'));
   await waitFor(()=>counts.at(-1)===0,'Profile still scheduled after removal');
  }finally{frame.contentWindow.fetch=original;}
 });
 await check('Private job profile, blank start, source URL editing, live results and saved application',async()=>{
  await route('#/area/work?tab=radar');await click('[data-action="radar-new"]');
  assert(doc().querySelector('[name="roles"]').value==='','Unexpected invented role');
  fill('name','Test radar');fill('roles','robotics');await click('[data-rp=step][data-i="2"]');fill('urls','https://example.org/jobs');await submit();
  assert(doc().querySelector('.radar')?.textContent.includes('Test radar'),'Search profile missing');
  const original=frame.contentWindow.fetch;
  try{
   frame.contentWindow.fetch=async(url,opt)=>{
    if(String(url).startsWith('/api/local-ai/session'))return Response.json({configured:true,provider:'subscription',token:'a'.repeat(64)});
    if(String(url)==='/api/local-ai/responses'){
     const req=JSON.parse(opt.body);assert(req.web&&req.provider==='subscription','Wrong provider');
     return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({jobs:[{title:'Automatisierung',company:'Synthetic role',url:'https://example.org/ad'}],coverage:[{url:'https://example.org/jobs',status:'checked'}]}),annotations:[{type:'url_citation',url:'https://example.org/ad'}]}]}]});
    }
    return original.call(frame.contentWindow,url,opt);
   };
   await route('#/settings');fill('aiProvider','subscription');await click('[data-action="refresh-ai"]');await route('#/area/work?tab=radar');await click('[data-action="radar-run"]');await submit();
   await waitFor(()=>doc().querySelector('.job'),'No job returned');await click('[data-action="radar-save"]');
   await waitFor(()=>doc().body.textContent.includes('Automatisierung')&&frame.contentWindow.location.hash.startsWith('#/record/'),'Did not save application');
  }finally{frame.contentWindow.fetch=original;await route('#/settings');await click('[data-action="disconnect"]');}
 });
 await (await import('./fire-browser.js')).checkFire({check,assert,route,click,fill,submit,waitFor,doc,frame,sleep});
 await check('Calendar fits a phone screen',async()=>{frame.style.width='390px';await route('#/area/calendar');await sleep(200);assert(doc().documentElement.scrollWidth<=frame.contentWindow.innerWidth+2,'Takvim yatay taşıyor');});
 await check('Phone layout avoids horizontal scrolling',async()=>{frame.style.width='390px';await route('#/');await sleep(200);assert(doc().documentElement.scrollWidth<=frame.contentWindow.innerWidth+2,'Yatay taşma var: '+doc().documentElement.scrollWidth);assert(frame.contentWindow.getComputedStyle(doc().querySelector('.mobile-add')).display!=='none','Telefon ekle düğmesi yok');});
 await check('Offline application files are cached',async()=>{await frame.contentWindow.navigator.serviceWorker.ready;const names=await caches.keys();const cache=await caches.open(names.find(n=>n.startsWith('lokal-app-')));assert(await cache.match(new URL('/src/app.js',location.origin)),'Ana uygulama çevrimdışı saklanmadı');assert(await cache.match(new URL('/vendor/pdf.worker.mjs',location.origin)),'PDF işçisi çevrimdışı saklanmadı');});
 assert(errors.length===0,'Tarayıcı hataları: '+errors.join('; '));output.textContent='SUCCESS\n'+results.join('\n');document.title='SUCCESS '+results.length;
}catch(error){output.textContent='FAILED\n'+results.join('\n')+'\n'+error.stack+'\nFRAME: '+(doc()?.body?.innerText||doc()?.documentElement?.outerHTML||'erişilemiyor').slice(0,4000);document.title='FAILED';}
