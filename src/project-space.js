import {esc as e,dateLabel,progress,safeUrl} from './core.js';
import {icon} from './icons.js';
import {englishValue,TYPES} from './forms.js';
import {galleryView} from './feature-views.js';
import {projectContextSummary,projectCodeView} from './project-context.js';
import {latestFirst,resumeStep} from './insights.js';

const action=(text,name,id,primary=false)=>`<button class="btn ${primary?'primary':''}" data-action="${name}" data-id="${e(id)}">${text}</button>`;
const add=(label,type,p)=>`<button class="btn primary" data-action="add-type" data-type="${type}" data-area="${e(p.area)}" data-parent="${e(p.id)}">${icon('plus')}${label}</button>`;
const link=(p,tab,text)=>`<a class="muted-link" href="#/record/${e(p.id)}?tab=${tab}">${text} →</a>`;
const blank=text=>`<p class="quiet-line">${text}</p>`;
const panel=(title,actions,body)=>`<section class="panel"><div class="panel-head"><h2>${title}</h2><div class="actions">${actions}</div></div>${body}</section>`;
const short=(v,n=126)=>e(String(v||'').trim().length>n?String(v).slice(0,n).trim()+'…':v||'');
const recordDate=r=>dateLabel(r.date||r.updatedAt?.slice(0,10),{year:'numeric'});
const ref=r=>`#/${r.type==='canvas'?'canvas':'record'}/${e(r.id)}`;
function entry(r){
 const url=safeUrl(r.fields?.url),diary=r.type==='journal'||r.type==='practice';
 return `<article class="diary-entry"><div class="entry-bar"><span>${e(recordDate(r))}${r.fields?.minutes?' · '+e(r.fields.minutes)+' min':''}${diary?'':' · '+e(TYPES[r.type]?.[0]||'Report')}</span>
 <div class="actions"><input class="select-record" type="checkbox" value="${e(r.id)}" aria-label="Select ${e(r.title)}"><button class="icon-btn" data-action="edit" data-id="${e(r.id)}" aria-label="Edit ${e(r.title)}">${icon('edit')}</button></div></div>
 <a href="${ref(r)}"><h3>${e(r.title)}</h3>${r.body?`<p>${short(r.body,320)}</p>`:''}</a>
 ${r.fields?.blockers?`<p class="blocked">Open · ${short(r.fields.blockers)}</p>`:''}
 ${r.nextStep?`<p class="up-next">Next · ${short(r.nextStep)}</p>`:''}
 ${url?`<a href="${e(url)}" target="_blank" rel="noopener noreferrer">Source ↗</a>`:''}</article>`;
}
const entries=items=>items.length?items.map(entry).join(''):blank('No entries yet.');
function planRow(r){return `<div class="tech-plan-row"><input type="checkbox" data-action="toggle-done" data-id="${e(r.id)}" aria-label="Complete ${e(r.title)}" ${r.status==='done'?'checked':''}><div><a href="${ref(r)}"><h3>${e(r.title)}</h3></a>${r.fields?.criterion||r.nextStep?`<p>${short(r.fields?.criterion||r.nextStep)}</p>`:''}</div>${action(icon('edit')+' Edit','edit',r.id)}</div>`;}
export function technicalProjectView(project,s,current='overview'){
 const live=s.records.filter(r=>!r.deletedAt),children=live.filter(r=>r.parentId===project.id).sort(latestFirst);
 const ids=new Set([project.id,...children.map(r=>r.id)]),files=s.files.filter(f=>!f.deletedAt&&ids.has(f.recordId));
 const source=live.find(x=>x.type==='canvas'&&x.id===project.fields?.sourceCanvasId);
 const diary=children.filter(x=>['journal','practice'].includes(x.type)),last=diary[0],p=progress(live,project.id);
 const plan=children.filter(r=>['milestone','task'].includes(r.type)&&!r.fields?.minihubPreviousPlan).sort((a,b)=>(Number(a.fields?.order)||Infinity)-(Number(b.fields?.order)||Infinity));
 const upcoming=plan.filter(x=>x.status!=='done'),previous=children.filter(x=>x.fields?.minihubPreviousPlan);
 const tabs={overview:'Overview',journal:'Project Diary',plan:'Roadmap',research:'Research',decisions:'Decisions',canvases:'Boards',photos:'Photos',files:'Files'};
 if(project.fields?.minihubContext)tabs.code='Code';
 if(!Object.hasOwn(tabs,current))current='overview';
 const log=add('Log session','journal',project);
 let main='';
 if(current==='overview'){
  const notes=children.filter(x=>!['task','milestone','journal','practice','decision','experiment','canvas','link','news-report','research'].includes(x.type));
  const next=resumeStep(project,children)||upcoming[0]?.title||'Choose your next step';
  main=`<section class="panel focus-strip"><div><span class="mini-label">UP NEXT</span><h2>${short(next,165)}</h2>
  <div class="project-meta">${e(englishValue(project.fields?.stage)||'Planning')} · ${p.done} of ${p.total} steps done · ${files.length} files</div>
  <div class="tech-progress" aria-label="Project progress"><i style="width:${p.total?p.done/p.total*100:0}%"></i></div></div><div class="actions">${log}${action('Edit project','edit',project.id)}</div></section>
  <div class="tech-pair">
  ${panel('Last session',link(project,'journal','Diary'),last?`<a class="last-session" href="${ref(last)}"><small>${e(recordDate(last))}${last.fields?.minutes?' · '+e(last.fields.minutes)+' min':''}</small><h3>${short(last.title,68)}</h3><p>${short(last.body,145)}</p>${last.fields?.blockers?`<p class="blocked">Open · ${short(last.fields.blockers,86)}</p>`:''}</a>`:blank('Log what you worked on and where to resume.'))}
  ${panel('Roadmap',link(project,'plan','All steps'),`<div class="tech-rail calm-rail">${upcoming.slice(0,3).map((r,i)=>`<a href="${ref(r)}"><small>0${i+1}</small>${short(r.title,62)}</a>`).join('')||(plan.length?blank('All steps complete.'):add('Add a step','milestone',project))}</div>`)}
  </div>
  <div class="project-tools">${project.area==='projects'?action('Share project','room-share',project.id):''}${action(icon('globe')+' Research','project-research',project.id)}${add('Decision','decision',project)}${action('Add photos','project-photo',project.id)}${action('Attach file','attach',project.id)}${source?`<a class="btn" href="${ref(source)}">Original board ↗</a>`:''}</div>
  <details class="panel compact-block"><summary>About this project</summary><p class="body-text">${e(project.fields?.purpose)}</p><p class="body-text">${e(project.body)}</p>${project.fields?.success?`<p>Success · ${e(project.fields.success)}</p>`:''}
  ${(project.fieldDefinitions||[]).map(f=>`<p>${e(f.label)} · ${e(project.fields?.[f.key])}</p>`).join('')}</details>
  ${project.fields?.minihubContext?`<details class="panel compact-block"><summary>Project source summary</summary>${projectContextSummary(project)}</details>`:''}
  <details class="panel compact-block"><summary>Notes & pages · ${notes.length}</summary>${add('Subpage','page',project)}${entries(notes)}</details>`;
 }else if(current==='plan'){
  main=panel('Roadmap',add('Task','task',project)+add('Milestone','milestone',project),plan.map(planRow).join('')||blank('Add your first milestone.'))+(previous.length?`<details class="panel"><summary>Earlier roadmap · ${previous.length}</summary>${entries(previous)}</details>`:'');
 }else if(current==='journal'){
  const minutes=diary.reduce((n,r)=>n+Math.max(0,Number(r.fields?.minutes)||0),0);
  main=panel('Project Diary',log,`<p class="quiet-line">${diary.length} sessions · ${minutes} min recorded</p>${entries(diary)}`);
 }else if(current==='code')main=projectCodeView(project,s);
 else if(current==='photos')main=galleryView(project,s);
 else if(current==='files')main=panel('Files',action('Attach file','attach',project.id,true),files.map(f=>`<div class="tech-file-row"><input class="select-file" type="checkbox" value="${e(f.id)}" aria-label="Select file">${icon('file')}<div><strong>${e(f.name)}</strong><p>${f.blob?'On this device':'No local copy'}</p></div>${action('Open','open-file',f.id)}</div>`).join('')||blank('Attach a document or photo.'));
 else {
  const [types,buttons]={decisions:[['decision','experiment'],add('Experiment','experiment',project)+add('Decision','decision',project)],research:[['research','news-report','link'],action('Research updates','project-research',project.id)+add('Link','link',project)],canvases:[['canvas'],add('New board','canvas',project)]}[current];
  const items=children.filter(x=>types.includes(x.type)||current==='research'&&x.fields?.boardSection==='questions');
  if(current==='canvases'&&source&&!items.includes(source))items.unshift(source);
  main=panel(tabs[current],buttons,entries(items));
 }
 return `<section class="technical-space calm"><header class="page-head tech-header"><div><a class="tech-back" href="#/area/projects">← Projects</a><h1 class="tech-wordmark"><strong class="tech-brand-name">${e(project.title)}</strong></h1></div><div class="actions">${current!=='overview'?action('Edit project','edit',project.id):''}<button class="btn primary" data-action="add" data-area="${e(project.area)}" data-parent="${e(project.id)}">${icon('plus')}Add</button></div></header>
 <nav class="tabs tech-tabs" aria-label="Project pages">${Object.entries(tabs).map(([k,label])=>`<a class="tab ${current===k?'active':''}" ${current===k?'aria-current="page"':''} href="#/record/${e(project.id)}?tab=${k}">${label}</a>`).join('')}</nav>
 <div class="technical-main">${main}</div></section>`;
}
