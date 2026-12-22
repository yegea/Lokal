const CACHE='lokal-app-f957bae911e3b4b8';
const SHELL=['./','./index.html','./app.css','./src/features.css','./manifest.webmanifest','./assets/icon.svg','./assets/icon-192.png','./assets/icon-512.png','./src/boot.js','./src/app.js','./src/account.js','./src/access.js','./src/section-access.js','./src/access.css','./src/share-data.js','./src/shared.js','./src/radar-core.js','./src/radar-editor.js','./src/radar-skills.js','./src/radar.css','./src/navigation.js','./src/radar.js','./src/workspace.js','./src/library.js','./src/tree-layout.js','./src/family.css','./src/insights.js','./src/devices.js','./src/transfer.js','./src/followup.js','./src/workspace.css','./src/fire-protocol.js','./src/fire-bridge.js','./src/local-backup.js','./src/save-controls.js','./src/analytics.js','./src/feature-views.js','./src/features.js','./src/finance-workbooks.js','./src/project-space.js','./src/project-space.css','./src/core.js','./src/store.js','./src/icons.js','./src/forms.js','./src/views.js','./src/canvas.js','./src/calendar.js','./src/extract.js','./src/topics.js','./src/dialog.js','./src/minihub.js','./src/minihub-update.js','./src/project-context.js','./src/mail.js','./src/integrations.js','./vendor/pdf.mjs','./vendor/pdf.worker.mjs'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('lokal-app-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin)return;
 if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.match(new URL('./index.html',self.registration.scope))));return;}
 if(url.pathname.endsWith('/src/boot.js') && url.search==='?locks=2'){
   event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(new URL('./src/boot.js',self.registration.scope)))||fetch(event.request)));
   return;
 }
 const allowed=SHELL.map(path=>new URL(path,self.registration.scope).href);
 if(allowed.includes(url.href))event.respondWith(caches.open(CACHE).then(async cache=>{const old=await cache.match(event.request);if(old)return old;const response=await fetch(event.request);if(response.ok)await cache.put(event.request,response.clone());return response;}));
});
