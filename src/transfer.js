// File format: magic / salt / nonce / authenticated ciphertext, all bytes.
const encoder=new TextEncoder(),header=encoder.encode('LOKAL01');
const random=n=>crypto.getRandomValues(new Uint8Array(n));
async function keyFor(pass,salt){
 if(!crypto.subtle)throw Error('Use HTTPS or the local Windows app.');
 const raw=await crypto.subtle.importKey('raw',encoder.encode(pass.normalize('NFC')),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export function selectiveTransfer(backup){
 const files=backup.files.filter(f=>f.pinnedForPhone&&typeof f.data==='string'&&!f.deletedAt);
 return {...backup,mode:'device',files,settings:[],revisions:[],conflicts:[],tombstones:[]};
}
export async function seal(backup,pass){
 if(pass.trim().length<12)throw Error('Use a passphrase of at least 12 characters.');
 const salt=random(16),iv=random(12),key=await keyFor(pass,salt);
 const data=encoder.encode(JSON.stringify(backup));
 const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:header},key,data);
 return new Blob([header,salt,iv,body],{type:'application/octet-stream'});
}
export async function unseal(file,pass){
 if(file.size>150*1024*1024)throw Error('This file exceeds 150 MB. Transfer fewer files at once.');
 const buffer=new Uint8Array(await file.arrayBuffer());
 if(buffer.length<51||header.some((x,i)=>buffer[i]!==x))throw Error('Select an encrypted .lokal transfer.');
 const key=await keyFor(pass,buffer.slice(7,23));
 let decoded;
 try{decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:buffer.slice(23,35),additionalData:header},key,buffer.subarray(35));}
 catch{throw Error('Incorrect passphrase or damaged transfer. Nothing imported.');}
 const pack=JSON.parse(new TextDecoder().decode(decoded));
 if(pack?.format!=='lokal-backup'||pack.schema!==1||pack.mode!=='device'||!Array.isArray(pack.files)||!Array.isArray(pack.records))throw Error('Unexpected transfer contents.');
 return selectiveTransfer(pack);
}
