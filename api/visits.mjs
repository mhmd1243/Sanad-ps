// GET /api/visits → {count}   POST /api/visits → counts one visit, returns {count}.
// count is null when no store is set up, or while the total is below VISIT_MIN_DISPLAY (default 1: always shown once there is a visit).
// Only a running total is stored. The IP is held briefly in this instance's memory to skip repeat visits and is never
// stored by Sanad; the hosting provider keeps its usual access logs.
import {json,clientIp,rateLimit} from '../lib/rag/http.mjs';
import {loadConfig} from '../lib/rag/config.mjs';
import {createCounter} from '../lib/rag/counter.mjs';
let counter;const recent=new Map();
const store=()=>counter===undefined?(counter=createCounter()):counter;
export function setCounterForTests(c){counter=c;recent.clear();}
const minDisplay=()=>{const n=Number(process.env.VISIT_MIN_DISPLAY??1);return Number.isInteger(n)&&n>=0?n:1;};
const shown=n=>json(200,{count:Number.isInteger(n)&&n>=minDisplay()?n:null});

// Counting needs a real same-site page load: an Origin header that matches this host (a plain curl loop sends none).
// x-forwarded-host is only trusted on Vercel, where the platform sets it.
export function pageOrigin(req,cfg=loadConfig()){
 const origin=req.headers.get('origin');if(!origin)return false;
 let o;try{o=new URL(origin);}catch{return false;}
 const host=(process.env.VERCEL&&req.headers.get('x-forwarded-host'))||req.headers.get('host');
 return o.host===host||cfg.allowedOrigins.includes(o.origin);
}

export async function GET(){
 const c=store();if(!c)return json(200,{count:null});
 try{return shown(await c.get());}catch{return json(200,{count:null});}
}
export async function POST(request){
 const c=store();if(!c)return json(200,{count:null});
 if(!pageOrigin(request)||/bot|crawl|spider|preview|headless/i.test(request.headers.get('user-agent')||''))return GET();
 if(!rateLimit(request).ok)return GET();
 // Best effort: the 30-minute repeat window lives in this instance's memory, so another serverless instance may count again.
 const ip=clientIp(request),now=Date.now(),last=recent.get(ip)||0;
 if(now-last<30*60*1000)return GET();
 recent.set(ip,now);if(recent.size>5000)recent.delete(recent.keys().next().value);
 try{return shown(await c.hit());}catch{return json(200,{count:null});}
}
