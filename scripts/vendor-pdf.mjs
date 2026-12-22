import {mkdir,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const version='6.5.438';
const meta=await(await fetch(`https://registry.npmjs.org/pdfjs-dist/${version}`)).json();
const response=await fetch(meta.dist.tarball);if(!response.ok)throw Error(`Paket indirilemedi: ${response.status}`);
const compressed=Buffer.from(await response.arrayBuffer());
const hash='sha512-'+createHash('sha512').update(compressed).digest('base64');if(hash!==meta.dist.integrity)throw Error('Could not verify package integrity.');
const tar=gunzipSync(compressed);const wanted=new Map([['package/legacy/build/pdf.mjs','pdf.mjs'],['package/legacy/build/pdf.worker.mjs','pdf.worker.mjs'],['package/LICENSE','PDFJS-LICENSE.txt']]);
await mkdir(new URL('../vendor/',import.meta.url),{recursive:true});
for(let offset=0;offset+512<tar.length;){const name=tar.subarray(offset,offset+100).toString().replace(/\0.*$/s,'');const size=parseInt(tar.subarray(offset+124,offset+136).toString().replace(/\0.*$/s,'').trim()||'0',8);if(!name)break;if(wanted.has(name)){await writeFile(new URL('../vendor/'+wanted.get(name),import.meta.url),tar.subarray(offset+512,offset+512+size));wanted.delete(name);}offset+=512+Math.ceil(size/512)*512;}
if(wanted.size)throw Error('Missing package content '+[...wanted.keys()].join(', '));
await writeFile(new URL('../vendor/VERSION.json',import.meta.url),JSON.stringify({package:'pdfjs-dist',version,integrity:hash,source:meta.dist.tarball},null,2));
console.log('PDF reader installed locally at '+version);
