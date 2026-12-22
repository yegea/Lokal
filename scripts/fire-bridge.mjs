import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {FireBridgeRepository} from '../fire-bridge-server.mjs';
const repository=new FireBridgeRepository(resolve(process.env.LOKAL_WINDOWS_HOME || fileURLToPath(new URL('..',import.meta.url)),'.local/fire'));
try{
 const [command,file,...rest]=process.argv.slice(2);
 if(command==='context'){console.log(JSON.stringify(await repository.context(file==='--device'?rest[0]:undefined),null,2));}
 else if(command==='devices'){console.log(JSON.stringify((await repository.contexts()).map(c=>({deviceId:c.deviceId,exportedAt:c.exportedAt,applications:c.applications.length})),null,2));}
 else if(command==='enqueue'&&file){console.log(JSON.stringify(await repository.enqueue(JSON.parse(await readFile(file,'utf8')))));}
 else throw Error('Usage: fire-bridge.mjs context [--device ID] | devices | enqueue REPORT.json');
}catch(error){console.error(error.message);process.exitCode=1;}
