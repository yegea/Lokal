// Explicitly pack only the static browser application. No private data directory or Windows services.
import {readFileSync as read,writeFileSync as write,mkdirSync,readdirSync,lstatSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {join,extname} from 'node:path';
const staticDir='public',assets={};
const types={'.html':'text/html; charset=UTF-8','.css':'text/css; charset=UTF-8','.js':'text/javascript; charset=UTF-8','.mjs':'text/javascript; charset=UTF-8','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.ico':'image/x-icon','.txt':'text/plain; charset=UTF-8'};
for(const entry of readdirSync(staticDir,{recursive:true})){
 const file=join(staticDir,entry),meta=lstatSync(file),relative=entry.replaceAll('\\','/');
 if(meta.isDirectory())continue;
 if(!meta.isFile()||!types[extname(relative)]||!/^((src|assets|vendor)\/[a-z0-9._-]+|index\.html|app\.css|manifest\.webmanifest|sw\.js)$/i.test(relative))throw Error('Unexpected public path');
 const body=read(file);
 if(/sk-(?:proj-)?[A-Za-z0-9_-]{34,}|[A-Za-z]:\\Users\\[^\\/]+|"legacyDefaults"\s*:/.test(body.toString()))throw Error('Check source '+relative);
 assets['/'+relative]=[types[extname(relative)],gzipSync(body,{level:9}).toString('base64')];
}
const source=read('access-server.mjs','utf8')+'\n'+read('community.mjs','utf8').replace(/^import .*from '\.\.\/access-server\.mjs';/m,'')+'\nconst assets='+JSON.stringify(assets)+';\n'+read('entry.mjs','utf8');
mkdirSync('dist/server',{recursive:true});write('dist/server/index.js',source);
console.log('Bundled '+Object.keys(assets).length+' client assets and shared endpoint');
