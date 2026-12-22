import {normalize,APP_STATUSES} from './core.js';
export function classifyMail(mail,applications){
 const text=normalize(`${mail.from||''}\n${mail.subject||''}\n${mail.body||''}`);
 const matches=applications.map(app=>{const company=normalize(app.fields?.company||''),position=normalize(app.fields?.position||'');let score=0;if(company.length>=3&&text.includes(company))score+=5;if(position.length>=3&&text.includes(position))score+=3;const contact=normalize(app.fields?.contact||'');if(contact.includes('@')&&normalize(mail.from).includes(contact))score+=6;return {app,score};}).filter(x=>x.score>=5).sort((a,b)=>b.score-a.score);
 if(!matches.length)return {mail,applicationId:null,status:null,confidence:0,reason:'No application found. Match manually.'};
 if(matches.length>1&&matches[0].score===matches[1].score)return {mail,applicationId:null,status:null,confidence:.3,reason:'Several possible applications.'};
 let status=null,reason='Application matched. Review the outcome.';
 const statuses=[
  ['rejected',/nicht (?:weiter )?berucksichtigen|absage|anderweitig entschieden|not (?:to )?(?:proceed|move forward)|we regret to inform|basvurunuz.{0,30}(?:olumsuz|redded)|basvurunuz reddedildi/,'Explicit rejection found.'],
  ['interview',/einladung.{0,50}vorstellung|invite.{0,50}interview|gorusme.{0,40}davet|vorstellungsgesprach.{0,40}einladen/,'Interview invitation found.'],
  ['offer',/job offer|employment offer|stellenangebot.{0,40}unterbreiten|is teklifi/,'Offer found. Review the terms.'],
  ['received',/eingang.{0,30}bewerbung|bewerbung.{0,40}eingegangen|application.{0,30}(?:received|receipt)|basvurunuz.{0,30}(?:alindi|ulasti)/,'Receipt confirmed. Await a decision.']
 ];
 for(const [value,pattern,why]of statuses)if(pattern.test(text)){status=value;reason=why;break;}
 return {mail,applicationId:matches[0].app.id,status,confidence:status&&matches[0].score>=8?.95:status?.85:.5,reason};
}
export function parseEML(text,name='E-posta'){
 const boundary=text.search(/\r?\n\r?\n/);const headers=(boundary<0?text:text.slice(0,boundary)).replace(/\r?\n[ \t]+/g,' ');const get=name=>headers.match(new RegExp(`^${name}:\\s*(.+)$`,'im'))?.[1]?.trim()||'';
 let body=boundary<0?'':text.slice(boundary).trim();const encoding=get('Content-Transfer-Encoding').toLowerCase();
 if(encoding==='base64'){try{body=new TextDecoder().decode(Uint8Array.from(atob(body.replace(/\s/g,'')),c=>c.charCodeAt(0)));}catch{throw new Error('Could not decode the email.');}}
 else if(encoding==='quoted-printable')body=body.replace(/=\r?\n/g,'').replace(/=([0-9A-F]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
 const date=new Date(get('Date'));return {id:get('Message-ID')||`import:${name}`,from:get('From'),subject:get('Subject')||name,body:body.slice(0,100000),date:Number.isNaN(date.getTime())?null:date.toISOString(),provider:'import'};
}
export function reportDiff(previous,current){const before=new Map((previous||[]).map(x=>[x.mail.id,x]));return current.filter(x=>{const old=before.get(x.mail.id);return !old||old.status!==x.status||old.applicationId!==x.applicationId;});}
