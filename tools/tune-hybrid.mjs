// Picks the dense weighting for hybrid search on the real E5 vectors and writes rag/index/hybrid.json.
// Needs rag/index/vectors.* and reports/query_vectors.json (python tools/dump_query_vectors.py).
// Rule: a setting is only eligible if it is at least as good as lexical search on BOTH the eval set and the scenarios.
// Usage: node tools/tune-hybrid.mjs [--dry-run]
import {readFile,writeFile} from 'node:fs/promises';
import {loadStore} from '../lib/rag/store.mjs';
import {createRetriever} from '../lib/rag/retrieve.mjs';
import {evaluate} from './eval-search.mjs';
import {validatedText} from '../public/policy.mjs';
const root=new URL('../',import.meta.url),dry=process.argv.includes('--dry-run');
const store=await loadStore();
if(!store.vectors)throw new Error(`vectors not usable (${store.vectorInfo.status}); run python rag/embed_index.py`);
const cache=JSON.parse(await readFile(new URL('reports/query_vectors.json',root),'utf8'));
if(cache.model!==store.vectors.model)throw new Error('query vectors were made with a different model');
const byText=new Map(Object.entries(cache.items).map(([q,v])=>[validatedText(q),Float32Array.from(v)]));
const embedder=async text=>{const q=text.startsWith(cache.prefix)?text.slice(cache.prefix.length):text;const v=byText.get(q);if(!v)throw new Error('no cached vector');return v;};
const asRun=r=>async(q,o)=>(await r.retrieve(q,o)).map(x=>({...x,id:x.article_id}));
const score=async(tuning,emb=embedder)=>{const r=await createRetriever({store:{...store,tuning:null},embedder:emb,tuning});const res=await evaluate(asRun(r));
 let dense=0,total=0;for(const e of res.eval)total+=e.got.length;
 for(const e of res.eval){const rows=await r.retrieve(e.question,{location:'unknown',limit:4});dense+=rows.filter(x=>x.matched_by.includes('dense')).length;}
 return {...res.summary,dense_share:total?+(dense/total).toFixed(2):0,misses:[...res.eval.filter(x=>!x.hit).map(x=>x.id),...res.scenarios.filter(x=>!x.pass).map(x=>x.q)]};};
const lexical=await score({dense_weight:0});
console.log('lexical',JSON.stringify(lexical));
const rows=[];
for(const dense_weight of [.05,.1,.25,.5,.75,1])for(const dense_min of [.78,.8,.82,.84,.86,.88,.9])for(const extra of [0,.02,.04,1])for(const dense_top of [10,20,40]){
 const params={dense_weight,dense_min,dense_new_min:Math.min(1.01,+(dense_min+extra).toFixed(2)),dense_top};
 rows.push({params,...await score(params)});
}
const ok=rows.filter(r=>r.eval_hits>=lexical.eval_hits&&r.scenarios_pass>=lexical.scenarios_pass);
// Best total first; among ties, the one where dense contributes most (that is the point of hybrid), then the lighter weight.
ok.sort((a,b)=>(b.eval_hits+b.scenarios_pass)-(a.eval_hits+a.scenarios_pass)||b.dense_share-a.dense_share||a.params.dense_weight-b.params.dense_weight);
for(const r of ok.slice(0,8))console.log('ok  ',JSON.stringify(r));
console.log(`${ok.length} of ${rows.length} settings are not worse than lexical`);
const best=ok[0];
const out=best?{params:best.params,result:best,lexical}:{params:{dense_weight:0},result:lexical,lexical,note:'no dense setting matched lexical quality; dense search disabled'};
Object.assign(out,{chunks_sha256:store.manifest.chunks_sha256,model:store.vectors.model,created:new Date().toISOString().slice(0,19)+'Z',
 eval_size:{eval:lexical.eval_total,scenarios:lexical.scenarios_total},caution:'Tuned on a small set (16 eval questions + 14 scenarios); re-run after adding questions.'});
console.log('chosen',JSON.stringify(out.params),JSON.stringify(out.result));
if(!dry)await writeFile(new URL('rag/index/hybrid.json',root),JSON.stringify(out,null,1)+'\n');
