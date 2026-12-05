import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {buildIndex,search,scopeAllows,normalize,safetySteps} from '../public/search.mjs';
import {expandCorpus} from '../public/policy.mjs';
const data=JSON.parse(await readFile(new URL('../public/data/articles.json',import.meta.url),'utf8'));const rows=expandCorpus(data);const index=buildIndex(data);
test('corpus comes from the primary CSV with unique article IDs',()=>{assert.equal(rows.length,2095);assert.equal(new Set(rows.map(r=>r.id)).size,2095);assert.equal(rows.filter(r=>r.tier==='core').length,1679);assert.ok(rows.every(r=>r.text&&r.source_url.startsWith('https://')));});
test('Gaza search never returns West Bank Penal Code',()=>{const hits=search(index,'تهديد ابتزاز صور',{location:'gaza',age:'13to17',limit:12});assert.ok(hits.length);assert.ok(hits.every(r=>r.jurisdiction_code!=='west_bank'));assert.ok(hits.some(r=>r.law_id==='ogb-merged-41'));});
test('West Bank excludes Gaza Penal Code',()=>{const hits=search(index,'ذم قدح تحقير',{location:'west_bank',limit:12});assert.ok(hits.length);assert.ok(hits.every(r=>r.jurisdiction_code!=='gaza_statutory_text'));});
test('other/ القدس does not present regional Penal Codes as applicable',()=>{assert.equal(scopeAllows({jurisdiction_code:'west_bank'},'other'),false);assert.equal(scopeAllows({jurisdiction_code:'gaza_statutory_text'},'other'),false);});
test('empty and stop-word-only questions do not invent results',()=>{assert.deepEqual(search(index,'   '),[]);assert.deepEqual(search(index,'انا هو هي في من'),[]);assert.deepEqual(search(index,'xyzqwerty987654'),[]);});
test('Arabic colloquial extortion finds the direct cyber threat provision without inventing local-code elements',()=>{const hits=search(index,'حد بيبتزني بصوري وفيديوهات',{location:'gaza'});assert.ok(hits.length);assert.ok(hits.some(r=>r.law_id==='ogb-merged-41'&&r.article==='15'));});
test('the exact onboarding extortion scenario prioritizes threat provisions, not publication procedure',()=>{const hits=search(index,'شخص يهددني بنشر صوري ويبتزني',{location:'gaza',age:'13to17',limit:4});assert.equal(hits[0].law_id,'ogb-merged-41');assert.equal(hits[0].article,'15');assert.ok(hits.every(r=>/(?:بتز|ابتز|تهديد|هدد)/.test(normalize(r.text))));assert.ok(hits.every(r=>r.article!=='293'));});
test('minor immediate risk offers safe adult support before retrieval',()=>{const steps=safetySteps({age:'13to17',risk:'yes'});assert.match(steps[0],/مكان آمن/);assert.ok(steps.some(s=>s.includes('بالغ آمن')));});
test('normalization does not mutate displayed original text',()=>{const sample='إهانةٌ وخصوصيّة';assert.notEqual(normalize(sample),sample);assert.equal(sample,'إهانةٌ وخصوصيّة');});
test('unrelated digital queries do not retrieve telecom provider statutes',()=>{for(const q of ['اختراق حساب','تهديد عبر الهاتف','اتصالات ازعاج']){assert.ok(search(index,q,{location:'west_bank',limit:12}).every(r=>r.jurisdiction_code!=='gaza_reported_unverified'&&r.jurisdiction_code!=='gaza_statutory_text'));}});
test('a parent asking about bullying of a child never gets sexual-offence articles',()=>{for(const q of ['ابني عمره 14 بتعرض للتنمر','بنتي بتتعرض للتنمر في المدرسة','طفلي بيتعرض للضرب والاهانه']){const hits=search(index,q,{location:'west_bank',age:'13to17',limit:12});assert.ok(hits.every(r=>!/(?:هتك|اغتصاب|العرض)/.test(normalize(r.text))),q);}});
test('hacking returns the access provision; a bare fake-account report asks for clarifying facts',async()=>{for(const q of ['اخترقوا حسابي على فيسبوك','حدا هكر الانستا تبعي']){const hits=search(index,q,{location:'west_bank',limit:4});assert.ok(hits.some(r=>r.law_id==='ogb-merged-41'),q);}const {lowConfidence}=await import('../public/search.mjs');const q='حدا عمل حساب باسمي';assert.deepEqual(search(index,q,{location:'west_bank'}),[]);assert.ok(lowConfidence(q));});
test('retrieval quality does not regress below the measured baseline',async()=>{const {evaluate}=await import('../tools/eval-search.mjs');const r=await evaluate();assert.ok(r.summary.eval_hits>=14,JSON.stringify(r.summary));assert.equal(r.summary.scenarios_pass,r.summary.scenarios_total,JSON.stringify(r.scenarios.filter(x=>!x.pass)));});
test('Gaza results can cite national and Gaza-scope texts by relevance; West Bank order stays regional',()=>{
 for(const q of ['شخص هددني على الانترنت ينشر قدح عني عشان يبتز مني مال','بيهددني على الانترنت ينشر صوري إذا ما دفعت','شخص على الانترنت يهددني بنشر شائعات كاذبة ويطلب مالاً']){
  const hits=search(index,q,{location:'gaza',age:'18plus',limit:5});
  assert.equal(hits[0].id,'ogb-merged-41-article-15',q);assert.ok(hits.every(r=>r.jurisdiction_code!=='west_bank'),q);
 }
 assert.ok(search(index,'شخص هددني على الانترنت بنشر قدح وطلب مني مالاً',{location:'gaza',limit:8}).some(r=>r.id==='jur-ogb-200-art-204'));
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
test('long threat stories do not return unrelated murder, store policy, or post-trial procedure provisions',()=>{
 const gaza='شخص من غزة يهددني برسائل على الإنترنت بنشر صوري إذا لم أرسل المال. أحتفظ بالرسائل والروابط وأريد حماية حسابي والإبلاغ.';
 const west='شخص من نابلس يهددني برسائل على الإنترنت بنشر صوري إذا لم أرسل المال. أحتفظ بالرسائل والروابط وأريد حماية حسابي والإبلاغ.';
 for(const [q,location] of [[gaza,'gaza'],[west,'west_bank']]){
  const hits=search(index,q,{location,age:'18plus',limit:8}),ids=hits.map(r=>`${r.law_id}#${r.article}`);
  assert.ok(ids.includes('ogb-merged-41#15'),q);
  for(const bad of ['ogb-merged-200#5','ogb-merged-200#17','ogb-merged-200#62','ogb-merged-200#65','ogb-merged-200#219','ogb-merged-200#267','ogb-merged-200#292','ogb-merged-200#303','ogb-merged-200#368','ogb-merged-200#387','ogb-merged-200#389','ogb-merged-41#1','ogb-merged-41#17','ogb-merged-41#18','ogb-merged-41#23','ogb-merged-41#24','ogb-merged-41#25','ogb-merged-41#34','ogb-merged-41#35','ogb-merged-41#37','ogb-merged-41#55','ogb-merged-41#61','ogb-merged-41#66','ogb-merged-41#73','ogb-merged-26#33','ogb-merged-26#181','ogb-merged-26#225','ogb-merged-26#348','procedure-2001-3-curated-2026-10-30#273','procedure-2001-3-curated-2026-10-30#440','procedure-2001-3-curated-2026-10-30#51','procedure-2001-3-curated-2026-10-30#224','maqam-1967#15','maqam-1784#32','maqam-1784#17','maqam-1784#36','maqam-1784#48'])assert.ok(!ids.includes(bad),`${q}: ${bad}`);
  assert.equal(hits.some(r=>r.jurisdiction_code===(location==='gaza'?'west_bank':'gaza_statutory_text')),false,q);
 }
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
