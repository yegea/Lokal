// Stable loopback launcher, installed once. Only verified, local program files
// can become the request handler. The app itself owns the authenticated APIs.
import {createServer} from 'node:http';
import {resolve, join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {readBounded, inspectRelease, checkSource, WindowsUpdates} from './windows-updates.mjs';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

export function windowsServer(updates,port) {
  const clients = new Set();
  const installation = createHash('sha256').update(updates.home.toLowerCase()).digest('hex');
  let active = 0, opening;
  return createServer(async (req,res)=>{
    if (req.headers.host !== '127.0.0.1:'+(port || req.socket.localPort) ||
        (req.headers.origin && req.headers.origin !== 'http://'+req.headers.host) ||
        (req.headers['sec-fetch-site'] && !['same-origin','none'].includes(req.headers['sec-fetch-site']))) {
      res.writeHead(403);return res.end();
    }
    const path = req.url.split('?')[0];
    if (path==='/manifest.webmanifest') res.setHeader('X-Lokal-Install',installation);
    if (path === '/windows-session' && req.method==='GET' && req.headers.accept==='text/event-stream') {
      // A stream closes with the tab, including while the device is idle.
      // No timer can decide that an open, unfinished form is safe to reload.
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});
      clients.add(res);
      res.on('close',()=>clients.delete(res));
      res.write(': open\n\n');
      return;
    }
    try {
      if ((path==='/' || path==='/index.html') && req.method==='GET' && !clients.size && !active) {
        opening ||= updates.check().then(()=>{
          if (!clients.size && !active) updates.activate();
        }).finally(()=>{opening=null;});
      }
      if (opening) await opening;
      active++;
      try { await updates.current.handler(req,res,updates); }
      finally { active--; }
    } catch { if (!res.headersSent) res.writeHead(503); res.end(); }
  });
}

export async function desktopCommand(command) {
  const home=resolve(import.meta.dirname,'..');
  process.env.LOKAL_WINDOWS_HOME = home;
  if (command==='verify') {
    const file = process.argv[3] ? checkSource(process.argv[3]) : join(home,'Lokal-Windows.base');
    const info = inspectRelease(await readBounded(file),await readFile(join(home,'lokal-release.pub')));
    console.log(info.version);
  } else {
    const manager = new WindowsUpdates(home);
    const current = await manager.start();
    if (command==='serve') {
      const port=Number(process.env.PORT||4173);
      windowsServer(manager,port).listen(port,'127.0.0.1',()=>console.log('Lokal Windows '+current.version));
    } else if (command==='radar' || command==='fire-bridge') {
      const file = join(current.directory,'scripts',command+'.mjs');
      // The service imports radar as a library during startup. Run its CLI in
      // a fresh module graph so the already-cached copy cannot skip main().
      const args=process.argv.slice(process.argv[1]===import.meta.filename?3:2);
      const job=spawnSync(process.execPath,[file,...args],{windowsHide:true,stdio:'inherit'});
      if (job.error) throw job.error;
      process.exitCode=job.status??1;
    } else if (command!=='prepare') throw Error('Unknown startup option.');
  }
}
if (process.argv[1]===import.meta.filename) await desktopCommand(process.argv[2] || 'serve');
