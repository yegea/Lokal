import {icon} from './icons.js';

// Tag only this open Lokal window's routes. Never send the user back to an
// external site or a different account. All transitions still use hashchange,
// which saves pending edits and checks section passwords before rendering.
let position=0,last=0,replacement='';
export function replacePage(hash){
 if(hash===location.hash)return;
 replacement=hash;
 location.replace(hash);
}
const session=crypto.randomUUID();
function remember(){
 history.replaceState({...history.state,lokalPage:{session,position,hash:location.hash}},'');
}
function track(){
 const replaced=replacement===location.hash;
 replacement='';
 if(replaced){remember();return;}
 const entry=history.state?.lokalPage;
 if(entry?.session===session&&entry.hash===location.hash){
  position=entry.position;
 }else{
  last=++position;
  remember();
 }
}
export function installNavigation(){
 remember();
 window.addEventListener('hashchange',track);
 document.addEventListener('click',event=>{
  const button=event.target.closest('.page-travel [data-travel]');
  if(!button||button.disabled||document.querySelector('dialog[open]'))return;
  const delta=Number(button.dataset.travel);
  if((delta===-1&&position>0)||(delta===1&&position<last)){
   history.go(delta);
  }
 });
}
export function navigationButtons(){
 return `<nav class="page-travel" aria-label="Page history">
  <button class="icon-btn" type="button" data-travel="-1" aria-label="Back" title="Back" ${position<=0?'disabled':''}>${icon('arrow')}</button>
  <button class="icon-btn" type="button" data-travel="1" aria-label="Forward" title="Forward" ${position>=last?'disabled':''}>${icon('arrow')}</button>
 </nav>`;
}
