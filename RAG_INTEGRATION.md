# مسار RAG في سند

الشرح الكامل في القسمين 4 و9 من `docs/MANUAL.md`. هذا ملخص تقني.

## المسار المنفّذ

```text
POST /api/ask
  http.mjs     نفس المصدر، JSON، ≤ 8 KB، حد طلبات لكل IP وسقف يومي
  triage.mjs   فرز أمان ثابت (أحمر/أصفر/أخضر) قبل أي نموذج
  retrieve.mjs بحث نصي عربي (أفضل 40) + E5 دلالي اختياري (أفضل 40، عتبة 0.78)
               → RRF (k=60) → بوابات المنطقة والمواضيع الحساسة → تجميع إلى مواد
               → إدراج نص قانون الطفل/الأحداث عند وجود قاصر
  services.mjs قنوات الإبلاغ للمنطقة
  prompt.mjs   system ثابت مخزّن مؤقتًا + <intake><summary><services><context><question>
  llm.mjs      Claude (افتراضي) أو مزود متوافق مع Chat Completions
  ← {triage, warning, sources, services, mode, answer}
```

المصادر والروابط في الرد تأتي من سجلات الفهرس التي تحقق منها الخادم، لا من نص النموذج.

## الفرق عن المرجع المصري

نفس CSV ونفس نموذج `intfloat/multilingual-e5-small` ونفس بادئتي `passage:`/`query:`. بدل ChromaDB وFastAPI وStreamlit: ملف متجهات int8 في الذاكرة، ودوال Vercel، والموقع نفسه، لأن Hobby لا يحتفظ بقرص ولا يناسبه تحميل PyTorch. المتجهات تُحسب مرة واحدة في Colab (`notebooks/`) أو بـ `rag/embed_index.py`.

## الملفات المولّدة

`python rag/build_index.py` يكتب `rag/index/chunks.json` (2,302 مقطع)، `legal_chunks.csv`، `manifest.json` (البصمة والأعداد)، و`public/data/articles.json`. المتجهات (`vectors.i8`، `vectors.json`) تحمل بصمة المقاطع؛ إن لم تطابق يتجاهلها الخادم ويعمل بالبحث النصي.

## قبل التفعيل للعامة

- حدّث نص الخصوصية (`#privacy-assistant`) باسم المزود وسياسة الاحتفاظ.
- شغّل `data/source/evaluation_questions.json` على النموذج الحقيقي واقرأ الأجوبة.
- فعّل Rate Limiting في Vercel Firewall؛ الحد الداخلي تقريبي لأنه في ذاكرة كل نسخة.
