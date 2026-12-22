import {activeSession,verifyAccess} from '../access-server.mjs';

function memberAccess(db) {
  return {
    password(actor) {
      return db.prepare('SELECT salt,verifier FROM lokal_passwords WHERE actor=?').bind(actor).first();
    },
    create(actor,salt,verifier) {
      return db.prepare('INSERT OR IGNORE INTO lokal_passwords(actor,salt,verifier) VALUES(?,?,?)')
        .bind(actor,salt,verifier).run();
    },
    session(actor,key) {
      return db.prepare('SELECT scope,expires FROM lokal_sessions WHERE actor=? AND id=?')
        .bind(actor,key).first();
    },
    async issue(actor,key,scope,expires) {
      await db.prepare('DELETE FROM lokal_sessions WHERE expires<=?').bind(Date.now()).run();
      await db.prepare('INSERT INTO lokal_sessions(id,actor,scope,expires) VALUES(?,?,?,?)')
        .bind(key,actor,scope,expires).run();
    },
    touch(actor,key,expires) {
      return db.prepare('UPDATE lokal_sessions SET expires=? WHERE actor=? AND id=? AND expires>?')
        .bind(expires,actor,key,Date.now()).run();
    },
    end(actor,key) {
      return db.prepare('DELETE FROM lokal_sessions WHERE actor=? AND id=?').bind(actor,key).run();
    }
  };
}

const supportsLock = kind => kind==='project'||kind==='documents';
// Existing collaborative areas predate the flag and keep their original lock.
function locked(room) {
  if (!supportsLock(room.kind)) return false;
  return room.payload ? JSON.parse(room.payload).locked!==false : room.unlocked!==1;
}
function setLock(input,kind,data,creating=false) {
  if (input.locked!==undefined && (typeof input.locked!=='boolean'||(input.locked && !supportsLock(kind)))) fail(400,'Invalid lock preference.');
  if (creating || input.locked!==undefined) data.locked=supportsLock(kind)&&input.locked===true;
}

