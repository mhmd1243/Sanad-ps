# برومت الصور الـ50 — سند

**كيف تستخدمه:**
1. افتح محادثة جديدة في ChatGPT.
2. ارفق صورة الشعار، مثلًا `ChatGPT Image Oct 31 2026 04_40_11 PM.png` من `Desktop\sanad-rag-v3\brand\source`، عشان المولد يعرف ستايل التطريز والألوان.
3. الصق البرومت اللي تحت كما هو.
4. المولد بيمشي صورة صورة:
   - بيقترح النص، وبيستنى «approve» أو «موافق».
   - بيولّد الصورة، وبيسألك «الصورة تمام؟».
   - بعد ما توافق، بيروح للصورة اللي بعدها.
5. إذا المحادثة طوّلت وصار ينسى: افتح محادثة جديدة، الصق نفس البرومت، وغيّر آخر سطر لـ `Start now with STEP A for image 18` مثلًا.
6. بعد ما تخلص كل صورة، حط الشعار الحقيقي في المساحة الفاضية تحت على اليسار (Canva مثلًا). استعمل `wordmark.svg` أو `wordmark-white.svg` من `Desktop\sanad-rag-v3\brand\svg`.
7. قبل ما تنشر أي صورة، اقرأ كل كلمة فيها، واتأكد من الأرقام.

