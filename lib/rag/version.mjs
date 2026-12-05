import {normalize} from '../../public/search.mjs';
import {loadStore} from './store.mjs';
// Metadata questions cannot be answered by guessing from the first article of a law.
export function versionIntent(question,caseContext=''){
 const q=normalize(question);
 // A mention of copied material («نسخ الصور») is not a request about the legal text's version.
 // Require the version/source terms to be explicitly tied to a law, its text, or official status.
 const requested=/(?:نسخه?.{0,28}(?:رسمي|حكومي|مدمج|معتمد|محدث)|(?:قانون|اجراء).{0,28}(?:نسخه|مصدر|دمج|مدمج|رسمي|حكومي|ساري|نافذ|ملغي|معتمد)|مصدر.{0,20}(?:قانون|تشريع|نص)|(?:دمج|نسخه?)\s+(?:رسمي|حكومي|معتمد))/.test(q);
 if(!requested)return null;
 const named=/(?:اجراءات?\s+(?:الجزائي|الجناي)|قانون\s+(?:الاجراءات|اصول المحاكمات الجزائي))/.test(q);
 const otherNamed=/(?:قانون الطفل|الجرائم الالكترونيه|قانون العقوبات|قانون الاتصالات)/.test(q);
 const prior=!otherNamed&&!named&&/(?:اجراءات?\s+(?:الجزائي|الجناي))/.test(normalize(caseContext));
 return {lawId:named||prior?'procedure-2001-3-curated-2026-10-30':null,needsClarification:!named&&!prior};
}
export async function sourceInfoFor(intent){
 if(!intent)return null;
 if(!intent.lawId)return {needsClarification:true,note:'اسم القانون أو النسخة غير محدد؛ اسأل المستخدم عن القانون المقصود، ولا تختر قانونًا من تلقاء نفسك.'};
 const store=await loadStore();const row=store.chunks.find(r=>r.law_id===intent.lawId);
 if(!row)return {needsClarification:true,note:'لا تتوافر بيانات النسخة المطلوبة.'};
 return {needsClarification:false,law_id:row.law_id,law_name:row.law_name,version_basis:row.version_basis,source_url:row.source_url,as_of:store.manifest?.as_of||'2026-10-30',note:'دمج تحريري موثق وليس دمجًا حكوميًا رسميًا؛ بيانات المجموعة لا تُثبت وحدها استمرار النفاذ اليوم. تواريخ النفاذ تُراجع من قواعد التاريخ في تعليمات النظام.'};
}
