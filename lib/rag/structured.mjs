import {factNormalize} from '../../public/facts.mjs';
import {citationsSupported} from './citations.mjs';

export const STRUCTURED_CONTRACT=`
## صيغة النقل الملزمة لهذا الدور
تتقدم هذه الصيغة على تعليمات النص العادي: أعد JSON فقط، بلا Markdown أو سياج كود، بهذا الشكل:
{"schema_version":1,"paragraphs":[{"text":"جواب مباشر","source_ids":[]}],"steps":[{"text":"خطوة عملية","source_ids":[]}],"follow_up":null}
- paragraphs من صفر إلى 4، وsteps من صفر إلى 5، ويجب أن يوجد نص مفيد واحد على الأقل. follow_up سؤال واحد قصير أو null.
- اكتب النصوص بلا عناوين أو تذييل أو أرقام مواد أو استشهادات داخلها. الخادم يضيف الاستشهاد المعتمد والتنبيه القانوني.
- source_ids معرّفات source_id القصيرة مثل S1 وS2 الحرفية من context الحالي فقط. لا تستخدم رقم ترتيب المصدر أو رقم المادة مكان المعرّف. كل ادعاء قانوني يرتبط بالمصدر الذي يثبت معناه، وليس أي نص قريب.
- الخطوة العامة الآمنة أو طلب التوضيح أو معلومات source_info لا تحتاج معرّف مادة. لا تضع اسم القانون بدل معرّف المصدر.
- لا تذكر قنوات أو أرقامًا أو روابط غير موجودة في services أو source_info. لا تعد بسرية مضمونة.
- facts يميز الوقائع عن النفي والفرضية، ولا يحوّل مجرد ذكر الصور إلى ابتزاز. لا تضف واقعة غير مدعومة.
- المتابعة تجيب عن الجديد فقط، عادة 40–120 كلمة. طلب تصحيح المخاطبة يكفيه إقرار قصير، ولا تعِد التكييف القانوني.
`;
const TOP_KEYS=new Set(['schema_version','paragraphs','steps','follow_up']);
const ITEM_KEYS=new Set(['text','source_ids']);
const plainText=text=>typeof text==='string'&&text.trim().length>0&&text.length<=1600&&!/[<>]/u.test(text);
const norm=factNormalize;

export function answerSchema(sources){
 const ids=sources.map(s=>s.citation_id||s.article_id||s.id);
 const item={type:'object',additionalProperties:false,required:['text','source_ids'],properties:{
  text:{type:'string',minLength:1,maxLength:1600},
  source_ids:{type:'array',maxItems:ids.length?3:0,items:ids.length?{type:'string',enum:ids}:{type:'string'}}
 }};
 return {type:'object',additionalProperties:false,required:['schema_version','paragraphs','steps','follow_up'],properties:{
  schema_version:{type:'integer',enum:[1]},paragraphs:{type:'array',maxItems:4,items:item},steps:{type:'array',maxItems:5,items:item},follow_up:{anyOf:[{type:'string',maxLength:300},{type:'null'}]}
 }};
}

