// Shared by the Windows service and the private Site. The browser derives a
// password proof with PBKDF2. Only digests are retained by either service.
const scopes = new Set(['app', 'projects', 'archive', 'combined']);
const durations = new Set([0,5,15,30,60]);
// Store the timeout alongside the grant in the existing session column.
// Previously issued sessions without a suffix retain the original 15 minutes.
// Off grants belong to this open view. Its in-memory token is revoked on exit.
const expires = minutes => minutes ? Date.now() + minutes*60000 : Number.MAX_SAFE_INTEGER;
const validKey = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const validSalt = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

async function digest(text) {
  const bytes = new TextEncoder().encode(text);
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}

function equalDigests(first, second) {
  if (!validKey(first) || !validKey(second)) return false;
  let difference = 0;
  for (let i = 0; i < first.length; i++) {
    difference |= first.charCodeAt(i) ^ second.charCodeAt(i);
  }
  return difference === 0;
}

export async function activeSession(repository, actor, token) {
  if (!validKey(token)) return null;
  const key = await digest(token);
  const session = await repository.session(actor, key);
  if (!session || session.expires <= Date.now()) return null;
  const [scope,interval='15']=session.scope.split('|');
  if (!durations.has(Number(interval))) return null;
  return { key, scope, minutes:Number(interval) };
}

export async function verifyAccess(repository, actor, token, body) {
  if (body === undefined) {
    const saved = await repository.password(actor);
    if (saved && !validSalt(saved.salt)) throw Error('Invalid lock settings');
    return [200, { salt: saved?.salt ?? null }];
  }

  if (body?.action === 'end' || body?.action === 'touch') {
    const session = await activeSession(repository, actor, token);
    if (!session) return [401, { error: 'Unlock Lokal again.' }];
    if (body.action === 'end') await repository.end(actor, session.key);
    else await repository.touch(actor, session.key, expires(session.minutes));
    return [200, { ok: true }];
  }

  // An ordinary session grants no access to documents or locked spaces.
  // The host still checks the Windows origin or the signed-in site identity.
  if (body?.action==='open') {
    const token=hex(crypto.getRandomValues(new Uint8Array(32)));
    await repository.issue(actor,await digest(token),'base|60',expires(60));
    return [200,{token}];
  }
  const minutes=body?.minutes??15;
  if (!['create', 'unlock'].includes(body?.action) || !validSalt(body.salt) ||
      !validKey(body.proof) || !durations.has(minutes) || typeof body.scope!=='string' ||
      (!scopes.has(body.scope) && !/^space:[\w-]{1,100}$/.test(body.scope))) {
    return [400, { error: 'Invalid lock request.' }];
  }

  const verifier = await digest('lokal-login:' + body.proof);
  if (body.action === 'create') {
    // Atomic first use. A second browser cannot overwrite the first password.
    await repository.create(actor, body.salt, verifier);
  }
  const saved = await repository.password(actor);
  if (!saved || saved.salt !== body.salt) return [409, { error: 'Reload the password prompt.' }];
  if (!equalDigests(saved.verifier, verifier)) return [403, { error: 'Incorrect password.' }];

  const next = hex(crypto.getRandomValues(new Uint8Array(32)));
  await repository.issue(actor, await digest(next), body.scope+'|'+minutes, expires(minutes));
  if (validKey(token)) await repository.end(actor, await digest(token));
  return [200, { token: next }];
}
