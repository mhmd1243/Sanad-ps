import json
from pathlib import Path
import numpy as np
from sentence_transformers import SentenceTransformer
root = Path(__file__).resolve().parents[1]
qs = [e["question"] for e in json.loads((root / "data/source/evaluation_questions.json").read_text(encoding="utf-8"))]
qs += [s["q"] for s in json.loads((root / "tests/fixtures/scenarios.json").read_text(encoding="utf-8"))]
model = SentenceTransformer("intfloat/multilingual-e5-small")
vecs = model.encode(["query: " + q for q in qs], normalize_embeddings=True, convert_to_numpy=True).astype(np.float32)
out = {"model": "intfloat/multilingual-e5-small", "prefix": "query: ", "items": {q: [round(float(x), 6) for x in v] for q, v in zip(qs, vecs)}}
(root / "reports").mkdir(exist_ok=True)
(root / "reports/query_vectors.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
print(len(out["items"]), "query vectors written to reports/query_vectors.json")
