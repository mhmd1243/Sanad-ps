import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeFacts,rewriteSupported,validatedModelFacts} from '../public/facts.mjs';
import {triage} from '../lib/rag/triage.mjs';
import {dangerSignal,analyzeQuery} from '../public/search.mjs';
import {servicesFor} from '../lib/rag/services.mjs';
import {parseStructuredAnswer,renderStructuredAnswer,answerGrounded,filterGroundedAnswer} from '../lib/rag/structured.mjs';
import {answer} from '../lib/rag/pipeline.mjs';
import {citationsSupported} from '../lib/rag/citations.mjs';
import {answerSchema} from '../lib/rag/structured.mjs';
import {createLlm} from '../lib/rag/llm.mjs';
import http from 'node:http';
const profile={location:'west_bank',age:'18plus',risk:'no',gender:'female'};
const row={id:'real-law-53',article_id:'real-law-53',article:'53',law_id:'child',law_name:'قانون الطفل الفلسطيني رقم (7) لسنة 2004م',text:'يكون الإبلاغ وجوباً على المربين عن خطر يهدد سلامة الطفل.',low_confidence:false,source_url:'https://mjr.ogb.gov.ps/MergedLegislations/ViewText/62'};
const value=(text,ids=[])=>({schema_version:1,paragraphs:[{text,source_ids:ids}],steps:[],follow_up:null});
const cfg={llm:{provider:'none',structuredAnswers:true},limits:{contextArticles:6,historyTurns:10},debugPrompt:false};

