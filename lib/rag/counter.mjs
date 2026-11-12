// Visit counter: one anonymous total, nothing else. No cookie, browser storage or identifier is kept, and Sanad stores no IP
// (api/visits.mjs holds it briefly in memory to skip repeat visits; the host keeps its usual access logs).
// Storage: Upstash Redis (free tier, added from Vercel → Storage/Marketplace, which sets KV_REST_API_URL/KV_REST_API_TOKEN)
// or, when running on this computer, a small local file. On Vercel without Redis the counter is simply hidden.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const KEY='sanad:visits';
const env=k=>(process.env[k]??'').trim();

export function createCounter({file=new URL('../../.data/visits.json',import.meta.url),fetchFn=fetch}={}){
 const url=env('KV_REST_API_URL')||env('UPSTASH_REDIS_REST_URL'),token=env('KV_REST_API_TOKEN')||env('UPSTASH_REDIS_REST_TOKEN');
 if(url&&token){
  const call=async cmd=>{const r=await fetchFn(url.replace(/\/$/,''),{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify(cmd),signal:AbortSignal.timeout(3000)});if(!r.ok)throw new Error('counter store '+r.status);const j=await r.json();return Number(j.result)||0;};
  return {kind:'redis',get:()=>call(['GET',KEY]),hit:()=>call(['INCR',KEY])};
 }
 if(env('VERCEL'))return null;                       // serverless file system is read-only and per instance
 let chain=Promise.resolve();
 const read=async()=>{try{return Number(JSON.parse(await readFile(file,'utf8')).visits)||0;}catch{return 0;}};
 return {kind:'file',get:read,hit:()=>chain=chain.then(async()=>{const n=await read()+1;await mkdir(new URL('./',file),{recursive:true});await writeFile(file,JSON.stringify({visits:n}));return n;})};
}
