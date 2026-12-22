import {desktopGuard} from './windows-access.mjs';
import http from 'node:http';
import https from 'node:https';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, relative, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {createLocalBackupHandler} from './local-backup-server.mjs';
import {createLocalAIHandler,loadLocalAIKey} from './local-ai-server.mjs';
import {SubscriptionAI} from './subscription-ai.mjs';
import {createFinanceWorkbookHandler} from './finance-workbooks-server.mjs';
import {createFireBridgeHandler} from './fire-bridge-server.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
// A signed Windows release runs in a versioned directory. Its data, password,
// mail queue and Excel files always stay at the original installation root.
const home = process.env.LOKAL_WINDOWS_HOME || root;
const homeURL = pathToFileURL(resolve(home,'server.mjs'));
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json', '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml', '.png':'image/png', '.woff2':'font/woff2' };
const allowed = new Set(['index.html', 'app.css', 'manifest.webmanifest', 'sw.js']);
const localBackup=createLocalBackupHandler({directory:resolve(home,'.local',process.env.LOKAL_TEST==='1'?'test-user-data-'+process.pid:'user-data')});
const fireBridge=createFireBridgeHandler({directory:resolve(home,'.local',process.env.LOKAL_TEST==='1'?'test-fire-'+process.pid:'fire')});
const subscription=process.env.LOKAL_TEST==='1'?null:new SubscriptionAI({directory:resolve(home,'.local/subscription-jobs')});
const localAI=createLocalAIHandler({apiKey:await loadLocalAIKey(homeURL,{test:process.env.LOKAL_TEST==='1'}),subscription});
const financeWorkbooks=createFinanceWorkbookHandler({directory:resolve(home,'.local',process.env.LOKAL_TEST==='1'?'test-finance-workbooks-'+process.pid:'finance-workbooks'),...(process.env.LOKAL_TEST==='1'?{launch:async()=>{throw Object.assign(Error('Excel is disabled during testing.'),{status:503});}}:{})});
const authorize = desktopGuard(resolve(home,'.local',process.env.LOKAL_TEST==='1'?'test-lock-'+process.pid:'lock'));
export async function handler(req, res, updates) {
  try {
    const requestURL=new URL(req.url,'http://localhost');
    if (requestURL.pathname.startsWith('/api/') && !await authorize(req,res,requestURL.pathname)) return;
    if (updates && requestURL.pathname==='/api/windows-updates') {
      if (req.method==='POST' && req.headers['x-lokal-client']==='desktop') await updates.check();
      else if (req.method!=='GET') { res.writeHead(405); return res.end(); }
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
      return res.end(JSON.stringify(updates.status()));
    }
    if(requestURL.pathname.startsWith('/api/local-backup/'))return await localBackup(req,res,requestURL);
    if(requestURL.pathname.startsWith('/api/fire/'))return await fireBridge(req,res,requestURL);
    if(requestURL.pathname.startsWith('/api/local-ai/'))return await localAI(req,res,requestURL);
    if(requestURL.pathname.startsWith('/api/finance-workbooks'))return await financeWorkbooks(req,res,requestURL);
    if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405); return res.end(); }
    const url = new URL(req.url, 'http://localhost');
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
    if(path==='/local-context/minihub'||path.startsWith('/local-context/minihub/files/')){
      if (!await authorize(req,res,path)) return;
      if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)){res.writeHead(404);return res.end();}
      const localOrigin=new URL((req.socket.encrypted?'https://':'http://')+req.headers.host);
      if(!['127.0.0.1','localhost','[::1]'].includes(localOrigin.hostname)||(req.headers.origin&&new URL(req.headers.origin).origin!==localOrigin.origin)||(req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site']))){res.writeHead(403);return res.end();}
      if(path.startsWith('/local-context/minihub/files/')){
        const name=path.slice('/local-context/minihub/files/'.length),context=JSON.parse(await readFile(new URL('./data/minihub-context.json',homeURL),'utf8'));
        if(!/^[a-zA-Z0-9._-]+$/.test(name)||!context.attachments?.some(file=>file.name===name)){res.writeHead(404);return res.end();}
        const bytes=await readFile(new URL('./data/minihub-files/'+name,homeURL));res.writeHead(200,{'Content-Type':'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});return res.end(req.method==='HEAD'?undefined:bytes);
      }
      const bytes=await readFile(new URL('./data/minihub-context.json',homeURL));res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(req.method==='HEAD'?undefined:bytes);
    }
    if (path === '/') path = '/index.html';
    const target = resolve(root, '.' + path);
    const rel = relative(root, target).replaceAll('\\', '/');
    if (isAbsolute(rel) || rel.startsWith('../') || !((allowed.has(rel)) || /^(src|assets|vendor)\//.test(rel) || (process.env.LOKAL_TEST==='1'&&/^tests\//.test(rel))) || rel.split('/').some(s => s.startsWith('.'))) {
      res.writeHead(404); return res.end('Not found');
    }
    if (!(await stat(target)).isFile()) { res.writeHead(404); return res.end(); }
    let bytes = await readFile(target);
    if (updates && rel==='index.html') {
      const version=updates.current.version;
      bytes=Buffer.from(bytes.toString('utf8')
        .replace('<html lang="en">',`<html lang="en" data-windows-version="${version}">`)
        .replace('boot.js?locks=2','boot.js?locks=2&windows='+version)
        .replace(/(\.\/(?:[\w./-]+\.css))"/g,`$1?windows=${version}"`));
    }
    res.writeHead(200, {
      'Content-Type': types[extname(target)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'SAMEORIGIN',
      'Content-Security-Policy': "default-src 'self'; script-src 'self' https://accounts.google.com; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self' https://api.openai.com https://www.googleapis.com https://gmail.googleapis.com https://graph.microsoft.com https://login.microsoftonline.com https://oauth2.googleapis.com; frame-src 'self' https://accounts.google.com; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'"
    });
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch (error) {
    res.writeHead(error.code === 'ENOENT' ? 404 : 500); res.end('Could not open file');
  }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
const server = process.env.TLS_CERT && process.env.TLS_KEY
  ? https.createServer({ cert: await readFile(process.env.TLS_CERT), key: await readFile(process.env.TLS_KEY) }, handler)
  : http.createServer(handler);
server.listen(port, host, () => {
  process.stdout.write(`Lokal is ready at ${process.env.TLS_CERT ? 'https' : 'http'}://${host}:${port}\n`);
  if (!process.env.TLS_CERT) process.stdout.write('iPhone installation requires a trusted HTTPS address. This address is for local use on this computer.\n');
});
}
