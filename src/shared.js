import {replacePage} from './navigation.js';
import {localFetch,enterSection,currentSection,leaveSection,screenLocked,viewGuard} from './access.js';
import {folderShape,colours} from './library.js';
import {account,isHosted,siteOrigin} from './account.js';
import {parseGrants,spaceNames,selectProject} from './share-data.js';
import {ask,openDialog,closeDialog} from './dialog.js';
import {esc as e,bytes,today,dateLabel,uid} from './core.js';
import {icon} from './icons.js';
import {saveRecord} from './store.js';

let current=null,reading=0,staged=null,context;
const labels={owner:'Owner',viewer:'Viewer',contributor:'Contributor',editor:'Editor'};
const button=(act,label,id='',cls='')=>`<button class="btn ${cls}" data-action="room-${act}" data-id="${e(id)}">${label}</button>`;
const kindChoices=Object.entries(spaceNames);
const lockable=kind=>kind==='project'||kind==='documents';
const lockIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v4"/></svg>';
const lockField=room=>({name:'locked',type:'checkbox',label:'Require a personal Lokal password',value:!!room?.locked,
  hidden:!!room&&!lockable(room.kind),help:'Every member, including you, unlocks this space with their own online Lokal password. Access stays limited to invited members.'});
function showLockOption(){
 const form=document.querySelector('#simple-form'),control=form?.elements.locked;
 if(!control)return;
 const field=control.closest('.field'),type=form.elements.kind;
 field.classList.add('share-lock-option');
 const update=()=>{field.hidden=control.disabled=!!type&&!lockable(type.value);};
 type?.addEventListener('change',update);
 update();
}
const header=title=>`<header class="page-head"><div><div class="eyebrow">Shared with people in Lokal</div><h1>${e(title)}</h1></div></header>`;
const accessFields=room=>[
 lockField(room),
 {name:'audience',type:'select',label:'Who can open this space?',value:room?.audience||'selected',options:[['selected','Only me and the people listed below'],['viewer','All invited Lokal members · view'],['contributor','All invited Lokal members · add'],['editor','All invited Lokal members · edit together']]},
 {name:'grants',type:'textarea',label:'Individual access (optional)',value:(room?.grants||[]).map(g=>g.email+' '+g.role).join('\n'),help:'One email and role per line, e.g. person@example.org editor. Viewer can read and download. Contributor can add. Editor can also edit. Only the owner can remove entries or change access.'}
];
const intro='People need access to this private Site first. Adding an address here does not invite them to the Site or send email. Only this shared space is visible. Personal records remain local.';
async function request(path='',body=null,file=false){
 const options={cache:'no-store',headers:{'X-Lokal-Actor':account.id}};
 if(body){
  options.method='POST';
  if(file){
   if(body.file.size>24*1024*1024)throw Error('Choose a file up to 24 MB.');
   Object.assign(options.headers,{'Content-Type':'application/octet-stream','X-Lokal-Name':encodeURIComponent(body.file.name),'X-Lokal-Version':String(body.version),'X-Lokal-Folder':body.folder});
   options.body=body.file;
  }else{options.headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
 }
 const stillOpen=viewGuard();
 const res=await localFetch('/community'+path,options);
 if(!res.ok){const data=await res.json().catch(()=>({}));throw Object.assign(Error(data.error||'Open Lokal online and sign in.'),{lockedArea:res.status===423?data.area:null});}
 const data=await (file&&!body?res.blob():res.json());
 if(path&&(!stillOpen()||location.hash.split('?')[0]!=='#/shared/'+path.split('/')[1]))throw Error('Reopen the shared space to continue.');
 return data;
}
function showRoot(spaces){
 return `${header('Shared spaces')}
 <div class="share-info"><p>Share individual projects, calendars, lists and documents. Your other spaces stay private.</p><div class="actions">${button('create',icon('plus')+'New space','','primary')}${button('read','Refresh')}${button('import','Open project draft')}</div></div>
 ${staged?`<section class="panel"><h2>${e(staged.title)}</h2><p>${staged.items.length} selected entries. Review access before saving a shared copy.</p>${button('publish','Review sharing','','primary')} ${button('discard','Discard draft')}</section>`:''}
 <div class="spaces-grid">${spaces.map(s=>`<a class="panel space-tile" href="#/shared/${e(s.id)}"><span class="badge">${e(spaceNames[s.kind])}</span>
 <h2>${s.locked?'Private space · '+e(s.id.slice(-4).toUpperCase()):e(s.title)}</h2>
 <p>${labels[s.role]} · ${dateLabel(s.updated.slice(0,10),{year:'numeric'})}</p>
 ${s.locked?`<span class="space-lock-label">${lockIcon} Unlock with your password</span>`:''}</a>`).join('')||'<section class="panel"><h2>Start sharing</h2><p>Create a document folder, shopping list or calendar. Use Share inside a project to choose steps to include.</p></section>'}</div>`;
}
const typeChoices={project:[['journal','Log progress'],['milestone','New milestone'],['task','New task']],tasks:[['task','New task']],shopping:[['shopping','New item']],calendar:[['event','New event']],documents:[['folder','New folder']]};
function detail(room){
 const owner=room.role==='owner',edit=owner||room.role==='editor',add=room.role!=='viewer',upload=add&&['documents','project'].includes(room.kind);
 const items=[...room.items].reverse(),steps=items.filter(x=>['task','milestone','shopping'].includes(x.type));
 if(room.kind==='calendar')items.sort((a,b)=>a.date.localeCompare(b.date));
 const folders=new Map(items.filter(i=>i.type==='folder').map(i=>[i.id,i.title]));
 return `<a class="muted-link" href="#/shared">All shared spaces</a>${header(room.title)}
 <div class="share-info"><div><span class="badge">${e(spaceNames[room.kind])} · ${labels[room.role]}</span> ${steps.length?`<span>${steps.filter(x=>x.done).length} / ${steps.length} completed</span>`:''}</div>
 <div class="actions">${room.locked?`<span class="space-lock-label">${lockIcon} Protected · ${e(room.id.slice(-4).toUpperCase())}</span>`:''}${owner?button('access','Manage access'):''}${button('read','Refresh')}</div></div>
 <div class="actions share-add">${add?typeChoices[room.kind].map(([key,title])=>button('add',icon('plus')+title,key,'primary')).join(''):''}${upload?button('upload',icon('upload')+'Upload files'):''}</div>
 <div class="doc-search">${icon('search')}<input type="search" id="room-filter" placeholder="Find an entry or file" aria-label="Find a shared item">
 ${folders.size?`<select id="shared-folder" aria-label="Folder"><option value="">All folders</option>${[...folders].map(([id,name])=>`<option value="${id}">${e(name)}</option>`).join('')}</select>`:''}</div>
 <div class="panel space-list">${items.map(i=>`<article data-shared-folder="${e(i.folder||i.id)}">
 <div>${steps.includes(i)?`<input type="checkbox" aria-label="Complete ${e(i.title)}" data-action="room-toggle" data-id="${i.id}" ${edit?'':'disabled'} ${i.done?'checked':''}>`:i.type==='folder'?folderShape(i.colour):icon(i.type==='file'?'file':'note')}</div>
 <div><small>${e(folders.get(i.folder)||i.type)} · ${e(i.author)} ${i.date?' · '+dateLabel(i.date,{year:'numeric'}):''}</small>
 <h3 class="${i.done?'done-title':''}">${i.type==='folder'?button('folder',e(i.title),i.id,'folder-jump'):e(i.title)}</h3>
 ${i.note?`<p class="body-text">${e(i.note)}</p>`:''}${i.next?`<p>Next · ${e(i.next)}</p>`:''}</div>
 <div class="actions">${i.type==='file'?button('download','Download · '+bytes(i.size),i.id):edit?button('edit','Edit',i.id):''}
 ${i.type==='event'?button('calendar','Save to my calendar',i.id):''}
 ${owner?button('remove',icon('trash')+' Remove',i.id):''}</div></article>`).join('')||'<p class="quiet-line">No entries yet.</p>'}</div>
 <details class="panel"><summary>Activity</summary>${room.activity.map(a=>`<p>${e(a.author)} · ${e(a.action)} · ${e(new Date(a.date).toLocaleString('en-GB'))}</p>`).join('')}</details>`;
}
export async function renderShared(root,route){
 const priorFolder=current&&current.id===route.id?root.querySelector('#shared-folder')?.value:'';
 current=null;const generation=++reading;
 root.classList.add('shared-page');
 if(!isHosted){
  if(!siteOrigin){
   root.innerHTML=header('Shared spaces')+'<section class="panel device-setup"><h2>Connect a private workspace</h2><p>Shared spaces need a private web deployment. See docs/connections.md for setup. You can still save a local project draft from Projects.</p></section>';
   return;
  }
  root.innerHTML=header('Shared spaces')+`<section class="panel device-setup"><h2>Open your private online space</h2><p>Sign in with your invited account to open shared projects and documents, add files, update lists or log progress. Use Share inside a project to select the steps you want to send.</p><a class="btn primary" href="${e(siteOrigin)}/#/shared" target="_blank" rel="noopener">Open shared spaces</a></section>`;return;
 }
 root.innerHTML=header('Shared spaces')+'<p>Checking access…</p>';
 try{
  if(currentSection()!=='space:'+route.id)leaveSection();
  const path=route.id?'/'+encodeURIComponent(route.id):'';
  let result;
  try {
   result=await request(path);
  } catch(error) {
   if(!route.id||error.lockedArea!=='space:'+route.id)throw error;
   if(!root.isConnected||generation!==reading)return;
   if(!await enterSection(error.lockedArea)){if(root.isConnected&&generation===reading)replacePage('#/shared');return;}
   if(!root.isConnected||generation!==reading)return;
   result=await request(path);
  }
  if(!root.isConnected||generation!==reading)return;
  if(!result.locked)leaveSection();
  current=route.id?result:null;
  root.innerHTML=route.id?detail(result):showRoot(result.spaces);
  if(priorFolder&&current?.items.some(i=>i.id===priorFolder&&i.type==='folder')){
   const select=root.querySelector('#shared-folder');
   select.value=priorFolder;select.dispatchEvent(new Event('input',{bubbles:true}));
  }
 }catch(error){if(generation===reading)root.innerHTML=header('Shared spaces')+`<p class="notice">${e(error.message)} · Shared content requires an online connection.</p>${button('read','Retry')} <a class="btn" href="#/shared">All spaces</a>`;}
}
function fallback(payload){
 const data=JSON.stringify(payload,null,2);openDialog(`<div class="dialog-head"><h2 id="dialog-title">Move a project draft</h2><button class="btn" data-action="close-dialog">Close</button></div><div class="dialog-body"><p>Download the selected entries. Once you have a private deployment, choose Shared spaces → Open project draft there. Keep this unencrypted draft private.</p></div><div class="dialog-footer"><button id="get-draft" class="btn">Download draft</button>${siteOrigin ? `<a class="btn primary" target="_blank" rel="noopener" href="${e(siteOrigin)}/#/shared">Open shared spaces</a>` : ""}</div>`);
 document.querySelector('#get-draft').onclick=()=>context.download(new Blob([data],{type:'application/json'}),'Project-draft.json');
}
async function shareLocal(id){
 const state=context.getState(),project=state.records.find(r=>r.id===id);
 const options=state.records.filter(r=>!r.deletedAt&&r.area==='projects'&&r.parentId===id&&['task','milestone','journal'].includes(r.type)&&!r.fields?.minihubPreviousPlan);
 const chosen=await ask('Share a project copy',options.map((r,i)=>({name:'pick'+i,label:r.type+' · '+r.title,type:'checkbox',help:r.type==='journal'?'Includes progress notes and next step.':'Includes title, date and completion.'})),{submit:siteOrigin?'Review online':'Prepare draft',intro:'Start with the project name and only the entries you select. Files stay local. Future joint progress is kept in Shared spaces.'});
 if(!chosen)return;
 const payload=selectProject(project,state.records,new Set(options.filter((r,i)=>chosen['pick'+i]).map(r=>r.id)));
 if(isHosted){staged=payload;location.hash='#/shared';return;}
 if(!siteOrigin){fallback(payload);return;}
 const token=uid(),win=window.open(siteOrigin+'/#/shared?receive='+token,'_blank');
 if(!win){fallback(payload);return;}
 const listener=ev=>{
  if(ev.source!==win||ev.origin!==siteOrigin||ev.data?.request!==token)return;
  window.removeEventListener('message',listener);clearTimeout(timeout);win.postMessage({token,payload},siteOrigin);
 };
 window.addEventListener('message',listener);
 const timeout=setTimeout(()=>{window.removeEventListener('message',listener);if(!document.querySelector('#editor').open)fallback(payload);},35000);
}
async function create(draft){
 const form=ask(draft?'Review shared project':'New shared space',[{name:'title',label:'Name',value:draft?.title||'',required:true},{name:'kind',label:'Type',type:'select',options:kindChoices,hidden:!!draft},...accessFields()],{intro,submit:'Create space'});
 showLockOption();
 const result=await form;
 if(!result)return;
 const kind=draft?'project':result.kind;
 const created=await request('',{title:result.title,kind,locked:lockable(kind)&&result.locked,items:draft?.items||[],audience:result.audience,grants:parseGrants(result.grants)});
 staged=null;location.hash='#/shared/'+created.id;
}
async function act(action,id,target){
 if(action==='share')return shareLocal(id);
 if(!isHosted)return;
 const room=current,item=room?.items.find(i=>i.id===id);
 if(action==='folder'&&item?.type==='folder'){
  const select=document.querySelector('#shared-folder');
  document.querySelector('#room-filter').value='';
  select.value=select.value===id?'':id;
  select.dispatchEvent(new Event('input',{bubbles:true}));
  return;
 }
 if(action==='create')return create(null);
 if(action==='publish'&&staged)return create(staged);
 if(action==='discard')staged=null;
 if(action==='import'){
  const [file]=await context.chooseFile({multiple:false});if(!file)return;
  if(file.size>1200000)throw Error('Choose a smaller project draft.');
  const draft=JSON.parse(await file.text());
  if(draft.kind!=='project'||!Array.isArray(draft.items))throw Error('Choose a Lokal project draft.');
  staged={title:draft.title,items:draft.items};
 }
 if(room&&action!=='read'){
  const save=body=>request('/'+room.id,{...body,version:room.version});
  if(action==='access'){
   const form=ask('Manage access',accessFields(room),{intro,submit:'Update access'});
   showLockOption();
   const res=await form;if(!res)return;
   await save({action,locked:res.locked,audience:res.audience,grants:parseGrants(res.grants)});
  }else if(action==='toggle'){target.checked=item.done;await save({action,id});}
  else if(action==='remove'){
   if(!await ask('Remove shared entry?',[],{intro:'Permanently remove “'+item.title+'” for everyone in this space. Downloaded copies are unaffected.',submit:'Remove'}))return;
   await save({action,id});
  }else if(action==='add'||action==='edit'){
   const type=item?.type||id;
   const result=await ask(action==='add'?'New shared entry':'Edit shared entry',[{name:'title',label:'Title',required:true,value:item?.title},{name:'colour',label:'Folder colour',type:'select',options:colours,value:item?.colour,hidden:type!=='folder'},{name:'date',label:'Date',type:'date',value:item?.date||(type==='journal'?today():''),required:type==='event',hidden:type==='folder'},{name:'note',label:type==='journal'?'Progress':'Notes',type:'textarea',value:item?.note,hidden:type==='folder'},{name:'next',label:'Next step',hidden:type!=='journal',value:item?.next}],{intro:'Visible to members of this space.',submit:'Save'});
   if(!result)return;
   try{await save({action,id,item:{...result,type}});}catch(error){
    openDialog(`<div class="dialog-head"><h2 id="dialog-title">Unsaved entry</h2></div><div class="dialog-body"><p>${e(error.message)} Copy your entry and check the latest version.</p><textarea rows="7" readonly>${e(Object.values(result).filter(Boolean).join('\n'))}</textarea></div><div class="dialog-footer"><button class="btn" data-action="close-dialog">Close</button></div>`);return;
   }
  }else if(action==='calendar'){
   const prior=context.getState().records.find(r=>!r.deletedAt&&r.fields?.spaceEvent===item.id);
   if(prior){location.hash='#/record/'+prior.id;return;}
   await saveRecord({title:item.title,date:item.date,due:item.date,type:'event',area:'calendar',body:item.note,fields:{spaceEvent:item.id}});
   context.toast('Saved a personal copy. Changes remain separate.');return;
  }else if(action==='upload'){
   const folder=document.querySelector('#shared-folder')?.value||'';
   const files=await context.chooseFile();if(!files.length)return;
   if(!await ask('Share files?',[],{intro:files.map(x=>x.name).join(', ')+' · Everyone with access to '+room.title+' can download these files.',submit:'Upload'}))return;
   let version=room.version;
   for(const file of files)version=(await request('/'+room.id+'/files',{file,version,folder},true)).version;
  }else if(action==='download'){
   const blob=await request('/'+room.id+'/files/'+item.id,null,true);context.download(blob,item.title);return;
  }
 }
 if(context.getState().route.name==='shared')await renderShared(document.querySelector('main'),context.getState().route);
}
export function installSharing(ctx){
 context=ctx;
 if(isHosted&&window.opener&&location.hash.startsWith('#/shared?receive=')){
  const token=location.hash.split('receive=')[1],origin='http://127.0.0.1:4173';
  const receive=event=>{
   if(event.origin!==origin||event.source!==window.opener||event.data?.token!==token||event.data?.payload?.kind!=='project')return;
   window.removeEventListener('message',receive);staged=event.data.payload;location.hash='#/shared';
  };
  window.addEventListener('message',receive);window.opener.postMessage({request:token},origin);
 }
 document.addEventListener('click',async ev=>{
  const target=ev.target.closest('[data-action^="room-"]');if(!target)return;
  target.disabled=true;try{await act(target.dataset.action.slice(5),target.dataset.id,target);}catch(err){context.toast(err.message,true);}finally{target.disabled=false;}
 });
 document.addEventListener('input',ev=>{
  if(!['room-filter','shared-folder'].includes(ev.target.id))return;
  const needle=document.querySelector('#room-filter').value.toLowerCase(),folder=document.querySelector('#shared-folder')?.value;
  document.querySelectorAll('[data-shared-folder]').forEach(row=>row.hidden=!!(folder&&row.dataset.sharedFolder!==folder)||!row.textContent.toLowerCase().includes(needle));
 });
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden||screenLocked()||!isHosted||document.querySelector('#editor')?.open)return;
  const state=context.getState();if(state.route.name==='shared')renderShared(document.querySelector('main'),state.route);
 });
}
