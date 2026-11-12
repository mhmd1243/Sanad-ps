// GET /api/config → what the server can do, so the page knows whether to use the assistant or local search.
// Reveals no model name, key or provider details.
import {json} from '../lib/rag/http.mjs';
import {loadConfig} from '../lib/rag/config.mjs';
import {createLlm} from '../lib/rag/llm.mjs';
import {getRetriever} from '../lib/rag/pipeline.mjs';
export async function GET(){
 const cfg=loadConfig();let retrieval='unavailable';
 try{retrieval=(await getRetriever()).mode;}catch{}
 return json(200,{assistant:Boolean(createLlm(cfg.llm))&&retrieval!=='unavailable',retrieval,version:2});
}
