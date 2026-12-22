// The installed bootstrap and its public key live outside all replaceable releases.
import { createHash, createPublicKey, randomUUID, verify } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { mkdir, readFile, open, rename, writeFile, lstat } from 'node:fs/promises';
import { basename, isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export const feedName = 'Lokal-Windows.update';
export const magic = Buffer.from('LOKAL-WINDOWS-1\n');
const limit = 12 * 1024 * 1024;
const hash = data => createHash('sha256').update(data).digest('hex');
const validVersion = v => typeof v === 'string' && /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(v);
function compare(a,b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  return x[0]-y[0] || x[1]-y[1] || x[2]-y[2];
}
export const coreFiles = [
  'index.html','app.css','manifest.webmanifest','sw.js','package.json','server.mjs',
  'access-server.mjs','windows-access.mjs','local-backup-server.mjs','local-ai-server.mjs',
  'subscription-ai.mjs','finance-workbooks-server.mjs','fire-bridge-server.mjs',
  'scripts/fire-bridge.mjs','scripts/radar.mjs','scripts/Open-FinanceWorkbook.ps1','scripts/FinanceWorkbookInterop.cs'
];
function allowed(path) {
  return typeof path === 'string' && path.length < 120 && !/\/(?:con|prn|aux|nul|com\d|lpt\d)\./i.test(path) &&
    (coreFiles.includes(path) || /^(?:src|assets|vendor)\/[a-zA-Z0-9][a-zA-Z0-9_-]*(?:\.[\w-]+)*\.(?:js|mjs|css|html|json|txt|svg|ico|png|woff2)$/.test(path));
}

export function inspectRelease(bytes, pem) {
  // Verify the exact compressed bytes before decompression, parsing or staging.
  const key = createPublicKey(pem);
  const payload = bytes.subarray(magic.length + 64);
  if (bytes.length > limit || !bytes.subarray(0,magic.length).equals(magic) ||
      key.asymmetricKeyType !== 'ed25519' || !verify(null, payload, key, bytes.subarray(magic.length,magic.length+64))) {
    throw Error('Invalid Lokal signature');
  }
  const {product, version, files} = JSON.parse(gunzipSync(payload,{maxOutputLength:32*1024*1024}));
  if (product !== 'lokal-windows-x64' || !validVersion(version) || !Array.isArray(files) || files.length > 500) throw Error('Invalid update');
  const names = new Set();
  const data = new Map();
  for (const [file,base64] of files) {
    if (!allowed(file) || names.has(file.toLowerCase()) || typeof base64 !== 'string') throw Error('Unexpected release file');
    const contents = Buffer.from(base64,'base64');
    if (!contents.length || contents.toString('base64') !== base64) throw Error('Invalid file contents');
    data.set(file,contents);
    names.add(file.toLowerCase());
  }
  for (const required of [...coreFiles,'src/boot.js','src/app.js','src/features.js']) {
    if (!data.has(required)) throw Error('Missing application file');
  }
  const pkg = JSON.parse(data.get('package.json'));
  if (pkg.name !== 'lokal-personal-space' || pkg.version !== version || pkg.type !== 'module') throw Error('Version mismatch');
  const shell = String(data.get('sw.js')).match(/const SHELL=\[([^\]]+)\]/)?.[1];
  if (!shell) throw Error('Missing offline files');
  for (const [,name] of shell.matchAll(/'\.\/([^']+)'/g)) {
    if (!data.has(name)) throw Error('Incomplete offline release');
  }
  return {version, data, digest:hash(bytes)};
}

export async function readBounded(file) {
  const handle = await open(file,'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || !stat.size || stat.size > limit) throw Error('Invalid update size');
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < stat.size) {
      const {bytesRead} = await handle.read(bytes,offset,stat.size-offset,offset);
      if (!bytesRead) throw Error('Update unavailable');
      offset += bytesRead;
    }
    return bytes;
  } finally { await handle.close(); }
}

export function checkSource(path) {
  if (typeof path !== 'string' || !isAbsolute(path) || basename(path) !== feedName ||
      (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(path))) throw Error('Choose a local synchronized folder');
  return path;
}

// A disconnected cloud drive can block even a filesystem stat. Bound it in a
// separate reader. No code ever runs from the synchronized folder.
async function readCloud(file) {
  const {stdout} = await promisify(execFile)(process.execPath, [import.meta.filename,'--read',checkSource(file)],
    {encoding:'buffer',maxBuffer:limit,timeout:4500,windowsHide:true});
  return stdout;
}
if (process.argv[1] === import.meta.filename && process.argv[2] === '--read') {
  try { process.stdout.write(await readBounded(checkSource(process.argv[3]))); }
  catch { process.exitCode = 1; }
}

