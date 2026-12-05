export const LIMITS=Object.freeze({question:1600,library:200,terms:32,results:12,messages:24});
const LOCATIONS=new Set(['gaza','west_bank','other','unknown']);
const AGES=new Set(['under13','13to17','18plus','unknown']);
export const SOURCE_HOSTS=Object.freeze(['mjr.ogb.gov.ps','maqam.najah.edu','info.wafa.ps']);
export const JURISDICTIONS=Object.freeze(['west_bank','gaza_statutory_text','palestinian_national_text','scope_requires_review','gaza_reported_unverified','international_instrument']);
export const TIERS=Object.freeze(['core','supporting','supporting_gaza_reported']);
export function validatedText(value,max=LIMITS.question){
 if(typeof value!=='string')throw new TypeError('يجب أن يكون السؤال نصًا.');
 if(value.length>max)throw new RangeError(`اكتب وصفًا مختصرًا لا يتجاوز ${max} حرفًا.`);
 return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim();
}
export function safeProfile(value={}){
 const p=value&&typeof value==='object'?value:{};
 return {location:LOCATIONS.has(p.location)?p.location:'unknown',age:AGES.has(p.age)?p.age:'unknown',gender:['male','female','undisclosed'].includes(p.gender)?p.gender:'undisclosed',risk:['yes','no','unsure'].includes(p.risk)?p.risk:'unsure'};
}
export function trustedSourceUrl(value){
 try{if(typeof value!=='string'||value.length>3000)return null;const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&SOURCE_HOSTS.includes(u.hostname)?u.href:null;}catch{return null;}
}
export function needsTextReview(row){return typeof row?.text==='string'&&row.text.includes('~~');}
export function validateCorpus(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>20000)throw new Error('تعذّر التحقق من ملف النصوص.');
 const ids=new Set();
 for(const r of rows){
  if(!r||typeof r.id!=='string'||!r.id||r.id.length>180||ids.has(r.id)||typeof r.text!=='string'||!r.text.trim()||r.text.length>20000||typeof r.law_name!=='string'||!r.law_name||typeof r.article!=='string'||!r.article||!JURISDICTIONS.includes(r.jurisdiction_code)||(r.tier!==undefined&&!TIERS.includes(r.tier))||!trustedSourceUrl(r.source_url))throw new Error('ملف النصوص غير متوافق مع سياسة التحقق.');
  ids.add(r.id);
 }
 return rows;
}
export function contextualQuery(question,previous=''){
 const q=validatedText(question);
 const follow=/^(?:طيب\s*)?(?:شو\s*(?:اعمل|أعمل|اسوي|أسوي)|ماذا\s*(?:افعل|أفعل)|ما\s*(?:الخطوة|الخطوه)\s*(?:التالية|القادمة)?|وين\s*(?:اروح|أروح)|كيف\s*(?:اتصرف|أتصرف)|كمل|كمّل)[؟?!.\s]*$/u;
 return {query:previous&&follow.test(q)?validatedText(previous):q,followUp:Boolean(previous&&follow.test(q))};
}
// Browser data format 2 stores law-level fields once per law; expand to flat article records before validating.
export function expandCorpus(data){
 if(Array.isArray(data))return validateCorpus(data);
 if(!data||data.format!==2||typeof data.laws!=='object'||!Array.isArray(data.articles))throw new Error('تعذّر التحقق من ملف النصوص.');
 const rows=data.articles.map(a=>{const law=Object.hasOwn(data.laws,a?.law_id)?data.laws[a.law_id]:null;if(!law)throw new Error('ملف النصوص غير متوافق مع سياسة التحقق.');return {...law,...a,amendment_notes:a.amendment_notes||'',as_of:data.as_of};});
 return validateCorpus(rows);
}
