// Loads the index files once per server instance (Vercel keeps warm instances between requests).
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const indexDir=new URL('../../rag/index/',import.meta.url);
let cached;
export function loadStore(){return cached??=(async()=>{
 const [chunksRaw,manifest]=await Promise.all([readFile(new URL('chunks.json',indexDir)),readFile(new URL('manifest.json',indexDir),'utf8').then(JSON.parse)]);
 const sha=createHash('sha256').update(chunksRaw).digest('hex');
 if(sha!==manifest.chunks_sha256)throw new Error('chunks.json does not match manifest.json; run python rag/build_index.py');
 const chunks=JSON.parse(chunksRaw.toString('utf8'));
 let vectors=null,vectorInfo={status:'missing'};
 try{
  const meta=JSON.parse(await readFile(new URL('vectors.json',indexDir),'utf8'));
  const buf=await readFile(new URL('vectors.i8',indexDir));
  if(meta.chunks_sha256!==manifest.chunks_sha256)vectorInfo={status:'stale',reason:'vectors were built for different chunks; re-run rag/embed_index.py'};
  else if(meta.count!==chunks.length||buf.length!==meta.count*meta.dim)vectorInfo={status:'invalid',reason:'vector file size does not match'};
  else{vectors={data:new Int8Array(buf.buffer,buf.byteOffset,buf.length),dim:meta.dim,scale:meta.scale,model:meta.model,queryPrefix:meta.query_prefix??'query: '};vectorInfo={status:'ok',model:meta.model,dim:meta.dim};}
 }catch(e){if(e.code!=='ENOENT')vectorInfo={status:'invalid',reason:e.message};}
 let tuning=null;
 if(vectors){try{const h=JSON.parse(await readFile(new URL('hybrid.json',indexDir),'utf8'));if(h.chunks_sha256===manifest.chunks_sha256)tuning=h.params;}catch{/* defaults in retrieve.mjs */}}
 return {chunks,manifest,vectors,vectorInfo,tuning};
})().catch(e=>{cached=undefined;throw e;});}
