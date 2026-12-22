import {esc as e,normalize} from './core.js';
import {openDialog,closeDialog,dialog} from './dialog.js';
import {icon} from './icons.js';
import {preferences} from './account.js';
import {extractText} from './extract.js';
import {jobSources,priorities,radii,workModes,roleOptions,terms,validateProfile,profileSummary,publicLink} from './radar-core.js';
import {detectSkills,sameSkillKey,spellingSuggestion,splitSkills,suggestedSkills} from './radar-skills.js';

const steps=['Job preferences','Skills & interests','Review & save'];
const groups=Object.keys(priorities);
const labels={roles:'Job types',location:'Location',companies:'Companies',skills:'Skills',urls:'Search sources',modes:'Workplace'};
const names=['RWTH Aachen','LinkedIn','Indeed','Stepstone','Arbeitsagentur','XING'];
const chipName=(key,value)=>key==='urls'?names[jobSources.indexOf(value)]||value:value;
const quick={roles:roleOptions,modes:workModes,urls:jobSources};
const btn=(action,body,options='')=>`<button type="button" data-rp="${action}" ${options}>${body}</button>`;
const tagBtn=(key,value,selected)=>btn('toggle',(selected?icon('check'):'')+e(chipName(key,value)),`class="rp-choice" aria-pressed="${selected}" data-key="${key}" data-value="${e(value)}" title="${e(value)}"`);
const chipRemove=(key,i,label)=>btn('remove','×',`class="rp-remove" aria-label="Remove ${e(label)}" title="Remove" data-key="${key}" data-i="${i}"`);
const describe={required:'Flag missing skills',preferred:'Favour a match',interests:'Open to learning',exclude:'Flag unwanted terms'};

function makeDraft(profile,daily){
 const f=profile?.fields||{};
 return {
  name:f.name||profile?.title||'',step:0,radius:f.radius||'',daily,notes:f.notes||'',pending:{},
  roles:terms(f.roles),location:terms(f.location),companies:terms(f.companies),modes:terms(f.modes),
  urls:f.urls?f.urls.split('\n').filter(Boolean):[...jobSources],
  skills:groups.flatMap(level=>terms(f[level]).map(name=>({name,level,keepSpelling:f.acceptedSpellings?.includes(name)||false})))
 };
}

function fields(draft){
 const {name,notes,roles,location,modes,companies,urls}=draft;
 const data={name,notes,roles:roles.join(', '),location:location.join(', '),modes:modes.join(', '),
  radius:location.length?draft.radius:'',companies:companies.join(', '),urls:urls.join('\n')};
 for(const level of groups)data[level]=draft.skills.filter(x=>x.level===level).map(x=>x.name).join(', ');
 return data;
}

export function profileTags(data){
 return groups.flatMap(level=>terms(data[level]).map(label=>
  `<span class="rp-tag rp-${level}" title="${priorities[level]}"><i></i>${e(label)}<small>${priorities[level]}</small></span>`
 )).join('');
}
export function profileReview(data){
 const rows=[['Job types',data.roles],['Location',data.location+(data.radius?' · '+data.radius+' km':'')],
  ['Workplace',data.modes],['Companies',data.companies],['Other preferences',data.notes]];
 return `<section class="rp-review"><h3>${e(data.name)}</h3><p>${e(profileSummary(data))}</p>
  <div class="rp-bag">${profileTags(data)||'<small>Skills · No preference</small>'}</div>
  <dl>${rows.map(([label,value])=>`<div><dt>${label}</dt><dd>${value?e(value):'<span>No preference</span>'}</dd></div>`).join('')}</dl></section>`;
}

