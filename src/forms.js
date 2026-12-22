import {AREAS,APP_STATUSES,MARKERS,STAGES,esc,today} from './core.js';
export const TYPES={
 transaction:['Income / expense','work','briefcase'],
 application:['Application','work','briefcase'],employment:['Job / internship','work','briefcase'],salary:['Salary record','work','briefcase'],
 project:['Project','projects','layers'],milestone:['Milestone','projects','layers'],journal:['Diary session','projects','note'],decision:['Decision','projects','tree'],experiment:['Experiment / result','projects','spark'],
 course:['Course','courses','book'],topic:['Topic','courses','book'],research:['Research session','growth','globe'],skill:['Skill','growth','spark'],practice:['Skill practice','growth','note'],
 health:['Daily health log','health','heart'],program:['Workout plan','health','heart'],observation:['Health observation','health','note'],
 folder:['Folder','archive','folder'],file:['File','archive','file'],note:['Note',null,'note'],link:['Link',null,'link'],page:['Subpage',null,'folder'],canvas:['Idea board',null,'tree'],
 task:['Task',null,'check'],shopping:['Shopping item','calendar','check'],event:['Event','calendar','calendar'],birthday:['Birthday','calendar','calendar']
};
const f=(key,label,type='text',options=null,placeholder='')=>({key,label,type,options,placeholder});
export const SCHEMAS={
 folder:[f('colour','Folder colour','select',['Honey','Sage','Sky','Lilac','Coral','Slate'])],
 transaction:[f('kind','Transaction type','select',['Gider','Gelir','Transfer']),f('amount','Amount','number'),f('currency','Currency','select',['EUR','TRY','USD','GBP']),f('category','Category'),f('account','Account / payment method'),f('payee','Payee / source')],
 application:[f('company','Company'),f('position','Position'),f('url','Job posting URL','url'),f('channel','Application method'),f('actor','Submitted by','select',['Me','AI agent']),f('agent','Agent / tool'),f('contact','Contact person / email')],
 employment:[f('company','Workplace'),f('position','Position'),f('kind','Type','select',['Work','Internship']),f('startDate','Start','date'),f('endDate','End','date'),f('weeklyHours','Hours per week','number')],
 salary:[f('employment','Linked job','record:employment'),f('currency','Currency','select',['EUR','TRY','USD','GBP']),f('gross','Gross','number'),f('net','Net','number'),f('tax','Tax','number'),f('insurance','Other insurance deductions','number'),f('pension','Employee pension contribution','number'),f('employerPension','Employer pension contribution','number')],
 project:[f('purpose','Purpose'),f('stage','Current stage','select',STAGES),f('success','Success criteria')],
 journal:[f('minutes','Time spent (minutes)','number'),f('blockers','Blockers or open questions','textarea')],
 milestone:[f('criterion','Completion criteria'),f('order','Order','number')],
 decision:[f('reason','Why did I choose this?','textarea'),f('outcome','Outcome','select',['Not tested','Worked','Partly worked','Did not work']),f('alternative','Alternative / next experiment','textarea')],
 experiment:[f('expectation','Expected result','textarea'),f('result','Observed result','textarea')],
 course:[f('semesterStart','Start of term','date'),f('studyWeek','My current study week','number'),f('instructor','Instructor'),f('schedule','Time / location')],
 topic:[f('week','Week','number'),f('pageRef','File / page'),f('question','Open question','textarea')],
 research:[f('subject','Topic (leave blank for a surprise)','text',null,'Science, culture, history…'),f('difficulty','Difficulty','select',['Easy','Medium','Hard']),f('language','Study language','select',['Turkish','German','English','Other']),f('feedbackLanguage','Feedback language','select',['Turkish','German','English']),f('duration','Duration (minutes)','number'),f('sources','Source links','textarea')],
 skill:[f('goal','Skill goal'),f('level','Current level')],
 practice:[f('minutes','Practice time (min)','number'),f('focus','Piece / technique / exercise'),f('difficulty','What was difficult?','textarea')],
 health:[f('weight','Weight (kg)','number'),f('trained','Worked out today','checkbox'),f('intakeLow','Calorie intake, minimum','number'),f('intakeHigh','Calorie intake, maximum','number'),f('baseline','Daily expenditure excluding cardio','number'),f('cardio','Extra cardio (estimated kcal)','number'),f('sleep','Sleep (hours)','number'),f('vitamins','Vitamin / supplement note'),f('tags','Nutrition notes / tags')],
 program:[f('effectiveDate','Start or change date','date'),f('changes','Changes from the previous plan','textarea')],
 observation:[f('state','Status','select',['Observation','Ongoing','Past record']),f('context','When and under what circumstances?')],
 link:[f('url','Link','url')],
 event:[f('time','Time (optional)','time'),f('durationMinutes','Duration (minutes, default 60)','number'),f('location','Location'),f('reminderText','Days in advance','text',null,'7, 3, 1')],
 birthday:[f('person','Person'),f('reminderText','Days in advance','text',null,'14, 1')],
 task:[f('week','Week (optional)','number'),f('pageRef','File / page'),f('question','Open question','textarea')]
};
export const FIELD_LABELS=Object.fromEntries(Object.values(SCHEMAS).flat().map(f=>[f.key,f.label]));
const legacyLabels={"Gider":"Expense","Gelir":"Income","Fikir":"Idea","Araştırma":"Research","Planlama":"Planning","İlk çıktı":"First version","Deneme":"Testing","Geliştirme":"Development","Tamamlandı":"Completed","Ben":"Me","Yapay zekâ ajanı":"AI agent","İş":"Work","Staj / Praktikum":"Internship","Henüz denenmedi":"Not tested","İşe yaradı":"Worked","Kısmen işe yaradı":"Partly worked","İşe yaramadı":"Did not work","Basit":"Easy","Orta":"Medium","Zor":"Hard","Türkçe":"Turkish","Almanca":"German","İngilizce":"English","Diğer":"Other","Gözlem":"Observation","Devam ediyor":"Ongoing","Geçmiş kayıt":"Past record"};
export const englishValue=v=>Object.hasOwn(legacyLabels,v)?legacyLabels[v]:v;
export function fieldHTML(field,value,records=[]){
 const key=esc(field.key),val=esc(value ?? ''),name=`fields.${key}`;
 let input;
 if(field.type==='textarea')input=`<textarea name="${name}" rows="3" placeholder="${esc(field.placeholder)}">${val}</textarea>`;
 else if(field.type.startsWith('record:')){const type=field.type.split(':')[1];input=`<select name="${name}"><option value="">Leave unlinked</option>${records.filter(r=>r.type===type&&!r.deletedAt).map(r=>`<option value="${esc(r.id)}" ${value===r.id?'selected':''}>${esc(r.title)}</option>`).join('')}</select>`;}
 else if(field.type==='select')input=`<select name="${name}"><option value="">Choose</option>${[...new Set([...(field.options||[]),...(value&&!field.options?.includes(value)?[value]:[])])].map(v=>`<option value="${esc(v)}" ${value===v?'selected':''}>${esc(englishValue(v))}</option>`).join('')}</select>`;
 else if(field.type==='checkbox')input=`<label class="toggle-line"><input type="checkbox" name="${name}" ${value?'checked':''}> Yes</label>`;
 else input=`<input type="${esc(['number','date','time','url'].includes(field.type)?field.type:'text')}" name="${name}" value="${val}" ${field.type==='number'?'step="any" inputmode="decimal"':''} placeholder="${esc(field.placeholder || '')}">`;
 return `<div class="field ${field.type==='textarea'?'full':''}"><label>${esc(field.label)}</label>${input}</div>`;
}
export function editorHTML(record,{area,parentId,records,root=false}={}){
 const type=record.type || 'note';const fields=record.fields||{};const existing=!!record.createdAt;const schema=[...(SCHEMAS[type]||[]),...(record.fieldDefinitions||[])];
 const typeName=root?'Main section':TYPES[type]?.[0]||'Entry';
 const canComplete=['task','shopping','topic','milestone'].includes(type);
 const canDate=!['folder','page','canvas','project','course','skill'].includes(type);
 const parentOptions=records.filter(r=>!r.deletedAt&&r.id!==record.id&&(r.area===area||r.id===parentId)&&['project','course','skill','page','folder','topic'].includes(r.type));
 return `<form id="record-form" data-type="${esc(type)}" data-id="${esc(record.id || '')}" data-root="${root}">
 <div class="dialog-head"><h2 id="dialog-title">${existing?'Edit':'Add '+typeName}</h2><button type="button" class="icon-btn" data-action="close-dialog" aria-label="Close">×</button></div>
 <div class="dialog-body"><div class="form-grid">
 <div class="field full"><label for="record-title">${type==='health'?'Entry title':'Title'}</label><input id="record-title" name="title" required maxlength="300" value="${esc(record.title || (type==='health'?'Daily log':type==='journal'?'Session · '+today():''))}" placeholder="${root?'My new section':type==='task'?'e.g. Send the documents on 20 December':'Enter a title'}" autofocus></div>
 ${!root?`<div class="field"><label>Space</label><select name="area">${[...AREAS,...records.filter(r=>r.type==='page'&&r.fields?.root&&!r.deletedAt).map(r=>({id:r.id,name:r.title}))].map(a=>`<option value="${esc(a.id)}" ${a.id===area?'selected':''}>${esc(a.name)}</option>`).join('')}</select></div><div class="field"><label>Parent section <small>optional</small></label><select name="parentId"><option value="">Standalone entry</option>${parentOptions.map(r=>`<option value="${esc(r.id)}" ${r.id===(record.parentId||parentId)?'selected':''}>${esc(r.title)}</option>`).join('')}</select></div>`:''}
 ${canDate?`<div class="field"><label>${type==='birthday'?'Date of birth':'Entry date'}</label><input type="date" name="date" value="${esc(record.date || today())}"></div>`:''}
 ${!['folder','file','page','health','salary','program','observation','practice','journal','decision','experiment','research','canvas','note','link'].includes(type)?`<div class="field"><label>${['event','birthday'].includes(type)?'Event date':'Next step / due date'}</label><input type="date" name="due" value="${esc(record.due || (['event','birthday'].includes(type)?record.date:'') || '')}"><p id="date-hint">A date in the title will be suggested here.</p></div>`:''}
 ${type==='application'?`<div class="field"><label>Application status</label><select name="status">${Object.entries(APP_STATUSES).map(([k,v])=>`<option value="${k}" ${record.status===k?'selected':''}>${v}</option>`).join('')}</select></div>`:''}
 ${type==='health'?'<div class="field full"><label>Quick calorie range <small>optional</small></label><select id="intake-preset"><option value="">Enter a custom range</option><option value="1600:1800">1,600–1,800</option><option value="1800:2000">1,800–2,000</option><option value="2000:2200">2,000–2,200</option><option value="2000:2400">2,000–2,400</option><option value="2400:">2,400+</option></select><p>Exclude extra cardio from daily expenditure. Leave the maximum blank for an open range.</p></div>':''}
 ${schema.map(f=>fieldHTML(f,fields[f.key],records)).join('')}
 <div class="field full"><label>${type==='journal'?'Progress this session':type==='program'?'Program':type==='decision'?'Decision / explanation':type==='research'?'Research notes':'Notes / content'} <small>optional</small></label><textarea name="body" rows="5" placeholder="Add details here.">${esc(record.body || '')}</textarea></div>
 ${!['folder','file','salary','health','birthday'].includes(type)?`<div class="field full"><label>Next step <small>optional</small></label><input name="nextStep" value="${esc(record.nextStep || '')}" placeholder="Where should I pick up next time?"></div>`:''}
 ${['topic','task','note','journal','research','practice'].includes(type)?`<div class="field full"><label>Quick markers</label><div class="marker-picker">${Object.entries(MARKERS).map(([m,label])=>`<label class="marker-choice"><input type="checkbox" name="markers" value="${m}" ${(record.markers||[]).includes(m)?'checked':''}><strong>${m}</strong> ${label}</label>`).join('')}</div></div>`:''}
 ${canComplete?`<div class="field full"><label class="toggle-line"><input type="checkbox" name="done" ${record.status==='done'?'checked':''}> Done ${type==='topic'?'(understanding markers are kept)':''}</label></div>`:''}
 <div class="field full"><label>Attach files <small>optional</small></label><input type="file" name="attachments" multiple><p>Find these files here and in the archive.</p></div>
 </div><div class="custom-fields"><button type="button" class="btn" data-action="add-custom-field">+ Add a custom field</button></div><p class="subtle" id="draft-state" style="font-size:11px">Drafts are saved automatically on this device.</p><div id="form-error" class="notice error" hidden role="alert"></div></div>
 <div class="dialog-footer">${existing?`<button type="button" class="btn danger" data-action="trash-record" data-id="${esc(record.id)}">Move to trash</button>`:'<button type="button" class="btn quiet" data-action="close-dialog">Cancel</button>'}<div class="actions"><button class="btn primary" type="submit">${existing?'Save changes':'Save'}</button></div></div></form>`;
}
