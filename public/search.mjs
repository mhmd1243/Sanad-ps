import {analyzeFacts} from './facts.mjs';
import {LIMITS,expandCorpus,validatedText,safeProfile,needsTextReview} from './policy.mjs';
import {dialectTerms,dangerKind} from './dialect.mjs';
export {dialectTerms};
export const normalize=s=>String(s).normalize('NFKC').replace(/[ً-ٰٟـ]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').toLowerCase();
const stops=new Set('في من على عن الى ان انا هو هي ما لا او و يا لي هل كيف شو اي هذا هذه معي عندي بدي ممكن لو شخص حد حدا كتير كويس انه يعني مع بس كان يكون صار الذي التي اريد سؤال استفسار هناك تعرض اتعرض بتعرض عبر خلال عليه عليها عليا عند جدا دون الي اذا لم له لها ما هي شي اشي ليش وين عشان علشان لانه'.split(' '));
export function tokens(s){return normalize(s).split(/[^\p{L}\p{N}]+/u).filter(t=>t.length>1&&!stops.has(t));}
// Light stemming: conjunction و/ف, preposition ب/ك/ل before ال, the Levantine present-tense ب (بيهدد → يهدد), and ال.
function stem(t){let s=t;if(s.length>4&&/^[وف]/.test(s))s=s.slice(1);if(s.length>4&&/^ب[يتن]/.test(s))s=s.slice(1);if(s.length>5&&/^[بكل]ال/.test(s))s=s.slice(1);if(s.length>4&&s.startsWith('ال'))s=s.slice(2);if(s.length>5&&/(?:ات|ين|ون)$/.test(s))s=s.slice(0,-2);return s;}
// Law IDs that ranking treats specially live here, so a data refresh only needs this table checked.
export const LAWS=Object.freeze({cyber:'ogb-merged-41',child:'ogb-merged-62',juvenile:'ogb-merged-23',telecom:'ogb-merged-117'});
// Each concept: how users say it (query), how statutes say it (text), legal words added to the lexical query (expand),
// and statute wording that must not be returned unless the user asked about it (exclude).
const sexual=/(?:هتك|اغتصاب|العرض|مواقعه|فحشاء|بغاء|دعاره|منافي(?:ه)? للحياء)/;
const concepts=[
 {name:'child_reporting',query:/(?=[\s\S]*(?:طفل|طفول|اطفال|قاصر|تلميذ|طالب))(?=[\s\S]*(?:ابلاغ|ابلغ|يبلغ|نبلغ|تبليغ|لازم اخبر|واجب اخبر))[\s\S]+/,text:/(?:ابلاغ|يبلغ)/,requireAll:/(?:طفل|طفول)/,expand:['إبلاغ','مرشد','الطفولة','المربين','وجوباً']},
 {name:'extortion',query:/(?:ابتز|بتز(?!وير)|(?:يهدد|هدد|تهديد)[^.؟?]{0,60}(?:ادفع|يدفع|دفع|فلوس|مصاري|مال|مبلغ|ابعت|ارسل))/,text:/(?:ابتز|بتز(?!وير)|تهديد|هدد|تهدد)/,expand:['ابتزاز','تهديد'],exclude:sexual},
 {name:'threat',query:/(?:تهديد|هدد|يهدد|تهدد)/,text:/(?:تهديد|هدد|تهدد)/,expand:['تهديد'],exclude:sexual},
 {name:'hacking',query:/(?:اختراق|اخترق|هكر|هاكر|تهكير|سرق\S*\s+(?:حساب|كلمه|الباسورد|باسورد|الايميل|ايميل)|كلمه السر|باسورد|دخل\S*\s+(?:على|ع)\s+حساب|سيطر\S*\s+على\s+حساب|دخول غير مشروع|الدخول غير المشروع|استيلاء علي حساب|الاستيلاء علي حساب)/,text:/(?:دخل|الدخول|اخترق|اختراق|النفاذ|نفذ|اعترض|التقاط|كلمه سر|كلمات سر|رموز)/,expand:['الدخول','اختراق','نظام','معلومات','موقع','الكتروني'],requireAll:/(?:الكترون|معلومات|شبكه|حاسوب|نظام)/},
 {name:'impersonation',query:/(?:انتحال|ينتحل|منتحل|هويتي|شخصيتي|حساب\S*\s+(?:باسمي|باسمها|باسمه|مزيف|وهمي|فيك|مزور)|عمل\S*\s+حساب(?!\S*\s+(?:جديد|تاني|ثاني))|فتح\S*\s+حساب(?!\S*\s+(?:جديد|تاني|ثاني))|(?:صفح|اكونت|بروفايل)\S*\s+باسم)/,text:/(?:انتحال|ينتحل|انتحل)/,expand:['انتحال']},
 {name:'harassment',query:/(?:تحرش|يتحرش|بيتحرش|رسائل (?:جنسيه|اباحيه|خادشه)|صور (?:اباحيه|عاريه|خادشه))/,text:/(?:تحرش|منافي(?:ه)? للحياء|الاداب العامه|خادش|اباحي|فاضح|جنسي)/,expand:['الاداب','الحياء','اباحي']},
 {name:'defamation',query:/(?:اكاذيب|اشاع|شائع|تشهير|يشهر|بيشهر|فضيح|فضح|سمعت|سمعه|كذب\S*\s+عني|بينشر\S*\s+عني|ينشر\S*\s+عني|نشر\S*\s+عني|يحكي\S*\s+عني|(?:^|\s)(?:سب|سبني|سبه|سبها|سبوني|يسب|بيسب|يسبو|بيسبو)(?=\s|$)|شتم|ذم|قدح)/,text:/(?:ذم|قدح|تحقير|سمعه|شرف|اعتبار|اشاع|اخبار كاذبه|قذف)/,expand:['ذم','قدح','تحقير']},
 {name:'bullying',query:/(?:تنمر|اهان|اساء|شتيم|سبني|سخر|مسخر|تحقير|مضايق|يضايق|بيضايق|يتمسخر)/,text:/(?:اهان|اساء|سخر|قدح|ذم|تحقير|قذف|سمعه|عنف|كرامه|ايذاء)/,expand:['تحقير','اساءه','ذم'],exclude:/(?:هتك|اغتصاب|العرض|مواقعه|فحشاء|بغاء|دعاره|منافي(?:ه)? للحياء|مكان عباده|شعائر|الموتي|الجنازه|دين اي(?:ه)? جماعه|الشعور الديني|شعور ديني|الاديان|المعتقد الديني|ديانه|اهانه العلم|علم بريطانيا|تحقير الموظفين|موظفي الخدمه)/},
 {name:'hate',query:/(?:عنصري|عنصريه|كراهي|تمييز|بسبب لوني|عشان لوني|عشان ديني|بسبب ديني|طائفي)/,text:/(?:عنصري|كراهي|تمييز|النعرات)/,expand:['عنصريه','كراهيه','تمييز']},
 {name:'privacy',query:/(?:خصوص|محادث|صور|فيديو|تسريب|تسجيل|مقطع)/,text:/(?:خصوصي|حياه الخاص|حياته الخاص|مراسلاته|المراسلات|بيانات شخصي|حرمه (?:المسكن|المنزل|الحياه)|محادثات خاص|تسجيلات صوتيه|تصوير|سريه|ملفات خاص)/,expand:['خصوصيه','الحياه','الخاصه']},
 {name:'fraud',query:/(?:احتيال|احتال|نصب\S*\s+(?:علي|عليا|علينا|عليه|عليها)|(?:^|\s)نصاب(?=\s|$))/,text:/(?:احتيال|احتال|استولي|الاستيلاء|خداع)/,expand:['احتيال','الاستيلاء']},
 {name:'complaint',query:/(?:شكوي|شكوه|اشتكي|اشكي|بلاغ|ابلغ|ابلاغ|تبليغ)/,text:/(?:شكوي|الشكوي|بلاغ|اخبار|ابلاغ|يبلغ|المجني عليه)/,expand:['شكوي','بلاغ','النيابه'],exclude:/(?:السجون|مراكز الاصلاح|الموقوف|النزلاء|نزيل)/}
];
// Dialect, slang and Arabizi → formal legal words: see public/dialect.mjs.
const PRIORITY=['extortion','hacking','impersonation','fraud','harassment','threat','hate','defamation','child_reporting','complaint','bullying','privacy'];
// Post-2007 decree-laws (e.g. Cybercrime 10/2018, Telecom 37/2021) apply in Gaza too: confirmed by Gaza and West Bank lawyers
// per the owner, 30 Oct 2026 (kept here and in docs/MANUAL.md, not in the model prompt). The source CSV still marks them
// post_2007_decree_gaza_contested; this switch overrides that and is reversible (false = the earlier cautious behaviour:
// Gaza results interleave Gaza-scope and general law, decrees weigh less when the region is unknown, and Telecom 3/1996 is
// shown for Gaza). With it on, Telecom 3/1996 is treated as repealed everywhere by Telecom 37/2021 and is not shown.
export const GAZA_DECREES_APPLY=true;
// Which jurisdiction codes may be shown for each location.
const OLD_TELECOM=GAZA_DECREES_APPLY?[]:['gaza_reported_unverified'];
const SCOPE={
 gaza:new Set(['gaza_statutory_text','palestinian_national_text','scope_requires_review',...OLD_TELECOM]),
 west_bank:new Set(['west_bank','palestinian_national_text','scope_requires_review']),
 other:new Set(['palestinian_national_text','scope_requires_review']),
 unknown:new Set(['west_bank','gaza_statutory_text','palestinian_national_text','scope_requires_review',...OLD_TELECOM])
};
export function scopeAllows(row,location){return SCOPE[safeProfile({location}).location].has(row?.jurisdiction_code);}
export function isMinor(age){return ['under13','13to17'].includes(age);}
export function buildIndex(data){return expandCorpus(data).filter(r=>!needsTextReview(r)).map(row=>{const words=tokens(row.text).map(stem);return {...row,_text:normalize(row.text),_terms:new Set(words),_size:words.length};});}
export function analyzeQuery(question){
 const plain=normalize(analyzeFacts(question).positiveText),dialect=dialectTerms(plain),normalized=dialect.length?plain+' '+dialect.join(' '):plain;
 const active=concepts.filter(c=>c.query.test(normalized));
 const main=PRIORITY.map(n=>active.find(c=>c.name===n)).find(Boolean);
 return {normalized,plain,dialect,active,main,
  digital:/(?:الكترون|انترنت|اونلاين|حساب|صور|فيديو|واتس|فيس|انستا|تيك|سناب|تلغرام|رسائل|الرقمي|جروب|موبايل|جوال)/.test(normalized),
  procedure:/(?:شكوي|شكوه|بلاغ|تبليغ|شرطه|محكم|نيابه|تحقيق|اجراء|ادله|اثبات|اشتكي|قضيه)/.test(normalized),
  child:/(?:طفل|اطفال|ابني|بنتي|ولدي|ابنتي|قاصر|حدث|احداث|تلميذ|طالب|طالبه|مدرس)/.test(normalized),
  sexualAsked:sexual.test(normalized)||/(?:جنس|اغتصاب|تحرش)/.test(normalized)};
}
// Statute-side gates shared by the lexical ranker and the server's dense retriever.
export function passesGates(row,q){
 const main=q.main;
 if(main&&!main.text.test(row._text))return false;
 if(main?.requireAll&&!main.requireAll.test(row._text))return false;
 if(main?.exclude&&!q.sexualAsked&&main.exclude.test(row._text))return false;
 if(/(?:منذ ولادته|في اسم لا يكون)/.test(row._text)&&!/(?:تسمي|اسم المولود|اسم الطفل)/.test(q.normalized))return false;
 if(main&&['threat','extortion'].includes(main.name)&&!/(?:امن قومي|امن الدوله)/.test(q.normalized)&&/تهديد (?:الامن القومي|امن الدوله)/.test(row._text)&&!/(?:تهديد شخص|شخص اخر|ابتز)/.test(row._text))return false;
 return true;
}
// Scores every in-scope row; returns [{row,score}] sorted, best first. The server takes more candidates than the UI shows.
// A long story often holds several problems (e.g. a fake page + leaked chats + insults). Each detected concept is ranked
// on its own and the lists are interleaved, so the main concept leads and the others still get a place.
const LONG_STORY=18;
export function rank(index,question,options={}){
 const ranked=rankAll(index,question,options),profile=safeProfile(options),location=profile.location;
 let out=location==='unknown'?balanceRegions(ranked,x=>x.row.jurisdiction_code):location==='gaza'&&!GAZA_DECREES_APPLY?interleaveGaza(ranked):ranked;
 if(isMinor(profile.age))out=keepRegionalPenal(out,x=>x.row,analyzeQuery(validatedText(question)||''),2);
 return out;
}
// A child's threat/extortion results are led by the child and cyber laws; the regional penal text (e.g. West Bank art. 415,
// Gaza art. 204) must still be among the first results, next to them (system prompt §5: special text beside the general one).
const REGIONAL=new Set(['west_bank','gaza_statutory_text']);
export function keepRegionalPenal(list,rowOf,q,slot){
 if(!['extortion','threat'].includes(q?.main?.name))return list;
 if(list.slice(0,slot+1).some(x=>REGIONAL.has(rowOf(x).jurisdiction_code)))return list;
 const i=list.findIndex(x=>REGIONAL.has(rowOf(x).jurisdiction_code));if(i<0)return list;
 const out=list.slice();const [x]=out.splice(i,1);out.splice(slot,0,x);return out;
}
// Region unknown: the West Bank and Gaza Penal Codes both apply somewhere, so their texts take turns in the places regional
// texts hold (each keeping its own relevance order; the code with the best match goes first). General laws keep their places.
export function balanceRegions(list,jurisdictionOf){
 const isWB=x=>jurisdictionOf(x)==='west_bank',isGaza=x=>GAZA_SCOPE.has(jurisdictionOf(x));
 const wb=list.filter(isWB),gaza=list.filter(isGaza);if(!wb.length||!gaza.length)return list;
 const first=list.findIndex(x=>isWB(x)||isGaza(x)),queues=isWB(list[first])?[wb,gaza]:[gaza,wb];let turn=0;
 return list.map(x=>{if(!isWB(x)&&!isGaza(x))return x;const q=queues[turn].length?queues[turn]:queues[1-turn];turn=1-turn;return q.shift();});
}
// For Gaza, Gaza-scope laws (Penal Code 1936 …) and general Palestinian laws are shown together: the best of each group
// alternate (Gaza first), each group keeping its own relevance order.
const GAZA_SCOPE=new Set(['gaza_statutory_text','gaza_reported_unverified']);
function interleaveGaza(ranked){
 const gaza=ranked.filter(x=>GAZA_SCOPE.has(x.row.jurisdiction_code)),general=ranked.filter(x=>!GAZA_SCOPE.has(x.row.jurisdiction_code)),out=[];
 while(gaza.length||general.length){if(gaza.length)out.push(gaza.shift());if(general.length)out.push(general.shift());}
 return out;
}
function rankAll(index,question,options){
 const query=validatedText(question);if(!query)return [];
 const q=analyzeQuery(query),names=PRIORITY.filter(n=>q.active.some(c=>c.name===n)&&!(n==='threat'&&q.main?.name==='extortion'));
 if(names.length<2||tokens(query).length<LONG_STORY)return rankFor(index,query,options,q);
 const lists=names.slice(0,3).map(n=>rankFor(index,query,options,{...q,main:q.active.find(c=>c.name===n)}));
 const out=[],seen=new Set(),take=(l,k)=>{while(k>0&&l.length){const x=l.shift();if(!seen.has(x.row.id)){seen.add(x.row.id);out.push(x);k--;}}};
 while(lists.some(l=>l.length)){take(lists[0],2);for(const l of lists.slice(1))take(l,1);}
 return out;
}
function rankFor(index,query,options,q){
 const profile=safeProfile(options);
 const direct=[...new Set(tokens(query).map(stem))].slice(0,LIMITS.terms);if(!direct.length)return [];
 const expanded=[...new Set([...q.active.flatMap(c=>c.expand||[]),...q.dialect.flatMap(tokens)].map(stem))].filter(t=>!direct.includes(t));
 const df=t=>index.reduce((sum,r)=>sum+Number(r._terms.has(t)),0),dfs=new Map([...direct,...expanded].map(t=>[t,df(t)]));
 const idf=t=>Math.log(1+(index.length-(dfs.get(t)||0)+.5)/((dfs.get(t)||0)+.5));
 const childCase=isMinor(profile.age)||q.child;
 return index.filter(r=>scopeAllows(r,profile.location)).map(row=>{
  if(!passesGates(row,q))return {row,score:0};
  const main=q.main;let score=0,hits=0;
  for(const t of direct)if(row._terms.has(t)){score+=idf(t)*2;hits++;}
  for(const t of expanded)if(row._terms.has(t))score+=idf(t)*.8;
  if(!main&&!hits)return {row,score:0};
  if(main)score+=12;
  if(main?.name==='child_reporting'&&/(?:ابلاغ|يبلغ)/.test(row._text)&&/(?:وجوبا|المربين|كل شخص)/.test(row._text))score+=18;
  if(main?.name==='extortion'&&/(?:ابتز|بتز(?!وير)|هدد شخصا بفضح)/.test(row._text))score+=6;  // «بفضح»: West Bank Penal Code art. 415, extortion by threat of exposure
  for(const c of q.active)if(c!==main&&c.text.test(row._text))score+=2;
  score/=1+Math.log(1+row._size/180);
  score*=lawWeight(row,q,childCase,profile.location);
  return {row,score};
 }).filter(x=>x.score>4).sort((a,b)=>b.score-a.score);
}
// Law-level preferences, applied the same way to lexical and dense scores.
const CONTESTED_IN_GAZA=GAZA_DECREES_APPLY?{}:{unknown:.8};
export function lawWeight(row,q,childCase,location){
 let w=1;
 if(row.gaza_applicability==='post_2007_decree_gaza_contested')w*=CONTESTED_IN_GAZA[location]??1;
 if(q.digital&&row.law_id===LAWS.cyber)w*=1.45;
 if(['extortion','hacking','impersonation'].includes(q.main?.name)&&row.law_id===LAWS.cyber)w*=1.6;
 if(childCase&&row.law_id===LAWS.child)w*=1.4;
 if(q.child&&row.law_id===LAWS.juvenile)w*=1.2;
 else if(!q.procedure&&(row.law_id.includes('procedure')||row.law_id===LAWS.juvenile))w*=.35;
 if(row.law_id.includes('mediator')&&!q.procedure&&!/(?:وساط|وسيط)/.test(q.normalized))w*=.35;
 if(row.tier&&row.tier!=='core')w*=.7;
 if(row.article==='1')w*=.4;
 return w;
}
export const publicRow=({_text,_terms,_size,...rest})=>rest;
// Low confidence: no legal concept was recognised (even after the dialect map) and the best text match is weak. Formal
// questions without a named concept («قانون حماية الطفل») score about 18–20; vague or unclear wording scores 12 or less.
export const LOW_CONFIDENCE_SCORE=14;
export const FUSHA_HINT='قد لا نكون فهمنا وصفك بدقة. للحصول على نتائج أدق، جرّب كتابة سؤالك بالفصحى أو بكلمات أوضح، مثل: «شخص يهددني بنشر صوري»، «تم اختراق حسابي»، «شخص أنشأ حسابًا باسمي».';
// Danger: grooming, threats of violence, self-harm, a published home address/location, extortion or threats. Never shown the
// فصحى hint; the page shows help numbers inside the answer instead.
// System prompt §3 red: «ابتزاز جنسي أو تهديد بنشر صور أو مقاطع حميمة». A threat to publish or expose someone's photos,
// videos or private matters is treated as red without asking whether they are intimate (safety first); a question about
// the law with no personal threat («شو عقوبة نشر صور بدون إذن») is not.
const THREATEN=/(?:blackmail|threaten|leak my|post my|يهدد|بيهدد|هدد|تهديد|تهدد|ابتز|بتز(?!وير)|يفضح|بيفضح|فضح|فضيح|(?:بدو|بده|رح|راح|حي|ح|بيحكي انه|قال)\s*(?:ي|ب)?نشر|(?:ي|بي|ب|رح ي)نشر\S*\s+(?:صور|فيديو|مقاطع|محادث)|اذا ما\s|والا\s|بيطلب\S*\s+(?:مصاري|فلوس|صور|مقاطع)|يطلب\S*\s+(?:مصاري|فلوس|صور)|سكستورشن|sextortion)/;
const MEDIA=/(?:photo|pic|video|nude|صور|فيديو|مقطع|مقاطع|محادث|تسجيل|خاص|فضح|فضيح|يفضح|عاري|سكستورشن|sextortion)/;
const PERSONAL=/(?:ني(?=\s|$)|نا(?=\s|$)|صوري|صوره?ا|فيديوهاتي|فيديو(?:ي|ها)|علي(?=\s|$)|عني|عليا|انا|بنتي|ابني|ولدي|اختي|اخوي|بنت|ولد|حدا|واحد|شخص)/;
const LAW_QUESTION=/(?:عقوب|يعاقب|قانون|ماده|حكم|هل يجوز|ما هي)/;
export const imageExtortion=normalized=>/(?:blackmail|threaten|leak my|post my|هدد|تهديد|يهدد|ابتز|بتز(?!وير)|يفضح|فضح|(?:بدو|بده|رح|راح|حي|قال)\s*(?:ي|ب)?نشر|اذا ما|والا\s|(?:ي|بي)طلب|سكستورشن|sextortion)/.test(normalized)&&THREATEN.test(normalized)&&MEDIA.test(normalized)&&!(LAW_QUESTION.test(normalized)&&!PERSONAL.test(normalized));
export function dangerSignal(question,profile){let q;try{q=analyzeQuery(validatedText(question)||'');}catch{return '';}const safety=normalize(analyzeFacts(question).safetyText);const k=dangerKind(safety);if(k)return k;if(profile&&isMinor(safeProfile(profile).age)&&(q.main?.name==='harassment'||/(?:جنسي|اباحي|عاري|صور خاصه)/.test(q.plain)))return 'grooming';if(imageExtortion(safety))return 'extortion';if(['extortion','threat'].includes(q.main?.name))return q.main.name;if(q.child&&q.main?.name==='harassment')return 'grooming';return '';}
export function lowConfidence(question,topScore=0){if(dangerSignal(question))return false;let q;try{q=analyzeQuery(validatedText(question)||'');}catch{return true;}return !q.main&&!(topScore>=LOW_CONFIDENCE_SCORE);}
// With low understanding at most one text is shown (labelled «قد لا يخص حالتك»), and none below this score.
export const WEAK_RESULT_SCORE=8;
// Off-topic (e.g. a recipe or sports): understanding is low, no legal concept or dialect term matched, and the words have
// nothing to do with people, the internet, school, family, rights or a problem. Vague distress («ما بعرف شو اعمل») stays in.
const DOMAIN=/(?:انترنت|اونلاين|حساب|صور|فيديو|رسال|رسايل|مسج|شات|محادث|جروب|قروب|مجموعه|مدرس|طالب|معلم|استاذ|بيضايق|يضايق|مزعج|ازعاج|تنمر|تهديد|ابتز|اختراق|هكر|انستا|فيس|تيك|سناب|واتس|تلفون|هاتف|جوال|موبايل|طفل|قاصر|قانون|شكوي|بلاغ|شرطه|نيابه|محكمه|خطر|خايف|خوف|مساعد|ساعد|مشكل|اعمل|افعل|زعلان|حزين|تعبان|وحيد|حدا|واحد|شخص|ناس|صاحب|صديق|حبيب|زوج)|(?:^|\s)(?:ع?ال)?(?:نت|صف|شي|اشي|حق|حقوق|حقوقي|ابن|ابني|بنت|بنتي|اهل|اهلي|ولد|ولدي|احد)(?=\s|$|[؟?.،,])/;
export const OFF_TOPIC_NOTE='يختص سند بالتنمر والحقوق الرقمية. صِف ما حدث معك على الإنترنت أو في المدرسة لنعرض لك النصوص المناسبة.';
export function offTopic(question,topScore=0){if(!lowConfidence(question,topScore))return false;let q;try{q=analyzeQuery(validatedText(question)||'');}catch{return false;}return !q.main&&!q.dialect.length&&!q.child&&!DOMAIN.test(q.plain);}
export function search(index,question,options={}){
 const limit=Number.isInteger(options.limit)?Math.max(1,Math.min(LIMITS.results,options.limit)):4;
 return rank(index,question,options).slice(0,limit).map(({row,score})=>({...publicRow(row),score}));
}
export function contextWarning(location){if(location==='gaza')return GAZA_DECREES_APPLY?'في غزة يُطبَّق قانون العقوبات 74/1936، والقوانين الفلسطينية العامة (ومنها القرارات بقانون مثل الجرائم الإلكترونية 10/2018) تنطبق في المنطقتين.':'النصوص الفلسطينية العامة لا تؤكد وحدها تطبيقها الفعلي في غزة، وبعض القرارات بقانون بعد 2007 يُذكر أنها لا تُطبَّق هناك. تحقّق من جهة محلية مختصة قبل الاعتماد على حكم أو إجراء.';if(location==='other')return 'التغطية الحالية لا تشمل النظام القانوني الخاص بالقدس أو الأماكن الأخرى بالكامل. هذه النتائج نصوص فلسطينية عامة للاطلاع، وليست تحديدًا للقانون المطبق على واقعتك.';if(safeProfile({location}).location==='unknown')return 'المكان غير محدد؛ قد تظهر نصوص تخص الضفة أو غزة. لا تخلط بين النطاقين، وحدّد المكان قبل الاعتماد على نتيجة.';return '';}
export function safetySteps(value){const profile=safeProfile(value),out=[];
 if(profile.risk==='yes'||profile.risk==='unsure')out.push('إذا كان الخطر قريبًا، انتقل إلى مكان آمن فيه أشخاص، ولا تنتظر نتيجة البحث. اطلب مساعدة شخص موثوق، أو اتصل بالشرطة 100 أو الإسعاف 101 إن استطعت ذلك بأمان.');
 if(isMinor(profile.age))out.push('لأنك دون 18 عامًا، اطلب مساعدة شخص بالغ آمن. إذا كان مصدر الخطر من الأسرة، اختر شخصًا موثوقًا خارجها. يمكنك أيضًا الاتصال مجانًا بخط حماية الطفل 121.');
 if(profile.age==='unknown')out.push('إذا كنت دون 18 عامًا، يمكنك طلب مساعدة شخص بالغ آمن تثق به، دون الحاجة إلى الإفصاح عن عمرك هنا.');
 out.push('في حالة التهديد، لا تقابل الشخص أو ترسل إليه مواد إضافية أو تدفع استجابة للتهديد. احتفظ بالرسائل وبيانات الحساب إذا كان ذلك آمنًا، ولا تعِد نشر الصور الخاصة.');return out;
}
