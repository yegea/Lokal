import {readdir,readFile,access} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
const files=[];for(const folder of['src','scripts','tests','hosting']){try{for(const name of await readdir(folder))if(/\.m?js$/.test(name))files.push(join(folder,name));}catch{}}
files.push('access-server.mjs','windows-access.mjs','server.mjs','local-backup-server.mjs','local-ai-server.mjs','subscription-ai.mjs','finance-workbooks-server.mjs','fire-bridge-server.mjs','sw.js');let failed=false;for(const file of files){const r=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});if(r.status!==0){console.error(file+'\n'+r.stderr);failed=true;}}
const sw=await readFile('sw.js','utf8');const shell=sw.match(/const SHELL=\[([\s\S]*?)\];/)[1];for(const [,path]of shell.matchAll(/'([^']+)'/g)){if(path==='./')continue;try{await access(path);}catch{console.error('Missing offline asset '+path);failed=true;}}
const manifest=JSON.parse(await readFile('manifest.webmanifest','utf8'));for(const icon of manifest.icons)await access(icon.src);
if(failed)process.exit(1);console.log(files.length+' source files and the offline file list passed validation.');
