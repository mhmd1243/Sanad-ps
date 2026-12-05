import {buildIndex,search,safetySteps,lowConfidence,dangerSignal,analyzeQuery,offTopic,OFF_TOPIC_NOTE,FUSHA_HINT,WEAK_RESULT_SCORE} from './search.mjs';
import {LIMITS,validatedText,safeProfile,trustedSourceUrl,contextualQuery} from './policy.mjs';
import {boundedHistory,chatPayload,startsNewCase} from './conversation.mjs';
const $=s=>document.querySelector(s);let profile=null,indexPromise=null,busy=false,lastTopic='',run=0,libraryRun=0,assistant=false,conversation=[],caseContext='',requestController=null;
const labels={location:{gaza:'غزة',west_bank:'الضفة الغربية',other:'القدس / مكان آخر',unknown:'المنطقة غير محددة'},age:{under13:'أقل من 13 سنة','13to17':'من 13 إلى 17 سنة','18plus':'18 سنة أو أكثر',unknown:'العمر غير محدد'},gender:{male:'ذكر',female:'أنثى',undisclosed:'أفضل عدم الإفصاح'},risk:{yes:'يوجد خطر مباشر',no:'في مكان آمن',unsure:'الخطر غير محدد'}};
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
// Help numbers inside the answer, shown for danger signals and whenever the description was not understood well.
function helpLine(){const p=node('p',undefined,'help-line');p.append('للمساعدة الآن: ');[['الشرطة','100'],['الإسعاف','101'],['خط حماية الطفل (مجاني)','121'],['الإرشاد على مدار الساعة','164']].forEach(([l,n],i)=>{if(i)p.append(' · ');p.append(l+' ');const a=node('a',n);a.href='tel:'+n;p.append(a);});return p;}
function switchView(view,record=true){if(!['assistant','library','about'].includes(view))return;if(record&&history.state?.sanadView!==view)history.pushState({sanadView:view},'');for(const s of document.querySelectorAll('.view'))s.hidden=s.id!==`view-${view}`;for(const b of document.querySelectorAll('[data-view]')){const active=b.dataset.view===view;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}$('.app-shell').scrollTo({top:0,behavior:'instant'});}
history.replaceState({sanadView:'assistant'},'');
window.addEventListener('popstate',e=>switchView(e.state?.sanadView||'assistant',false));
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>switchView(b.dataset.view)));
document.querySelectorAll('.privacy-link').forEach(b=>b.addEventListener('click',()=>$('#privacy-dialog').showModal()));
document.querySelectorAll('.help-link').forEach(b=>b.addEventListener('click',()=>$('#help-dialog').showModal()));
// When the safety window closes, focus goes back to the button that opened it; drop the ring if that was the alert's link.
$('#help-dialog').addEventListener('close',()=>{const f=document.activeElement;if(f?.classList.contains('risk-steps'))f.blur();});
document.querySelectorAll('.close-dialog').forEach(b=>b.addEventListener('click',()=>{b.closest('dialog').close();}));
['location','age'].forEach(n=>$('#'+n).addEventListener('change',()=>{$('#'+n+'-error').hidden=true;$('#'+n).removeAttribute('aria-invalid');}));
$('#risk').addEventListener('change',()=>{$('#inline-risk').hidden=$('#risk').value!=='yes';});
function updateSummary(){const box=$('#profile-summary');box.replaceChildren();for(const key of ['location','age','gender','risk']){if(key==='gender'&&profile[key]==='undisclosed'||key==='risk'&&profile[key]==='unsure')continue;box.append(node('span',labels[key][profile[key]]));}box.hidden=false;}
$('#edit-profile').addEventListener('click',()=>{if(!busy){$('#profile-card').hidden=false;$('#conversation-card').hidden=true;$('#profile-card').scrollIntoView({behavior:'instant',block:'start'});$('#location').focus({preventScroll:true});}});
$('#profile-form').addEventListener('submit',e=>{e.preventDefault();if(busy)return;const miss=['location','age'].find(n=>!$('#'+n).value);for(const n of ['location','age']){$('#'+n+'-error').hidden=n!==miss&&!!$('#'+n).value;$('#'+n).toggleAttribute('aria-invalid',!$('#'+n).value);}if(miss){$('#'+miss).focus();return;}const next=safeProfile(Object.fromEntries(new FormData(e.currentTarget)));if(profile&&(profile.location!==next.location||profile.age!==next.age)){if(lastTopic&&!$('#question').value.trim())$('#question').value=lastTopic;lastTopic='';conversation=[];caseContext='';homeComposer();$('#messages').replaceChildren();$('#topic-chips').hidden=false;addMessage('assistant','تم تعديل معلومات الحالة. أعد البحث بالوصف نفسه للحصول على نصوص تناسب الاختيارات الجديدة.');}profile=next;updateSummary();$('#profile-card').hidden=true;$('#conversation-card').hidden=false;if(profile.risk==='yes')$('#help-dialog').showModal();else $('#question').focus({preventScroll:true});});
function reset(){requestController?.abort();requestController=null;homeComposer();for(const d of document.querySelectorAll('dialog[open]'))d.close();run++;libraryRun++;profile=null;conversation=[];caseContext='';busy=false;lastTopic='';$('#profile-form').reset();$('#question-form').reset();$('#question').style.height='';clearExample();clearFieldError('question','search-error');clearFieldError('library-query','library-error');displayedScope=null;updateLibraryScope();$('#inline-risk').hidden=true;['location','age'].forEach(n=>{$('#'+n+'-error').hidden=true;$('#'+n).removeAttribute('aria-invalid');});$('#profile-summary').replaceChildren();$('#messages').replaceChildren();$('#messages').hidden=false;$('#profile-card').hidden=false;$('#conversation-card').hidden=true;$('#topic-chips').hidden=false;$('#search-error').hidden=true;$('#library-form').reset();$('#library-results').setAttribute('aria-busy','false');$('#library-form').querySelector('button').disabled=false;$('#library-results').replaceChildren();$('#library-status').textContent='أدخل كلمة لعرض المواد المرتبطة بها.';setBusy(false);}
$('#new-chat').addEventListener('click',()=>{reset();switchView('assistant');});
const EXIT_URL='https://www.google.com/search?q=%D8%AD%D8%A7%D9%84%D8%A9+%D8%A7%D9%84%D8%B7%D9%82%D8%B3';
function quickExit(){reset();location.replace(EXIT_URL);}
$('#quick-exit').addEventListener('click',quickExit);
// Preserve the manual's header action; show its compact twin only after the header leaves view.
const floatingExit=$('#quick-exit').cloneNode(true);floatingExit.id='floating-quick-exit';floatingExit.hidden=true;
floatingExit.addEventListener('click',quickExit);document.body.append(floatingExit);
const exitObserver=new IntersectionObserver(([entry])=>{floatingExit.hidden=entry.isIntersecting;document.body.classList.toggle('exit-docked',!entry.isIntersecting);},{root:$('.app-shell')});
exitObserver.observe($('.site-header'));

