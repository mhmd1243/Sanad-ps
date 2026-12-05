// Shared conservative incident analysis. No model output is treated as evidence by itself.
export const factNormalize=s=>String(s??'').normalize('NFKC').replace(/[ً-ٰٟـ]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').toLowerCase();
const NEGATED=/^(?:(?:هو|هي|انا|الشخص|هذا الشخص|صاحبي|قريبي)\s+)?(?:(?:ما|مش|مو|لم|لن|لا|ولا|وما)\s+(?:(?:حدا?|احد|اي شخص)\s+)?(?:هدد|يهدد|بيهدد|بهدد|تهديد|ابتز|بيبتز|ابتزاز|نشر|ينشر|بينشر|اختراق|اخترق|سرق|ضرب|يضرب|طلب|يطلب|بيطلب|دفع|دفعت|ارسلت)\S*|(?:ما في|مافي|مفيش|ليس هناك|لا يوجد)\s+(?:تهديد|ابتزاز|نشر|اختراق|عنف)|(?:لا|لم|ما)\s+(?:افكر|فكرت)\s+(?:في\s+)?(?:ايذاء نفسي|الانتحار))/;
const HYPOTHETICAL=/^(?:ماذا لو|لو (?:شخص|حدا?|احد)|ما (?:هي|هو) عقوبه|شو عقوبه|هل يجوز|ما حكم)/;
const PATTERNS={
 threat:/(?:هدد|يهدد|بيهدد|بهدد|تهديد|بيتوعد|يفضح|يفضحن|هينشر|رح ينشر|اذا ما|والا\s)/,
 extortion:/(?:ابتز|بتز(?!وير)|ابتزاز|سكستورشن|sextortion)/,
 demand:/(?:ادفع|دفعت|فلوس|مصاري|مبلغ|يبي فلوس|ابعت\S*\s+(?:فلوس|صور)|بعتله صور|طلب\S*\s+(?:مني\s+)?صور|رسوم(?:ا|ه)?|(?:\d|[٠-٩۰-۹])[\d٠-٩۰-۹\s.,-]{0,12}(?:شيكل|شواكل|دولار|دينار|يورو|ليره))/,
 publication:/(?:نشر|ينشر|بينشر|هينزل|نزل)[\s\S]{0,45}(?:صور|فيديو|محادث|رسائل|تسجيل)/,
 privacy:/(?:صور|فيديو|محادث|خصوص|تسجيل|بيانات شخصيه)/,
 hacking:/(?:اخترق|اختراق|هكر|هاكر|اتسرء|اتسرق|انسرق|استيلاء|استولي|لطش\S*[\s\S]{0,30}(?:حساب|اكونت|اكاونت)|(?:سرق|شلح|سحب|اخد|اخذ|طردني|طلعني)\S*[\s\S]{0,35}(?:حساب|اكونت|اكاونت)|الدخول غير المشروع|رابط\S*[\s\S]{0,25}(?:تسجيل الدخول|دخول)[\s\S]{0,20}(?:مقلد|مزيف)|(?:اشعار|تنبيه)\s*(?:بدخول|دخول)|دخول\s+من\s+جهاز\s+غريب)/,
 impersonation:/(?:انتحال|ينتحل|منتحل|(?:حساب|اكونت|صفح)\S*[\s\S]{0,20}(?:باسمي|باسمها|باسمه|مزيف|وهمي|فيك))/,
 school:/(?:مدرسه|بالمدرسه|مدرستي|مدرس|معلم|تلميذ|صف المدرس)/,
 college:/(?:جامعه|جامعتي|جامعتنا|كليه|كليتي|الكلية|الجامعي|حرم جامعي)/,
 child:/(?:طفل|اطفال|طفول|قاصر|ابني|بنتي|ابنتي|تلميذ)/
};
export function analyzeFacts(text){
 const original=String(text??'');
 const clauses=original.split(/(?:[،,؛;؟?!\n.]+|\s+(?:لكن|بس|بينما|اما)\s+|\s+(?=ولا\s+(?:نشر|هدد|ابتز|سرق|ضرب|اختراق|طلب|يطلب)))/u).map(s=>s.trim()).filter(Boolean).map(evidence=>{
  const normalized=factNormalize(evidence);
  return {evidence,normalized,state:NEGATED.test(normalized)?'denied':HYPOTHETICAL.test(normalized)?'hypothetical':'reported'};
 });
 const positiveText=clauses.filter(c=>c.state!=='denied').map(c=>c.evidence).join('، ');
 let safetyText=clauses.filter(c=>c.state==='reported').map(c=>c.evidence).join('، ');
 // Negating a completed publication must not hide a subsequent threat to publish "them".
 if(/(?:ينشرها|ينشرهم)/.test(factNormalize(safetyText))&&/(?:صور|فيديو|محادث)/.test(factNormalize(original)))safetyText+=' صور';
 const t=factNormalize(positiveText),types=Object.entries(PATTERNS).filter(([,re])=>re.test(t)).map(([k])=>k);
 if(types.includes('threat')&&types.includes('demand')&&!types.includes('extortion'))types.push('extortion');
 return {positiveText,safetyText,clauses,types,institution:types.includes('college')?'college':types.includes('school')?'school':'unknown'};
}
// High-impact rewrite concepts must have independent support in the original user context.
export function rewriteSupported(query,facts){
 const q=factNormalize(query),has=t=>facts.types.includes(t);
 const raw=factNormalize(facts.positiveText);
 if(/(?:ابتز|ابتزاز|بتز(?!وير))/.test(q)&&!has('extortion'))return false;
 if(/(?:هدد|تهديد|يهدد)/.test(q)&&!has('threat'))return false;
 if(/(?:انتحال|ينتحل)/.test(q)&&!has('impersonation'))return false;
 if(/(?:اختراق|الدخول غير المشروع|الاستيلاء على حساب|الاستيلاء علي حساب)/.test(q)&&!has('hacking')&&!( /(?:حساب|اكونت|اكاونت)/.test(raw)&&/(?:مش|مو|ما)\s+(?:قادر|عارف)\s+(?:ادخل|افتح)|طردني من/.test(raw)))return false;
 if(/(?:نشر|تسريب)/.test(q)&&!has('publication')&&!/نشر/.test(factNormalize(facts.positiveText)))return false;
 if(!facts.positiveText.trim())return false;
 return true;
}
const FACT_TYPES=new Set(Object.keys(PATTERNS));
export function validatedModelFacts(value,text){
 if(!Array.isArray(value))return [];
 const actual=analyzeFacts(text);
 return value.slice(0,8).filter(f=>f&&FACT_TYPES.has(f.type)&&['reported','denied','hypothetical'].includes(f.state)&&typeof f.evidence==='string'&&f.evidence.length>1&&f.evidence.length<=240&&String(text).includes(f.evidence)).filter(f=>{
  const span=analyzeFacts(f.evidence);
  return span.clauses.some(c=>c.state===f.state)&&PATTERNS[f.type].test(factNormalize(f.evidence))&&(f.state==='denied'||actual.types.includes(f.type));
 }).map(({type,state,evidence})=>({type,state,evidence}));
}
