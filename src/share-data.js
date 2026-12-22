export const spaceNames={project:'Project',documents:'Documents',tasks:'To-do list',shopping:'Shopping list',calendar:'Calendar'};
export function selectProject(project,records,chosen){
 if(project?.area!=='projects'||project.type!=='project'||project.deletedAt)throw Error('Choose a personal project.');
 const items=records.filter(r=>!r.deletedAt&&r.area==='projects'&&r.parentId===project.id&&['task','milestone','journal'].includes(r.type)&&chosen.has(r.id)).map(r=>({
  type:r.type,title:r.title,done:r.status==='done',date:r.due||r.date||'',note:r.type==='journal'?r.body||'':'',next:r.type==='journal'?r.nextStep||'':''
 }));
 return {kind:'project',title:project.title,items};
}
export function parseGrants(text){
 const grants=text.split(/[\n,]+/).map(x=>x.trim()).filter(Boolean).map(line=>{
  const [addr,role='viewer',more]=line.toLowerCase().split(/\s+/);
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)||more||!['viewer','contributor','editor'].includes(role))throw Error('Use one email and a role per line, e.g. person@example.org editor.');
  return {email:addr,role};
 });
 if(new Set(grants.map(g=>g.email)).size!==grants.length)throw Error('Only one role per person.');
 return grants;
}
