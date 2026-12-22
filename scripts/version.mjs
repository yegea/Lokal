import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const swURL=new URL('../sw.js',import.meta.url),source=await readFile(swURL,'utf8'),shell=source.match(/const SHELL=\[([\s\S]*?)\];/)[1],hash=createHash('sha256');
for(const [,path] of shell.matchAll(/'([^']+)'/g)){if(path==='./')continue;hash.update(path);hash.update(await readFile(new URL('../'+path.replace(/^\.\//,''),import.meta.url)));}
const version='lokal-app-'+hash.digest('hex').slice(0,16),updated=source.replace(/const CACHE='[^']+';/,`const CACHE='${version}';`);if(updated!==source)await writeFile(swURL,updated);console.log('Offline cache version '+version);
