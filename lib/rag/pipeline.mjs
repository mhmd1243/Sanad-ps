import {parseStructuredAnswer,filterGroundedAnswer,renderStructuredAnswer} from './structured.mjs';
import {analyzeFacts,rewriteSupported} from '../../public/facts.mjs';
import {versionIntent,sourceInfoFor} from './version.mjs';
// One request, end to end:  validate → triage → retrieve → services → build prompt → LLM (if configured) → verified sources.
import {safeProfile,validatedText,trustedSourceUrl,contextualQuery,LIMITS} from '../../public/policy.mjs';
import {contextWarning,lowConfidence,offTopic,analyzeQuery,normalize} from '../../public/search.mjs';
import {createRetriever} from './retrieve.mjs';
import {triage as runTriage} from './triage.mjs';
import {servicesFor} from './services.mjs';
import {buildRequest} from './prompt.mjs';
import {createLlm,LlmUnavailable} from './llm.mjs';
import {createRewriter,fuseResults} from './rewrite.mjs';
import {loadConfig} from './config.mjs';
import {boundedHistory,caseText,startsNewCase,refersToCase} from '../../public/conversation.mjs';
import {citationsSupported} from './citations.mjs';

let retrieverPromise;
export const getRetriever=()=>retrieverPromise??=createRetriever().catch(e=>{retrieverPromise=undefined;throw e;});

// A rewrite is not evidence by itself: recover only an account-access case anchored in the user's facts.
export function supportedDialectRewrite(original,query){
 const raw=normalize(original);
 const account=/(?:حساب|اكونت|اكاونت|بروفايل|صفحتي)/.test(raw);
 const accessProblem=/(?:مش|مو|ما|ماني|مب)\s+(?:راضي|قادر|عارف|قادره|عارفه)\s+(?:يرجع|ارجع|ادخل|افتح)|(?:منعني|طردني|طلعني|خرجني)\s+من\s+(?:حساب|اكونت|اكاونت)|ما\s+(?:بقدر|بقدرش|عاد اقدر)\s+(?:ادخل|افتح)/.test(raw);
 return account&&accessProblem&&analyzeQuery(query).main?.name==='hacking';
}

