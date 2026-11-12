import {validatedText,safeProfile,LIMITS} from './policy.mjs';

// Shared browser/server budgets, measured in UTF-8 bytes rather than Arabic characters.
export const CHAT_LIMITS=Object.freeze({bodyBytes:32768,historyBytes:20480,messages:10,answerChars:3200});
export const jsonBytes=value=>new TextEncoder().encode(JSON.stringify(value)).byteLength;
export function boundedHistory(history,maxMessages=CHAT_LIMITS.messages){
 if(!Array.isArray(history))return [];
 const out=[];
 for(const m of history.slice(-Math.min(CHAT_LIMITS.messages,maxMessages))){
  if(!m||!['user','assistant'].includes(m.role)||typeof m.content!=='string')continue;
  const max=m.role==='user'?LIMITS.question:CHAT_LIMITS.answerChars;
  const content=validatedText(m.content.slice(0,max),max);
  if(content)out.push({role:m.role,content});
 }
 while(out.length&&(out[0].role!=='user'||jsonBytes(out)>CHAT_LIMITS.historyBytes))out.shift();
 return out;
}
export function caseText(value){return typeof value==='string'?validatedText(value.slice(0,LIMITS.question)):'';}
export function startsNewCase(question){
 return /(?:مشكلة|مشكل[هة]|موضوع|سؤال)\s+(?:جديد[ةه]?|ثاني[ةه]?|تاني[ةه]?|آخر|أخرى)|(?:new|another|different)\s+(?:problem|topic|case)/iu.test(question);
}
export function refersToCase(question){
 // Conservative fallback when the contextual rewrite is unavailable.
 return /^(?:طيب(?:\s|[،؟?])|لو\s|هو\s|هي\s|حفظت|وثقت|بلغت|أبلغت|ابلغت|وبعدين|شكرا|شكرًا)|نفس\s+(?:المشكلة|المشكله|الموضوع)|(?:ممكن|يمكن)\s+(?:تلخص|توضيح)|(?:أول|اول|الخطوة|الخطوه)\s+(?:خطوة|خطوه|التالية|التاليه)/u.test(question);
}
export function chatPayload(question,profile,history=[],caseContext=''){
 const body={question:validatedText(question),profile:safeProfile(profile),history:boundedHistory(history),caseContext:caseText(caseContext)};
 // Leave room for the current question and the original case even with four-byte Unicode.
 while(body.history.length&&jsonBytes(body)>CHAT_LIMITS.bodyBytes){body.history.shift();while(body.history.length&&body.history[0].role!=='user')body.history.shift();}
 if(jsonBytes(body)>CHAT_LIMITS.bodyBytes)throw new RangeError('حجم الرسالة أكبر من المسموح. اختصر السؤال قليلًا وأعد المحاولة.');
 return body;
}
