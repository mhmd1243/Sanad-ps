import {CHAT_LIMITS} from '../../public/conversation.mjs';
// All runtime settings come from environment variables (Vercel → Project → Settings → Environment Variables).
// Nothing here is a secret by default; keys are read only on the server and never sent to the browser.
const env=(k,d='')=>(process.env[k]??d).trim();
const int=(k,d,min,max)=>{const n=Number.parseInt(env(k,String(d)),10);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):d;};
export function loadConfig(){
 const llmProvider=env('LLM_PROVIDER',env('ANTHROPIC_API_KEY')?'anthropic':env('LLM_API_KEY')?'openai-compatible':'none').toLowerCase();
 return Object.freeze({
  llm:Object.freeze({
   structuredAnswers:env('STRUCTURED_ANSWERS','1')!=='0',
   nativeStructured:env('NATIVE_STRUCTURED_OUTPUT','auto')==='auto'?undefined:env('NATIVE_STRUCTURED_OUTPUT')==='1',
   provider:['anthropic','openai-compatible','none'].includes(llmProvider)?llmProvider:'none',
   apiKey:env('ANTHROPIC_API_KEY')||env('LLM_API_KEY'),
   model:env('LLM_MODEL',llmProvider==='anthropic'?'claude-opus-5-5':''),
   baseUrl:env('LLM_BASE_URL'),                       // openai-compatible only, e.g. https://api.groq.com/openai/v1
   effort:env('LLM_EFFORT','low'),                     // anthropic: low | medium | high
   maxTokens:int('LLM_MAX_TOKENS',6000,256,16000),
   timeoutMs:int('LLM_TIMEOUT_MS',40000,5000,55000)
  }),
  // Before retrieval the model turns dialect or a long story into short formal search queries. QUERY_REWRITE=0 turns it off.
  rewrite:Object.freeze({
   enabled:env('QUERY_REWRITE','1')!=='0',
   model:env('QUERY_REWRITE_MODEL',llmProvider==='anthropic'?'claude-haiku-5-5':env('LLM_MODEL')),
   timeoutMs:int('QUERY_REWRITE_TIMEOUT_MS',8000,2000,20000)
  }),
  embeddings:Object.freeze({
   provider:env('EMBEDDINGS_PROVIDER',env('HF_TOKEN')?'hf':'none').toLowerCase(),
   token:env('HF_TOKEN'),
   url:env('EMBEDDINGS_URL','https://router.huggingface.co/hf-inference/models/intfloat/multilingual-e5-small/pipeline/feature-extraction'),
   timeoutMs:int('EMBEDDINGS_TIMEOUT_MS',4000,500,15000)
  }),
  limits:Object.freeze({
   perIpPerWindow:int('RATE_LIMIT_PER_IP',12,1,1000),
   windowMs:int('RATE_LIMIT_WINDOW_MS',10*60*1000,10000,24*3600*1000),
   dailyPerInstance:int('DAILY_LIMIT_PER_INSTANCE',400,1,1000000),
   bodyBytes:CHAT_LIMITS.bodyBytes,historyTurns:CHAT_LIMITS.messages,contextArticles:int('CONTEXT_ARTICLES',6,2,10)
  }),
  allowedOrigins:env('ALLOWED_ORIGINS').split(',').map(s=>s.trim()).filter(Boolean),
  debugPrompt:env('SANAD_DEBUG_PROMPT')==='1'&&env('VERCEL_ENV')!=='production'
 });
}