export function openProfileEditor(profile,{canSchedule,daily,save}){
 const key='lokal-job-editor:'+(profile?.id||'new');
 let draft=makeDraft(profile,daily),resumed=false,reading=false,saving=false,cvMessage='',status='';
 try{
  const stored=JSON.parse(preferences.getItem(key)||'null');
  if(stored&&stored.revision===(profile?.revision||'')&&stored.draft?.pending){
   draft=stored.draft;resumed=true;
  }
 }catch{/* Editing still works with browser storage disabled. */}
 openDialog(`<form id="radar-profile" novalidate>
  <header class="rp-head"><div class="rp-title"><h2 id="dialog-title">${profile?'Edit search profile':'New search profile'}</h2>
   ${btn('close','×','class="rp-x" aria-label="Close and keep draft"')}</div>
   <div class="rp-steps" aria-label="Profile steps"></div>
  </header>
  <div class="rp-page"></div>
  <footer class="rp-footer"><div class="rp-error" role="alert" hidden></div>
   <div class="rp-controls">${btn('back','','class="btn rp-back"')}<span role="status" class="rp-state"></span><button type="submit" class="btn primary rp-next"></button></div>
  </footer></form>`);
 const form=dialog.querySelector('#radar-profile');
 const q=selector=>form.querySelector(selector);
 const page=q('.rp-page');
 function message(text=''){
  const box=q('.rp-error');box.hidden=!text;box.textContent=text;
 }
 function keep(){
  try{
   preferences.setItem(key,JSON.stringify({revision:profile?.revision||'',draft}));
   status='Draft saved here';
  }catch{status='Draft in memory only';}
  q('.rp-state').textContent=status;
 }
 const current=()=>dialog.open&&form.isConnected;
 function levelChoice(item,i){
  return `<select class="rp-level" data-level="${i}" aria-label="Priority for ${e(item.name)}">
   ${groups.map(level=>`<option value="${level}" ${item.level===level?'selected':''}>${priorities[level]}</option>`).join('')}</select>`;
 }
 function chips(key){
  const list=draft[key];
  const options=quick[key]||[];
  const fixed=options.map(value=>tagBtn(key,value,list.some(x=>normalize(x)===normalize(value)))).join('');
  const extra=list.map((item,i)=>{
   if(key==='skills')return `<span class="rp-tag rp-${item.level}" title="${item.cv?'Found in your CV':describe[item.level]}"><i></i>
    <strong>${e(item.name)}</strong>${levelChoice(item,i)}${chipRemove(key,i,item.name)}</span>`;
   if(options.some(x=>normalize(item)===normalize(x)))return '';
   return `<span class="rp-tag"><strong>${e(item)}</strong>${chipRemove(key,i,item)}</span>`;
  }).join('');
  return `<div class="rp-bag" data-items="${key}">${fixed}${extra}</div>`;
 }
 function field(key,placeholder){
  return `<div class="rp-entry"><input name="${key}" aria-label="${labels[key]}" autocomplete="off" spellcheck="false"
   placeholder="${e(placeholder)}" value="${e(draft.pending[key]||'')}">
   ${btn('add',icon('plus')+'Add',`class="btn" data-key="${key}" aria-label="Add ${labels[key].toLowerCase()}"`)}</div>`;
 }
 function heading(key,note=''){
  return `<div class="rp-label"><h3>${labels[key]}</h3><small>${note||(draft[key].length?'':'No preference')}</small></div>`;
 }
 function choices(){
  return `<label class="rp-block"><span class="rp-field-label">Profile name</span><input name="name" maxlength="1500" placeholder="e.g. Student roles in Aachen" autocomplete="off" value="${e(draft.name)}"></label>
   <div class="rp-block">${heading('roles')}${chips('roles')}${field('roles','Add a different job type')}</div>
   <div class="rp-block">${heading('location')}${chips('location')}${field('location','Add a city or region')}
    ${draft.location.length?`<div class="rp-distance"><small>Radius</small><div class="rp-bag">${[...radii,''].map(k=>btn('radius',k?k+' km':'Unlimited',`class="rp-choice" data-value="${k}" aria-pressed="${draft.radius===k}"`)).join('')}</div></div>`:''}</div>
   <div class="rp-block">${heading('modes')}${chips('modes')}</div>
   <p class="rp-help">Pick as many options as you like. A blank field leaves that preference open.</p>`;
 }
 function suggestions(){
  const input=(draft.pending.skills||'').trim();
  const fix=spellingSuggestion(input);
  if(fix&&!/[,;]/.test(input))return `<div class="rp-bag"><small>Suggested spelling</small>${btn('suggest',e(fix),'data-value="'+e(fix)+'" class="rp-suggestion"')}</div>`;
  const options=(!input.includes(',')&&!input.includes(';'))?suggestedSkills(input,draft.skills.map(x=>x.name)):[];
  return options.length?`<div class="rp-bag"><small>${input?'Matches':'Suggested'}</small>${options.map(name=>btn('suggest','+ '+e(name),`data-value="${e(name)}" class="rp-suggestion"`)).join('')}</div>`:'';
 }
 function spelling(){
  return draft.skills.map(({name,keepSpelling},i)=>{
   const suggestion=keepSpelling?'':spellingSuggestion(name);
   if(!suggestion)return '';
   return `<div class="rp-spelling"><span>Did you mean <b>${e(suggestion)}</b>?</span>
    ${btn('fix','Use '+e(suggestion),`class="rp-link" data-i="${i}"`)}
    ${btn('keep','Keep “'+e(name)+'”',`class="rp-link" data-i="${i}"`)}</div>`;
  }).join('');
 }
 function skills(){
  return `<section class="rp-import"><div class="rp-import-icon">${icon('file')}</div><div><h3>Skills from your CV</h3>
   <p>Text PDF, DOCX or TXT. Read on this device only. Your file is never saved or uploaded.</p></div>
   <input type="file" id="rp-cv" hidden accept=".pdf,.docx,.txt,.md">
   ${btn('upload',icon('upload')+'Import CV','class="btn"')}</section>
   <div class="rp-cv-status" role="status">${e(cvMessage)}</div>
   <div class="rp-block">${heading('skills',draft.skills.length?draft.skills.length+' added':'No preference')}
   ${field('skills','Enter a skill or keyword')}<p class="rp-help">Press Enter or Add for each skill. You can also paste a comma-separated list.</p>
   <div class="rp-suggest">${suggestions()}</div>
   <div class="rp-spell" aria-live="polite">${spelling()}</div>
   ${chips('skills')}
   <p class="rp-help">Change the priority on any skill. Use × to remove it.</p>
   <div class="rp-key">${groups.map(level=>`<span class="rp-${level}"><i></i><b>${priorities[level]}</b> ${describe[level]}</span>`).join('')}</div></div>
   <details class="rp-more" ${draft.companies.length||draft.notes||draft.pending.companies?'open':''}><summary>Companies & other preferences</summary>
   <div class="rp-block">${heading('companies')}${chips('companies')}${field('companies','Add an employer')}</div>
   <label class="rp-block"><span class="rp-field-label">Hours, pay, languages or other preferences</span><textarea rows="2" name="notes" maxlength="1500" placeholder="No preference">${e(draft.notes)}</textarea></label></details>`;
 }
 function review(){
  const data=fields(draft);
  return `${profileReview(data)}
   <div class="rp-block">${heading('urls',draft.urls.length+' selected')}${chips('urls')}${field('urls','https://example.com/careers')}
    <p class="rp-help">Select at least one public source. Some sites may restrict access.</p></div>
   ${canSchedule?`<label class="rp-daily"><input type="checkbox" name="daily" ${draft.daily?'checked':''}>
   <span><b>Search daily at 18:00 Berlin time</b><small>On this Windows PC with ChatGPT signed in. Leave off for manual searches.</small></span></label>`:'<p class="rp-help">Daily scheduling is available in Lokal on Windows.</p>'}
   <p class="rp-help">Searches use your subscription and share the profile criteria and source links. Saving this profile does not submit job applications.</p>`;
 }

 function paint(focus){
  const step=draft.step,scroll=dialog.scrollTop;
  q('.rp-steps').innerHTML=steps.map((name,i)=>btn('step',`<span>${step>i?icon('check'):i+1}</span>${name}`,
   `data-i="${i}" ${i===step?'aria-current="step"':''} class="${i<step?'done':''}"`)).join('');
  page.innerHTML=(resumed?`<div class="rp-resume">Draft restored on this device. ${btn('reset','Discard draft','class="rp-link"')}</div>`:'')+
   [choices,skills,review][step]();
  q('.rp-back').textContent=step?'Back':'Close';
  q('.rp-state').textContent=status;
  q('.rp-next').innerHTML=step===2?'Save profile':step===1?'Review '+icon('arrow'):'Next '+icon('arrow');
  if(focus==='step'){
   dialog.scrollTop=0;
   q('.rp-steps [aria-current]')?.focus({preventScroll:true});
  }else{
   dialog.scrollTop=scroll;
   if(focus)q(focus)?.focus({preventScroll:true});
  }
 }
 function toggle(key,value){
  const list=draft[key],i=list.findIndex(x=>normalize(x)===normalize(value));
  if(i>=0)list.splice(i,1);else list.push(value);
  if(key==='location'&&!list.length)draft.radius='';
 }
 function addSkill(name,cv=false){
  if(!name||draft.skills.some(s=>sameSkillKey(s.name)===sameSkillKey(name)))return false;
  draft.skills.push({name,level:'preferred',cv});return true;
 }
 function add(key,focus=true){
  const raw=draft.pending[key]?.trim();
  if(!raw)return true;
  let added=0;
  if(key==='urls'){
   const parsed=raw.split(/\s+/).filter(Boolean).map(publicLink);
   if(parsed.some(url=>!url)||new Set([...draft.urls,...parsed]).size>25){
    message('Use up to 25 public HTTPS addresses without login tokens.');
    return false;
   }
   for(const url of parsed)if(!draft.urls.includes(url)){draft.urls.push(url);added++;}
  }else{
   for(const term of terms(raw)){
    if(key==='skills'){
     for(const name of splitSkills(term))if(addSkill(name))added++;
    }else if(!draft[key].some(x=>normalize(x)===normalize(term))){
     draft[key].push(term);added++;
    }
   }
  }
  draft.pending[key]='';
  keep();
  if(focus){
   paint(`[name="${key}"]`);
   if(!added)message('Already included.');
  }
  return true;
 }
 async function move(to){
  if(reading||saving)return;
  message();
  if(to<draft.step){draft.step=to;keep();paint('step');return;}
  if(!draft.name.trim()){
   draft.step=0;paint('[name=name]');message('Give your profile a name.');return;
  }
  for(const key of ['roles','location','skills','companies'])add(key,false);
  if(to>=2&&!draft.roles.length&&!draft.skills.some(s=>s.level!=='exclude')&&!draft.companies.length){
   draft.step=1;paint('[name=skills]');message('Add a skill, an interest, an employer or a job type to search for.');return;
  }
  if(to>=2&&draft.skills.some(x=>!x.keepSpelling&&spellingSuggestion(x.name))){
   draft.step=1;paint('step');q('.rp-spelling')?.scrollIntoView({block:'center'});
   message('Review the spelling suggestions or keep your original wording.');return;
  }
  if(to<=2){draft.step=to;keep();paint('step');return;}
  const hasPendingUrl=!!draft.pending.urls?.trim();
  if(!add('urls',false))return;
  if(hasPendingUrl)paint();
  if(!draft.urls.length){message('Choose at least one source or add a public careers page.');return;}
  try{
   const data=validateProfile(fields(draft));
   if(canSchedule)draft.daily=!!q('[name=daily]')?.checked;
   saving=true;
   q('.rp-next').disabled=true;
   data.acceptedSpellings=draft.skills.filter(s=>s.keepSpelling).map(s=>s.name);
   await save(data,draft.daily);
   try{preferences.removeItem(key);}catch{}
   if(current())closeDialog();
  }catch(error){
   saving=false;
   if(current()){paint();q('.rp-next').disabled=false;message(error.message);}
  }
 }
 async function readCV(file){
  if(!file||reading)return;
  if(!/\.(txt|md|docx|pdf)$/i.test(file.name)){message('Choose a text PDF, DOCX or TXT file.');return;}
  if(file.size>30*1024*1024){message('Choose a file up to 30 MB.');return;}
  message();reading=true;
  q('.rp-cv-status').textContent='Reading skills on your device…';
  q('.rp-next').disabled=true;
  try{
   const {text}=await extractText(file);
   if(!current())return;
   const content=text.replace(/\[Page \d+\]/g,'').trim();
   const found=detectSkills(content);
   let count=0;
   for(const term of found)if(addSkill(term,true))count++;
   if(count)keep();
   cvMessage=!content?'No readable text. For an image scan, upload a text PDF or paste skills below.':
    !found.length?'No recognised skills in this file. You can add custom skills below.':
    count?`Added ${count} new skills as Preferred. Check the list and remove anything that does not apply.`:
    'All recognised skills are already listed. Your priorities are unchanged.';
  }catch{cvMessage='Unable to read this file. Try another format or enter skills below.';}
  finally{
   reading=false;
   if(current()){paint();q('.rp-next').disabled=false;}
  }
 }
 form.addEventListener('input',event=>{
  const input=event.target,name=input.name;
  if(name==='daily')draft.daily=input.checked;
  else if(['name','notes'].includes(name))draft[name]=input.value;
  else if(['skills','roles','location','companies','urls'].includes(name)){
   draft.pending[name]=input.value;
   if(name==='skills')q('.rp-suggest').innerHTML=suggestions();
   if(name!=='urls'&&!event.isComposing&&/[,;]$/.test(input.value)){
    add(name);return;
   }
  }else return;
  message();keep();
 });
 form.addEventListener('paste',event=>{
  const name=event.target.name,plain=event.clipboardData?.getData('text');
  if(!plain||!['skills','roles','location','companies','urls'].includes(name)||!plain.includes('\n'))return;
  event.preventDefault();
  draft.pending[name]=[draft.pending[name],plain].filter(Boolean).join('\n');
  if(!add(name))event.target.value=plain.trim().replace(/\s+/g,' ');
 });
 form.addEventListener('change',event=>{
  const target=event.target;
  if(target.id==='rp-cv'){const file=target.files?.[0];target.value='';readCV(file);return;}
  if(target.hasAttribute('data-level')){
   draft.skills[Number(target.dataset.level)].level=target.value;
   target.closest('.rp-tag').className='rp-tag rp-'+target.value;
   keep();
  }
 });
 form.addEventListener('keydown',event=>{
  if(event.isComposing)return;
  if(event.key==='Enter'&&['roles','skills','location','companies','urls'].includes(event.target.name)){
   event.preventDefault();message();add(event.target.name);
  }
  if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='s'){
   event.preventDefault();event.stopPropagation();move(draft.step===2?3:2);
  }
 });
 form.addEventListener('submit',event=>{event.preventDefault();event.stopPropagation();move(draft.step+1);});
 form.addEventListener('click',event=>{
  const target=event.target.closest('[data-rp]');
  if(!target||saving)return;
  const {rp,key:fieldKey,value,i}=target.dataset;
  if(rp==='close'||(rp==='back'&&draft.step===0)){closeDialog();return;}
  if(reading)return;
  message();
  if(rp==='step'){if(draft.step!==Number(i))move(Number(i));return;}
  if(rp==='back'){move(draft.step-1);return;}
  if(rp==='add'){add(fieldKey);return;}
  if(rp==='upload'){q('#rp-cv').click();return;}
  if(rp==='reset'){
   if(!target.dataset.confirm){target.dataset.confirm='yes';target.textContent='Confirm discard';return;}
   preferences.removeItem(key);draft=makeDraft(profile,daily);resumed=false;status='';cvMessage='';paint('step');return;
  }
  let focus;
  if(rp==='toggle'){toggle(fieldKey,value);}
  if(rp==='radius')draft.radius=value;
  if(rp==='remove'){
   draft[fieldKey].splice(Number(i),1);
   if(fieldKey==='location'&&!draft.location.length)draft.radius='';
  }
  if(rp==='suggest'){
   addSkill(value);draft.pending.skills='';focus='[name=skills]';
  }
  if(rp==='fix'){
   const item=draft.skills[i],newName=spellingSuggestion(item.name);
   if(!newName)return;
   if(draft.skills.some(s=>s!==item&&sameSkillKey(s.name)===sameSkillKey(newName))){
    draft.skills.splice(Number(i),1);
    status=newName+' already selected';
   }else item.name=newName;
  }
  if(rp==='keep')draft.skills[i].keepSpelling=true;
  keep();paint(focus);
  if(['toggle','radius'].includes(rp)){
   const same=[...form.querySelectorAll('[data-rp]')].find(x=>x.dataset.rp===rp&&x.dataset.value===value&&x.dataset.key===fieldKey);
   same?.focus({preventScroll:true});
  }
 });
 dialog.addEventListener('close',()=>{if(current())return;if(form.isConnected)form.remove();},{once:true});
 if(resumed)status='Draft saved here';
 paint(draft.step===0?'[name=name]':null);
}
