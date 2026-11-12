import test from 'node:test';import assert from 'node:assert/strict';
import {createStaticServer} from '../tools/serve.mjs';
let server,base;
test.before(async()=>{process.env.RATE_LIMIT_PER_IP='5';delete process.env.ANTHROPIC_API_KEY;delete process.env.LLM_API_KEY;delete process.env.HF_TOKEN;server=createStaticServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${server.address().port}`;});
test.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));});
const post=(path,body,headers={})=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json',origin:base,...headers},body:typeof body==='string'?body:JSON.stringify(body)});
test('config reports retrieval-only when no model key is set, and reveals no provider details',async()=>{const r=await fetch(base+'/api/config');assert.equal(r.status,200);const j=await r.json();assert.equal(j.assistant,false);assert.equal(j.retrieval,'lexical');assert.deepEqual(Object.keys(j).sort(),['assistant','retrieval','version']);assert.equal(r.headers.get('cache-control'),'no-store');});
test('ask returns triage, sources and channels without echoing the question',async()=>{const q='شخص يهددني بنشر صوري ويبتزني synthetic-42';const r=await post('/api/ask',{question:q,profile:{location:'west_bank',age:'18plus'}});assert.equal(r.status,200);const text=await r.text();assert.ok(!text.includes('synthetic-42'));const j=JSON.parse(text);assert.equal(j.mode,'retrieval_only');assert.ok(j.sources.length);assert.ok(j.triage.steps.length);});
test('cross-origin, non-JSON, oversized, malformed and GET requests are refused',async()=>{assert.equal((await post('/api/ask',{question:'x'},{origin:'https://evil.example'})).status,403);assert.equal((await fetch(base+'/api/ask',{method:'POST',headers:{origin:base,'content-type':'text/plain'},body:'x'})).status,415);assert.equal((await post('/api/ask',{question:'x'.repeat(33000)})).status,413);assert.equal((await post('/api/ask','{bad')).status,400);assert.equal((await fetch(base+'/api/ask')).status,405);assert.equal((await post('/api/ask',{question:''})).status,400);});
test('per-IP rate limit answers 429 with Retry-After',async()=>{let last;for(let i=0;i<8;i++)last=await post('/api/search',{question:'تهديد'});assert.equal(last.status,429);assert.ok(Number(last.headers.get('retry-after'))>0);});
test('visit counter: counts once per visitor window, keeps only a total, and hides without a store',async()=>{
 const {createCounter}=await import('../lib/rag/counter.mjs');const {mkdtemp,readFile}=await import('node:fs/promises');const os=await import('node:os');const p=await import('node:path');
 const dir=await mkdtemp(p.join(os.tmpdir(),'sanad-')),file=new URL('file://'+p.join(dir,'v.json'));
 const c=createCounter({file});assert.equal(c.kind,'file');assert.equal(await c.hit(),1);assert.equal(await c.hit(),2);assert.deepEqual(JSON.parse(await readFile(file,'utf8')),{visits:2});
 const old=process.env.VERCEL;process.env.VERCEL='1';try{assert.equal(createCounter({file}),null);}finally{if(old===undefined)delete process.env.VERCEL;else process.env.VERCEL=old;}
 process.env.KV_REST_API_URL='https://example.upstash.io';process.env.KV_REST_API_TOKEN='t';let sent;
 try{const r=createCounter({fetchFn:async(u,o)=>{sent=JSON.parse(o.body);return new Response('{"result":7}');}});assert.equal(r.kind,'redis');assert.equal(await r.hit(),7);assert.deepEqual(sent,['INCR','sanad:visits']);}
 finally{delete process.env.KV_REST_API_URL;delete process.env.KV_REST_API_TOKEN;}
});
test('visit POST counts only from a same-site page, respects the rate limit, and hides small totals',async()=>{
 const v=await import('../api/visits.mjs');let n=0;v.setCounterForTests({kind:'mem',get:async()=>n,hit:async()=>++n});
 const req=(ip,headers={})=>new Request('http://sanad.local/api/visits',{method:'POST',headers:{host:'sanad.local','x-forwarded-for':ip,...headers}});
 const old=process.env.VISIT_MIN_DISPLAY;process.env.VISIT_MIN_DISPLAY='2';
 try{
  assert.deepEqual(await (await v.POST(req('10.0.0.1'))).json(),{count:null});assert.equal(n,0);                                   // no Origin: not counted
  await v.POST(req('10.0.0.2',{origin:'https://evil.example'}));assert.equal(n,0);                                              // other site: not counted
  await v.POST(req('10.0.0.3',{origin:'http://other.host','x-forwarded-host':'other.host'}));assert.equal(n,0);                 // forwarded host not trusted off Vercel
  assert.deepEqual(await (await v.POST(req('10.0.0.4',{origin:'http://sanad.local'}))).json(),{count:null});assert.equal(n,1);  // counted, but below the display threshold
  await v.POST(req('10.0.0.4',{origin:'http://sanad.local'}));assert.equal(n,1);                                                // same visitor again within 30 minutes
  assert.deepEqual(await (await v.POST(req('10.0.0.5',{origin:'http://sanad.local'}))).json(),{count:2});                        // shown once the threshold is reached
  delete process.env.VISIT_MIN_DISPLAY;assert.deepEqual(await (await v.POST(req('10.0.0.6',{origin:'http://sanad.local'}))).json(),{count:3});   // default: always shown
 }finally{if(old===undefined)delete process.env.VISIT_MIN_DISPLAY;else process.env.VISIT_MIN_DISPLAY=old;v.setCounterForTests(undefined);}
});
