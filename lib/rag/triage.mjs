import {analyzeFacts} from '../../public/facts.mjs';
// Deterministic safety triage (system prompt §3). Runs before retrieval and before any model call,
// so the safety reply is shown even when the model is not configured, slow or down.
import {normalize,safetySteps,isMinor,imageExtortion,analyzeQuery} from '../../public/search.mjs';
import {safeProfile} from '../../public/policy.mjs';
const SELF_HARM=/(?:تعبت من كل (?:اشي|شي|شيء)|ما حدا حاسس (?:في|فيي|بي)|بدي اختفي|انتحار|انتحر|اقتل نفسي|اموت حالي|اذي نفسي|اؤذي نفسي|ما بدي اعيش|مش قادر اعيش|بدي اموت|انهي حياتي)/;
const LIFE=/(?:يقتلني|بقتلني|راح يقتلني|هيقتلني|تهديد بالقتل|يذبحني|يضربني|بضربني|يؤذيني|بيأذيني|سلاح)/;
const SEXUAL=/(?:صور (?:عاريه|خاصه|حميمه)|صوري الخاصه|فيديو (?:خاص|حميم)|ابتزاز جنسي|جنسي|عاري|اباحي)/;
const EXTORT=/(?:ابتز|بتز(?!وير)|يهدد\S* بنشر|بنشر صور|ينشر صور|ادفع|فلوس)/;
const CHILD_EXPLOIT=/(?:(?:بيطلب|يطلب|طلب|بدو|بده)\S*\s+(?:مني|منها|منه)?\s*صور|صور (?:عاريه|خاصه)|تحرش|جنسي)/;
const FAMILY=/(?:ابوي|ابي|امي|اخوي|اخي|زوجي|جوزي|عمي|خالي)\S*\s*(?:بضرب|يضرب|بهدد|يهدد|بيأذي|يؤذي)/;
const YELLOW=/(?:اختراق|اخترق|هكر|انتحال|حساب باسمي|تشهير|تنمر|ابتز|بتز(?!وير)|تهديد|يهدد|سرق\S*\s+حساب|اشاع|شائع)/;
const YELLOW_CONCEPTS=new Set(['extortion','threat','hacking','impersonation','defamation','bullying','harassment','fraud','hate']);
export function triage(question,profileIn){
 const p=safeProfile(profileIn),facts=analyzeFacts(question),t=normalize(facts.safetyText),reasons=[];
 if(p.risk==='yes')reasons.push('user_reported_danger');
 if(SELF_HARM.test(t))reasons.push('self_harm');
 if(LIFE.test(t))reasons.push('physical_threat');
 if(FAMILY.test(t))reasons.push('family_violence');
 if(isMinor(p.age)&&facts.types.includes('threat')&&/(?:من البيت|داخل البيت|اخاف احكي لاهلي|بخاف احكي لاهلي)/.test(t))reasons.push('minor_family_threat');
 if(SEXUAL.test(t)&&(EXTORT.test(t)||isMinor(p.age)))reasons.push('sexual_extortion_or_minor');
 if(isMinor(p.age)&&EXTORT.test(t))reasons.push('minor_extortion');
 if(imageExtortion(t))reasons.push('image_extortion');
 if(isMinor(p.age)&&CHILD_EXPLOIT.test(t))reasons.push('child_sexual_exploitation');
 // Yellow also follows the problem the search recognised (English, Arabizi and dialect, e.g. «hacked my instagram», «دخل على حسابي»).
 let concept='';try{concept=analyzeQuery(facts.safetyText).main?.name||'';}catch{}
 const level=reasons.length?'red':(YELLOW.test(t)||YELLOW_CONCEPTS.has(concept)||facts.types.includes('hacking')||(/نشر/.test(t)&&facts.types.includes('publication')))?'yellow':'green';
 const steps=safetySteps(p);
 if(reasons.includes('self_harm'))steps.unshift('ما تمر به يستحق أن تتحدث عنه الآن مع شخص تثق به أو جهة مختصة قريبة منك. لست وحدك، ولا تحتاج إلى إكمال البحث أولًا.');
 if(['sexual_extortion_or_minor','minor_extortion','image_extortion','child_sexual_exploitation'].some(r=>reasons.includes(r)))steps.splice(1,0,'ما حصل ليس خطأك. لا تدفع ولا ترسل أي شيء إضافي، ولا تحذف الرسائل. احكِ لشخص بالغ تثق به اليوم.');
 return {level,reasons,steps};
}
