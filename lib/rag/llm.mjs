// The single boundary between Sanad and a language model. Everything before this file is ready and tested;
// to go live, set the environment variables described in docs/MANUAL.md and this file does the call.
import {loadConfig} from './config.mjs';
export class LlmUnavailable extends Error{constructor(code,message){super(message);this.code=code;}}

export function createLlm(cfg=loadConfig().llm){
 if(cfg.provider==='none'||!cfg.apiKey)return null;
 if(cfg.provider==='anthropic')return anthropic(cfg);
 if(cfg.provider==='openai-compatible')return openaiCompatible(cfg);
 return null;
}

// Claude through the official SDK. Model default claude-opus-5-5 (LLM_MODEL overrides, e.g. claude-haiku-5-5 for lower cost).
function anthropic(cfg){
 let client;
 return {provider:'anthropic',model:cfg.model,async complete({system,messages,maxTokens=cfg.maxTokens,cache=true}){
  const {default:Anthropic}=await import('@anthropic-ai/sdk');
  client??=new Anthropic({apiKey:cfg.apiKey,timeout:cfg.timeoutMs,maxRetries:1});
  const fallbackCapable=/^claude-(?:opus-5|opus-5-5|fable-5-1|sonnet-5-5)$/.test(cfg.model);
  let res;
  try{
   res=await client.beta.messages.create({
    model:cfg.model,
    max_tokens:maxTokens,
    system:[{type:'text',text:system,...(cache?{cache_control:{type:'ephemeral'}}:{})}],   // stable prompt → cached across users
    messages,
    ...(cfg.effort?{output_config:{effort:cfg.effort}}:{}),
    ...(fallbackCapable?{betas:['server-side-fallback-2026-07-01'],fallbacks:'default'}:{})
   });
  }catch(e){
   if(e instanceof Anthropic.RateLimitError)throw new LlmUnavailable('rate_limited','model rate limited');
   if(e instanceof Anthropic.AuthenticationError||e instanceof Anthropic.PermissionDeniedError)throw new LlmUnavailable('auth','model credentials rejected');
   if(e instanceof Anthropic.BadRequestError)throw new LlmUnavailable('bad_request','model rejected the request');
   if(e instanceof Anthropic.APIConnectionTimeoutError)throw new LlmUnavailable('timeout','model timed out');
   if(e instanceof Anthropic.APIError)throw new LlmUnavailable('upstream','model service error');
   throw e;
  }
  if(res.stop_reason==='refusal')throw new LlmUnavailable('refusal','model declined');
  const text=res.content.filter(b=>b.type==='text').map(b=>b.text).join('').trim();
  if(!text)throw new LlmUnavailable('empty','empty answer');
  return {text,truncated:res.stop_reason==='max_tokens',model:res.model,usage:{input:res.usage?.input_tokens,output:res.usage?.output_tokens,cache_read:res.usage?.cache_read_input_tokens}};
 }};
}

// Any OpenAI-compatible chat endpoint (for a provider other than Claude). LLM_BASE_URL + LLM_MODEL + LLM_API_KEY.
function openaiCompatible(cfg){
 if(!cfg.baseUrl||!cfg.model)return null;
 return {provider:'openai-compatible',model:cfg.model,async complete({system,messages,maxTokens=cfg.maxTokens,responseSchema}){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),cfg.timeoutMs);
  try{
   const r=await fetch(cfg.baseUrl.replace(/\/$/,'')+'/chat/completions',{method:'POST',signal:ctrl.signal,
    headers:{'content-type':'application/json',authorization:`Bearer ${cfg.apiKey}`},
    body:JSON.stringify({model:cfg.model,max_tokens:Math.min(maxTokens,4000),...(responseSchema&&(cfg.nativeStructured===true||(cfg.nativeStructured!==false&&/^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/openai\/?$/.test(cfg.baseUrl)))?{response_format:{type:'json_schema',json_schema:{name:'sanad_answer',strict:true,schema:responseSchema}}}:{}),messages:[{role:'system',content:system},...messages]})});
   if(r.status===429)throw new LlmUnavailable('rate_limited','model rate limited');
   if(r.status===401||r.status===403)throw new LlmUnavailable('auth','model credentials rejected');
   if(!r.ok)throw new LlmUnavailable('upstream',`model service ${r.status}`);
   const j=await r.json(),choice=j.choices?.[0],text=choice?.message?.content?.trim();
   if(!text)throw new LlmUnavailable('empty','empty answer');
   return {text,truncated:choice.finish_reason==='length',model:j.model??cfg.model,usage:{input:j.usage?.prompt_tokens,output:j.usage?.completion_tokens}};
  }catch(e){if(e.name==='AbortError')throw new LlmUnavailable('timeout','model timed out');throw e;}
  finally{clearTimeout(timer);}
 }};
}