export async function atomicWrite(file,bytes) {
  const temp = file + '.' + randomUUID() + '.tmp';
  await writeFile(temp,bytes,{flag:'wx',flush:true});
  await rename(temp,file);
}
async function optional(file) {
  try { return await readFile(file,'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

export class WindowsUpdates {
  constructor(home,readSource = readCloud) {
    this.home = home;
    this.dir = join(home,'.local','updates');
    this.pointer = join(this.dir,'installed.json');
    this.readSource = readSource;
    this.state = 'disconnected';
  }
  async start() {
    await mkdir(this.dir,{recursive:true});
    this.key = await readFile(join(this.home,'lokal-release.pub'));
    const baseline = inspectRelease(await readBounded(join(this.home,'Lokal-Windows.base')),this.key);
    const stored = JSON.parse((await optional(this.pointer)) || 'null');
    this.highest = baseline.version;
    if (stored) {
      if (!validVersion(stored.version) || !/^[a-f0-9]{64}$/.test(stored.digest)) throw Error('Invalid local version record');
      if (compare(stored.version,baseline.version)>0) this.highest = stored.version;
      for (const item of [stored,stored.previous]) {
        if (!item || !/^[a-f0-9]{64}$/.test(item.digest) || !validVersion(item.version) || compare(item.version,baseline.version)<=0) continue;
        try {
          const content = await readBounded(join(this.dir,item.digest+'.bundle'));
          const release = inspectRelease(content,this.key);
          if (release.digest !== item.digest || release.version !== item.version) continue;
          this.current = await this.load(release);
          break;
        } catch { /* fall back to the last complete local installation */ }
      }
    }
    this.current ||= await this.load(baseline);
    this.fallback = compare(this.current.version,this.highest)<0;
    return this.current;
  }
  async load(release) {
    const {digest,version,data} = release;
    const directory = join(this.dir,digest);
    // A half-finished extraction never becomes active. Only complete, verified
    // app files live here. The data root and the launcher never move.
    let ready = false;
    try {
      const root = await lstat(directory);
      if (!root.isDirectory() || root.isSymbolicLink()) throw Error('Unexpected update directory');
      for (const [file,bytes] of data) {
        if (!(await readFile(join(directory,file))).equals(bytes)) throw Error('Damaged program files');
      }
      ready = true;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (!ready) {
      const stage = join(this.dir,'stage-'+randomUUID());
      await mkdir(stage);
      for (const folder of ['assets','src','scripts','vendor']) await mkdir(join(stage,folder));
      for (const [file,bytes] of data) await writeFile(join(stage,file),bytes,{flag:'wx'});
      await rename(stage,directory);
    }
    const {handler} = await import(pathToFileURL(join(directory,'server.mjs')).href);
    if (typeof handler !== 'function') throw Error('Missing application entry');
    return {version,digest,handler,directory};
  }
  status() {
    return {version:this.current.version,state:this.state,checked:this.checked||null,
      next:this.pending?.version || null, fallback:this.fallback};
  }
  check() {
    if (!this.checking) this.checking = this.readUpdate().finally(()=>{ this.checking=null; });
    return this.checking;
  }
  async readUpdate() {
    this.checked = new Date().toISOString();
    let content;
    try {
      const src = (await optional(join(this.dir,'source.txt')))?.replace(/^\uFEFF/,'').trim();
      if (!src) { this.state='disconnected'; return; }
      content = await this.readSource(checkSource(src));
    } catch { this.state='unavailable'; return; }
    try {
      if (hash(content) === (this.pending || this.current).digest) { this.state='current'; return; }
      const release = inspectRelease(content,this.key);
      if (compare(release.version,this.highest)<0) { this.state='older';return; }
      if (compare(release.version,this.highest)===0) {
        const known = JSON.parse((await optional(this.pointer)) || 'null');
        if (!this.fallback || known?.digest !== release.digest) throw Error('Conflicting version');
      }
      const next = await this.load(release);
      await atomicWrite(join(this.dir,next.digest+'.bundle'),content);
      const {version,digest} = this.current;
      await atomicWrite(this.pointer,JSON.stringify({version:next.version,digest:next.digest,previous:{version,digest}}));
      this.highest = next.version;
      this.pending = next;
      this.state = 'current';
    } catch { this.state='rejected'; }
  }
  activate() {
    if (this.pending) {
      this.current = this.pending;
      this.pending = null;
      this.fallback = false;
    }
    return this.current;
  }
}
