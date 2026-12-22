import './version.mjs';
import {copyFileSync,mkdirSync,readFileSync as read,writeFileSync as write,readdirSync,lstatSync} from 'node:fs';
import {dirname,join} from 'node:path';
const folder='.local/site';
const config=JSON.parse(read(join(folder,'.openai/hosting.json'),'utf8'));
if(!/^appgprj_[\w]+$/.test(config.project_id))throw Error('Missing Site ID');
write(join(folder,'.openai/hosting.json'),JSON.stringify({project_id:config.project_id,d1:'DB',r2:'BUCKET'},null,2)+'\n');
write(join(folder,'.gitignore'),'dist/\n');
const list=['index.html','manifest.webmanifest','app.css','sw.js',...['src','assets','vendor'].flatMap(dir=>readdirSync(dir).map(name=>dir+'/'+name))];
for(const file of list){
 if(!lstatSync(file).isFile())throw Error('Unexpected path '+file);
 const out=join(folder,'public',file);
 mkdirSync(dirname(out),{recursive:true});copyFileSync(file,out);
}
copyFileSync('access-server.mjs',join(folder,'access-server.mjs'));
for(const name of ['community.mjs','entry.mjs','build.mjs','drizzle/0000_lokal_spaces.sql','drizzle/0001_lokal_lock.sql']){
 const out=join(folder,name);mkdirSync(dirname(out),{recursive:true});copyFileSync(join('hosting',name),out);
}
console.log('Prepared private web edition.');