let lastEsc=0;document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;const now=Date.now();if(now-lastEsc<800)quickExit();lastEsc=now;});
window.addEventListener('pagehide',reset);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')reset();});
window.addEventListener('pageshow',reset);
let pendingExample='';
function clearExample() {pendingExample='';$('#example-choice').hidden=true;}
function useExample(text) {$('#question').value=text;resizeQuestion();clearExample();clearFieldError('question','search-error');$('#question').focus();}
document.querySelectorAll('[data-topic]').forEach(b=>b.addEventListener('click',()=>{if(!$('#question').value.trim())return useExample(b.dataset.topic);pendingExample=b.dataset.topic;$('#example-text').textContent=pendingExample;$('#example-choice').hidden=false;$('#use-example').focus();}));
$('#use-example').addEventListener('click',()=>useExample(pendingExample));
$('#keep-question').addEventListener('click',()=>{clearExample();$('#question').focus();});
function fieldError(id,errorId,text){const field=$('#'+id),error=$('#'+errorId);error.textContent=text;error.hidden=false;field.setAttribute('aria-invalid','true');field.focus();}
function clearFieldError(id,errorId){$('#'+id).removeAttribute('aria-invalid');$('#'+errorId).hidden=true;}
function resizeQuestion(){const field=$('#question');field.style.height='auto';field.style.height=Math.min(220,Math.max(112,field.scrollHeight+2))+'px';}
$('#question').addEventListener('input',()=>{resizeQuestion();clearFieldError('question','search-error');clearExample();});
$('#library-query').addEventListener('input',()=>clearFieldError('library-query','library-error'));
let displayedScope=null;
function updateLibraryScope(){const hasScope=displayedScope!==null;$('#library-scope').hidden=!hasScope;$('#library-scope').textContent=hasScope?'نطاق النتائج المعروضة: '+(displayedScope==='unknown'?'كل المناطق':labels.location[displayedScope]):'';$('#library-pending').hidden=!hasScope||$('#library-location').value===displayedScope;}
$('#library-location').addEventListener('change',updateLibraryScope);
function appendResults(container,rows,initial){let visible=0;const more=node('button',undefined,'subtle-button show-more');more.type='button';const reveal=()=>{const end=Math.min(rows.length,visible+initial);let first;for(;visible<end;visible++){const card=sourceCard(rows[visible]);if(!first)first=card;container.insertBefore(card,more);}more.textContent=`عرض المزيد (${rows.length-visible} متبقية)`;more.hidden=visible>=rows.length;return first;};container.append(more);reveal();more.addEventListener('click',()=>{const first=reveal();if(first){first.tabIndex=-1;first.focus({preventScroll:true});}});}

