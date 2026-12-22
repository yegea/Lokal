// Windows keeps the previous database name. The web edition separates signed-in accounts.
// Optional. Set this in your own build to the HTTPS origin of a trusted deployment.
const configuredSite='';
const here=globalThis.location;
const trustedOrigin=configuredSite ? new URL(configuredSite) : null;
if(trustedOrigin && (trustedOrigin.protocol!=='https:' || trustedOrigin.origin!==configuredSite))throw Error('Use an HTTPS origin without a trailing slash.');
export const isHosted=here?.protocol==='https:'&&(here.hostname.endsWith('.chatgpt.site')||here.origin===configuredSite);
export const siteOrigin=isHosted ? here.origin : configuredSite;
async function loadIdentity(){
 if(!isHosted)return null;
 try{
  const req=await fetch('/community/me',{cache:'no-store',redirect:'error'});
  if(req.ok){const user=await req.json();if(user?.id)return user;}
 }catch{
  const trusted=localStorage.getItem('lokal-offline-owner');
  if(trusted&&!navigator.onLine)return {id:trusted,offline:true};
 }
 document.getElementById('app').innerHTML='<div class="panel"><h1>Lokal</h1><p>Connect to the internet and sign in to open this workspace.</p><a class="btn primary" target="_top" href="/signin-with-chatgpt?returnTo=%2F">Sign in</a></div>';
 throw Error('Sign-in required');
}
export const account=await loadIdentity();
if(account&&!account.offline&&localStorage.getItem('lokal-offline-owner')!==account.id)localStorage.removeItem('lokal-offline-owner');
export const prefix=account?'member-'+encodeURIComponent(account.id)+'-':'';
export const preferences={getItem:k=>localStorage.getItem(prefix+k),setItem:(k,v)=>localStorage.setItem(prefix+k,v),removeItem:k=>localStorage.removeItem(prefix+k)};
export function accountDetails(){
 if(!account)return '';
 return `<section class="panel device-setup"><h2>Signed in · ${account.offline?'Offline':'ChatGPT'}</h2><p>Only enable offline access in your own browser profile. This device can open ordinary records without a password. Unlock Documents online once before using it offline.</p>
 <label class="toggle-line"><input id="offline-member" type="checkbox" ${localStorage.getItem('lokal-offline-owner')===account.id?'checked':''}> Allow offline access on my personal device</label>
 <a href="/signout-with-chatgpt" class="btn" target="_top" id="member-signout">Sign out</a></section>`;
}
if(account){
 document.addEventListener('change',ev=>{if(ev.target.id==='offline-member'){
  if(ev.target.checked)localStorage.setItem('lokal-offline-owner',account.id);else localStorage.removeItem('lokal-offline-owner');
 }});
 document.addEventListener('click',ev=>{if(ev.target.id==='member-signout')localStorage.removeItem('lokal-offline-owner');});
 const verify=async()=>{if(!navigator.onLine||document.hidden)return;
  try{const res=await fetch('/community/me',{cache:'no-store',redirect:'error'});if(!res.ok||(await res.json()).id!==account.id||account.offline)location.reload();}
  catch{if(navigator.onLine)location.reload();}
 };
 window.addEventListener('online',verify);window.addEventListener('pageshow',ev=>{if(ev.persisted)verify();});
 document.addEventListener('visibilitychange',verify);
}
