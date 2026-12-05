import {versionIntent,sourceInfoFor} from '../lib/rag/version.mjs';
// Measures retrieval quality: the evaluation set from the legal package + everyday (dialect) scenarios.
// Usage: node tools/eval-search.mjs [--json] [--server]   (--server uses the hybrid server retriever)
import {readFile} from 'node:fs/promises';
import {buildIndex,search,normalize,lowConfidence} from '../public/search.mjs';
const root=new URL('../',import.meta.url),args=new Set(process.argv.slice(2));
const evalSet=JSON.parse(await readFile(new URL('data/source/evaluation_questions.json',root),'utf8'));
const scenarios=JSON.parse(await readFile(new URL('tests/fixtures/scenarios.json',root),'utf8'));
let run;
if(args.has('--server')){const {createRetriever}=await import('../lib/rag/retrieve.mjs');const r=await createRetriever();run=async(q,o)=>(await r.retrieve(q,o)).map(x=>({...x,id:x.article_id}));}
else{const index=buildIndex(JSON.parse(await readFile(new URL('public/data/articles.json',root),'utf8')));run=async(q,o)=>search(index,q,o);}
export async function evaluate(runFn){
 const run1=runFn||run;
 const out={eval:[],scenarios:[],metadata:[]};
 for(const e of evalSet){if(e.evaluation_type==='source_metadata_clarification'){const info=await sourceInfoFor(versionIntent(e.question));out.metadata.push({id:e.id,pass:info?.needsClarification===true&&!info.law_id});continue;}const exp=e.expected_record_ids||[];if(!exp.length)continue;const ids=(await run1(e.question,{location:'unknown',limit:4})).map(r=>r.id);out.eval.push({id:e.id,hit:exp.some(i=>ids.includes(i)),question:e.question,got:ids});}
 for(const s of scenarios){const rows=await run1(s.q,{location:s.location,age:s.age,limit:4}),ids=rows.map(r=>r.id),fails=[];
  if(s.expectLowConfidence&&(!lowConfidence(s.q,rows[0]?.score||0)||rows.length))fails.push('expected clarification with no legal citations');
  if(s.expect&&!s.expect.some(i=>ids.slice(0,s.top||4).includes(i)))fails.push('expected '+s.expect.join('|'));
  if(s.expectAnyLaw&&!rows.some(r=>s.expectAnyLaw.includes(r.law_id)))fails.push('expected law '+s.expectAnyLaw.join('|'));
  if(s.textMatch&&!rows.some(r=>new RegExp(s.textMatch).test(normalize(r.text))))fails.push('expected text '+s.textMatch);
  if(s.forbid){const re=new RegExp(s.forbid);const bad=rows.filter(r=>re.test(normalize(r.text)));if(bad.length)fails.push('forbidden '+bad.map(r=>r.id).join(','));}
  if(s.forbidJurisdiction&&rows.some(r=>r.jurisdiction_code===s.forbidJurisdiction))fails.push('wrong jurisdiction');
  if(s.minHits&&rows.length<s.minHits)fails.push('no results');
  out.scenarios.push({q:s.q,pass:!fails.length,fails,got:ids});}
 out.summary={metadata_pass:out.metadata.filter(x=>x.pass).length,metadata_total:out.metadata.length,eval_hits:out.eval.filter(x=>x.hit).length,eval_total:out.eval.length,scenarios_pass:out.scenarios.filter(x=>x.pass).length,scenarios_total:out.scenarios.length};
 return out;
}
if(process.argv[1]&&import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())){const r=await evaluate();if(args.has('--json'))console.log(JSON.stringify(r,null,1));else{for(const x of r.eval)console.log(x.hit?'HIT ':'MISS',x.id,x.question.slice(0,50),x.hit?'':x.got.join(' '));for(const x of r.scenarios)console.log(x.pass?'PASS':'FAIL',x.q,x.fails.join('; '),x.pass?'':x.got.join(' '));console.log(r.summary);}}
