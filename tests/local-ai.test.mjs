import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createLocalAIHandler,loadLocalAIKey} from '../local-ai-server.mjs';

const fakeKey='fake-unit-test-secret-never-a-real-key';
const completed={status:'completed',output:[{type:'message',content:[{type:'output_text',text:'Deneme raporu',annotations:[{type:'url_citation',url:'https://example.org/source',title:'Örnek kaynak'}]}]}]};
const input={provider:'api',instruction:'Türkçe kaynak raporu.',content:'Herkese açık deneme konusu.',web:true};
async function fixture(run,{key=fakeKey,request=async()=>Response.json(completed)}={}){
 const handler=createLocalAIHandler({apiKey:key,request}),server=createServer((req,res)=>handler(req,res,new URL(req.url,'http://localhost')));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 try{const session=await(await fetch(origin+'/api/local-ai/session?provider=api')).json();const headers={'Content-Type':'application/json','X-Lokal-AI-Token':session.token};await run({origin,session,headers,post:(value=input,extra={})=>fetch(origin+'/api/local-ai/responses',{method:'POST',headers:{...headers,...extra},body:JSON.stringify(value)})});}
 finally{await new Promise(resolve=>server.close(resolve));}
}

test('AI uses approved local settings and tests never load the real key',async()=>{
 await mkdir('.local',{recursive:true});const folder=await mkdtemp(resolve('.local','ai-config-test-')),root=pathToFileURL(folder+'/');
 assert.equal(await loadLocalAIKey(root,{environment:{}}),'');
 await writeFile(join(folder,'.env.local'),'OPENAI_API_KEY="fake-file-key"\nOTHER_SETTING=ignored\n');
 assert.equal(await loadLocalAIKey(root,{environment:{}}),'fake-file-key');
 assert.equal(await loadLocalAIKey(root,{environment:{OPENAI_API_KEY:'fake-environment-key'}}),'fake-environment-key');
 assert.equal(await loadLocalAIKey(root,{test:true,environment:{OPENAI_API_KEY:'fake-environment-key'}}),'');
});

test('AI sessions hide secrets and reject other origins, LAN traffic and missing tokens',async()=>{
 let calls=0;await fixture(async({origin,session,post})=>{
  assert.equal(session.configured,true);assert.match(session.token,/^[a-f0-9]{64}$/);assert(!JSON.stringify(session).includes(fakeKey));
  for(const headers of [{Origin:'https://example.org'},{Origin:origin.replace('http:','https:')},{'Sec-Fetch-Site':'cross-site'},{'X-Lokal-AI-Token':''}])assert.equal((await post(input,headers)).status,403,JSON.stringify(headers));
  assert.equal((await fetch(origin+'/api/local-ai/session',{headers:{Origin:'https://example.org'}})).status,403);
  assert.equal(calls,0);
 },{request:async()=>{calls++;return Response.json(completed);}});
 const handler=createLocalAIHandler({apiKey:fakeKey});let status;const response={writeHead:s=>{status=s;},end:()=>{}};
 await handler({socket:{remoteAddress:'192.168.1.10'},headers:{host:'localhost'},method:'GET'},response,new URL('http://localhost/api/local-ai/session'));assert.equal(status,403);
 await handler({socket:{remoteAddress:'127.0.0.1'},headers:{host:'example.org'},method:'GET'},response,new URL('http://localhost/api/local-ai/session'));assert.equal(status,403);
});

test('Sourced research fixes the endpoint, tools, storage and output limit for one request',async()=>{
 let calls=0;await fixture(async({post})=>{const result=await post({...input,store:true,max_output_tokens:999999,tools:[{type:'computer'}],baseURL:'https://example.org'});assert.equal(result.status,200);const body=await result.json();assert.deepEqual(body,completed);assert(!JSON.stringify(body).includes(fakeKey));},{request:async(url,options)=>{
  calls++;assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(options.headers.Authorization,'Bearer '+fakeKey);const body=JSON.parse(options.body);assert.equal(body.store,false);assert.equal(body.max_output_tokens,3500);assert.equal(body.model,'gpt-6-luna');assert.deepEqual(body.tools,[{type:'web_search'}]);return Response.json(completed);
 }});assert.equal(calls,1);
});

test('Balance and key errors skip automatic paid retries',async()=>{
 for(const [status,error,expectedStatus,expectedCode] of [[429,{code:'credit_balance_exhausted',type:'insufficient_quota'},402,'insufficient_quota'],[401,{message:fakeKey},401,'authentication_error'],[429,{code:'rate_limit_exceeded'},429,'rate_limit']]){
  let calls=0;await fixture(async({post})=>{const response=await post(),body=await response.json();assert.equal(response.status,expectedStatus);assert.equal(body.error.code,expectedCode);assert(!JSON.stringify(body).includes(fakeKey));},{request:async()=>{calls++;return Response.json({error},{status});}});assert.equal(calls,1);
 }
});

test('Invalid or oversized requests never reach OpenAI',async()=>{
 let calls=0;await fixture(async({post,origin,headers})=>{
  for(const patch of [{content:'a'.repeat(60001)},{content:12},{instruction:null},{images:['https://example.org/image.png']},{images:['data:image/png;base64,not!base64']},{model:'bad model'},{schema:[]},{web:'true'}])assert.equal((await post({...input,...patch})).status,400);
  assert.equal((await fetch(origin+'/api/local-ai/responses',{method:'POST',headers,body:'{bad json'})).status,400);
  assert.equal((await post(input,{'Content-Type':'text/plain'})).status,415);
  assert.equal((await fetch(origin+'/api/local-ai/responses')).status,405);
  assert.equal((await fetch(origin+'/api/local-ai/unknown')).status,404);
  assert.equal((await post({...input,content:'a'.repeat(21*1024*1024)})).status,413);
 },{request:async()=>{calls++;return Response.json(completed);}});assert.equal(calls,0);
 await fixture(async({session})=>{assert.equal(session.configured,false);assert.equal(session.token,null);},{key:''});
});

test('Concurrent analysis cannot start a second paid request',async()=>{
 let release,started;const waiting=new Promise(resolve=>{started=resolve;});let calls=0;
 await fixture(async({post})=>{const first=post();await waiting;const second=await post();assert.equal(second.status,429);assert.equal((await second.json()).error.code,'busy');release();assert.equal((await first).status,200);},{request:async()=>{calls++;started();await new Promise(resolve=>{release=resolve;});return Response.json(completed);}});assert.equal(calls,1);
});

test('Subscription errors never switch to a configured API key',async()=>{
 let apiCalls=0,subscriptionCalls=0;
 const handler=createLocalAIHandler({apiKey:fakeKey,request:async()=>{apiCalls++;return Response.json(completed);},subscription:{status:async()=>({configured:true,reason:''}),run:async()=>{subscriptionCalls++;throw Object.assign(Error('Abonelik sınırı doldu.'),{status:429,code:'subscription_limit'});}}});
 const server=createServer((req,res)=>handler(req,res,new URL(req.url,'http://localhost')));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 try{const session=await(await fetch(origin+'/api/local-ai/session')).json();assert.equal(session.provider,'subscription');assert.equal(session.configured,true);const response=await fetch(origin+'/api/local-ai/responses',{method:'POST',headers:{'Content-Type':'application/json','X-Lokal-AI-Token':session.token},body:JSON.stringify({instruction:'Deneme',content:'Herkese açık içerik'})});assert.equal(response.status,429);assert.equal((await response.json()).error.code,'subscription_limit');assert.equal(apiCalls,0);assert.equal(subscriptionCalls,1);}finally{await new Promise(resolve=>server.close(resolve));}
});
