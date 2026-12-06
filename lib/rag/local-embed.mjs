// In-Vercel E5 query embeddings: no external embedding service, no HF token, nothing installed on a laptop.
// The public quantized ONNX model (~118 MB) is downloaded into /tmp the first time an instance needs it and is
// reused by every warm request on that instance. Must match rag/embed_index.py: intfloat/multilingual-e5-small,
// 384 dims, normalized, "query: " prefix (added by lib/rag/retrieve.mjs from vectors.json).
const MODEL = 'Xenova/multilingual-e5-small';
const CACHE_DIR = (process.env.EMBED_CACHE_DIR || '/tmp/hf-cache').trim();
const LOAD_TIMEOUT_MS = Math.max(5000, Math.min(55000, Number.parseInt(process.env.LOCAL_EMBED_TIMEOUT_MS || '45000', 10) || 45000));
let pipelinePromise;
let state = 'cold'; // cold | loading | ready | failed

function loadPipeline() {
 return pipelinePromise ??= (async () => {
  state = 'loading';
  // Imported lazily: a deployment with EMBEDDINGS_PROVIDER=none never loads onnxruntime at all.
  const { pipeline, env } = await import('@huggingface/transformers');
  env.allowLocalModels = false;   // the copy inside node_modules is not shipped to the function
  env.allowRemoteModels = true;   // public files from huggingface.co; no token required
  env.useBrowserCache = false;
  env.useFSCache = true;
  env.cacheDir = CACHE_DIR;       // /tmp is the only writable path inside a Vercel function
  if (process.env.HF_TOKEN) env.remoteAuthToken = process.env.HF_TOKEN;
  const pipe = await pipeline('feature-extraction', MODEL, { dtype: 'q8' });
  state = 'ready';
  return pipe;
 })().catch(error => { state = 'failed'; pipelinePromise = undefined; throw error; });
}

export function localEmbedStatus() {
 return { provider: 'local', model: MODEL, state, cacheDir: CACHE_DIR };
}

// Same contract as the remote embedder: one normalized 384-dim Float32Array for the query text.
export async function embedLocally(text) {
 const load = loadPipeline();
 let timer;
 const guard = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`local embedding model not ready within ${LOAD_TIMEOUT_MS} ms`)), LOAD_TIMEOUT_MS); });
 let pipe;
 try { pipe = await Promise.race([load, guard]); } finally { clearTimeout(timer); }
 const out = await pipe(text, { pooling: 'mean', normalize: true });
 const values = typeof out.tolist === 'function' ? out.tolist()[0] : Array.from(out.data);
 if (!Array.isArray(values) || values.length !== 384) throw new Error(`unexpected embedding shape (${values?.length})`);
 return Float32Array.from(values);
}