export async function answer(input,{retriever,llm,rewriter,config=loadConfig(),now=new Date()}={}){
 const question=validatedText(input?.question,LIMITS.question);
 if(!question)throw Object.assign(new Error('empty question'),{status:400,code:'empty_question'});
 const profile=safeProfile(input?.profile);
 const r=retriever??await getRetriever();
 const model=llm===undefined?createLlm(config.llm):llm;
 let t=runTriage(question,profile);
 let history=boundedHistory(input?.history,config.limits.historyTurns);
 let original=caseText(input?.caseContext)||history.find(m=>m.role==='user')?.content||'';
 let newCase=startsNewCase(question);
 if(newCase){history=[];original='';}
 const hasPriorContext=!!original&&(history.length>0||original!==question);
 const opts={...profile,limit:config.limits.contextArticles};
 let retrievalQuery=contextualQuery(question,original).query;
 const version=versionIntent(question,original);
 const sourceInfo=await sourceInfoFor(version);
 const rewrite=!version&&model?(rewriter===undefined?createRewriter(config):rewriter):null;
 let [own,rewritten]=await Promise.all([(version?[]:r.retrieve(retrievalQuery,opts)),rewrite?rewrite(question,{history,caseContext:original}):[]]);
 let extra=Array.isArray(rewritten)?rewritten:rewritten?.queries||[];
 const explicitFollowUp=hasPriorContext&&refersToCase(question);
 const continuation=hasPriorContext&&(explicitFollowUp||rewritten?.continuation===true||retrievalQuery!==question);
 // An explicit "same problem" must not be discarded by a mistaken model classification.
 if(original&&rewritten?.continuation===false&&history.length&&!explicitFollowUp){newCase=true;history=[];original='';}
 if(continuation&&original&&!version){
  // Keep the user's current wording in full; the anchor supplies missing referents only.
  retrievalQuery=original.slice(0,Math.max(0,LIMITS.question-question.length-1))+'\n'+question;
  retrievalQuery=validatedText(retrievalQuery);
  own=await r.retrieve(retrievalQuery,opts);
  const contextualTriage=runTriage(retrievalQuery,profile);
  if(t.level!=='red')t=contextualTriage;
 }
 const facts=analyzeFacts(retrievalQuery);
 extra=extra.filter(q=>rewriteSupported(q,facts));
 const extraRows=await Promise.all(extra.map(q=>r.retrieve(q,opts)));
 const confident=rows=>rows.length&&rows[0].low_confidence===false;
 const ownLow=own.length?own[0].low_confidence===true:lowConfidence(retrievalQuery,0);
 const supportedRows=extraRows.filter((rows,i)=>confident(rows)&&supportedDialectRewrite(retrievalQuery,extra[i]));
 const low=version?sourceInfo.needsClarification:ownLow&&!supportedRows.length;
 const candidates=supportedRows.length&&ownLow?supportedRows:continuation&&confident(own)?[own,...extraRows.filter(confident)]:[own,...extraRows];
 let results=(t.reasons.includes('self_harm')||(low&&!extra.length&&offTopic(retrievalQuery,0)))?[]:extra.length?fuseResults(candidates,opts.limit):own;
 if(config.llm?.structuredAnswers===true)results=results.map((r,i)=>({...r,citation_id:'S'+(i+1)}));
 const services=await servicesFor(profile.location,{facts});
 const asOf=results[0]?.as_of??'2026-10-30';
 const request=await buildRequest({question,profile,lowConfidence:low,history,caseContext:original,results,services,triage:t,today:now.toISOString().slice(0,10),asOf,sourceInfo,facts,structured:config.llm?.structuredAnswers===true,maxTurns:config.limits.historyTurns});
 // Sources are built from server records only; the model's text never decides which links are shown.
 const sources=results.filter(x=>trustedSourceUrl(x.source_url)).map(({text,...x})=>({...x,text,excerpt:text.length>230?text.slice(0,230)+'…':text}));
 const base={...(sourceInfo?{sourceInfo}:{}),conversation:{newCase},confidence:low?'low':'ok',triage:{level:t.level,steps:t.steps},warning:contextWarning(profile.location),sources,services:services.map(s=>({id:s.id,text:s.text,source_url:trustedServiceUrl(s.source_url),jurisdiction:s.jurisdiction,status:s.operational_status})),retrieval:r.mode};
 if(!model)return {...base,mode:'retrieval_only',answer:null,llm:{status:'not_configured'},...(config.debugPrompt?{debug:{request}}:{})};
 try{
  const out=await model.complete(request);
  let text=out.text,filtered=false;
  if(config.llm?.structuredAnswers===true){
   const parsed=out.truncated?{ok:false,code:'invalid_output'}:parseStructuredAnswer(text,sources);
   if(!parsed.ok)return {...base,mode:'retrieval_only',answer:null,llm:{status:parsed.code}};
   const checked=filterGroundedAnswer(parsed.value,{facts,question,services,sourceInfo,triage:t,sources});
   if(!checked.value.paragraphs.length&&!checked.value.steps.length)return {...base,mode:'retrieval_only',answer:null,llm:{status:'grounding_mismatch'}};
   filtered=checked.filtered;text=renderStructuredAnswer(checked.value,sources);
  }
  if(!text||!citationsSupported(text,sources))return {...base,mode:'retrieval_only',answer:null,llm:{status:'citation_mismatch'}};
  return {...base,mode:'llm',answer:text,llm:{status:'ok',truncated:out.truncated,...(filtered?{filtered:true}:{})}};
 }catch(e){
  if(e instanceof LlmUnavailable)return {...base,mode:'retrieval_only',answer:null,llm:{status:e.code}};
  throw e;
 }
}
const SERVICE_HOSTS=new Set(['www.moe.edu.ps','info.wafa.ps','moidev.moi.gov.ps','eservices.gp.gov.ps']);
function trustedServiceUrl(u){try{const x=new URL(u);return x.protocol==='https:'&&SERVICE_HOSTS.has(x.hostname)&&!x.username&&!x.port?x.href:null;}catch{return null;}}
