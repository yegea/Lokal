import { mkdir, readFile, link, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { activeSession, verifyAccess } from './access-server.mjs';

function windowsRepository(directory) {
  const file = join(directory, 'access.json');
  const sessions = new Map();
  return {
    async password() {
      try {
        return JSON.parse(await readFile(file, 'utf8'));
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },
    async create(actor, salt, verifier) {
      await mkdir(directory, { recursive: true });
      const tmp = join(directory, randomUUID() + '.tmp');
      await writeFile(tmp, JSON.stringify({salt, verifier}), {flag:'wx', mode:0o600});
      try {
        await link(tmp, file);
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      } finally {
        await unlink(tmp);
      }
    },
    session(actor, key) { return sessions.get(key); },
    issue(actor, key, scope, expires) {
      for (const [id, entry] of sessions) {
        if (entry.expires <= Date.now()) sessions.delete(id);
      }
      sessions.set(key, {scope, expires});
    },
    touch(actor, key, expires) {
      const current = sessions.get(key);
      if (current) current.expires = expires;
    },
    end(actor, key) { sessions.delete(key); }
  };
}

export function desktopGuard(directory) {
  const repository = windowsRepository(directory);
  return async function authorize(req, res, path) {
    function respond(status, data = {error:'Unlock Lokal first.'}) {
      res.writeHead(status, {
        'Content-Type':'application/json',
        ...(status===401?{'X-Lokal-Locked':'1'}:{}),
        'Cache-Control':'no-store',
        'Cross-Origin-Resource-Policy':'same-origin'
      });
      res.end(JSON.stringify(data));
      return false;
    }

    const origin = new URL((req.socket.encrypted ? 'https://' : 'http://') + req.headers.host);
    if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
        !['127.0.0.1','localhost','[::1]'].includes(origin.hostname) ||
        (req.headers.origin && req.headers.origin !== origin.origin) ||
        (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
      return respond(403);
    }

    const token = req.headers['x-lokal-access'];
    if (path !== '/api/access') {
      const grant=await activeSession(repository,'desktop',token);
      if(grant){
        if(req.method==='GET' && /^\/api\/local-backup\/snapshots\/[^/]+$/.test(path) &&
          !['archive','combined'].includes(grant.scope) && new URL(req.url,origin).searchParams.get('open')!=='1') {
          return respond(423,{error:'Unlock Documents to read the complete copy.'});
        }
        return true;
      }
      return respond(401);
    }
    if (req.headers['x-lokal-client'] !== 'desktop') return respond(403);
    let input;
    if (req.method === 'POST') {
      if (req.headers.origin !== origin.origin || req.headers['content-type'] !== 'application/json') {
        return respond(403);
      }
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 1024) return respond(413);
      }
      try { input = JSON.parse(raw); } catch { return respond(400); }
    } else if (req.method !== 'GET') return respond(405);
    const [status, result] = await verifyAccess(repository, 'desktop', token, input);
    return respond(status, result);
  };
}
