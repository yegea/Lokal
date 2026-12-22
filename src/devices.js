import {viewGuard,currentSection} from './access.js';
import {unlockedSnapshot} from './section-access.js';
import {siteOrigin,accountDetails} from './account.js';
import {esc as e,bytes,today} from './core.js';
import * as store from './store.js';
import {ask,openDialog,closeDialog} from './dialog.js';
import {seal,unseal,selectiveTransfer} from './transfer.js';
const mobileUrl=siteOrigin;
export function devicePanel(s){
 const files=s.files.filter(f=>f.blob&&f.pinnedForPhone);
 return `<header class="page-head"><div><div class="eyebrow">Offline workspace</div><h1>My devices</h1><p>Each installation keeps a local copy. Transfer changes in either direction when ready.</p></div></header>
 ${accountDetails()}<section class="panel device-setup"><h2>Set up an iPhone</h2>
 <p>Open your private HTTPS address in Safari and sign in. Tap Share → Add to Home Screen → Open as Web App → Add. Open the new icon before importing.</p>
 ${mobileUrl ? `<a href="${e(mobileUrl)}" rel="noreferrer" target="_blank" class="muted-link">${e(mobileUrl)} ↗</a>` : `<p>No phone address is configured. Set up a private web deployment first. See the connection guide in docs/connections.md.</p>`}</section>
 <div class="grid-2"><section class="panel device-setup"><h2>1 · On the sending device</h2>
 <p>Export the latest records and selected attachments. Choose a long passphrase. Save the encrypted .lokal file in Files or your own Drive.</p>
 <p>${s.protectedHidden?"Visible here · ":""}${s.records.length} records, including items in Trash · ${files.length} selected files (${e(bytes(files.reduce((sum,f)=>sum+f.size,0)))})</p>
 ${s.protectedHidden?'<p>Protected records and selected files are included in the export after unlocking.</p>':''}
 <details><summary>Check selected files</summary>${files.map(f=>`<p>${e(f.name)} <button class="btn" data-action="pin-file" data-id="${e(f.id)}">Exclude</button></p>`).join('')||'<p>Records only</p>'}<a class="muted-link" href="#/area/archive">Select files in the archive →</a></details>
 <button class="btn primary" data-action="device-export">Export encrypted file</button></section>
 <section class="panel device-setup"><h2>2 · On the receiving device</h2><p>Choose your .lokal file and enter the same passphrase. Review the counts and merge. Repeat in reverse to bring phone updates to Windows.</p>
 <button class="btn primary" data-action="device-import">Import & review</button>
 <p>Changes made on both devices are listed in <a class="muted-link" href="#/settings">Settings & data</a>. Resolve them before the next transfer.</p></section></div>
 <section class="panel device-setup"><h2>Quick capture</h2><p>Add a document or photo. Files uploaded on the private web app are preselected for your next export. You can exclude them before sharing.</p>
 <button class="btn" data-action="upload-archive">Add documents</button> <a class="btn" href="#/area/archive">Open files</a></section>
 <p class="quiet-line">Transfers include private record text, including mail and notes. Windows workbooks, connection settings, history and permanent deletions stay on the original device. Keep a separate full backup. Windows handles Fire imports and subscription AI.</p>`;
}
const passField={name:'pass',label:'Transfer passphrase',type:'password',required:true};
export async function transfer(action,ctx){
 if(action==='device-export'){
  const snapshot=await store.getState();
  if(snapshot.conflicts.length)throw Error('Resolve conflicts in Settings before exporting.');
  const result=await ask('Protect your transfer',[{...passField,help:'Use at least 12 characters. Lokal does not save this passphrase.'},{...passField,name:'again',label:'Repeat passphrase'}],{submit:'Encrypt',intro:'Includes all current records, Trash, and only selected files. Your data stays on this device until you share the file.'});
  if(!result)return;
  if(result.pass!==result.again)throw Error('Passphrases do not match.');
  const amount=snapshot.files.reduce((a,f)=>a+(f.pinnedForPhone&&f.blob?f.blob.size:0),0);
  if(amount>95*1024*1024)throw Error('Select fewer than 95 MB of attachments per transfer.');
  ctx.toast('Preparing encrypted transfer…');
  const stillOpen=viewGuard();
  const raw=await store.exportBackup('sync');
  if(!stillOpen()||(currentSection()!=='combined'&&unlockedSnapshot(raw).deferred))throw Error('Reopen the export to check protected records.');
  const data=selectiveTransfer(raw);
  const protectedFile=await seal(data,result.pass);
  if(!stillOpen())return;
  if(protectedFile.size>150*1024*1024)throw Error('Transfer exceeds 150 MB. Choose fewer files.');
  const file=new File([protectedFile],'Lokal-'+today()+'-'+Date.now()+'.lokal',{type:'application/octet-stream'});
  const canShare=!!navigator.canShare?.({files:[file]});
  openDialog(`<div class="dialog-head"><h2 id="dialog-title">Transfer ready</h2><button class="btn" data-action="close-dialog">Close</button></div><div class="dialog-body"><p>${data.records.length} records · ${data.files.length} files · ${bytes(file.size)}</p><p>On your other device open My devices → Import & review.</p></div><div class="dialog-footer"><button class="btn primary" id="download-transfer">Download</button>${canShare?'<button class="btn" id="share-transfer">Share file</button>':''}</div>`);
  document.getElementById('download-transfer').onclick=()=>{ctx.download(file,file.name);closeDialog();};
  if(canShare)document.getElementById('share-transfer').onclick=async()=>{try{await navigator.share({files:[file]});closeDialog();}catch(error){if(error.name!=='AbortError')ctx.toast('Use Download to save the file instead.',true);}};
  return;
 }
 const [file]=await ctx.chooseFile({multiple:false});
 if(!file)return;
 const result=await ask('Unlock transfer',[passField],{intro:file.name,submit:'Review'});
 if(!result)return;
 const data=await unseal(file,result.pass);
 const ok=await ask('Merge with local records?',[],{intro:`${data.records.length} records · ${data.files.length} selected files · ${data.createdAt}. Newer records are merged, and conflicting edits are kept for review. Existing attachments are preserved.`,submit:'Merge'});
 if(!ok)return;
 await store.waitForWrites();
 const report=await store.importBackup(data);
 await ctx.reload();
 ctx.toast(`${report.imported} records updated · ${report.conflicts} conflicts · ${data.files.length} files checked`);
}
