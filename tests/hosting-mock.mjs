import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function mockEnv(){
 const db=new DatabaseSync(':memory:'),objects=new Map();
 db.exec(readFileSync(new URL('../hosting/drizzle/0000_lokal_spaces.sql',import.meta.url),'utf8'));
 db.exec(readFileSync(new URL('../hosting/drizzle/0001_lokal_lock.sql',import.meta.url),'utf8'));
 return {DB:{prepare:q=>({bind(...args){const stmt=db.prepare(q);return {first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})};}})},
 BUCKET:{put:(k,v)=>objects.set(k,v),get:k=>objects.has(k)?{body:objects.get(k)}:null,delete:k=>objects.delete(k)},db,objects};
}
