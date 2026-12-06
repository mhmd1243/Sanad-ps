// Hybrid retriever: Arabic lexical ranking (shared with the browser) + optional E5 dense vectors,
// fused with Reciprocal Rank Fusion, then grouped back to whole articles for citation.
import {GAZA_DECREES_APPLY,balanceRegions,keepRegionalPenal,lowConfidence,buildIndex,rank,analyzeQuery,passesGates,lawWeight,scopeAllows,isMinor,normalize,LAWS} from '../../public/search.mjs';
import {safeProfile,validatedText} from '../../public/policy.mjs';
import {loadStore} from './store.mjs';
import {denseScores} from './dense.mjs';
import {createEmbedder} from './embeddings.mjs';
import {loadConfig} from './config.mjs';
import {regionNote} from './prompt.mjs';

const RRF_K=60,CANDIDATES=40,GAZA_SCOPE=new Set(['gaza_statutory_text','gaza_reported_unverified']);
// Dense weighting. Lexical search stays primary; dense adds weight to lexical candidates and may add new ones only when
// very similar. These defaults are the values tools/tune-hybrid.mjs picked on the real vectors (dense_weight .1):
// weights of .25 and above measured worse than lexical search on the eval set and the scenarios.
// rag/index/hybrid.json overrides them when its chunks fingerprint matches; DENSE_* env vars override both, so the
// weighting can be changed from the Vercel dashboard without touching the code.
export const DEFAULT_TUNING=Object.freeze({dense_weight:.1,dense_min:.78,dense_new_min:.82,dense_top:40});
function num(k){const v=Number.parseFloat(process.env[k]??'');return Number.isFinite(v)?v:undefined;}
export function envTuning(){
 const t={},w=num('DENSE_WEIGHT'),a=num('DENSE_MIN'),b=num('DENSE_NEW_MIN'),c=num('DENSE_TOP');
 if(w!==undefined)t.dense_weight=Math.min(1,Math.max(0,w));
 if(a!==undefined)t.dense_min=Math.min(1,Math.max(0,a));
 if(b!==undefined)t.dense_new_min=Math.min(1,Math.max(0,b));
 if(c!==undefined)t.dense_top=Math.max(1,Math.round(c));
 return t;
}

export async function createRetriever({store,embedder,tuning}={}){
 const s=store??await loadStore();
 const t={...DEFAULT_TUNING,...(s.tuning||{}),...envTuning(),...(tuning||{})};
 const embed=embedder===undefined?createEmbedder(loadConfig().embeddings):embedder;
 const index=buildIndex(s.chunks);                 // validates every chunk (ids, hosts, jurisdictions) and adds lexical fields
 const byId=new Map(index.map((c,i)=>[c.id,i]));
 const dense=s.vectors&&embed?s.vectors:null;
 const mode=dense?'hybrid':'lexical';

 async function retrieve(question,options={}){
  const q0=validatedText(question);if(!q0)return [];
  const profile=safeProfile(options),q=analyzeQuery(q0),childCase=isMinor(profile.age)||q.child;
  const limit=Math.max(1,Math.min(10,options.limit??6));
  const lexical=rank(index,q0,profile).slice(0,CANDIDATES),low=lowConfidence(q0,lexical[0]?.score||0);
  const fused=new Map();
  const add=(i,r,source,w=1)=>{const e=fused.get(i)??{i,score:0,sources:[]};e.score+=w/(RRF_K+r+1);e.sources.push(source);fused.set(i,e);};
  lexical.forEach((x,r)=>add(byId.get(x.row.id),r,'lexical'));
  let denseUsed=false;
  if(dense){
   try{
    const qv=await embed(dense.queryPrefix+q0);
    if(qv.length===dense.dim){
     const hits=denseScores(dense,qv,i=>scopeAllows(index[i],profile.location)&&passesGates(index[i],q));
     if(t.dense_weight>0)hits.map(h=>({...h,score:h.score*lawWeight(index[h.i],q,childCase)})).sort((a,b)=>b.score-a.score)
      .slice(0,t.dense_top).filter(h=>h.score>(fused.has(h.i)?t.dense_min:t.dense_new_min)).forEach((h,r)=>add(h.i,r,'dense',t.dense_weight));
     denseUsed=true;
    }
   }catch{/* embedding service down or slow: lexical results still stand */}
  }
  // Group chunks back into articles; keep every matching part so long articles are cited with the right paragraph.
  const articles=new Map();
  for(const e of [...fused.values()].sort((a,b)=>b.score-a.score)){
   const c=index[e.i],a=articles.get(c.article_id);
   if(a){a.parts.push(c);continue;}
   articles.set(c.article_id,{article_id:c.article_id,score:e.score,sources:e.sources,parts:[c]});
  }
  let ranked=[...articles.values()].sort((a,b)=>b.score-a.score);
  // Gaza: Gaza-scope laws and general Palestinian laws alternate, as in the browser search (public/search.mjs rank()).
  if(profile.location==='gaza'&&!GAZA_DECREES_APPLY){const g=ranked.filter(x=>GAZA_SCOPE.has(x.parts[0].jurisdiction_code)),n=ranked.filter(x=>!GAZA_SCOPE.has(x.parts[0].jurisdiction_code));ranked=[];while(g.length||n.length){if(g.length)ranked.push(g.shift());if(n.length)ranked.push(n.shift());}}
  // Region unknown: West Bank and Gaza penal texts take turns, as in the browser search (balanceRegions).
  if(profile.location==='unknown')ranked=balanceRegions(ranked,a=>a.parts[0].jurisdiction_code);
  if(isMinor(profile.age))ranked=keepRegionalPenal(ranked,a=>a.parts[0],q,Math.min(2,limit-2));
  // For a child, the special child/juvenile text must appear next to the general penal text (system prompt §5).
  if(childCase&&ranked.length&&!ranked.slice(0,limit).some(a=>[LAWS.child,LAWS.juvenile].includes(a.parts[0].law_id))){
   const special=ranked.find(a=>[LAWS.child,LAWS.juvenile].includes(a.parts[0].law_id));
   if(special)ranked=[...ranked.slice(0,limit-1).filter(a=>a!==special),special];
  }
  return ranked.slice(0,limit).map(a=>({...toResult(a,denseUsed),low_confidence:low}));
 }
 return {retrieve,mode,tuning:t,info:{chunks:index.length,vectors:s.vectorInfo,mode,tuning:t}};
}

function toResult(a,denseUsed){
 const c=a.parts[0],parts=[...a.parts].sort((x,y)=>x.part-y.part);
 return {
  article_id:a.article_id,id:a.article_id,law_id:c.law_id,law_name:c.law_name,article:c.article,
  text:parts.map(p=>p.text).join('\n…\n'),
  jurisdiction_code:c.jurisdiction_code,tier:c.tier,gaza_applicability:c.gaza_applicability,region_note:regionNote(c.region_note),
  version_basis:c.version_basis,effective_from:c.effective_from,source_url:c.source_url,
  score:Number(a.score.toFixed(5)),matched_by:[...new Set(a.sources)],dense:denseUsed
 };
}

export {normalize};
