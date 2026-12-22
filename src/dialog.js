import {esc} from './core.js';
export const dialog=document.querySelector('#editor');
export function openDialog(html,wide=false){if(dialog.open)dialog.close();dialog.classList.toggle('wide',wide);dialog.innerHTML=html;
 // An asynchronous response can open an editor after the inactivity timer fired.
 // Keep the password dialog above it, including in the browser's modal stack.
 const lock=document.querySelector('#lokal-lock[open]');
 if(lock)lock.close();
 dialog.showModal();
 if(lock)lock.showModal();
 const first=dialog.querySelector('[autofocus]');setTimeout(()=>first?.focus(),20);}
export function closeDialog(){if(dialog.open)dialog.close();}
export function ask(title,fields,{submit='Continue',intro=''}={}){
 return new Promise(resolve=>{
  const inputs=fields.filter(f=>!f.hidden).map(f=>{
   const attr=`name="${esc(f.name)}" ${f.required?'required':''}`;let input;
   if(f.type==='textarea')input=`<textarea ${attr} rows="5">${esc(f.value||'')}</textarea>`;
   else if(f.type==='select')input=`<select ${attr}>${(f.options||[]).map(o=>{const[v,l]=Array.isArray(o)?o:[o,o];return `<option value="${esc(v)}" ${f.value===v?'selected':''}>${esc(l)}</option>`;}).join('')}</select>`;
   else if(f.type==='checkbox')input=`<input type="checkbox" ${attr} ${f.value?'checked':''}>`;
   else input=`<input type="${esc(f.type||'text')}" ${attr} value="${f.type==='file'?'':esc(f.value||'')}" ${f.type==='number'?'step="any"':''} ${f.accept?`accept="${esc(f.accept)}"`:''}>`;
   return `<div class="field full"><label ${f.type==='checkbox'?'class="toggle-line"':''}>${f.type==='checkbox'?input+' '+esc(f.label):esc(f.label)}</label>${f.type==='checkbox'?'':input}${f.help?`<p>${esc(f.help)}</p>`:''}</div>`;
  }).join('');
  openDialog(`<form id="simple-form"><div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2><button class="icon-btn" type="button" data-action="close-dialog" aria-label="Close">×</button></div><div class="dialog-body">${intro?`<div class="notice">${esc(intro)}</div>`:''}<div class="form-grid">${inputs}</div></div><div class="dialog-footer"><button class="btn quiet" type="button" data-action="close-dialog">Cancel</button><button class="btn primary" type="submit">${esc(submit)}</button></div></form>`);
  let resolved=false;const onClose=()=>{if(!resolved){resolved=true;resolve(null);}dialog.removeEventListener('close',onClose);};dialog.addEventListener('close',onClose);
  dialog.querySelector('form').addEventListener('submit',event=>{event.preventDefault();const data=new FormData(event.currentTarget);const result={};for(const f of fields){result[f.name]=f.type==='checkbox'?data.has(f.name):data.get(f.name);}resolved=true;dialog.close();resolve(result);},{once:true});
 });
}
