"""Compute E5 embeddings for rag/index/chunks.json and write the compact files the API reads.

  rag/index/vectors.i8    int8 matrix, row-major, one row per chunk (same order as chunks.json)
  rag/index/vectors.json  model, dim, count, scale, and the chunks hash the vectors belong to

Same model as the Egyptian reference pipeline: intfloat/multilingual-e5-small (384 dimensions).
Runs on CPU in ~5-10 minutes for ~2,300 chunks, or ~1 minute on a Colab GPU.

  pip install "sentence-transformers>=3" numpy
  python rag/embed_index.py                 # from the project root
  python rag/embed_index.py --index-dir .   # in Colab, when chunks.json/manifest.json are in the current folder
"""
import argparse
import datetime
import hashlib
import json
from pathlib import Path

import numpy as np

MODEL = "intfloat/multilingual-e5-small"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--index-dir", default=str(Path(__file__).resolve().parent / "index"))
    ap.add_argument("--model", default=MODEL)
    ap.add_argument("--batch", type=int, default=64)
    args = ap.parse_args()
    index_dir = Path(args.index_dir)

    from sentence_transformers import SentenceTransformer  # imported late so --help works without it

    raw = (index_dir / "chunks.json").read_bytes()
    manifest = json.loads((index_dir / "manifest.json").read_text(encoding="utf-8"))
    sha = hashlib.sha256(raw).hexdigest()
    if sha != manifest["chunks_sha256"]:
        raise SystemExit("chunks.json does not match manifest.json - run python rag/build_index.py first")
    chunks = json.loads(raw)
    passages = [c["passage"] for c in chunks]          # already prefixed with "passage: "

    model = SentenceTransformer(args.model)
    limit = model.max_seq_length or 512
    lengths = [len(model.tokenizer(p, add_special_tokens=True)["input_ids"]) for p in passages]
    over = [c["id"] for c, n in zip(chunks, lengths) if n > limit]
    print(f"{len(chunks)} chunks, longest {max(lengths)} tokens, {len(over)} above the {limit}-token limit")
    if over:
        print("These are truncated by the model; lower MAX_CHARS in build_index.py if many appear:", over[:10])

    vecs = model.encode(passages, batch_size=args.batch, normalize_embeddings=True,
                        show_progress_bar=True, convert_to_numpy=True).astype(np.float32)
    scale = float(127.0 / np.abs(vecs).max())
    q = np.clip(np.rint(vecs * scale), -127, 127).astype(np.int8)
    (index_dir / "vectors.i8").write_bytes(q.tobytes(order="C"))
    meta = {
        "model": args.model, "dim": int(vecs.shape[1]), "count": int(vecs.shape[0]), "scale": scale,
        "chunks_sha256": sha, "query_prefix": "query: ", "normalized": True, "dtype": "int8",
        "max_tokens_seen": int(max(lengths)), "truncated_chunks": over,
        "created": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
    }
    (index_dir / "vectors.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Sanity check: quantization error and a few real questions.
    err = np.abs(q.astype(np.float32) / scale - vecs).max()
    print(f"wrote vectors.i8 ({q.nbytes / 1e6:.2f} MB), max quantization error {err:.4f}")
    for question in ["شخص يهددني بنشر صوري إذا لم أدفع له", "اخترقوا حسابي على فيسبوك", "طفل يتعرض للإهانة والضرب في المدرسة"]:
        qv = model.encode("query: " + question, normalize_embeddings=True)
        top = np.argsort(-(vecs @ qv))[:3]
        print(question, "->", [f"{chunks[i]['law_id']}:{chunks[i]['article']}" for i in top])


if __name__ == "__main__":
    main()
