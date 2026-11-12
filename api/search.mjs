// POST /api/search  {question, profile} → server-side hybrid retrieval only (no model call). Used by evaluation and debugging.
import {guarded} from '../lib/rag/http.mjs';
import {getRetriever} from '../lib/rag/pipeline.mjs';
import {safeProfile,validatedText,LIMITS} from '../public/policy.mjs';
export function POST(request){return guarded(request,'search',async body=>{
 const question=validatedText(body?.question,LIMITS.question);
 if(!question)throw Object.assign(new Error('empty question'),{status:400,code:'empty_question'});
 const r=await getRetriever(),profile=safeProfile(body?.profile);
 return {mode:'search',retrieval:r.mode,sources:await r.retrieve(question,{...profile,limit:8})};
});}
export function GET(){return new Response('POST only',{status:405,headers:{allow:'POST','cache-control':'no-store'}});}
