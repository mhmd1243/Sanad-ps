import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {buildIndex,search,scopeAllows,normalize,safetySteps} from '../public/search.mjs';
import {expandCorpus} from '../public/policy.mjs';
const data=JSON.parse(await readFile(new URL('../public/data/articles.json',import.meta.url),'utf8'));const rows=expandCorpus(data);const index=buildIndex(data);
test('corpus comes from the primary CSV with unique article IDs',()=>{assert.equal(rows.length,2095);assert.equal(new Set(rows.map(r=>r.id)).size,2095);assert.equal(rows.filter(r=>r.tier==='core').length,1679);assert.ok(rows.every(r=>r.text&&r.source_url.startsWith('https://')));});
test('Gaza search never returns West Bank Penal Code',()=>{const hits=search(index,'تهديد ابتزاز صور',{location:'gaza',age:'13to17',limit:12});assert.ok(hits.length);assert.ok(hits.every(r=>r.jurisdiction_code!=='west_bank'));assert.ok(hits.some(r=>r.law_id==='ogb-merged-41'));});
test('West Bank excludes Gaza Penal Code',()=>{const hits=search(index,'ذم قدح تحقير',{location:'west_bank',limit:12});assert.ok(hits.length);assert.ok(hits.every(r=>r.jurisdiction_code!=='gaza_statutory_text'));});
test('other/ القدس does not present regional Penal Codes as applicable',()=>{assert.equal(scopeAllows({jurisdiction_code:'west_bank'},'other'),false);assert.equal(scopeAllows({jurisdiction_code:'gaza_statutory_text'},'other'),false);});
test('empty and stop-word-only questions do not invent results',()=>{assert.deepEqual(search(index,'   '),[]);assert.deepEqual(search(index,'انا هو هي في من'),[]);assert.deepEqual(search(index,'xyzqwerty987654'),[]);});
test('Arabic colloquial extortion finds supporting legal text',()=>{const hits=search(index,'حد بيبتزني بصوري وفيديوهات',{location:'gaza'});assert.ok(hits.length);assert.ok(hits.some(r=>r.law_id==='ogb-merged-41'));assert.ok(search(index,'حد بيبتزني بصوري وفيديوهات',{location:'gaza',limit:8}).some(r=>r.law_id==='ogb-merged-200'));});
test('the exact onboarding extortion scenario prioritizes threat provisions, not publication procedure',()=>{const hits=search(index,'شخص يهددني بنشر صوري ويبتزني',{location:'gaza',age:'13to17',limit:4});assert.equal(hits[0].law_id,'ogb-merged-41');assert.equal(hits[0].article,'15');assert.ok(hits.every(r=>/(?:بتز|ابتز|تهديد|هدد)/.test(normalize(r.text))));assert.ok(hits.every(r=>r.article!=='293'));});
test('minor immediate risk offers safe adult support before retrieval',()=>{const steps=safetySteps({age:'13to17',risk:'yes'});assert.match(steps[0],/مكان آمن/);assert.ok(steps.some(s=>s.includes('بالغ آمن')));});
test('normalization does not mutate displayed original text',()=>{const sample='إهانةٌ وخصوصيّة';assert.notEqual(normalize(sample),sample);assert.equal(sample,'إهانةٌ وخصوصيّة');});
test('West Bank never sees the Gaza-reported Telecom Law 3/1996',()=>{for(const q of ['اختراق حساب','تهديد عبر الهاتف','اتصالات ازعاج']){assert.ok(search(index,q,{location:'west_bank',limit:12}).every(r=>r.jurisdiction_code!=='gaza_reported_unverified'&&r.jurisdiction_code!=='gaza_statutory_text'));}});
test('a parent asking about bullying of a child never gets sexual-offence articles',()=>{for(const q of ['ابني عمره 14 بتعرض للتنمر','بنتي بتتعرض للتنمر في المدرسة','طفلي بيتعرض للضرب والاهانه']){const hits=search(index,q,{location:'west_bank',age:'13to17',limit:12});assert.ok(hits.every(r=>!/(?:هتك|اغتصاب|العرض)/.test(normalize(r.text))),q);}});
test('hacking and impersonation questions in dialect find the cybercrime law',()=>{for(const q of ['اخترقوا حسابي على فيسبوك','حدا هكر الانستا تبعي','حدا عمل حساب باسمي']){const hits=search(index,q,{location:'west_bank',limit:4});assert.ok(hits.some(r=>r.law_id==='ogb-merged-41'),q);}});
test('retrieval quality does not regress below the measured baseline',async()=>{const {evaluate}=await import('../tools/eval-search.mjs');const r=await evaluate();assert.ok(r.summary.eval_hits>=14,JSON.stringify(r.summary));assert.equal(r.summary.scenarios_pass,r.summary.scenarios_total,JSON.stringify(r.scenarios.filter(x=>!x.pass)));});
test('Gaza: decree-laws apply there too (owner, 2026-10-30), so Gaza results rank general law and the 1936 Penal Code together by relevance; West Bank order unchanged',()=>{
 for(const q of ['شخص بيبتزني بصوري','بيهددني ينشر صوري إذا ما دفعت','شخص يهددني بنشر صوري ويبتزني']){
  const hits=search(index,q,{location:'gaza',age:'18plus',limit:5}),ids=hits.map(r=>r.id);
  assert.equal(ids[0],'ogb-merged-41-article-15',q);assert.ok(ids.includes('jur-ogb-200-art-204'),q);assert.ok(hits.every(r=>r.jurisdiction_code!=='west_bank'),q);
 }
 const wb=search(index,'شخص يهددني بنشر صوري ويبتزني',{location:'west_bank',age:'18plus',limit:3}).map(r=>r.id);
 assert.deepEqual(wb.slice(0,2),['ogb-merged-41-article-15','jur-ogb-26-art-415']);  // 415: West Bank extortion by threat of exposure (art. 11, forgery, was noise)
});test('dialect set (tests/fixtures/dialect.json): every everyday sentence is read as the right problem and finds a matching text; formal questions never get the فصحى hint',async()=>{
 const {analyzeQuery,lowConfidence}=await import('../public/search.mjs');
 const fx=JSON.parse(await readFile(new URL('./fixtures/dialect.json',import.meta.url),'utf8'));
 const fails=[];
 for(const s of fx.sentences){const main=analyzeQuery(s.q).main?.name||'-',hits=search(index,s.q,{location:s.location,age:s.age,limit:4});
  if(!new RegExp(`^(?:${s.concept})$`).test(main)||!hits.some(r=>new RegExp(fx.topics[s.topic]).test(normalize(r.text))))fails.push(`${s.q} → ${main}`);}
 assert.deepEqual(fails,[],fails.join('\n'));
 for(const s of fx.notConcept)assert.notEqual(analyzeQuery(s.q).main?.name,s.concept,s.q);
 for(const s of fx.lowConfidence){const h=search(index,s.q,{location:s.location,limit:4});assert.ok(lowConfidence(s.q,h[0]?.score||0),s.q);}
 for(const s of fx.formal){const h=search(index,s.q,{location:s.location,limit:4});assert.ok(h.length,s.q);assert.ok(!lowConfidence(s.q,h[0]?.score||0),s.q);}
 assert.ok(fx.sentences.length>=150);
});
test('danger signals (grooming, violent threats, self-harm, published address, extortion) are always caught and never get the فصحى hint; everyday sentences are not flagged',async()=>{
 const {analyzeQuery,lowConfidence,dangerSignal}=await import('../public/search.mjs');
 const fx=JSON.parse(await readFile(new URL('./fixtures/dialect.json',import.meta.url),'utf8'));const fails=[];
 for(const s of fx.heldout.sentences){const main=analyzeQuery(s.q).main?.name||'-',hits=search(index,s.q,{location:s.location,age:s.age,limit:4});
  const topicOk=s.topic==='CHILD'&&main==='-'?true:hits.some(r=>new RegExp(fx.topics[s.topic]).test(normalize(r.text)));
  if(!new RegExp(`^(?:${s.concept})$`).test(main)||!topicOk)fails.push(`${s.q} → ${main}`);
  if(s.danger){if(!dangerSignal(s.q))fails.push('danger missed: '+s.q);if(lowConfidence(s.q,hits[0]?.score||0))fails.push('danger shown the hint: '+s.q);}}
 for(const q of fx.benign)if(dangerSignal(q))fails.push('false alarm: '+q);
 assert.deepEqual(fails,[],fails.join('\n'));
});
