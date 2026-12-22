import {today,validDate,weekStart,daysBetween,normalize,APP_STATUSES,dateLabel} from './core.js';
import {fireNoticeItems} from './fire-protocol.js';

export const stamp=r=>validDate(r.date)?r.date:(r.updatedAt||r.createdAt||'').slice(0,10);
export const latestFirst=(a,b)=>stamp(b).localeCompare(stamp(a))||(b.createdAt||'').localeCompare(a.createdAt||'');
export function resumeStep(p,children){
 const entry=children.filter(x=>x.type==='journal'&&x.nextStep&&!x.deletedAt).sort(latestFirst)[0];
 return (entry&&(!p.nextStep||entry.createdAt>=p.updatedAt)?entry.nextStep:p.nextStep)||'';
}
const pending=r=>!r.deletedAt&&!['done','cancelled','withdrawn','rejected'].includes(r.status);
export function followUpDays(r,records,day=today()){
 if(r.type!=='application'||r.deletedAt||!['sent','received','waiting'].includes(r.status))return 0;
 let since=stamp(r);
 for(const m of records){
  if(m.deletedAt||m.type!=='mail-review'||m.fields?.applicationId!==r.id)continue;
  if(m.fields.reviewState==='review')return 0;
  if(stamp(m)>since)since=stamp(m);
 }
 if(r.fields?.lastFollowUp>since)since=r.fields.lastFollowUp;
 return validDate(since)?Math.max(0,daysBetween(since,day)):0;
}
export function dailyBriefing(records,day=today()){
 const rows=records.filter(r=>!r.deletedAt),items=[],alerts=fireNoticeItems(rows,day);
 const workouts=new Set(rows.filter(r=>r.type==='health'&&r.fields?.trained&&r.date>=weekStart(day)&&r.date<=day).map(r=>r.date));
 for(const r of rows.filter(pending)){
  if(['task','shopping','event','milestone','topic'].includes(r.type)){
   const when=r.due||(r.type==='event'?r.date:null);
   if(!validDate(when))continue;
   const d=daysBetween(day,when);
   if(d>7||d<0&&r.type==='event')continue;
   items.push({record:r,rank:d<=0?0:d<=1?2:4,when,label:d<0?'Overdue · '+dateLabel(when):d===0?'Today':d===1?'Tomorrow':dateLabel(when)});
  }
  if(r.type==='application'){
   const n=followUpDays(r,rows,day);
   if(n>=14)items.push({record:r,rank:5,when:stamp(r),label:'Follow up · '+n+' days'});
  }
  if(r.type==='project'&&!['Completed','Tamamlandı'].includes(r.fields?.stage)){
   const last=rows.filter(x=>x.parentId===r.id&&!x.fields?.minihubPreviousPlan).reduce((max,x)=>stamp(x)>max?stamp(x):max,stamp(r));
   if(validDate(last)&&daysBetween(last,day)>=7)items.push({record:r,rank:6,when:last,label:'Resume · '+daysBetween(last,day)+' days since entry'});
  }
 }
 for(const a of alerts)items.push({record:a.record,rank:a.important||a.due&&a.due<=day?1:3,when:a.due||'9999',label:'Fire · review'});
 items.sort((a,b)=>a.rank-b.rank||a.when.localeCompare(b.when));
 return {items,workouts:workouts.size,alerts:alerts.length};
}

