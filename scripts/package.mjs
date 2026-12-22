import './version.mjs';
import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const output=resolve('.local/pwa-release');await mkdir(output,{recursive:true});
for(const name of['index.html','app.css','manifest.webmanifest','sw.js','src','assets','vendor'])await cp(resolve(name),resolve(output,name),{recursive:true});
for (const name of ['src/minihub.js','src/account.js']) {
 const source=await readFile(resolve(output,name),'utf8');
 if(/"legacyDefaults"\s*:|sk-(?:proj-)?[A-Za-z0-9_-]{32,}|[A-Za-z]:\\Users\\[^\\/]+/i.test(source))throw Error('Check for private data in '+name);
}
await writeFile(resolve(output,'DEPLOY.txt'),'Static application files for an HTTPS host. Records stay in this browser. Automatic device synchronization is unavailable.');
console.log('Static application files ready at '+output);
