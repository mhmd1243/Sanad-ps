// Request hygiene shared by every /api route: same-origin check, JSON size limit, rate limits, no-store responses.
// Logs never contain the question, the history or the profile: only route, status, timing and mode.
import {loadConfig} from './config.mjs';
const hits=new Map();let day='',dayCount=0;
export function json(status,body,extra={}){return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...extra}});}
export const fail=(status,code,message)=>json(status,{error:{code,message}});
export function clientIp(req){const f=req.headers.get('x-forwarded-for');return (f?f.split(',')[0]:req.headers.get('x-real-ip')||'local').trim().slice(0,64);}
export function sameOrigin(req,cfg=loadConfig()){
 const origin=req.headers.get('origin');if(!origin)return req.headers.get('sec-fetch-site')!=='cross-site';
 let o;try{o=new URL(origin);}catch{return false;}
 const host=req.headers.get('x-forwarded-host')||req.headers.get('host');
 return o.host===host||cfg.allowedOrigins.includes(o.origin);
}
export function rateLimit(req,cfg=loadConfig(),now=Date.now()){
 const today=new Date(now).toISOString().slice(0,10);if(today!==day){day=today;dayCount=0;}
 if(++dayCount>cfg.limits.dailyPerInstance)return {ok:false,retryAfter:3600};
 const ip=clientIp(req),list=(hits.get(ip)||[]).filter(t=>now-t<cfg.limits.windowMs);
 if(list.length>=cfg.limits.perIpPerWindow){hits.set(ip,list);return {ok:false,retryAfter:Math.ceil((cfg.limits.windowMs-(now-list[0]))/1000)};}
 list.push(now);hits.set(ip,list);if(hits.size>5000)hits.delete(hits.keys().next().value);
 return {ok:true};
}
export async function readJson(req,maxBytes=loadConfig().limits.bodyBytes){
 if(!/^application\/json\b/i.test(req.headers.get('content-type')||''))throw Object.assign(new Error('json required'),{status:415,code:'json_required'});
 const len=Number(req.headers.get('content-length')||0);if(len>maxBytes)throw Object.assign(new Error('too large'),{status:413,code:'too_large'});
 const buf=await req.arrayBuffer();if(buf.byteLength>maxBytes)throw Object.assign(new Error('too large'),{status:413,code:'too_large'});
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf));}catch{throw Object.assign(new Error('bad json'),{status:400,code:'bad_json'});}
}
export function log(route,status,started,extra={}){console.log(JSON.stringify({route,status,ms:Date.now()-started,...extra}));}
export async function guarded(req,route,handler){
 const started=Date.now();
 try{
  if(req.method!=='POST')return fail(405,'method_not_allowed','POST only');
  if(!sameOrigin(req))return fail(403,'cross_origin','cross-origin requests are not accepted');
  const rl=rateLimit(req);if(!rl.ok){log(route,429,started);return new Response(JSON.stringify({error:{code:'rate_limited',message:'too many requests'}}),{status:429,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','retry-after':String(rl.retryAfter)}});}
  const body=await readJson(req);
  const res=await handler(body);
  log(route,200,started,{mode:res.mode,retrieval:res.retrieval,sources:res.sources?.length});
  return json(200,res);
 }catch(e){
  const status=e.status&&e.status<500?e.status:(e instanceof RangeError||e instanceof TypeError)?400:500;
  log(route,status,started,{code:e.code||e.name});
  return fail(status,e.code||(status===400?'invalid_input':'server_error'),status===500?'unexpected error':e.message);
 }
}