test('negation is scoped to an event clause without removing a later actual threat',()=>{
 const q='ما حدا هددني ولا نشر صوري، بس بدي اعرف كيف احمي خصوصيتي';
 assert.equal(triage(q,profile).level,'green');assert.equal(dangerSignal(q,profile),'');
 assert.equal(analyzeQuery(q).active.some(c=>['threat','extortion'].includes(c.name)),false);
 const mixed='ما حدا نشر صوري، بس شخص بيهددني ينشرها اذا ما دفعت';
 assert.equal(triage(mixed,profile).level,'red');
 assert.equal(triage('مش قادر اكمل وبفكر اؤذي نفسي',profile).level,'red');
 assert.equal(triage('ما بدي اعيش',profile).level,'red');
 assert.equal(triage('لم أفكر في إيذاء نفسي، أريد حماية خصوصيتي',profile).level,'green');
 assert.equal(triage(q,{...profile,risk:'yes'}).level,'red');
 assert.equal(triage('هو ما هددني ولا نشر صوري، بدي احمي خصوصيتي',profile).level,'green');
 assert.equal(analyzeFacts('بيهددني، بس ما طلب مني فلوس').types.includes('extortion'),false);
});
test('publication does not become extortion and unsupported rewriting is rejected',()=>{
 const facts=analyzeFacts('واحد بينشر صوري بلئ ازني ع الواتس');
 assert.ok(facts.types.includes('publication'));assert.ok(!facts.types.includes('extortion'));
 assert.equal(rewriteSupported('التهديد والابتزاز الإلكتروني',facts),false);
 assert.equal(rewriteSupported('انتهاك الخصوصية ونشر الصور',facts),true);
 assert.notEqual(triage(facts.positiveText,profile).level,'red');
 assert.equal(rewriteSupported('انتحال حساب',analyzeFacts('لطش حسابي')),false);
 assert.equal(rewriteSupported('اختراق حساب',analyzeFacts('ساعدوني')),false);
 assert.equal(rewriteSupported('الابتزاز الإلكتروني',analyzeFacts('بيطلب فلوس والا بينشر صوري')),true);
});
test('a minor threatened at home receives safety priority without treating every relative as a threat',()=>{
 assert.equal(triage('عمري 15 واللي بيهددني من البيت وبخاف احكي لاهلي',{...profile,age:'13to17'}).level,'red');
 assert.notEqual(triage('هو قريبي وما حدا هددني',profile).level,'red');
 assert.equal(triage('حسابي الفيس اتسرء ومش عارف ادخلو',profile).level,'yellow');
});
test('model fact evidence cannot establish an unsupported predicate or overwrite negation',()=>{
 const q='شخص نشر صوري';
 assert.deepEqual(validatedModelFacts([{type:'extortion',state:'reported',evidence:'صور'}],q),[]);
 assert.deepEqual(validatedModelFacts([{type:'publication',state:'reported',evidence:'اختلق'}],q),[]);
 assert.equal(validatedModelFacts([{type:'publication',state:'reported',evidence:q}],q).length,1);
 assert.deepEqual(validatedModelFacts([{type:'threat',state:'reported',evidence:'ما حدا هددني'}],'ما حدا هددني'),[]);
});
test('education complaint contacts are passed only for schools, never inferred for colleges',async()=>{
 for(const q of ['بينشروا عليا كلام كدب في جروب الكلية','حسابي انسرق','ساعدوني'])assert.ok(!(await servicesFor('west_bank',{facts:analyzeFacts(q)})).some(s=>s.id==='reporting-education'));
 const school=await servicesFor('west_bank',{facts:analyzeFacts('ابني بيتعرض للتنمر بالمدرسة')});
 assert.ok(school.some(s=>s.id==='reporting-education'));assert.ok(school.some(s=>s.id==='helpline-child-121'));
 assert.ok(!(await servicesFor('gaza',{facts:analyzeFacts('التنمر بالمدرسة')})).some(s=>s.id==='reporting-education'));
});
test('canonical rendering uses retrieved law names, validates IDs, and supports composite article numbers',()=>{
 const v=value('الإبلاغ واجب على المربين وفق النص.',[row.id]);
 assert.ok(parseStructuredAnswer(JSON.stringify(v),[row]).ok);
 assert.match(renderStructuredAnswer(v,[row]),/قانون الطفل الفلسطيني رقم \(7\) لسنة 2004م — المادة \(53\)/);
 assert.equal(parseStructuredAnswer(JSON.stringify(value('نص',['imaginary'])),[row]).code,'citation_mismatch');
 assert.equal(parseStructuredAnswer(JSON.stringify(value('نص [ققرار بقانون — المادة (53)]')),[row]).ok,false);
 assert.equal(parseStructuredAnswer('{"schema_version":1,',[row]).code,'invalid_output');
 assert.equal(parseStructuredAnswer(JSON.stringify({...v,unknown:true}),[row]).code,'invalid_output');
 const composite={...row,id:'bis',article_id:'bis',article:'55 مكرر'};
 assert.ok(renderStructuredAnswer(value('النص الخاص.',[composite.id]),[composite]));
 assert.equal(citationsSupported('المادة (55 مكرر)',[composite]),true);
 assert.equal(citationsSupported('المادة (55 مكرر)',[row]),false);
});
test('output guards reject added blackmail, confidentiality promises and unsupported immediacy',()=>{
 const facts=analyzeFacts('نشر صوري بدون إذني'),context={facts,question:'نشر صوري بدون إذني',services:[],sources:[row],triage:{level:'green'}};
 for(const text of ['هذا الابتزاز يضر بك','تحدثي بسرية تامة','ينص القانون على وجوب الإبلاغ فوراً'])assert.equal(answerGrounded(value(text,[row.id]),context),false,text);
 assert.equal(answerGrounded(value('إذا هددك لاحقًا، احفظي الرسائل.'),context),true);
 assert.equal(answerGrounded(value('راسلي complaints@moe.edu.ps'),context),false);
 assert.equal(answerGrounded(value('راجعي المصدر https://example.org'),context),false);
});
test('the pipeline filters invented rewrite facts and service channels before prompting',async()=>{
 const queries=[];let prompt;
 const out=await answer({question:'نشر صوري بدون إذني في جروب الكلية',profile},{config:cfg,retriever:{mode:'lexical',retrieve:async q=>{queries.push(q);return [row];}},rewriter:async()=>({queries:['ابتزاز وتهديد','انتهاك الخصوصية ونشر الصور']}),llm:{complete:async req=>{prompt=req;return {text:JSON.stringify(value('احتفظي بالدليل وبلّغي المنصة.')),truncated:false};}}});
 assert.ok(!queries.includes('ابتزاز وتهديد'));assert.ok(queries.includes('انتهاك الخصوصية ونشر الصور'));
 assert.ok(!out.services.some(s=>s.id==='reporting-education'));assert.equal(out.llm.status,'ok');
 assert.match(prompt.messages.at(-1).content,/<facts>/);assert.match(prompt.system,/صيغة النقل الملزمة/);
});
test('invalid structured generation falls back without leaking JSON or weakening citations',async()=>{
 for(const [text,truncated,status] of [['{"schema_version":1,',false,'invalid_output'],[JSON.stringify(value('ادعاء',['fake'])),false,'citation_mismatch'],[JSON.stringify(value('نص')),true,'invalid_output'],[JSON.stringify(value('هذا الابتزاز')),false,'grounding_mismatch']]){
  const out=await answer({question:'نشر صوري بدون إذني',profile},{config:cfg,retriever:{mode:'lexical',retrieve:async()=>[row]},rewriter:null,llm:{complete:async()=>({text,truncated})}});
  assert.equal(out.llm.status,status);assert.equal(out.answer,null);assert.ok(out.sources.length);
 }
});
test('legacy answer mode remains available as an explicit rollback option',async()=>{
 const out=await answer({question:'اختراق حساب',profile},{config:{...cfg,llm:{...cfg.llm,structuredAnswers:false}},retriever:{mode:'lexical',retrieve:async()=>[row]},rewriter:null,llm:{complete:async()=>({text:'توضيح آمن',truncated:false})}});
 assert.equal(out.answer,'توضيح آمن');
});
test('only already verified redundant citations can be normalized into canonical references',()=>{
 const valid=value('الإبلاغ واجب [قانون الطفل الفلسطيني رقم (7) لسنة 2004م — المادة (53)].',[row.id]);
 const parsed=parseStructuredAnswer(JSON.stringify(valid),[row]);assert.ok(parsed.ok);
 const rendered=renderStructuredAnswer(parsed.value,[row]);assert.equal(rendered.match(/المادة/g).length,1);
 assert.equal(parseStructuredAnswer(JSON.stringify(value('نص [قانون مجهول — المادة (99)]',[row.id])),[row]).ok,false);
});
test('unsupported generated items are withheld without rewriting supported legal wording',()=>{
 const source=value('الإبلاغ واجب على المربين.',[row.id]);source.steps=[{text:'أبلغي فوراً.',source_ids:[row.id]},{text:'احتفظي بالمعلومات بأمان.',source_ids:[]}];
 const checked=filterGroundedAnswer(source,{facts:analyzeFacts('إساءة لطفل'),question:'هل يجب الإبلاغ؟',services:[],sources:[row],triage:{level:'green'}});
 assert.equal(checked.filtered,true);assert.equal(checked.value.paragraphs[0].text,source.paragraphs[0].text);assert.equal(checked.value.steps.length,1);assert.equal(checked.value.steps[0].text,'احتفظي بالمعلومات بأمان.');
});
test('short request-local source handles are constrained by schema and resolve only to supplied sources',()=>{
 const short={...row,citation_id:'S1'},schema=answerSchema([short]);
 assert.deepEqual(schema.properties.paragraphs.items.properties.source_ids.items.enum,['S1']);
 assert.ok(parseStructuredAnswer(JSON.stringify(value('التزام المربين.', ['S1'])),[short]).ok);
 assert.equal(parseStructuredAnswer(JSON.stringify(value('ادعاء',['S2'])),[short]).ok,false);
 assert.equal(parseStructuredAnswer(JSON.stringify(value('ادعاء',['1'])),[short]).ok,false);
 assert.match(renderStructuredAnswer(value('التزام المربين.',['S1']),[short]),/المادة \(53\)/);
 assert.equal(answerSchema([]).properties.steps.items.properties.source_ids.maxItems,0);
});
test('the compatible adapter sends an explicit schema only for enabled structured requests',async()=>{
 let captured;const server=http.createServer((req,res)=>{let body='';req.on('data',c=>body+=c);req.on('end',()=>{captured=JSON.parse(body);res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(value('توضيح'))},finish_reason:'stop'}]}));});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const m=createLlm({provider:'openai-compatible',apiKey:'test',baseUrl:`http://127.0.0.1:${server.address().port}`,model:'test',nativeStructured:true,maxTokens:800,timeoutMs:5000});
  const schema=answerSchema([{...row,citation_id:'S1'}]);
  await m.complete({system:'JSON',messages:[{role:'user',content:'test'}],responseSchema:schema});
  assert.equal(captured.response_format.type,'json_schema');assert.deepEqual(captured.response_format.json_schema.schema,schema);
  await m.complete({system:'text',messages:[{role:'user',content:'test'}]});assert.equal(captured.response_format,undefined);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('support channels cannot promise anonymity, safety guarantees or completion of statutory reporting',()=>{
 const context={facts:analyzeFacts('معلم علم بإساءة لطفل'),question:'لمن أبلغ؟',services:[{text:'خط حماية الطفل 121 للإرشاد',source_url:'https://sawa.ps'}],sources:[row],triage:{level:'green'}};
 for(const text of ['التواصل مع خط حماية الطفل الفلسطيني أو الجهات المختصة لتقديم الإبلاغ.','يمكنك التواصل مع خط حماية الطفل دون الكشف عن هويتك.','سأشرح لك طريقة آمنة تماماً.','حفظ الرسائل يثبت واقعة الاختراق.'])assert.equal(answerGrounded(value(text),context),false,text);
 assert.equal(answerGrounded(value('يمكنك الاتصال بخط حماية الطفل للحصول على إرشاد حول كيفية الإبلاغ.'),context),true);
 assert.equal(answerGrounded(value('الإبلاغ يكون إلى مرشد حماية الطفولة.',[row.id]),context),true);
});