// Only allowlisted collaborative content enters these tables. Never accept a Lokal backup.
const roles=['viewer','contributor','editor'];
const kinds=['project','documents','calendar','shopping','tasks'];
const actions={
 project:['task','milestone','journal'],documents:['folder'],calendar:['event'],shopping:['shopping'],tasks:['task']
};
const bytes=24*1024*1024;
const idPattern=/^[\w-]{1,100}$/;
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
function fail(status,message){throw Object.assign(Error(message),{status});}
function required(v,max=180,optional=false){
 if(typeof v!=='string'||v.length>max||(!optional&&!v.trim()))fail(400,'Check the text and length.');
 return v.trim();
}
function date(value){
 if(!value)return '';
 if(!/^\d{4}-\d\d-\d\d$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)fail(400,'Choose a valid date.');
 return value;
}
function permissions(data){
 const audience=data.audience||'selected';
 if(!['selected',...roles].includes(audience))fail(400,'Choose a sharing role.');
 if(!Array.isArray(data.grants)||data.grants.length>50)fail(400,'Check the member list.');
 const grants=data.grants.map(g=>{
  const address=required(g.email,254).toLowerCase();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)||!roles.includes(g.role))fail(400,'Check the email and role.');
  return {email:address,role:g.role};
 });
 if(new Set(grants.map(x=>x.email)).size!==grants.length)fail(400,'A member appears twice.');
 return {audience,grants:JSON.stringify(grants)};
}
function access(room,user){
 if(room.owner===user.id)return 'owner';
 const grant=JSON.parse(room.grants).find(g=>g.email===user.email);
 return grant?.role||(roles.includes(room.audience)?room.audience:null);
}
function details(room,user,full=false){
 const role=access(room,user);
 if(!role)return null;
 const {id,title,kind,updated,version}=room;
 const protectedRoom=locked(room);
 if(!full&&protectedRoom)return {id,kind,role,updated,locked:true};
 return {id,title,kind,role,updated,version,...(full?JSON.parse(room.payload):{}),locked:protectedRoom,...(full&&role==='owner'?{grants:JSON.parse(room.grants),audience:room.audience}:{})};
}
function item(input,kind,author){
 if(!actions[kind].includes(input.type))fail(400,'This record type is private.');
 const when=date(input.date);
 const folder=input.type==='folder';
 if(folder&&input.colour&&!['Honey','Sage','Sky','Lilac','Coral','Slate'].includes(input.colour))fail(400,'Choose a folder colour.');
 if(input.type==='event'&&!when)fail(400,'Events need a date.');
 return {id:crypto.randomUUID(),title:required(input.title,300),type:input.type,date:when,...(folder?{colour:input.colour||'Honey'}:{}),
  note:required(input.note||'',5000,true),next:required(input.next||'',500,true),author,done:input.done===true};
}
function serialize(data){
 const raw=JSON.stringify(data);
 if(new TextEncoder().encode(raw).length>1200000)fail(413,'This shared space is full. Start another space.');
 return raw;
}
function activity(data,author,action){
 data.activity.unshift({author,action,date:new Date().toISOString()});
 data.activity.length=Math.min(data.activity.length,100);
}
async function run(request,env){
 const actor=request.headers.get('oai-authenticated-user-id'),email=(request.headers.get('oai-authenticated-user-email')||'').trim().toLowerCase();
 if(!actor)fail(401,'Sign in to Lokal.');
 const user={id:actor,email},author=email.split('@')[0]||'Member';
 const url=new URL(request.url),[root,id,attachment,fileId,more]=url.pathname.slice(1).split('/');
 if(root!=='community'||more||id&&!idPattern.test(id))fail(404,'Not found.');
 const get=request.method==='GET';
 if(get&&id==='me')return reply({id:actor,email});
 if(request.headers.get('X-Lokal-Actor')!==actor)fail(403,'Account changed. Reopen Lokal.');
 if(!get&&(request.method!=='POST'||!['application/json','application/octet-stream'].includes(request.headers.get('Content-Type'))||request.headers.get('Origin')!==url.origin))fail(403,'Open this action in Lokal.');
 const db=env.DB;
 const repository=memberAccess(db);
 const token=request.headers.get('X-Lokal-Access');
 if(id==='access'&&!attachment){
  let body;
  if(!get){
   if(request.headers.get('Content-Type')!=='application/json'||Number(request.headers.get('content-length'))>1024)fail(400,'Invalid lock request.');
   const raw=await request.text();
   if(raw.length>1024)fail(400,'Invalid lock request.');
   try{body=JSON.parse(raw);}catch{fail(400,'Invalid lock request.');}
  }
  const [status,result]=await verifyAccess(repository,actor,token,body);
  return reply(result,status);
 }
 const session=await activeSession(repository,actor,token);
 if(!session){
  const response=reply({error:'Unlock Lokal again.'},401);
  response.headers.set('X-Lokal-Locked','1');
  return response;
 }
 if(get&&!id){
  const found=await db.prepare("SELECT id,owner,kind,title,updated,version,grants,audience,json_type(payload,'$.locked')='false' AS unlocked FROM shared_spaces WHERE owner=? OR audience!='selected' OR EXISTS(SELECT 1 FROM json_each(grants) AS g WHERE json_extract(g.value,'$.email')=?) ORDER BY updated DESC").bind(actor,email).all();
  return reply({spaces:found.results.map(row=>details(row,user)).filter(Boolean)});
 }
 const room=id?await db.prepare('SELECT * FROM shared_spaces WHERE id=?').bind(id).first():null;
 if(id&&(!room||!access(room,user)))fail(404,'Space unavailable or access withdrawn.');
 const area=room&&locked(room)?'space:'+room.id:'';
 if(area&&(session.scope!==area||request.headers.get('X-Lokal-View')!==area)){
  return reply({error:'Unlock this space.',area},423);
 }
 const uploading=!get&&attachment==='files';
 if(attachment&&attachment!=='files')fail(404,'Not found.');
 if(get&&!attachment)return reply(details(room,user,true));
 const max=uploading?bytes:1200000;
 if(Number(request.headers.get('content-length'))>max)fail(413,'File too large.');
 let input={};
 if(!get&&!uploading){
  const raw=await request.text();if(raw.length>max)fail(413,'Request too large.');
  try{input=JSON.parse(raw);}catch{fail(400,'Invalid request.');}
 }
 const timestamp=new Date().toISOString();
 if(!id){
  if(!kinds.includes(input.kind)||!Array.isArray(input.items)||input.items.length>500)fail(400,'Choose a shared area and up to 500 items.');
  const security=permissions(input),key=crypto.randomUUID();
  const data={items:input.items.map(v=>item(v,input.kind,author)),activity:[]};
  setLock(input,input.kind,data,true);
  activity(data,author,'Created space');
  const args=[key,user.id,required(input.title),input.kind,security.audience,security.grants,1,timestamp,serialize(data)];
  await db.prepare('INSERT INTO shared_spaces(id,owner,title,kind,audience,grants,version,updated,payload) VALUES(?,?,?,?,?,?,?,?,?)').bind(...args).run();
  return reply({id:key},201);
 }
 const role=access(room,user),owner=role==='owner',edit=owner||role==='editor',data=JSON.parse(room.payload);
 if(get){
  const file=data.items.find(x=>x.id===fileId&&x.type==='file');
  if(!file)fail(404,'File unavailable.');
  const blob=await env.BUCKET.get(room.id+'/'+file.id);
  if(!blob)fail(404,'File unavailable.');
  return new Response(blob.body,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.title).replaceAll("'","%27"),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
 }
 if(role==='viewer')fail(403,'Read-only access.');
 const version=uploading?Number(request.headers.get('X-Lokal-Version')):input.version;
 if(version!==room.version)fail(409,'Someone updated this space. Refresh and review their changes before saving.');
 let addedKey;
 if(uploading){
  if(!['project','documents'].includes(room.kind))fail(403,'Files require a project or document space.');
  const name=required(decodeURIComponent(request.headers.get('X-Lokal-Name')||''),250);
  if(/[\x00-\x1f\\/]/.test(name))fail(400,'Invalid file name.');
  const folder=request.headers.get('X-Lokal-Folder')||'';
  if(folder&&!data.items.some(x=>x.type==='folder'&&x.id===folder))fail(400,'Choose a folder.');
  const buffer=await request.arrayBuffer();
  if(buffer.byteLength>bytes)fail(413,'Maximum file size is 24 MB.');
  const file={id:crypto.randomUUID(),title:name,type:'file',folder,size:buffer.byteLength,author,date:timestamp.slice(0,10)};
  data.items.push(file);activity(data,author,'Uploaded '+name);
  serialize(data);addedKey=room.id+'/'+file.id;await env.BUCKET.put(addedKey,buffer);
 }else if(input.action==='access'&&owner){
  setLock(input,room.kind,data);
  Object.assign(room,permissions(input));activity(data,author,'Changed access');
 }else if(input.action==='add'){
  const newItem=item(input.item,room.kind,author);
  data.items.push(newItem);activity(data,author,'Added '+newItem.title);
 }else if(input.action==='toggle'&&edit){
  const target=data.items.find(x=>x.id===input.id&&['task','milestone','shopping'].includes(x.type));
  if(!target)fail(400,'Choose a task.');
  target.done=!target.done;activity(data,author,(target.done?'Completed ':'Reopened ')+target.title);
 }else if(input.action==='edit'&&edit){
  const target=data.items.find(x=>x.id===input.id&&x.type!=='file');
  if(!target)fail(400,'Choose an entry.');
  const replacement=item({...input.item,colour:input.item.colour||target.colour,type:target.type,done:target.done},room.kind,author);
  Object.assign(target,replacement,{id:input.id,author:target.author});
  activity(data,author,'Edited '+target.title);
 }else if(input.action==='remove'&&owner){
  const target=data.items.find(x=>x.id===input.id);
  if(!target||data.items.some(x=>x.folder===input.id))fail(400,'Choose an entry or an empty folder.');
  data.items=data.items.filter(x=>x.id!==input.id);activity(data,author,'Removed '+target.title);
  if(target.type==='file')input.removeKey=room.id+'/'+target.id;else input.removeKey=null;
 }else fail(403,'This action requires different permissions.');
 const update=await db.prepare('UPDATE shared_spaces SET audience=?,grants=?,payload=?,version=version+1,updated=? WHERE id=? AND version=?').bind(room.audience,room.grants,serialize(data),timestamp,id,version).run();
 if(!update.meta.changes){if(addedKey)await env.BUCKET.delete(addedKey);fail(409,'A newer version exists. Refresh and try again.');}
 if(input.action==='remove'&&input.removeKey)await env.BUCKET.delete(input.removeKey);
 return reply({id,version:version+1});
}
export async function community(request,env){
 try{return await run(request,env);}catch(err){return reply({error:err.status?err.message:'Could not save or load this space. Try refreshing.'},err.status||500);}
}