function spending(rows,q,day){
 const months=Math.min(120,Math.max(1,Number(q.match(/(\d{1,3})\s*(?:ay|month)/)?.[1])||(/three|uc ay/.test(q)?3:1)));
 const first=new Date(day.slice(0,7)+'-01T12:00Z');first.setUTCMonth(first.getUTCMonth()-months+1);
 const from=first.toISOString().slice(0,10),byUnit=new Map(),sources=[];
 for(const r of rows){
  if(r.type!=='transaction'||!['Gider','Expense'].includes(r.fields?.kind)||!validDate(r.date)||r.date<from||r.date>day)continue;
  const {amount,currency,category}=r.fields,unit=currency||'EUR',key=category?.trim()||'Uncategorised';
  const cents=Math.round(Number(amount)*100);if(!Number.isSafeInteger(cents)||cents<=0)continue;
  if(!byUnit.has(unit))byUnit.set(unit,new Map());
  const m=byUnit.get(unit);m.set(key,(m.get(key)||0)+cents);sources.push(r);
 }
 const lines=[...byUnit].map(([unit,map])=>{const [key,sum]=[...map].sort((a,b)=>b[1]-a[1])[0];return `${unit} · ${key} leads with ${(sum/100).toFixed(2)} of ${([...map.values()].reduce((a,b)=>a+b,0)/100).toFixed(2)}`;});
 return {summary:`Lokal ledger · ${from} – ${day} (Excel excluded)\n${lines.join('\n')||'No recorded expenses.'}`,sources};
}
export function recall(records,query,day=today()){
 const rows=records.filter(r=>!r.deletedAt).sort(latestFirst),q=normalize(query);
 const result=(summary,sources)=>({summary:sources.length?summary:'No matching records on this device.',sources});
 if(/spend|spent|expense|harca|gider|masraf|parayi/.test(q))return spending(rows,q,day);
 if(/basvur|application|interview|mulakat|gorusme|bewerbung/.test(q)){
  const all=rows.filter(x=>x.type==='application');
  const stale=/unanswered|no reply|cevap|donus|yanit|follow.up/.test(q);
  const hits=all.filter(x=>stale?followUpDays(x,rows,day)>=14:/interview|mulakat|gorusme/.test(q)?x.status==='interview':/reject|redde/.test(q)?x.status==='rejected':true);
  const counts=Object.entries(APP_STATUSES).map(([k,v])=>[v,hits.filter(r=>r.status===k).length]).filter(x=>x[1]).map(([k,n])=>k+' · '+n);
  return result((stale?'Waiting 14+ days · ':'')+counts.join('   '),hits);
 }
 if(/uncertain|confus|question|struggl|anlamad|tekrar|soru|zorlan|review topic/.test(q)){
  const courses=rows.filter(r=>r.type==='course'),terms=[...new Set(courses.map(r=>r.fields?.semesterStart).filter(x=>validDate(x)&&x<=day))].sort().reverse();
  const prior=/last (?:term|semester)|gecen|onceki/.test(q);
  if(prior&&terms.length<2)return {summary:'Set the term start dates on at least two courses to identify the previous term.',sources:courses};
  const chosen=courses.filter(c=>!prior||c.fields?.semesterStart===terms[1]);
  const hits=rows.filter(r=>['topic','task'].includes(r.type)&&r.area==='courses'&&(r.fields?.question||r.markers?.some(m=>m.includes('?')))&&(!prior||chosen.some(c=>c.id===r.parentId)));
  return result(hits.length+' open study questions'+(prior?' · term starting '+terms[1]:''),hits);
 }
 const project=rows.filter(r=>r.type==='project'&&q.includes(normalize(r.title))).sort((a,b)=>b.title.length-a.title.length)[0];
 const scope=project?rows.filter(r=>r.parentId===project.id):rows;
 if(/karar|decision|decid|neden|why|secti/.test(q)){
  const hits=scope.filter(r=>r.type==='decision');
  return result(hits.map(r=>r.title+' — '+(r.fields?.reason||r.body||'Reason unrecorded')).slice(0,4).join('\n'),hits);
 }
 if(/target|goals?|hedef|amac/.test(q)){
  const hits=scope.filter(r=>r.fields?.goal||r.fields?.purpose||r.fields?.success);
  if(project)hits.unshift(project);
  return result(hits.slice(0,4).map(r=>r.title+' · '+(r.fields?.goal||r.fields?.purpose||r.fields?.success||r.body||'')).join('\n'),hits);
 }
 if(project){
  const diary=scope.filter(r=>r.type==='journal'),step=resumeStep(project,scope);
  return result([project.title,diary[0]?.body||diary[0]?.title||project.body,step?'Next · '+step:''].filter(Boolean).join('\n'),[project,...diary,...scope.filter(r=>r.type!=='journal')]);
 }
 const words=q.split(/[^\p{L}\d]+/u).filter(w=>w.length>=3&&!['the','what','where','and','with','how','bir','icin','hangi','neden','kadar','son','var','bana','mi'].includes(w));
 const hits=rows.map(r=>{const text=normalize([r.title,r.body,r.nextStep,...Object.values(r.fields||{}).filter(x=>typeof x==='string')].join(' '));return [r,words.filter(w=>text.includes(w)).length];}).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
 return result(hits.length+' matching records',hits);
}
export function boardDraft(board){
 const {nodes=[],edges=[]}=board.fields?.canvas||{};
 const list=nodes.filter(n=>n.text?.trim()),byId=new Map(list.map(n=>[n.id,n]));
 if(!list.length)throw Error('Add an idea to the board first.');
 const incoming=new Map(),out=new Set();
 for(const edge of edges){
  if(!byId.has(edge.from)||!byId.has(edge.to))continue;
  out.add(edge.from);
  if(!incoming.has(edge.to))incoming.set(edge.to,[]);
  incoming.get(edge.to).push(byId.get(edge.from).text+(edge.label?' — '+edge.label:''));
 }
 const root=list.find(n=>!incoming.has(n.id))||list[0],groups={milestones:[],tasks:[],materials:[],questions:[]};
 for(const n of list){
  if(n===root)continue;
  const t=n.text.replace(/\s+/g,' ').trim(),key=/\?|research|arastir|incele|compare/.test(normalize(t))?'questions':/material|materialien|tool|malzeme|parca|sat[in]+ al|ekipman|equipment|components?/.test(normalize(t))?'materials':out.has(n.id)||!incoming.has(n.id)?'milestones':'tasks';
  groups[key].push(t);
 }
 const context=list.flatMap(n=>(incoming.get(n.id)||[]).map(parent=>parent+' → '+n.text)).join('\n');
 return {title:board.title,purpose:root.text,context,...Object.fromEntries(Object.entries(groups).map(([key,v])=>[key,v.join('\n')]))};
}
export function boardRecords(board,draft,uid){
 const project={id:uid(),type:'project',title:draft.title.trim(),area:'projects',date:today(),body:draft.context,fields:{purpose:draft.purpose,stage:'Planning',sourceCanvasId:board.id,sourceCanvasRevision:board.revision}};
 const children=[];
 for(const [key,type] of Object.entries({milestones:'milestone',tasks:'task',materials:'note',questions:'note'})){
  for(const text of String(draft[key]||'').split('\n').map(s=>s.trim()).filter(Boolean)){
   children.push({id:uid(),type,area:'projects',parentId:project.id,title:text.slice(0,300),body:text.length>300?text:'',date:today(),status:type==='note'?undefined:'open',fields:{order:children.length+1,boardSection:key}});
  }
 }
 project.nextStep=children.find(x=>x.type==='task')?.title||children[0]?.title||'';
 return [project,...children];
}
