import http from 'node:http';
import {readFile,realpath,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const publicRoot=path.resolve(fileURLToPath(new URL('../public/',import.meta.url)));
const config=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
export const securityHeaders=Object.fromEntries(config.headers[0].headers.map(h=>[h.key,h.value]));
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.ttf':'font/ttf','.woff2':'font/woff2','.png':'image/png','.txt':'text/plain; charset=utf-8'};
// The same /api handlers Vercel runs, mounted locally so `npm run dev` exercises the full pipeline.
const API_ROUTES=new Set(['/api/ask','/api/search','/api/config','/api/visits']);
async function serveApi(req,res,pathname,headers){
 const mod=await import(new URL('../api/'+pathname.slice(5)+'.mjs',import.meta.url));
 const handler=mod[req.method];
 if(typeof handler!=='function'){res.writeHead(405,{...headers,'Content-Type':'text/plain; charset=utf-8',Allow:Object.keys(mod).filter(k=>/^[A-Z]+$/.test(k)).join(', ')});res.end();return;}
 const chunks=[];let size=0;
 for await(const c of req){size+=c.length;if(size>65536){res.writeHead(413,headers);res.end();return;}chunks.push(c);}
 const body=['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks);
 const request=new Request('http://'+req.headers.host+req.url,{method:req.method,headers:Object.entries(req.headers).filter(([,v])=>typeof v==='string'),body});
 const response=await handler(request);
 const merged=Object.fromEntries(Object.entries(headers).map(([k,v])=>[k.toLowerCase(),v]));for(const [k,v] of response.headers)merged[k]=v;
 res.writeHead(response.status,merged);
 res.end(req.method==='HEAD'?undefined:Buffer.from(await response.arrayBuffer()));
}
// Hosts the dev server answers for. Loopback always; ngrok domains only with --tunnel (or SANAD_TUNNEL=1);
// extra names via ALLOWED_HOSTS=a.example,*.trycloudflare.com. Anything else gets 403 (DNS-rebinding guard).
const LOOPBACK=['127.0.0.1','localhost','[::1]'];
export const NGROK_HOSTS=['*.ngrok-free.app','*.ngrok-free.dev','*.ngrok.app','*.ngrok.dev','*.ngrok.io','*.loca.lt'];
export function hostMatcher(patterns=[]){
 const list=[...LOOPBACK,...patterns].map(p=>p.trim().toLowerCase()).filter(Boolean);
 return host=>list.some(p=>p.startsWith('*.')?host.endsWith(p.slice(1))&&host.length>p.length-1:host===p);
}
// Reads .env.local then .env (KEY=VALUE lines) without overriding variables already set, so Windows users need no shell syntax.
export async function loadEnvFiles(dir=new URL('../',import.meta.url)){
 const loaded=[];
 for(const name of ['.env.local','.env']){
  let text;try{text=await readFile(new URL(name,dir),'utf8');}catch{continue;}
  for(const line of text.split(/\r?\n/)){
   const m=line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);if(!m||m[1] in process.env)continue;
   const v=m[2].replace(/^(['"])(.*)\1$/,'$2');if(v==='')continue;process.env[m[1]]=v;loaded.push(m[1]);
  }
 }
 return loaded;
}
export function createStaticServer({root=publicRoot,hosts=[]}={}){
 const hostAllowed=hostMatcher(hosts);
 const resolvedRoot=path.resolve(root),rootReal=realpath(resolvedRoot);
 const inside=(base,file)=>{const rel=path.relative(base,file);return rel!==''&&!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel);};
 const server=http.createServer({maxHeaderSize:8192},async(req,res)=>{
  const headers={...securityHeaders,'Cache-Control':'no-store'};
  const reply=(code,text,extra={})=>{res.writeHead(code,{...headers,'Content-Type':'text/plain; charset=utf-8',...extra});res.end(req.method==='HEAD'?undefined:text);};
  try{
   let host;try{host=new URL('http://'+req.headers.host).hostname;}catch{reply(400,'Invalid host');return;}
   if(!hostAllowed(host)){reply(403,'Forbidden');return;}
   let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);}catch{reply(400,'Invalid path');return;}
   if(API_ROUTES.has(pathname)){await serveApi(req,res,pathname,headers);return;}
   if(!['GET','HEAD'].includes(req.method)){reply(405,'Method not allowed',{'Allow':'GET, HEAD'});return;}
   if(/[\\\u0000:]/.test(pathname)||pathname.split('/').some(p=>p.startsWith('.'))){reply(403,'Forbidden');return;}
   const file=path.resolve(resolvedRoot,'.'+(pathname==='/'?'/index.html':pathname));
   if(!inside(resolvedRoot,file)){reply(403,'Forbidden');return;}
   const actual=await realpath(file);
   if(!inside(await rootReal,actual)){reply(403,'Forbidden');return;}
   const ext=path.extname(actual).toLowerCase();
   if(!types[ext]||!(await stat(actual)).isFile()){reply(404,'Not found');return;}
   const data=await readFile(actual);
   res.writeHead(200,{...headers,'Content-Type':types[ext],'Content-Length':data.length});
   res.end(req.method==='HEAD'?undefined:data);
  }catch{if(!res.headersSent)reply(404,'Not found');else res.end();}
 });
 server.requestTimeout=10000;server.headersTimeout=8000;server.keepAliveTimeout=3000;
 return server;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const loaded=await loadEnvFiles();
 const tunnel=process.argv.includes('--tunnel')||process.env.SANAD_TUNNEL==='1';
 const hosts=[...(tunnel?NGROK_HOSTS:[]),...(process.env.ALLOWED_HOSTS||'').split(',')];
 const port=Number(process.env.PORT||4173);if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');
 createStaticServer({hosts}).listen(port,'127.0.0.1',()=>{
  console.log(`Local: http://127.0.0.1:${port}`);
  if(loaded.length)console.log(`Loaded from .env.local/.env: ${loaded.join(', ')}`);
  console.log(`Assistant: ${process.env.ANTHROPIC_API_KEY||process.env.LLM_API_KEY?'on (API key found)':'off (no API key: search-only mode)'}`);
  if(tunnel)console.log(`Tunnel mode: accepting ngrok hosts. In another terminal run:  ngrok http ${port}`);
 });
}