export function parseStructuredAnswer(text,sources){
 let value;
 try{value=JSON.parse(String(text).trim().replace(/^```json\s*/u,'').replace(/\s*```$/u,''));}catch{return {ok:false,code:'invalid_output'};}
 if(!value||Array.isArray(value)||typeof value!=='object'||Object.keys(value).some(k=>!TOP_KEYS.has(k))||value.schema_version!==1)return {ok:false,code:'invalid_output'};
 if(!Array.isArray(value.paragraphs)||value.paragraphs.length>4||!Array.isArray(value.steps)||value.steps.length>5||!(value.follow_up===null||(plainText(value.follow_up)&&value.follow_up.length<=300)))return {ok:false,code:'invalid_output'};
 const known=new Map(sources.map(s=>[s.citation_id||s.article_id||s.id,s]));
 const items=[...value.paragraphs,...value.steps];
 if(!items.length)return {ok:false,code:'invalid_output'};
 for(const item of items){
  if(!item||Array.isArray(item)||typeof item!=='object'||Object.keys(item).some(k=>!ITEM_KEYS.has(k))||!plainText(item.text)||!Array.isArray(item.source_ids)||item.source_ids.length>3)return {ok:false,code:'invalid_output'};
  if(item.source_ids.some(id=>typeof id!=='string'||!known.has(id)))return {ok:false,code:'citation_mismatch'};
  // Some providers duplicate the citation despite the JSON contract. Remove only a
  // citation already verified against this item's exact IDs, then render canonically.
  let invalidCitation=false;
  item.text=item.text.replace(/\[[^\]]*\]/gu,ref=>{
   const cited=item.source_ids.map(id=>known.get(id));
   if(!cited.length||!/(?:المادة|الماده|المواد|المادتين)/u.test(ref)||!citationsSupported(ref,cited))invalidCitation=true;
   return '';
  }).trim();
  if(invalidCitation||!item.text||/[\[\]]/u.test(item.text)||/(?:المادة|الماده|المواد|المادتين)\s*[（(]?\s*[0-9٠-٩]/u.test(item.text))return {ok:false,code:'citation_mismatch'};
 }
 if(value.follow_up&&(/[\[\]]/u.test(value.follow_up)||/(?:المادة|الماده)\s*[（(]?\s*[0-9٠-٩]/u.test(value.follow_up)))return {ok:false,code:'citation_mismatch'};
 return {ok:true,value};
}

export function answerGrounded(value,{facts,question,services,sourceInfo,triage,sources}){
 const items=[...value.paragraphs,...value.steps,...(value.follow_up?[{text:value.follow_up,source_ids:[]}]:[])];
 const allowedContacts=norm(services.map(s=>s.text+' '+(s.source_url||'')).join('\n')+' '+(sourceInfo?.source_url||''));
 for(const item of items){
  const text=norm(item.text);
  if(/(?:بسريه تامه|سريه مضمونه|لن يعرف احد|محدش هيعرف|سري تماما)/u.test(text)&&!/(?:لا يمكن|لا نضمن|غير مضمون)/u.test(text))return false;
  if(/(?:امن تماما|امنه تماما)/u.test(text)&&!/(?:لا يمكن|لا نضمن|غير مضمون)/u.test(text))return false;
  if(/(?:خط|اتصل|تواصل|سوا|جهة|جهه|مختص)/u.test(text)&&/(?:دون الكشف عن هويتك|بدون الكشف عن هويتك|بدون ذكر اسمك)/u.test(text)&&!allowedContacts.includes('دون الكشف عن هويتك'))return false;
  // Support and guidance are not themselves the statutory reporting procedure.
  if(/خط (?:حمايه الطفل|الارشاد)[^.!؟\n]{0,65}(?:لتقديم|لتسجيل|لتنفيذ)\s+(?:الابلاغ|بلاغ|شكوي)/u.test(text))return false;
  if(/(?:يثبت واقعه|يضمن استرجاع|سيتم ارجاع)/u.test(text))return false;
  if(!facts.types.includes('extortion')&&/(?:المبتز|هذا الابتزاز|تتعرض\S* للابتزاز|يبتزك)/u.test(text)&&!/(?:اذا|لو|في حال)/u.test(text))return false;
  if(!facts.types.includes('threat')&&/(?:هددك|قام بتهديد|التهديد الذي|التهديدات التي)/u.test(text)&&!/(?:اذا|لو|في حال)/u.test(text))return false;
  if(!/(?:عقوب|غرام|حبس|سجن|جزاء)/u.test(question)&&/(?:غرامه|الحبس|السجن)/u.test(text))return false;
  if(/(?:فورا|فوري|حالا)/u.test(text)&&item.source_ids.length){
   const evidence=norm(sources.filter(s=>item.source_ids.includes(s.citation_id||s.article_id||s.id)).map(s=>s.text).join(' '));
   if(!/(?:فورا|فوري|حالا)/u.test(evidence)&&(triage.level!=='red'||/(?:ينص|يجب قانونا|وجوب|واجب قانون)/u.test(text)))return false;
  }
  for(const email of text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gu)||[])if(!allowedContacts.includes(email))return false;
  for(const url of text.match(/https?:\/\/[^\s)\]]+/gu)||[])if(!allowedContacts.includes(url))return false;
  for(const contact of text.matchAll(/(?:اتصل\S*|الرقم|هاتف|خط)[^\d\n]{0,35}(\d{3,12})/gu))if(!allowedContacts.includes(contact[1]))return false;
  if(facts.institution!=='school'&&/(?:وزاره التربيه|complaints@moe)/u.test(text))return false;
 }
 return true;
}

// Withhold an unsupported generated item; never silently rewrite its legal wording.
export function filterGroundedAnswer(value,context){
 const accepted=item=>answerGrounded({paragraphs:[item],steps:[],follow_up:null},context);
 const paragraphs=value.paragraphs.filter(accepted),steps=value.steps.filter(accepted);
 const follow_up=value.follow_up&&accepted({text:value.follow_up,source_ids:[]})?value.follow_up:null;
 return {value:{...value,paragraphs,steps,follow_up},filtered:paragraphs.length!==value.paragraphs.length||steps.length!==value.steps.length||follow_up!==value.follow_up};
}

export function renderStructuredAnswer(value,sources){
 const byId=new Map(sources.map(s=>[s.citation_id||s.article_id||s.id,s]));
 const itemText=item=>item.text.trim()+(item.source_ids.length?' '+[...new Set(item.source_ids)].map(id=>{
  const s=byId.get(id);return `[${s.law_name} — المادة (${s.article})]`;
 }).join(' '):'');
 const parts=value.paragraphs.map(itemText);
 if(value.steps.length)parts.push(value.steps.map((item,i)=>`${i+1}. ${itemText(item)}`).join('\n'));
 if(value.follow_up)parts.push(value.follow_up.trim());
 parts.push('هذا إرشاد توعوي وليس استشارة قانونية.');
 const text=parts.join('\n\n');
 return citationsSupported(text,sources)?text:null;
}
