import {mkdir,readFile,writeFile,rename,stat,realpath} from 'node:fs/promises';
import {resolve,join,relative,isAbsolute} from 'node:path';
import {randomUUID,randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const idOK=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
const failure=(message,status=400)=>Object.assign(Error(message),{status});
const inside=(root,path)=>{const rel=relative(root,path);return !isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..\\')&&!rel.startsWith('../');};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

export function openFinanceWorkbook(path){
 if(process.platform!=='win32')return Promise.reject(failure('Opening a workbook in Excel requires Windows.',503));
 const helper=fileURLToPath(new URL('./scripts/Open-FinanceWorkbook.ps1',import.meta.url));
 return new Promise((resolveResult,reject)=>{
  const child=spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',helper,'-WorkbookPath',path],{windowsHide:true,stdio:['ignore','ignore','pipe'],shell:false});
  let diagnostic='';child.stderr.on('data',chunk=>{if(diagnostic.length<4000)diagnostic+=chunk.toString('utf8');});
  const timer=setTimeout(()=>{child.kill();reject(failure('Excel timed out. Your file is intact.',504));},15000);
  child.once('error',()=>{clearTimeout(timer);reject(failure('Could not start Excel. Download a copy to open the workbook manually.',503));});
  child.once('close',code=>{clearTimeout(timer);if(code&&![23,24].includes(code))console.error('Excel launcher failed:',diagnostic.trim());code===0?resolveResult():reject(failure(code===23?'The workbook is already open or locked for editing. Use the existing Excel window. The lock and file are unchanged.':code===24?'The workbook is already open in Excel. Press Enter to finish editing or close the open dialog, then try again. Your unsaved changes are intact.':'Could not open the workbook. Dismiss any Excel alerts and try again.',[23,24].includes(code)?409:503));});
 });
}

export class FinanceWorkbookRepository{
 constructor(directory,{launch=openFinanceWorkbook}={}){this.directory=resolve(directory);this.launch=launch;this.tail=Promise.resolve();this.opening=new Map();}
 async catalog(){try{const value=JSON.parse(await readFile(join(this.directory,'index.json'),'utf8'));if(!Array.isArray(value)||value.some(book=>!idOK(book.id)||typeof book.name!=='string'||!book.name.endsWith('.xlsx')||/[\\/\r\n]/.test(book.name)))throw Error();return value;}catch(error){if(error.code==='ENOENT')return [];throw failure('Could not read the workbook list. Existing files are unchanged.',500);}}
 async writeCatalog(books){await mkdir(this.directory,{recursive:true});const path=join(this.directory,'index.json'),temp=path+'.'+randomUUID()+'.tmp';await writeFile(temp,JSON.stringify(books,null,2));await rename(temp,path);}
 async path(book){if(!idOK(book.id)||/[\\/\r\n]/.test(book.name)||!book.name.endsWith('.xlsx'))throw failure('Invalid workbook entry.');const path=resolve(this.directory,book.id,book.name);if(!inside(this.directory,path))throw failure('Invalid workbook path.');const actual=await realpath(path),root=await realpath(this.directory);if(!inside(root,actual))throw failure('The workbook is outside the local archive.',403);return actual;}
 async list(){const result=[];for(const book of await this.catalog()){try{const info=await stat(await this.path(book));result.push({...book,size:info.size,modifiedAt:info.mtime.toISOString(),available:true});}catch{result.push({...book,available:false});}}return result.sort((a,b)=>(b.lastOpenedAt||b.createdAt).localeCompare(a.lastOpenedAt||a.createdAt));}
 import(name,bytes){const work=this.tail.then(()=>this.importInternal(name,bytes));this.tail=work.catch(()=>{});return work;}
 async importInternal(name,bytes){
  if(typeof name!=='string'||!name.toLowerCase().endsWith('.xlsx'))throw failure('Choose an .xlsx file to keep editing the same workbook. Convert CSV files to Excel format first.');
  if(bytes.length<4||bytes.length>25*1024*1024||bytes[0]!==80||bytes[1]!==75)throw failure('Choose a valid .xlsx file up to 25 MB.');
  const books=await this.catalog(),sourceHash=hash(bytes);
  for(const book of books){try{if(hash(await readFile(await this.path(book)))===sourceHash)return {...book,reused:true};}catch{}}
  const id=randomUUID(),safeName=name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/g,'').slice(0,150).replace(/\.xlsx$/i,'')+'.xlsx';
  const book={id,name:safeName,title:safeName.replace(/\.xlsx$/,''),createdAt:new Date().toISOString(),sourceHash};const folder=join(this.directory,id);await mkdir(folder,{recursive:true});await writeFile(join(folder,safeName),bytes,{flag:'wx'});await this.writeCatalog([...books,book]);return {...book,reused:false};
 }
 async read(id){if(!idOK(id))throw failure('Invalid workbook ID.');const book=(await this.catalog()).find(item=>item.id===id);if(!book)throw failure('Workbook not found.',404);try{return {book,bytes:await readFile(await this.path(book))};}catch(error){if(error.status)throw error;throw failure('Could not read this workbook. Finish saving in Excel, then try again.',409);}}
 open(id){if(this.opening.has(id))return this.opening.get(id);const work=this.openInternal(id).finally(()=>{this.opening.delete(id);});this.opening.set(id,work);return work;}
 async openInternal(id){if(!idOK(id))throw failure('Invalid workbook ID.');const book=(await this.catalog()).find(item=>item.id===id);if(!book)throw failure('Workbook not found.',404);await this.launch(await this.path(book));const work=this.tail.then(async()=>{const books=await this.catalog(),current=books.find(item=>item.id===id);if(current){current.lastOpenedAt=new Date().toISOString();await this.writeCatalog(books);}});this.tail=work.catch(()=>{});await work;return {opened:true,id};}
}

export function createFinanceWorkbookHandler({directory,launch}={}){
 const repository=new FinanceWorkbookRepository(directory,{launch}),token=randomBytes(32).toString('hex');
 const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
 return async(req,res,url)=>{try{
  if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))throw failure('The Excel connection is only available on this computer.',403);
  const origin=new URL((req.socket.encrypted?'https://':'http://')+req.headers.host);
  if(!['127.0.0.1','localhost','[::1]'].includes(origin.hostname)||(req.headers.origin&&new URL(req.headers.origin).origin!==origin.origin)||(req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site'])))throw failure('A workbook request from another page was blocked.',403);
  if(url.pathname==='/api/finance-workbooks/session'&&req.method==='GET')return json(res,200,{token});
  const supplied=Buffer.from(String(req.headers['x-lokal-workbook-token']||''));if(supplied.length!==token.length||!timingSafeEqual(supplied,Buffer.from(token)))throw failure('Reconnect to the local workbook service.',403);
  if(url.pathname==='/api/finance-workbooks'&&req.method==='GET')return json(res,200,{books:await repository.list()});
  if(url.pathname==='/api/finance-workbooks'&&req.method==='POST'){
   if(!String(req.headers['content-type']).startsWith('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))throw failure('An Excel workbook is required.',415);
   const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>25*1024*1024)throw failure('The workbook exceeds the 25 MB limit.',413);chunks.push(chunk);}
   let name;try{name=decodeURIComponent(req.headers['x-workbook-name']||'');}catch{throw failure('Could not read the filename.');}return json(res,200,await repository.import(name,Buffer.concat(chunks)));
  }
  const match=url.pathname.match(/^\/api\/finance-workbooks\/([a-f0-9-]{36})(\/open)?$/);if(!match)throw failure('Not found.',404);
  if(match[2]&&req.method==='POST')return json(res,200,await repository.open(match[1]));
  if(!match[2]&&req.method==='GET'){const {book,bytes}=await repository.read(match[1]);res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(book.name)});return res.end(bytes);}
  throw failure('Unsupported operation.',405);
 }catch(error){json(res,error.status||500,{error:error.status?error.message:'Could not complete the Excel operation. The existing workbook is intact.'});}};
}
