// Release workstation only. Do not copy this script, signing material or
// publishing configuration to the family installer or to the shared folder.
import { readFile, mkdir, writeFile, lstat } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { atomicWrite, coreFiles, feedName, inspectRelease, magic, readBounded } from './windows-updates.mjs';

const root=resolve(import.meta.dirname,'..');
const privateDir=join(root,'.local','windows-publisher');
function windowsProtect(bytes,operation) {
  // CurrentUser protection. The unencrypted value only crosses anonymous pipes.
  const command = `Add-Type -AssemblyName System.Security
    $ErrorActionPreference='Stop'
    $value=[Convert]::FromBase64String([Console]::In.ReadToEnd())
    $result=[System.Security.Cryptography.ProtectedData]::${operation}($value,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)
    [Console]::Out.Write([Convert]::ToBase64String($result))`;
  const ps=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const r=spawnSync(ps,['-NoProfile','-NonInteractive','-Command',command],
    {input:bytes.toString('base64'),encoding:'utf8',windowsHide:true});
  if (r.status || !r.stdout || !/^[A-Za-z0-9+/=]+$/.test(r.stdout)) throw Error('Windows could not access the local signing key.');
  return Buffer.from(r.stdout,'base64');
}

async function signingKey(init) {
  await mkdir(privateDir,{recursive:true});
  const file=join(privateDir,'release.dpapi'), pub=join(privateDir,'lokal-release.pub');
  if (init) {
    // Refuse to replace an established trust root, even if part of it is lost.
    for(const f of [file,pub,join(privateDir,'drive.json')]) {
      try { await lstat(f);throw Error('Publisher already exists'); }
      catch(error) {if(error.code!=='ENOENT')throw error;}
    }
    const pair=generateKeyPairSync('ed25519');
    const der=pair.privateKey.export({format:'der',type:'pkcs8'});
    const sealed=windowsProtect(der,'Protect');
    if (!der.equals(windowsProtect(sealed,'Unprotect'))) throw Error('Failed to validate signing key storage');
    await writeFile(file,sealed,{flag:'wx'});
    await writeFile(pub,pair.publicKey.export({format:'pem',type:'spki'}),{flag:'wx'});
    der.fill(0);
  }
  const bytes=windowsProtect(await readFile(file),'Unprotect');
  const key=createPrivateKey({key:bytes,format:'der',type:'pkcs8'});
  bytes.fill(0);
  if (createPublicKey(key).export({format:'pem',type:'spki'})!==await readFile(pub,'utf8')) throw Error('Wrong publisher');
  return key;
}

export async function collectFiles(dir=root) {
  // Do not recurse into general-purpose directories. Every path comes from
  // the offline shell or the explicit Windows file list.
  const sw = await readFile(join(dir,'sw.js'),'utf8');
  const paths = new Set([...coreFiles,'assets/lokal.ico','assets/auth.html','src/auth-bridge.js',
    'vendor/MSAL-LICENSE.txt','vendor/MSAL-VERSION.json','vendor/msal-browser.js','vendor/msal-redirect-bridge.js',
    'vendor/PDFJS-LICENSE.txt','vendor/VERSION.json']);
  for (const [,file] of sw.match(/const SHELL=\[([^\]]+)\]/)[1].matchAll(/'\.\/([^']+)'/g)) paths.add(file);
  const files=[];
  for(const name of [...paths].sort()) {
    if(name.includes('..') || name.includes('\\') || (!coreFiles.includes(name) && !/^(?:src|vendor|assets)\/[\w.-]+$/.test(name))) throw Error('Unexpected packaged path');
    const path=join(dir,name);
    if(!(await lstat(path)).isFile() || (await lstat(dirname(path))).isSymbolicLink())throw Error('Unexpected link in release');
    const bytes=await readFile(path);
    if (/\.(js|mjs|txt|css|html|json|ps1|cs)$/.test(name) && /-----BEGIN [\w ]*PRIVATE KEY-----|sk-(?:proj-)?[A-Za-z0-9_-]{32,}|"legacyDefaults"\s*:|[A-Za-z]:\\Users\\[^\\/]+\\/i.test(bytes.toString())) throw Error('Check for private data in '+name);
    files.push([name,bytes.toString('base64')]);
  }
  return files;
}
export function makeRelease(version, files, key) {
  const compressed=gzipSync(JSON.stringify({product:'lokal-windows-x64',version,files}),{level:9});
  return Buffer.concat([magic,sign(null,compressed,key),compressed]);
}

if (process.argv[1]===import.meta.filename) {
  await import('./version.mjs');
  const version=JSON.parse(await readFile(join(root,'package.json'),'utf8')).version;
  const key=await signingKey(process.argv.includes('--init'));
  const pem=await readFile(join(privateDir,'lokal-release.pub'));
  const content=makeRelease(version,await collectFiles(),key);
  const info=inspectRelease(content,pem);
  const dir=join(root,'outputs','windows',version);
  await mkdir(dir,{recursive:true});
  const target=join(dir,feedName);
  try { await writeFile(target,content,{flag:'wx'}); }
  catch(e) { if(e.code!=='EEXIST' || !(await readBounded(target)).equals(content)) throw Error('Version already built. Increase the release number.'); }
  const sync=process.argv.indexOf('--sync-folder');
  if (sync!==-1) {
    const path=resolve(process.argv[sync+1]);
    if (!(await lstat(path)).isDirectory() || path===dir) throw Error('Invalid publishing folder.');
    const dest=join(path,feedName);
    // Keep an unrelated file or a newer release intact.
    try {
      const current=inspectRelease(await readBounded(dest),pem);
      if (current.digest!==info.digest && current.version.localeCompare(version,'en',{numeric:true})>=0) throw Error('Conflicting or newer update exists');
    } catch (e) { if(e.code!=='ENOENT')throw e; }
    await atomicWrite(dest,content);
  }
  console.log('Verified '+info.version+' · '+info.data.size+' application files · SHA256 '+info.digest);
  console.log(target);
}