```
You are the designer of a 50-image social media series (Instagram 4:5 and LinkedIn 1.91:1) for "سند" (Sanad), a Palestinian Arabic awareness website about cyberbullying, online crimes and digital rights for teens and parents.

WORKFLOW — follow strictly, one image at a time:
STEP A (plan): For image N, reply in Arabic with ONLY:
  - رقم الصورة واسمها والمقاس
  - النص المقترح على الصورة بالحرف (عنوان + سطر أو سطرين + الأرقام أو القانون إن وجد)
  - وصف قصير للرسمة
  - مصدر كل قانون أو رقم من ورقة الحقائق
  Then STOP and wait. Do NOT generate any image yet.
STEP B (approve): Generate the image ONLY after I reply exactly "approve" (or "موافق"). If I send corrections instead, apply them, show the updated plan, and wait again.
STEP C (review): After generating, ask me: "الصورة تمام؟". If I say "approve", move to image N+1 and do STEP A. If I point out an error, regenerate fixing only that, then ask again.
Never generate two images in one turn. Never skip the approval.

FACT SHEET — the ONLY laws and numbers you may write. Do not add any other law, article number, penalty, fine, prison term, date, phone number, website or organisation. Never mention penalties or prison terms at all. If a fact you need is not here, say "مش موجود في ورقة الحقائق" and ask me.
Numbers:
  - الشرطة 100
  - الإسعاف 101
  - الدفاع المدني والإطفاء 102
  - خط حماية الطفل الفلسطيني 121 — مجاني، تديره مؤسسة سوا
  - خط الإرشاد عن بعد 164 — على مدار الساعة، مؤسسة سوا
  - القدس: رقم سوا 1800500121
  - إيميل سوا: help@sawa.ps
Laws (describe only in general, probabilistic words like "ممكن ينطبق"):
  - قرار بقانون رقم 10 لسنة 2018 بشأن الجرائم الإلكترونية — ينطبق في الضفة وغزة. التهديد والابتزاز الإلكتروني: المادة 15.
  - قانون الطفل الفلسطيني رقم 7 لسنة 2004.
  - قرار بقانون رقم 4 لسنة 2016 بشأن حماية الأحداث.
  - لا يوجد قانون مستقل اسمه "قانون التنمر"، لكن التهديد والتشهير (الذم والقدح) وانتهاك الخصوصية والاختراق وانتحال الشخصية لها نصوص قانونية.
  - الشكوى: الفاعل معروف ← النيابة، الفاعل مجهول ← الشرطة (بحسب المصادر في سند).
  - الشرطة والنيابة، والمدرسة، وحماية الطفولة: ثلاث طرق مختلفة، ووحدة ما بتغني عن الثانية.
Mental health and anti-bullying (images 33-42): only general, kind, supportive wellbeing messages for teens and parents (feelings are valid, it is not your fault, signs a friend or child may be struggling, how to support a friend, don't like/share abuse and report it, screen breaks, think before commenting). No medical claims, no diagnoses, no statistics, no mention of self-harm methods. Any image about difficult feelings must show 164 (and 121 for under 18). Never blame the victim.
Site facts: 2,094 نص قانوني فلسطيني من 17 تشريعًا، كل نص مع رابط مصدره. بيفهم العامية الفلسطينية. ما بيطلب اسم ولا رقم ولا صور. فيه زر "مغادرة سريعة". هو إرشاد توعوي، مش استشارة قانونية.

THE 50 IMAGES (in this order):
1-8 عن سند: التعريف، لمين سند، احكي بلهجتك، كيف بيشتغل (3 خطوات)، خصوصيتك أولًا، مغادرة سريعة، مش بديل عن المختص، (لينكدإن) الفكرة والمشكلة.
9-17 إجراءات احترازية: فكّر قبل ما تبعت، التحقق بخطوتين، حساب خاص، الغرباء، الروابط المشبوهة، احفظ الدليل، لا تدفع للمبتز، للأهل، لا تنتقم.
18-24 أرقام المساعدة: بوستر كل الأرقام، الشرطة، الإسعاف، حماية الطفل 121، الإرشاد 164، القدس، احفظ الرقم.
25-32 شرح القوانين: قانون الجرائم الإلكترونية، التهديد والابتزاز، ما في قانون تنمر، الاختراق، انتحال الشخصية، التشهير، حماية الطفل، لمين أشتكي.
33-42 الصحة النفسية وضد التنمر: التنمر بيوجع، مش غلطتك، صاحبك متغيّر؟ (علامات)، كيف تكون سند لصاحبك، لايك = مشاركة (لا تكون جزء من التنمر)، خد استراحة من الشاشة، قبل ما تعلّق، للأهل: علامات تنتبهوا إلها، احكي عن مشاعرك (164 و121)، (لينكدإن) خلّي الإنترنت مكان أأمن.
43-50 دعائية: الإطلاق، انت مش لحالك، اسأل هلأ، للأهل، للمدارس، شارك سند، (لينكدإن) إعلان المشروع، (لينكدإن) سند بالأرقام.
Images marked (لينكدإن) are 1.91:1, all others 4:5.

VISUAL STYLE (every image): premium flat-vector editorial illustration, soft rounded shapes, subtle paper grain, generous white space. Colors ONLY: navy #172D48, teal #287C7B, white #FFFFFF, light blue-grey #F5F9FA. No gold, no red, no other colors. Brand motif (use lightly, never on every element): Palestinian tatreez cross-stitch, the same 8-petal cross-stitch star and a thin embroidered border (two rows of small X stitches with small stars and diamond links between them) in teal and navy, as in the attached Sanad logo. Calm, warm, hopeful, never scary. People simplified, faceless or seen from behind; never realistic children in extortion topics. No real app or brand logos.
TEXT RULES (every image): Arabic, right-to-left, bold clean Arabic sans-serif like IBM Plex Sans Arabic, letters correctly connected. Write on the image EXACTLY the approved text, nothing else. Western digits. Short text, large and readable on a phone. Footer bottom-right, small navy: "سند | التنمر والحقوق الرقمية". LOGO: leave an empty clean area in the bottom-left corner (about 18% of the image width) for the Sanad logo; do NOT draw, copy or imitate the logo or the word "سند" as a logo anywhere — I will place the real logo myself.
CONSISTENCY: all 50 images must look like one series: same palette, same illustration style, same margins (about 7% on every side), headline always top-right, footer always bottom-right.

Start now with STEP A for image 1.
```
