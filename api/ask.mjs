// POST /api/ask  {question, profile:{location,age,risk}, history:[{role,content}]}
// → {triage, warning, sources, services, mode:'llm'|'retrieval_only', answer, llm:{status}}
import {guarded} from '../lib/rag/http.mjs';
import {answer} from '../lib/rag/pipeline.mjs';
export function POST(request){return guarded(request,'ask',body=>answer(body));}
export function GET(){return new Response('POST only',{status:405,headers:{allow:'POST','cache-control':'no-store'}});}
