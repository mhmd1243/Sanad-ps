// Query embedding for dense retrieval. The passages were embedded offline with intfloat/multilingual-e5-small
// (rag/embed_index.py); the query MUST use the same model and the "query: " prefix.
// Providers: hf (HF Inference API, needs HF_TOKEN), tei (a private embedding server), local (the quantized ONNX
// model runs inside this function; it is downloaded to /tmp on first use, so no token and no local machine),
// none.
import {embedLocally,localEmbedStatus} from './local-embed.mjs';
export function l2normalize(v){let n=0;for(const x of v)n+=x*x;n=Math.sqrt(n)||1;return Float32Array.from(v,x=>x/n);}
// Accepts the shapes inference servers return: [dim], [[dim]], [tokens][dim], [[tokens][dim]] → mean-pooled, normalized.
export function poolEmbedding(out){
 let a=out;while(Array.isArray(a)&&a.length===1&&Array.isArray(a[0]))a=a[0];
 if(!Array.isArray(a)||!a.length)throw new Error('empty embedding');
 if(typeof a[0]==='number')return l2normalize(a);
 if(Array.isArray(a[0])&&typeof a[0][0]==='number'){const dim=a[0].length,sum=new Float64Array(dim);for(const t of a)for(let i=0;i<dim;i++)sum[i]+=t[i];return l2normalize(Array.from(sum,x=>x/a.length));}
 throw new Error('unexpected embedding shape');
}
export function createEmbedder(cfg){
 if(cfg.provider==='none')return null;
 // In-process model: the load is lazy and cached per instance, so the 4 s remote timeout does not apply here.
 if(cfg.provider==='local')return async function embed(text){return embedLocally(text);};
 if(!['hf','tei'].includes(cfg.provider))return null;
 return async function embed(text){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),cfg.timeoutMs);
  try{
   const headers={'content-type':'application/json'};if(cfg.token)headers.authorization=`Bearer ${cfg.token}`;
   const body=cfg.provider==='tei'?{inputs:text,normalize:true}:{inputs:text,options:{wait_for_model:true}};
   const r=await fetch(cfg.url,{method:'POST',headers,body:JSON.stringify(body),signal:ctrl.signal});
   if(!r.ok)throw new Error(`embedding service ${r.status}`);
   return poolEmbedding(await r.json());
  }finally{clearTimeout(timer);}
 };
}

export {localEmbedStatus};
