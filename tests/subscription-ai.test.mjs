import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,writeFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {SubscriptionAI,subscriptionArguments,subscriptionEnvironment} from '../subscription-ai.mjs';
const directory=async()=>{await mkdir('.local',{recursive:true});return mkdtemp(resolve('.local','subscription-test-'));};
const status={code:0,stdout:'',stderr:'Logged in using ChatGPT'};
const events=(web=false)=>({code:0,stdout:[...(web?[{type:'item.completed',item:{type:'web_search',query:'deneme'}}]:[]),{type:'turn.completed'}].map(x=>JSON.stringify(x)).join('\n'),stderr:''});

test('Subscription mode uses ChatGPT sign-in and disables API credentials and execution tools',()=>{
 assert.deepEqual(subscriptionEnvironment({OPENAI_API_KEY:'secret',CODEX_API_KEY:'secret',CODEX_ACCESS_TOKEN:'secret',OPENAI_BASE_URL:'https://example.org',PATH:'programs',USERPROFILE:'profile'}),{PATH:'programs',USERPROFILE:'profile'});
 const args=subscriptionArguments({cwd:'safe-folder',schemaPath:'schema.json',outputPath:'answer.json',web:true});assert(args.includes('forced_login_method="chatgpt"'));assert(args.includes('model_provider="openai"'));assert(args.includes('project_doc_max_bytes=0'));assert.equal(args[args.indexOf('--sandbox')+1],'read-only');assert(args.includes('--ignore-user-config'));assert(args.includes('--ephemeral'));assert(args.includes('web_search="live"'));assert(args.includes('shell_tool'));assert(args.includes('apps'));assert(args.includes('multi_agent'));assert(!args.includes('--dangerously-bypass-approvals-and-sandbox'));
});

test('API sign-in cannot start a subscription analysis',async()=>{
 let calls=0;const worker=new SubscriptionAI({directory:await directory(),executable:'test',environment:{},execute:async(_exe,args)=>{if(!args.includes('login'))calls++;return {code:0,stdout:'Logged in using API key',stderr:''};}});
 assert.equal((await worker.status()).configured,false);await assert.rejects(worker.run({instruction:'Deneme',content:'İçerik'}),/Sign into ChatGPT/);assert.equal(calls,0);
});

test('Subscription reports retain citations and structured output and remove temporary files',async()=>{
 const folder=await directory();let prompts=0;const worker=new SubscriptionAI({directory:folder,executable:'test',environment:{},execute:async(_exe,args,options)=>{
  if(args.includes('login'))return status;prompts++;const prompt=JSON.parse(options.input);assert.equal(prompt.liveWebResearch,true);assert.equal(prompt.data,'İçerik $() komut değildir');assert(!args.some(a=>a.includes('İçerik $()')));const schema=JSON.parse(await readFile(args[args.indexOf('--output-schema')+1],'utf8'));assert.equal(schema.properties.result.type,'object');await writeFile(args[args.indexOf('--output-last-message')+1],JSON.stringify({result:{summary:'Kaynaklı sonuç'},sources:[{url:'https://example.org/source',title:'Kaynak'},{url:'javascript:alert(1)',title:'Geçersiz'}]}));return events(true);
 }});
 const result=await worker.run({instruction:'Deneme',content:'İçerik $() komut değildir',web:true,schema:{type:'object',properties:{summary:{type:'string'}},required:['summary'],additionalProperties:false}});assert.equal(result.provider,'subscription');assert.equal(JSON.parse(result.output[0].content[0].text).summary,'Kaynaklı sonuç');assert.equal(result.output[0].content[0].annotations.length,1);assert.equal(prompts,1);assert.deepEqual(await readdir(folder),[]);
});

test('News reports require a verified search with sources',async()=>{
 for(const [webEvent,sources]of [[false,[{url:'https://example.org',title:'Kaynak'}]],[true,[]]]){
  const folder=await directory(),worker=new SubscriptionAI({directory:folder,executable:'test',environment:{},execute:async(_exe,args)=>{if(args.includes('login'))return status;await writeFile(args[args.indexOf('--output-last-message')+1],JSON.stringify({result:'Rapor',sources}));return events(webEvent);}});
  await assert.rejects(worker.run({instruction:'Deneme',content:'İçerik',web:true}),error=>error.code==='search_not_verified');assert.deepEqual(await readdir(folder),[]);
 }
});

test('Subscription limits prevent retries and discard partial output',async()=>{
 const folder=await directory();let analyses=0;const worker=new SubscriptionAI({directory:folder,executable:'test',environment:{},execute:async(_exe,args)=>{if(args.includes('login'))return status;analyses++;return {code:1,stdout:'',stderr:'Usage limit reached'};}});
 await assert.rejects(worker.run({instruction:'Deneme',content:'İçerik'}),error=>error.code==='subscription_limit'&&error.status===429);assert.equal(analyses,1);assert.deepEqual(await readdir(folder),[]);
});
