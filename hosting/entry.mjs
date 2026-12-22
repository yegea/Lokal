export default {async fetch(request,env){
 const path=new URL(request.url).pathname;
 if(path==='/community'||path.startsWith('/community/'))return community(request,env);
 const file=assets[path==='/'?'/index.html':path];
 if(!file||!['GET','HEAD'].includes(request.method))return new Response('Not found',{status:404});
 const headers={'Content-Type':file[0],'Cache-Control':'private, no-cache','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
 const binary=atob(file[1]),bytes=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 const stream=new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'));
 return new Response(request.method==='HEAD'?null:stream,{headers});
}};