async function loadIndex(){if(!indexPromise)indexPromise=fetch('/data/articles.json').then(r=>{if(!r.ok)throw Error('corpus');return r.json();}).then(buildIndex).catch(e=>{indexPromise=null;throw e;});return indexPromise;}
function addMessage(type,text){const m=node('article',undefined,`message ${type}-message`);m.append(node('span',type==='user'?'أنت':'سند · توعية وبحث','message-label'));if(text)m.append(node('p',text));$('#messages').append(m);return m;}
// Keep earlier exchanges readable without stretching the active conversation.
function foldPreviousMessages(){
 const messages=$('#messages');
 for(const item of messages.querySelectorAll(':scope > .previous-exchange'))item.open=false;
 const current=[...messages.children].filter(e=>e.classList.contains('message'));
 for(let i=0;i<current.length;i++){
  const question=current[i];
  if(!question.classList.contains('user-message'))continue;
  const reply=current[i+1]?.classList.contains('assistant-message')?current[++i]:null;
  const entry=node('details',undefined,'previous-exchange');
  const summary=node('summary');summary.append(node('span',String(messages.querySelectorAll(':scope > .previous-exchange').length+1),'exchange-number'),node('span',question.querySelector('p')?.textContent||'رسالة سابقة','previous-question'));
  question.before(entry);entry.append(summary,question);if(reply)entry.append(reply);
  const back=node('button','العودة لآخر رد ↓','text-button return-latest');back.type='button';
  back.addEventListener('click',()=>{entry.open=false;const latest=messages.querySelector(':scope > .user-message');if(latest){latest.tabIndex=-1;latest.focus({preventScroll:true});latest.scrollIntoView({block:'start',behavior:'instant'});}});entry.append(back);
  entry.addEventListener('toggle',()=>{if(entry.open)for(const other of messages.querySelectorAll(':scope > .previous-exchange'))if(other!==entry&&other.open)other.open=false;});
 }

 let heading=messages.querySelector(':scope > .previous-heading');
 const count=messages.querySelectorAll(':scope > .previous-exchange').length;
 if(count){if(!heading){heading=node('p',undefined,'previous-heading');messages.prepend(heading);}heading.textContent='الرسائل السابقة · '+count;}
}
const SCOPE_LABELS={west_bank:'نطاق الضفة',gaza_statutory_text:'نطاق غزة',palestinian_national_text:'نص فلسطيني عام',scope_requires_review:'نص داعم · النطاق يحتاج مراجعة',gaza_reported_unverified:'نص فلسطيني عام'};
function sourceCard(r){const c=node('article',undefined,'source-card'),top=node('div',undefined,'source-top');top.append(node('bdi',`المادة ${r.article}`,'article-tag'),node('span',SCOPE_LABELS[r.jurisdiction_code]||'نص فلسطيني عام','scope-tag'));c.append(top,node('h3',r.law_name),node('p',r.text.length>230?r.text.slice(0,230)+'…':r.text,'excerpt'));if(r.text.length>230){const d=node('details');d.append(node('summary','قراءة المادة كاملة'),node('div',r.text,'full-text'));c.append(d);}c.append(node('span',r.law_id.includes('procedure')?'نص مدمج تحريريًا · راجع المصدر':r.tier&&r.tier!=='core'?'نص داعم من الأرشيف · راجع المصدر':'نص من مصدره الرسمي · لم يراجعه محامٍ بعد','verification'));if(r.amendment_notes){const d=node('details');d.append(node('summary','ملاحظات النسخة'),node('div',typeof r.amendment_notes==='string'?r.amendment_notes:JSON.stringify(r.amendment_notes),'full-text'));c.append(d);}const url=trustedSourceUrl(r.source_url);if(url){const a=node('a','فتح المصدر ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';c.append(a);}return c;}
function renderAnswer(text){const box=node('div',undefined,'assistant-answer');let list=null;
 for(const raw of String(text).split('\n')){const line=raw.trim();if(!line){list=null;continue;}
  const h=line.match(/^\*\*(.+?)\*\*:?$/)||line.match(/^#{1,4}\s+(.+)$/);if(h){list=null;box.append(node('h4',h[1]));continue;}
  const b=line.match(/^[-•*]\s+(.+)$/),n=line.match(/^\d+[.)]\s+(.+)$/);
  if(b||n){const tag=b?'ul':'ol';if(!list||list.tagName.toLowerCase()!==tag){list=node(tag);box.append(list);}list.append(node('li',(b||n)[1].replace(/\*\*/g,'')));continue;}
  list=null;box.append(node('p',line.replace(/\*\*/g,'')));}
 return box;}
function homeComposer(){
 $('#composer-home').after($('#composer-panel'));
 $('#question').placeholder='اكتب ما حدث دون أسماء أو تفاصيل تكشف هويتك…';$('#question-label').textContent='وصف الموقف أو السؤال';$('#followup-note').hidden=true;
}
function clearPreviousCase(answer){
 homeComposer();
 for(const item of [...$('#messages').children])if(item!==answer&&item!==answer.previousElementSibling)item.remove();
}
function offerFollowUp(answer){
 const panel=$('#composer-panel');
 const reminder=answer.querySelector(':scope > details > .answer-safety')?.parentElement;
 if(reminder)answer.append(reminder);
 const sources=answer.querySelector('.source-grid');
 if(sources){
  const heading=sources.previousElementSibling;
  const disclosure=node('details',undefined,'conversation-sources');
  disclosure.append(node('summary',heading?.tagName==='H3'?heading.textContent:'المصادر القانونية'));
  if(answer.querySelector('.assistant-answer'))disclosure.append(node('p','استنادًا إلى المصادر أدناه','source-context'));
  sources.before(disclosure);disclosure.append(sources);
  if(heading?.tagName==='H3')heading.remove();
 }
 answer.append(panel);
 $('#question').placeholder='اكتب سؤالك أو أضف تفاصيل…';$('#question-label').textContent='أكمل الحديث مع سند';$('#followup-note').hidden=false;
 $('#send-question').firstChild.textContent='أرسل سؤالك ';
}
function serverIssue(status){
 return ({413:'حجم سجل الحوار تجاوز الحد المسموح. لم يُرسل هذا السؤال إلى المساعد؛ يمكنك اختصاره أو بدء مشكلة جديدة.',429:'وصلنا إلى حد الطلبات المتاحة مؤقتًا. انتظر قليلًا ثم أعد المحاولة.',invalid_output:'تعذّر تجهيز شرح موثوق الآن. يمكنك إعادة المحاولة أو مراجعة المصادر.',grounding_mismatch:'تعذّر التحقق من مطابقة الشرح لوصفك ومصادره، لذلك لم نعرضه. يمكنك التوضيح أو مراجعة المصادر.',citation_mismatch:'تعذّر التحقق من استشهادات الجواب، لذلك لم نعرض الشرح. يمكنك متابعة السؤال، والمصادر متاحة أدناه.',timeout:'استغرق المساعد وقتًا أطول من المتاح. يمكنك إعادة المحاولة.',rate_limited:'بلغ مزوّد المساعد حد الاستخدام المتاح مؤقتًا. يمكنك إعادة المحاولة لاحقًا.'})[status]||'تعذّر الحصول على شرح من المساعد الآن. يمكنك إعادة المحاولة أو قراءة النصوص أدناه.';
}
async function askServer(q,ctx){
 const controller=new AbortController();requestController=controller;
 try{const r=await fetch('/api/ask',{method:'POST',signal:controller.signal,headers:{'content-type':'application/json'},body:JSON.stringify(chatPayload(q,ctx,conversation,caseContext))});
  if(!r.ok)throw Object.assign(new Error('api '+r.status),{status:r.status});return await r.json();
 }finally{if(requestController===controller)requestController=null;}
}
// Only fixed safety guidance is inflected; legal text and model answers are never rewritten here.
function safetyWording(text,gender){
 if(gender==='male')return text;
 const pairs=gender==='female'?
 [['انتقل إلى','انتقلي إلى'],['لا تنتظر','لا تنتظري'],['اطلب مساعدة','اطلبي مساعدة'],['أو اتصل','أو اتصلي'],['اختر شخصًا','اختاري شخصًا'],['تثق به','تثقين به'],['لا تقابل الشخص أو ترسل إليه مواد إضافية أو تدفع','لا تقابلي الشخص أو ترسلي إليه مواد إضافية أو تدفعي'],['احتفظ بالرسائل','احتفظي بالرسائل'],['لا تعِد نشر','لا تعيدي نشر']]:
 [['انتقل إلى مكان آمن فيه أشخاص، ولا تنتظر نتيجة البحث. اطلب مساعدة شخص موثوق، أو اتصل','الأولوية للانتقال إلى مكان آمن فيه أشخاص دون انتظار البحث، وطلب مساعدة شخص موثوق أو الاتصال'],['إن استطعت ذلك بأمان','إذا كان ذلك آمنًا'],['اطلب مساعدة شخص بالغ آمن','يمكن طلب مساعدة شخص بالغ آمن'],['اختر شخصًا موثوقًا خارجها','يمكن الاستعانة بشخص موثوق خارجها'],['تثق به','موثوق'],['لا تقابل الشخص أو ترسل إليه مواد إضافية أو تدفع استجابة للتهديد','من الأفضل تجنّب مقابلة الشخص أو إرسال مواد إضافية إليه أو الدفع استجابة للتهديد'],['احتفظ بالرسائل وبيانات الحساب','من المهم حفظ الرسائل وبيانات الحساب'],['ولا تعِد نشر الصور الخاصة','دون إعادة نشر الصور الخاصة']];
 for(const [from,to] of pairs)text=text.replaceAll(from,to);return text;
}
// Anonymous visit total on the home page; hidden if the counter is not set up or fails. Counts up once unless reduced motion.
async function countVisit(){try{const r=await fetch('/api/visits',{method:'POST',headers:{accept:'application/json'}});if(!r.ok)return;const {count}=await r.json();if(!Number.isInteger(count)||count<1)return;
 const outs=[$('#visit-count'),$('#about-visit-count')],show=n=>outs.forEach(o=>o.textContent=n.toLocaleString('en-US'));$('#visit-counter').hidden=false;$('#about-visit-stat').hidden=false;
 if(matchMedia('(prefers-reduced-motion: reduce)').matches||count<10)return show(count);
 const t0=performance.now(),step=t=>{const p=Math.min(1,(t-t0)/1200);show(Math.round(count*(1-(1-p)**3)));if(p<1)requestAnimationFrame(step);};requestAnimationFrame(step);}catch{}}
countVisit();
async function detectAssistant(){try{const r=await fetch('/api/config',{headers:{accept:'application/json'},signal:AbortSignal.timeout(10000)});if(!r.ok)return;const j=await r.json();assistant=j.assistant===true;}catch{assistant=false;}
 $('#privacy-assistant').hidden=!assistant;$('#privacy-local').hidden=assistant;
 $('#mode-note').textContent=assistant?'يكتب المساعد شرحًا مبسطًا من النصوص المسترجعة فقط، وتظهر المصادر تحته. هو للتوعية وليس استشارة قانونية. يُرسل وصفك وسياق الحوار إلى الخادم ومزوّد النموذج؛ راجع تفاصيل الخصوصية.':'هذه النسخة تبحث في النصوص ومصادرها، ولا تولّد استشارة بالذكاء الاصطناعي.';}
const assistantReady=detectAssistant().then(()=>{if(!busy)setBusy(false);});
function setBusy(value){$('#question-form').setAttribute('aria-busy',String(value));$('#send-question').firstChild.textContent=value?'جارٍ إعداد الرد…':conversation.length?'أرسل سؤالك ':'ابحث عن النصوص ';for(const id of ['send-question','edit-profile'])$('#'+id).disabled=value;}
// Where to file a complaint: points to the published channels already listed in the safety dialog (no new numbers or links).
function complaintHint(q){let a;try{a=analyzeQuery(q);}catch{return false;}return a.active.some(c=>['complaint','extortion','hacking','impersonation','threat'].includes(c.name));}
function complaintNote(){const p=node('p','لتقديم شكوى: قنوات الشكوى المنشورة (نيابة مكافحة الجرائم الإلكترونية، ووزارة التربية، وقنوات غزة) موجودة في نافذة ','complaint-note');const b=node('button','خطوات الأمان ↗','inline-link');b.type='button';b.addEventListener('click',()=>{const d=$('#help-dialog');d.showModal();const det=d.querySelector('details');if(det)det.open=true;});p.append(b);return p;}
async function performSearch(){if(busy||!profile)return;let q;try{q=validatedText($('#question').value);}catch(e){fieldError('question','search-error',e.message);return;}if(!q){fieldError('question','search-error','اكتب وصفًا مختصرًا أو اختر أحد الأمثلة');return;}clearExample();clearFieldError('question','search-error');homeComposer();if(startsNewCase(q)){conversation=[];caseContext='';lastTopic='';$('#messages').replaceChildren();}if(!caseContext)caseContext=q;busy=true;setBusy(true);const ticket=++run,ctx=safeProfile(profile),context=contextualQuery(q,lastTopic),query=context.query;if(!context.followUp)lastTopic=q;$('#messages').hidden=false;$('#topic-chips').hidden=true;$('#search-error').hidden=true;foldPreviousMessages();addMessage('user',q);$('#question').value='';$('#question').style.height='';const answer=addMessage('assistant');
 const safety=node('section',undefined,'answer-safety');safety.append(node('h3','ماذا تفعل الآن؟'));const list=node('ol');for(const s of safetySteps(ctx))list.append(node('li',safetyWording(s,ctx.gender)));safety.append(list);
 if($('#messages .previous-exchange')&&!dangerSignal(q,ctx)&&ctx.risk!=='yes'){const details=node('details',undefined,'conversation-sources');details.append(node('summary','تذكير بخطوات الأمان'),safety);answer.append(details);}else answer.append(safety);const loading=node('p','جارٍ البحث في النصوص ذات الصلة…','loading-label');answer.append(loading);
 await assistantReady;if(ticket!==run)return;
 if(assistant){try{const res=await askServer(q,ctx);if(ticket!==run)return;loading.remove();if(res.conversation?.newCase){conversation=[];caseContext=q;clearPreviousCase(answer);}const lowS=res.confidence==='low';if(lowS||dangerSignal(q,ctx))answer.append(helpLine());if(lowS&&!res.sourceInfo)answer.append(node('p',FUSHA_HINT,'low-confidence'));
 if(res.warning)answer.append(node('p',res.warning,'scope-notice'));
 if(res.answer){answer.append(renderAnswer(res.answer));conversation=boundedHistory([...conversation,{role:'user',content:q},{role:'assistant',content:res.answer}]);}
   else {conversation=boundedHistory([...conversation,{role:'user',content:q}]);answer.append(node('p',serverIssue(res.llm?.status),'search-mode-note'));if(!$('#question').value.trim())$('#question').value=q;}
   if(res.sources?.length&&dangerSignal(q)!=='self_harm'&&!offTopic(q,res.confidence==='low'?0:99)){answer.append(node('h3',lowS?'قد لا يخص حالتك':res.answer?'المصادر القانونية':'نصوص قانونية ذات صلة'));const grid=node('div',undefined,'source-grid');appendResults(grid,res.sources.slice(0,lowS?1:6),3);answer.append(grid);}
   else if(!res.answer)answer.append(node('p','لم نعثر على نتائج مطابقة لهذا البحث.','empty-results'),node('p','لم أجد نصوصًا كافية بهذا الوصف. يمكنك تجربة كلمة محددة مثل «تهديد» أو «خصوصية».'));
   answer.append(node('p','هذا إرشاد توعوي وليس استشارة قانونية. هذا الموقع لا يرسل بلاغًا نيابةً عنك.','search-mode-note'));
   if(ticket===run){busy=false;setBusy(false);offerFollowUp(answer);answer.scrollIntoView({behavior:'instant',block:'start'});}return;}
  catch(error){if(ticket!==run)return;answer.append(node('p',serverIssue(error.status)+' المعروض أدناه بحث محلي عن السؤال الحالي فقط.','search-mode-note'));if(!$('#question').value.trim())$('#question').value=q;}}
 try{const rows=search(await loadIndex(),query,{...ctx,limit:4});if(ticket!==run)return;loading.remove();const low=lowConfidence(query,rows[0]?.score||0);{const box=(low||dangerSignal(query,ctx))?helpLine():null,c=complaintHint(query);if(box&&c)box.append(node('br'),...complaintNote().childNodes);if(box)answer.append(box);else if(c)answer.append(complaintNote());}if(low&&!offTopic(query,rows[0]?.score||0))answer.append(node('p',FUSHA_HINT,'low-confidence'));const off=offTopic(query,rows[0]?.score||0),selfHarm=dangerSignal(query)==='self_harm',shown=(selfHarm||off)?[]:low?((rows[0]?.score||0)>=WEAK_RESULT_SCORE?rows.slice(0,1):[]):rows;if(!shown.length&&!off&&!selfHarm)answer.append(node('p','لم نعثر على نتائج مطابقة لهذا البحث.','empty-results'));if(off)answer.append(node('p',OFF_TOPIC_NOTE,'search-mode-note'));else if(selfHarm)answer.append(node('p','لست وحدك. احكِ الآن مع شخص تثق به، أو اتصل بخط الإرشاد 164 أو بخط حماية الطفل 121 إذا كنت دون 18 عامًا.','search-mode-note'));else if(shown.length){answer.append(node('h3',low?'قد لا يخص حالتك':'نصوص قانونية ذات صلة'));const grid=node('div',undefined,'source-grid');appendResults(grid,shown,3);answer.append(grid);}else if(!low)answer.append(node('p','لم أجد نصوصًا كافية بهذا الوصف. يمكنك تجربة كلمة محددة مثل «تهديد» أو «خصوصية». لن أستنتج حكمًا من نتائج غير كافية.'));answer.append(node('p','هذه نتائج بحث نصي للتوعية، وليست حكمًا على واقعتك ولا استشارة قانونية. راجع النص الكامل ومصدره، وللإجراء الرسمي تواصل مع جهة مختصة؛ هذا الموقع لا يرسل بلاغًا نيابةً عنك.','search-mode-note'));}
 catch{if(ticket!==run)return;loading.remove();answer.append(node('p','تعذّر تحميل النصوص أو التحقق منها، لذلك لم يكتمل البحث القانوني. خطوات الأمان أعلاه متاحة دون التحميل.'));if(!$('#question').value.trim())$('#question').value=q;$('#search-error').textContent=assistant?'تحقق من اتصالك وأعد المحاولة.':'تحقق من اتصالك وأعد المحاولة. لم يُرسل وصفك إلى خدمة خارجية.';$('#search-error').hidden=false;}
 finally{if(ticket===run){busy=false;setBusy(false);offerFollowUp(answer);answer.scrollIntoView({behavior:'instant',block:'start'});}}
}
$('#question-form').addEventListener('submit',e=>{e.preventDefault();if(!busy&&profile)performSearch();});
$('#library-form').addEventListener('submit',async e=>{e.preventDefault();let q;try{q=validatedText($('#library-query').value,LIMITS.library);}catch(error){fieldError('library-query','library-error',error.message);return;}if(!q){fieldError('library-query','library-error','اكتب كلمة للبحث، مثل تهديد أو خصوصية');return;}clearFieldError('library-query','library-error');const ticket=++libraryRun,location=$('#library-location').value,button=e.currentTarget.querySelector('button');button.disabled=true;$('#library-status').textContent='جارٍ تحميل النصوص والبحث…';$('#library-results').replaceChildren();displayedScope=null;updateLibraryScope();$('#library-results').setAttribute('aria-busy','true');try{const rows=search(await loadIndex(),q,{location,limit:12});if(ticket!==libraryRun)return;displayedScope=location;updateLibraryScope();$('#library-status').textContent=!rows.length?'لم نعثر على نتائج مطابقة لهذا البحث. جرّب كلمة أخرى مثل «تهديد» أو «خصوصية».':`عُثر على ${rows.length} نتيجة بحث نصي.`+(lowConfidence(q,rows[0]?.score||0)?' '+FUSHA_HINT:'');appendResults($('#library-results'),rows,4);}catch{if(ticket===libraryRun)$('#library-status').textContent='تعذّر تحميل النصوص أو التحقق منها. أعد المحاولة لاحقًا.';}finally{if(ticket===libraryRun){button.disabled=false;$('#library-results').setAttribute('aria-busy','false');}}});
