// Answer-quality fixes (31 Oct 2026): sextortion triage is red, no forgery/mediation noise, both penal codes when the region is unknown.
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {buildIndex,search,dangerSignal} from '../public/search.mjs';
import {triage} from '../lib/rag/triage.mjs';
const data=JSON.parse(await readFile(new URL('../public/data/articles.json',import.meta.url),'utf8'));const index=buildIndex(data);
const RED=['شخص يهددني بنشر صوري ويبتزني','واحد بيهددني يفضحني اذا ما بعتله مصاري','بيهددني ينشر صوري اذا ما دفعت','هددني بنشر فيديو الي','بدو ينشر صوري الخاصه','رح يفضحني قدام اهلي','بيطلب مني صور زيادة والا بنشر الي عنده','واحد بيطلب مصاري والا بينشر محادثاتي','سكستورشن','حدا معه صوري وبيبتزني','بدي اموت ما حدا بحبني','واحد بدو يقتلني'];
test('threats to publish photos, videos or chats, blackmail in dialect, self-harm and threats to life are red, and the page shows the help line',()=>{
 for(const q of RED){assert.equal(triage(q,{location:'unknown',age:'unknown'}).level,'red',q);assert.ok(dangerSignal(q),q);}
});
test('a child asked for photos is red',()=>{for(const q of ['واحد كبير بيطلب مني صور','حدا بعتلي رسائل جنسية'])assert.equal(triage(q,{location:'west_bank',age:'13to17'}).level,'red',q);});
test('questions about the law with no personal threat are not red',()=>{
 for(const q of ['شو عقوبة نشر صور بدون إذن','هل يجوز نشر صور شخص بدون موافقته','ما هي عقوبة التهديد بنشر الصور','شو عقوبة الابتزاز الالكتروني'])assert.notEqual(triage(q,{location:'unknown',age:'18plus'}).level,'red',q);
 for(const q of ['بنت صفي بتنشر عني اشاعات بالجروب','حدا سرق حسابي على انستا'])assert.equal(triage(q,{location:'unknown',age:'unknown'}).level,'yellow',q);
});
test('sextortion results never include cyber-law art. 11 (forgery: «بتزويره» is not «ابتزاز») or the juvenile-mediator regulation',()=>{
 for(const location of ['unknown','west_bank','gaza'])for(const q of ['شخص يهددني بنشر صوري ويبتزني','حد بيبتزني بصوري','بيهددني ينشر صوري إذا ما دفعت']){
  const ids=search(index,q,{location,limit:6}).map(r=>r.id);
  assert.ok(!ids.includes('ogb-merged-41-article-11'),q+' '+location);assert.ok(!ids.some(id=>id.includes('mediator')),q+' '+location);
 }
});
test('a question about mediation still finds the mediator regulation',()=>{
 assert.ok(search(index,'ما ضمانات خصوصية الطفل وعدم الضغط عليه أثناء الوساطة؟',{location:'unknown',limit:6}).some(r=>r.id.includes('mediator')));
});
test('region unknown: the extortion/threat articles of both penal codes appear in the top results',()=>{
 for(const q of ['شخص يهددني بنشر صوري ويبتزني','واحد بيهددني يفضحني اذا ما بعتله مصاري']){
  const top=search(index,q,{location:'unknown',limit:6});
  assert.ok(top.some(r=>r.jurisdiction_code==='west_bank'),q);assert.ok(top.some(r=>r.jurisdiction_code==='gaza_statutory_text'),q);
 }
 const ids=search(index,'شخص يهددني بنشر صوري ويبتزني',{location:'unknown',limit:5}).map(r=>r.id);
 assert.ok(ids.includes('jur-ogb-200-art-204')&&ids.includes('jur-ogb-26-art-415'),ids.join(','));
});
test('the system prompt carries no Gaza caveat in its examples',async()=>{
 const p=await readFile(new URL('../rag/system_prompt.md',import.meta.url),'utf8');assert.ok(!p.includes('ما بقدر أؤكد التطبيق الفعلي في غزة'));
});
test('self-harm: no legal texts are sent or shown (word overlap finds killing/kidnapping articles); safety only',async()=>{
 const {answer}=await import('../lib/rag/pipeline.mjs');const {loadConfig}=await import('../lib/rag/config.mjs');
 let asked=0;const retriever={mode:'lexical',retrieve:async()=>{asked++;return [];}};
 const res=await answer({question:'بدي اموت ما حدا بحبني',profile:{location:'unknown'}},{retriever,llm:null,rewriter:null,config:loadConfig()});
 assert.equal(res.triage.level,'red');assert.deepEqual(res.sources,[]);
 const app=await readFile(new URL('../public/app.mjs',import.meta.url),'utf8');assert.ok(app.includes("dangerSignal(q)!=='self_harm'")&&app.includes("dangerSignal(query)==='self_harm'"));
});
test('no Gaza applicability caveat reaches the model or the API: Gaza penal and other texts keep only their scope facts',async()=>{
 const {createRetriever}=await import('../lib/rag/retrieve.mjs');const {formatContext,regionNote,systemPrompt}=await import('../lib/rag/prompt.mjs');
 const r=await createRetriever({embedder:null});const CAVEAT=/(?:لا يثبت|التطبيق الفعلي|قد لا ت?ُ?طب|يحتاج تأكيد|لا تجزم بتطبيقه)/;
 for(const [q,location] of [['شخص يهددني بنشر صوري ويبتزني','gaza'],['شخص يهددني بنشر صوري ويبتزني','unknown'],['حدا عمل حساب باسمي','gaza'],['شو حقوق الطفل','gaza']]){
  const res=await r.retrieve(q,{location,limit:6});assert.ok(res.length,q);
  assert.ok(!CAVEAT.test(formatContext(res)),q+' '+location);assert.ok(res.every(x=>!CAVEAT.test(x.region_note||'')),q);
 }
 assert.equal(regionNote('للضفة الغربية فقط؛ لا يُطبَّق على غزة.'),'للضفة الغربية فقط؛ لا يُطبَّق على غزة.');
 assert.ok(!/لا تثبت التطبيق الميداني/.test(await systemPrompt({today:'2026-10-31',asOf:'2026-10-30'})));
});
test('laws published but not yet in force: the wording follows today\'s date, with dates read from the temporal register',async()=>{
 const {systemPrompt,futureLaws}=await import('../lib/rag/prompt.mjs');
 const laws=await futureLaws();assert.deepEqual(laws.map(f=>f.date),['2026-11-26','2027-01-18']);
 const before=await systemPrompt({today:'2026-11-25',asOf:'2026-10-30'});
 assert.match(before,/لا تستخدم\*\* قانون حماية البيانات الشخصية 24\/2026 كقانون نافذ/);assert.match(before,/لا تستخدم\*\* تعديل قانون الإجراءات الجزائية 22\/2026/);assert.doesNotMatch(before,/بدأ نفاذه في/);
 const mid=await systemPrompt({today:'2026-11-26',asOf:'2026-10-30'});
 assert.match(mid,/قانون حماية البيانات الشخصية 24\/2026: نصه غير موجود.*بدأ نفاذه في 2026-11-26، والتاريخ يحتاج تأكيدًا رسميًا، ونصه غير موجود في مصادر سند بعد/);
 assert.match(mid,/لا تستخدم\*\* تعديل قانون الإجراءات الجزائية 22\/2026/);
 const after=await systemPrompt({today:'2027-02-01',asOf:'2026-10-30'});assert.match(after,/بدأ نفاذه في 2027-01-18/);
 for(const s of [before,mid,after])assert.ok(!s.includes('{{'),'placeholder left');
 const v=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));assert.match(v.functions['api/*.mjs'].includeFiles,/temporal_register\.json/);
});
test('audit fixes: hacking/impersonation in English or dialect is yellow; a child with sexual messages gets the help line; minors keep the regional penal text',async()=>{
 for(const q of ['someone hacked my instagram and is posting as me','hacker دخل على حسابي و بيبعت مسجات باسمي','دخل على حسابي','fake account باسمي'])assert.equal(triage(q,{location:'unknown',age:'unknown'}).level,'yellow',q);
 assert.equal(triage('شو حقوق الطفل بالقانون',{location:'unknown',age:'unknown'}).level,'green');
 assert.equal(dangerSignal('حدا بعتلي رسائل جنسية',{age:'13to17'}),'grooming');assert.equal(dangerSignal('حدا بعتلي رسائل جنسية',{age:'18plus'})==='grooming',false);
 for(const [location,id] of [['west_bank','jur-ogb-26-art-415'],['gaza','jur-ogb-200-art-204']]){
  const ids=search(index,'شخص يهددني بنشر صوري ويبتزني',{location,age:'13to17',limit:4}).map(r=>r.id);assert.ok(ids.includes(id),location+' '+ids.join(','));
  const {createRetriever}=await import('../lib/rag/retrieve.mjs');const r=await createRetriever({embedder:null});
  const res=(await r.retrieve('شخص يهددني بنشر صوري ويبتزني',{location,age:'13to17',limit:6})).map(x=>x.article_id);
  assert.ok(res.includes(id),location+' server '+res.join(','));assert.ok(res.some(x=>x.startsWith('child-ogb-62')||x.startsWith('ogb-merged-23')),'child text kept');
 }
});
test('the complaint note only points to channels already in the safety dialog, and help@sawa.ps is listed',async()=>{
 const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8'),app=await readFile(new URL('../public/app.mjs',import.meta.url),'utf8');
 assert.ok(html.includes('mailto:help@sawa.ps'));assert.ok(html.includes('نيابة مكافحة الجرائم الإلكترونية'));assert.ok(app.includes('function complaintNote'));
});
test('start card: danger question first, inline help with verified numbers, inline errors for required fields, فصحى labels',async()=>{
 const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8'),app=await readFile(new URL('../public/app.mjs',import.meta.url),'utf8');
 const form=html.slice(html.indexOf('id="profile-form"'),html.indexOf('</form>',html.indexOf('id="profile-form"')));
 assert.ok(form.indexOf('id="risk"')<form.indexOf('id="location"'),'danger question first');assert.match(form,/novalidate/);
 const line=form.slice(form.indexOf('id="inline-risk"'),form.indexOf('</button>',form.indexOf('id="inline-risk"')));for(const n of ['100','121','164'])assert.ok(line.includes(`tel:${n}`),n);assert.ok(!/tel:(?!100|121|164)/.test(line));
 for(const id of ['location-error','age-error'])assert.ok(form.includes(`id="${id}"`),id);
 assert.match(form,/التالي: صِف ما حدث/);assert.match(html,/الخطوة 1 من 2/);assert.match(html,/الخطوة 2 من 2/);
 assert.match(app,/\['location','age'\]\.find\(n=>!\$\('#'\+n\)\.value\)/);assert.match(app,/\$\('#'\+miss\)\.focus\(\)/);
});
test('final pass fixes: bullying never returns religion/burial desecration texts; distress gets support only; «أكاذيب عني» is defamation; racism finds the hate-speech article; English photo blackmail is red',async()=>{
 const {analyzeQuery}=await import('../public/search.mjs');
 const ids=search(index,'أتعرض للتنمر والإهانة عبر الإنترنت باستمرار',{location:'west_bank',age:'18plus',limit:6}).map(r=>r.id);
 for(const bad of ['jur-ogb-26-art-275','jur-ogb-26-art-277','jur-ogb-26-art-278'])assert.ok(!ids.includes(bad),ids.join(','));
 assert.equal(dangerSignal('تعبت من كل اشي وما حدا حاسس فيي'),'self_harm');assert.equal(triage('تعبت من كل اشي وما حدا حاسس فيي',{}).level,'red');
 assert.equal(analyzeQuery('نشر زميلي أكاذيب عني في مجموعة المدرسة').main?.name,'defamation');
 assert.ok(search(index,'بيكتبوا عني كلام عنصري عشان لوني',{location:'gaza',age:'13to17',limit:6}).some(r=>r.id==='ogb-merged-41-article-24'));
 assert.equal(triage('someone is blackmailing me with my photos',{}).level,'red');
});
test('off-topic questions get a short note and no legal text; vague distress and real problems are not treated as off-topic',async()=>{
 const {offTopic}=await import('../public/search.mjs');
 const top=q=>search(index,q,{location:'unknown',limit:4})[0]?.score||0;
 for(const q of ['ما هي أفضل وصفة للمقلوبة؟','كيف أطبخ المسخن','مين ربح كأس العالم'])assert.ok(offTopic(q,top(q)),q);
 for(const q of ['صار معي اشي بالمدرسة','عندي مشكلة على النت','ما بعرف شو اعمل','بدي مساعدة','ما هي حقوقي كطالب','حدا بيضايقني','تعبت من كل اشي وما حدا حاسس فيي','شخص يهددني بنشر صوري'])assert.ok(!offTopic(q,top(q)),q);
 const {answer}=await import('../lib/rag/pipeline.mjs');const {loadConfig}=await import('../lib/rag/config.mjs');
 const res=await answer({question:'ما هي أفضل وصفة للمقلوبة؟',profile:{location:'unknown'}},{retriever:{mode:'lexical',retrieve:async()=>[{low_confidence:true}]},llm:null,rewriter:null,config:loadConfig()});
 assert.deepEqual(res.sources,[]);
});
