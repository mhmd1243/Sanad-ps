import test from 'node:test';
import assert from 'node:assert/strict';
import {createRetriever} from '../lib/rag/retrieve.mjs';
import {analyzeQuery,buildIndex,search} from '../public/search.mjs';
import {readFile} from 'node:fs/promises';
import {answer,supportedDialectRewrite} from '../lib/rag/pipeline.mjs';
const profile={location:'west_bank',age:'18plus',risk:'no'};
const cfg={llm:{provider:'none'},limits:{contextArticles:6,historyTurns:10},debugPrompt:false};
const r=await createRetriever({embedder:null});
const browserIndex=buildIndex(JSON.parse(await readFile(new URL('../public/data/articles.json',import.meta.url),'utf8')));
const slang=['في حد لطش حسابي','في حد لطش حسابي الفيس و مش راضي يرجعه','واحد لطشلي اكاونت الفيس','حدا شلح حسابي على انستا','واحد سحب حسابي','حد سرق اكونتي'];
test('account theft dialect retrieves cyber articles locally and on the server without relying on a model',async()=>{
 for(const question of slang){
  assert.equal(analyzeQuery(question).main?.name,'hacking',question);
  for(const location of ['west_bank','gaza','unknown']){
   const rows=await r.retrieve(question,{...profile,location,limit:6});
   assert.ok(rows.length,question);assert.equal(rows[0].low_confidence,false,question);
   assert.equal(rows[0].law_id,'ogb-merged-41');
   assert.ok(search(browserIndex,question,{...profile,location,limit:6}).length,question);
  }
 }
});
test('ambiguous slang and ordinary account mentions do not invent hacking or blackmail',()=>{
 for(const q of ['حد لطشني','لطش الكورة','بدي اعمل حساب جديد','حسابي','شو طبخة اليوم'])assert.notEqual(analyzeQuery(q).main?.name,'hacking',q);
 for(const q of slang)assert.ok(!analyzeQuery(q).active.some(c=>c.name==='extortion'),q);
 for(const q of ['ساعدوني','حسابي','بدي اعمل حساب جديد','لطش الكورة'])assert.equal(supportedDialectRewrite(q,'اختراق حساب إلكتروني'),false,q);
});
test('a confident supported rewrite recovers account access while preserving the original question',async()=>{
 const question='واحد طردني من حسابي ومش قادر ادخل عليه';let request;
 const originalRows=await r.retrieve('تم اختراق حسابي',profile);
 const out=await answer({question,profile},{config:cfg,retriever:{mode:'lexical',retrieve:async q=>q===question?[]:originalRows},rewriter:async()=>({queries:['الدخول غير المشروع إلى حساب إلكتروني'],continuation:false}),llm:{complete:async x=>{request=x;return {text:'توضيح تجريبي',truncated:false};}}});
 assert.equal(out.confidence,'ok');assert.ok(out.sources.length);assert.match(request.messages.at(-1).content,/طردني من حسابي/);
});
test('unsupported or low-confidence rewrites cannot promote ambiguous questions',async()=>{
 for(const question of ['ساعدوني','حسابي','حد لطشني','شو طبخة اليوم']){
  const out=await answer({question,profile},{config:cfg,retriever:{mode:'lexical',retrieve:async q=>q===question?[]:[{article_id:'test',id:'test',low_confidence:false,text:'نص',source_url:'https://mjr.ogb.gov.ps/MergedLegislations/ViewText/1'}]},rewriter:async()=>({queries:['اختراق حساب إلكتروني']}),llm:{complete:async()=>({text:'ما الذي حدث؟',truncated:false})}});
  assert.equal(out.confidence,'low',question);
 }
 const question='واحد طردني من حسابي';
 const out=await answer({question,profile},{config:cfg,retriever:{mode:'lexical',retrieve:async()=>[]},rewriter:async()=>({queries:['اختراق حساب إلكتروني']}),llm:{complete:async()=>({text:'ما الذي حدث؟',truncated:false})}});assert.equal(out.confidence,'low');
});
test('rewriter failure still returns grounded sources for the reported slang',async()=>{
 const out=await answer({question:slang[1],profile},{config:cfg,retriever:r,rewriter:async()=>[],llm:{complete:async()=>({text:'توضيح تجريبي',truncated:false})}});
 assert.equal(out.confidence,'ok');assert.ok(out.sources.length);assert.equal(out.llm.status,'ok');
});
