import {mkdir,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const meta=await(await fetch('https://registry.npmjs.org/@azure%2fmsal-browser/latest')).json();
const response=await fetch(meta.dist.tarball);if(!response.ok)throw Error('Could not download the Microsoft sign-in package.');const compressed=Buffer.from(await response.arrayBuffer());
const integrity='sha512-'+createHash('sha512').update(compressed).digest('base64');if(integrity!==meta.dist.integrity)throw Error('Could not verify package integrity.');
const tar=gunzipSync(compressed);let bundle,license;const extras=[];
for(let offset=0;offset+512<tar.length;){const name=tar.subarray(offset,offset+100).toString().replace(/\0.*$/s,'');if(!name)break;const size=parseInt(tar.subarray(offset+124,offset+136).toString().replace(/\0.*$/s,'').trim()||'0',8);if(['package/lib/msal-browser.cdn.min.js','package/lib/msal-browser.min.js'].includes(name))bundle=tar.subarray(offset+512,offset+512+size);if(/package\/LICENSE(?:\.txt)?$/i.test(name))license=tar.subarray(offset+512,offset+512+size);if(name==='package/lib/redirect-bridge/msal-redirect-bridge.min.js')extras.push(['msal-redirect-bridge.js',tar.subarray(offset+512,offset+512+size)]);offset+=512+Math.ceil(size/512)*512;}
if(!bundle)throw Error('Browser package missing.');await mkdir(new URL('../vendor/',import.meta.url),{recursive:true});await writeFile(new URL('../vendor/msal-browser.js',import.meta.url),bundle);if(license)await writeFile(new URL('../vendor/MSAL-LICENSE.txt',import.meta.url),license);await writeFile(new URL('../vendor/MSAL-VERSION.json',import.meta.url),JSON.stringify({package:meta.name,version:meta.version,integrity,source:meta.dist.tarball},null,2));console.log('Microsoft sign-in library installed locally at '+meta.version);
for(const[name,data]of extras)await writeFile(new URL('../vendor/'+name,import.meta.url),data);
