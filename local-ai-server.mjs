import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {randomBytes,timingSafeEqual} from 'node:crypto';

const loopback=new Set(['127.0.0.1','::1','::ffff:127.0.0.1']);
const localNames=new Set(['127.0.0.1','localhost','[::1]']);
const failure=(message,status=400,code='invalid_request')=>Object.assign(new Error(message),{status,code});
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});res.end(JSON.stringify(value));};

export async function loadLocalAIKey(root,{test=false,environment=process.env}={}){
 if(test)return '';
 if(environment.OPENAI_API_KEY?.trim())return environment.OPENAI_API_KEY.trim();
 try{return parseEnv(await readFile(new URL('.env.local',root),'utf8')).OPENAI_API_KEY?.trim()||'';}
 catch(error){if(error.code==='ENOENT')return '';throw Error('Could not read the local AI settings.');}
}

function requestBody(value){
 const {model='gpt-6-luna',instruction,content,web=false,schema,images=[]}=value||{};
 if(typeof model!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(model))throw failure('Invalid AI model name.');
 if(typeof content!=='string'||!content.trim()||content.length>60000)throw failure('The analysis text is empty or too long.');
 if(typeof instruction!=='string'||instruction.length>16000||typeof web!=='boolean')throw failure('Invalid analysis request.');
 if(!Array.isArray(images)||images.length>8||images.some(url=>typeof url!=='string'||url.length>14*1024*1024||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(url)))throw failure('Unsupported image or file too large.');
 if(schema!==undefined&&(!schema||Array.isArray(schema)||typeof schema!=='object'||JSON.stringify(schema).length>65536))throw failure('Invalid analysis output format.');
 return {model,store:false,max_output_tokens:3500,instructions:instruction,input:[{role:'user',content:[{type:'input_text',text:content},...images.map(image_url=>({type:'input_image',image_url,detail:'high'}))]}],...(web?{tools:[{type:'web_search'}]}:{}),...(schema?{text:{format:{type:'json_schema',name:'structured_analysis',strict:true,schema}}}:{})};
}

function providerFailure(status,data){
 const code=data?.error?.code,type=data?.error?.type;
 if(['credit_balance_exhausted','insufficient_quota'].includes(code)||type==='insufficient_quota')return failure('Insufficient OpenAI API balance. Check API billing before retrying. ChatGPT subscriptions are billed separately.',402,'insufficient_quota');
 if(status===401)return failure('OpenAI rejected the API key. Check your connection settings.',401,'authentication_error');
 if(status===403||code==='model_not_found')return failure('This account or project cannot use the selected model. Check model permissions.',403,'access_error');
 if(status===429)return failure('OpenAI received too many requests. Wait a moment and try again.',429,'rate_limit');
 return failure('The OpenAI request failed. No result was saved. Try again later.',502,'provider_error');
}

export function createLocalAIHandler({apiKey='',request=fetch,subscription=null}={}){
 const token=randomBytes(32).toString('hex');let busy=false;
 return async(req,res,url)=>{
  try{
   if(!loopback.has(req.socket.remoteAddress))throw failure('The AI connection is only available on this computer.',403);
   const origin=new URL((req.socket.encrypted?'https://':'http://')+req.headers.host);
   if(!localNames.has(origin.hostname))throw failure('Invalid local address.',403);
   if(req.headers.origin&&new URL(req.headers.origin).origin!==origin.origin)throw failure('An analysis request from another page was blocked.',403);
   if(req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site']))throw failure('An analysis request from another page was blocked.',403);
   if(url.pathname==='/api/local-ai/session'&&req.method==='GET'){
    const provider=url.searchParams.get('provider')||'subscription';if(!['subscription','api'].includes(provider))throw failure('Invalid connection method.');
    const status=provider==='api'?{configured:!!apiKey,reason:apiKey?'':'No API key is configured on this computer.'}:await subscription?.status()||{configured:false,reason:'The ChatGPT/Codex connection is unavailable on this computer.'};
    return json(res,200,{provider,configured:status.configured,reason:status.reason,token:status.configured?token:null});
   }
   if(url.pathname!=='/api/local-ai/responses')throw failure('Not found.',404);
   if(req.method!=='POST')throw failure('Unsupported operation.',405);
   const supplied=Buffer.from(String(req.headers['x-lokal-ai-token']||''));
   if(supplied.length!==token.length||!timingSafeEqual(supplied,Buffer.from(token)))throw failure('Reconnect to the AI service.',403,'session_expired');
   if(!String(req.headers['content-type']).startsWith('application/json'))throw failure('Analysis requests require JSON.',415);
   const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>20*1024*1024)throw failure('Analysis input exceeds the 20 MB limit.',413);chunks.push(chunk);}
   let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw failure('Could not read the analysis request.');}
   const body=requestBody(input);
   const provider=input.provider||'subscription';if(!['subscription','api'].includes(provider))throw failure('Invalid connection method.');
   if(busy)throw failure('Another analysis is running. Try again when it finishes.',429,'busy');
   busy=true;
   try{
    if(provider==='subscription'){
     if(!subscription)throw failure('ChatGPT/Codex is disconnected on this computer. The API was not used.',503,'subscription_unavailable');
     return json(res,200,await subscription.run(input));
    }
    if(!apiKey)throw failure('No API connection is configured on this computer.',503,'not_configured');
    const response=await request('https://api.openai.com/v1/responses',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+apiKey},body:JSON.stringify(body),signal:AbortSignal.timeout(120000)});
    let data;try{data=await response.json();}catch{throw failure('OpenAI returned an unreadable response.',502,'provider_error');}
    if(!response.ok)throw providerFailure(response.status,data);
    return json(res,200,{status:data.status,output:data.output});
   }finally{busy=false;}
  }catch(error){json(res,error.status||502,{error:{message:error.status?error.message:error.name==='TimeoutError'?'Analysis timed out. Check usage before retrying.':'Could not reach OpenAI. Check your internet connection.',code:error.code||'connection_error'}});}
 };
}
