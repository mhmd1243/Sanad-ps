"""Build every derived data file from the single source of truth:
data/source/palestine_articles_corpus.csv (one row per article, Egypt-style first columns).

Outputs
  public/data/articles.json   article records for the in-browser search (no embeddings)
  rag/index/chunks.json       chunks for the server retriever (lexical + dense)
  rag/index/legal_chunks.csv  the same chunks as CSV, for Colab / ChromaDB experiments
  rag/index/manifest.json     counts, hashes and settings; checked by the API at start-up

Standard library only. Run:  python rag/build_index.py
Then (optional, needs a GPU or Colab):  python rag/embed_index.py
"""
import csv
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "source"
CSV_PATH = SRC / "palestine_articles_corpus.csv"
CORE_JSONL = SRC / "core_articles.jsonl"
OUT_PUBLIC = ROOT / "public" / "data" / "articles.json"
OUT_DIR = ROOT / "rag" / "index"

MAX_CHARS = 900       # ~250-300 E5 tokens for Arabic; embed_index.py re-checks with the real tokenizer
MIN_SPLIT = 450       # never cut before this many characters when looking for a boundary
OVERLAP = 120
ALLOWED_HOSTS = {"mjr.ogb.gov.ps", "maqam.najah.edu", "info.wafa.ps"}
JURISDICTIONS = {"west_bank", "gaza_statutory_text", "palestinian_national_text",
                 "scope_requires_review", "gaza_reported_unverified", "international_instrument"}
TIERS = {"core", "supporting", "supporting_gaza_reported"}
HEADER = re.compile(r"^\s*المادة\s*\([^)]*\)\s*\n?")

csv.field_size_limit(10**9)


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def clean_text(text):
    """Remove the 'المادة (n)' line the CSV adds; the UI and citations carry the number separately."""
    return HEADER.sub("", text.replace("\r\n", "\n")).strip()


def split_article(text):
    """Split long articles on paragraph / clause boundaries. Short articles stay whole and are never merged."""
    if len(text) <= MAX_CHARS:
        return [text]
    parts, start = [], 0
    while start < len(text):
        end = min(start + MAX_CHARS, len(text))
        if end < len(text):
            window = [text.rfind(sep, start + MIN_SPLIT, end) for sep in ("\n", "؛", ".", "،")]
            boundary = max(window)
            if boundary > start:
                end = boundary + 1
        piece = text[start:end].strip()
        if piece:
            parts.append(piece)
        if end >= len(text):
            break
        start = max(start + 1, end - OVERLAP)
    return parts


def main():
    rows = list(csv.DictReader(CSV_PATH.open(encoding="utf-8-sig")))
    core = {}
    if CORE_JSONL.exists():
        for line in CORE_JSONL.read_text(encoding="utf-8").splitlines():
            if line.strip():
                r = json.loads(line)
                core[r["id"]] = r

    ids, articles, chunks, quarantined, problems = set(), [], [], [], []
    for r in rows:
        rid = r["id"].strip()
        host = r["source_url"].split("/")[2] if r["source_url"].startswith("https://") else ""
        if not rid or rid in ids:
            problems.append(f"duplicate or empty id: {rid}")
        if host not in ALLOWED_HOSTS:
            problems.append(f"untrusted source host for {rid}: {host}")
        if r["jurisdiction_code"] not in JURISDICTIONS:
            problems.append(f"unknown jurisdiction for {rid}: {r['jurisdiction_code']}")
        if r["tier"] not in TIERS:
            problems.append(f"unknown tier for {rid}: {r['tier']}")
        ids.add(rid)
        text = clean_text(r["text"])
        if not text:
            problems.append(f"empty text: {rid}")
            continue
        extra = core.get(rid, {})
        record = {
            "id": rid,
            "law_id": r["law_id"],
            "law_name": r["law_name"].strip(),
            "article": r["article"],
            "text": text,
            "categories": r["categories"],
            "jurisdiction_code": r["jurisdiction_code"],
            "tier": r["tier"],
            "gaza_applicability": r["gaza_applicability"],
            "region_note": r["region_note"],
            "version_basis": r["version_basis"],
            "version_status": r["version_status"],
            "effective_from": r["effective_from"],
            "source_url": r["source_url"],
            "amendment_notes": extra.get("amendment_notes") or "",
            "as_of": extra.get("as_of") or "2026-10-30",
        }
        articles.append(record)
        if "~~" in text:
            # Unresolved deletion markup: keep for audit, never index.
            quarantined.append(rid)
            continue
        for i, piece in enumerate(split_article(text)):
            label = f"{record['law_name']} — المادة ({record['article']})"
            chunks.append({
                "id": f"{rid}#{i}",
                "article_id": rid,
                "part": i,
                "law_id": record["law_id"],
                "law_name": record["law_name"],
                "article": record["article"],
                "text": piece,
                # E5 expects the "passage: " prefix; the law name and number help both search modes.
                "passage": f"passage: {label}\n{record['categories']}\n{piece}",
                "jurisdiction_code": record["jurisdiction_code"],
                "tier": record["tier"],
                "gaza_applicability": record["gaza_applicability"],
                "region_note": record["region_note"],
                "version_basis": record["version_basis"],
                "effective_from": record["effective_from"],
                "source_url": record["source_url"],
            })

    if problems:
        print("\n".join(problems[:20]))
        sys.exit(f"{len(problems)} validation problems; nothing written.")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    OUT_PUBLIC.parent.mkdir(parents=True, exist_ok=True)
    # Compact browser format: law-level fields once per law, article-level fields per article.
    law_fields = ["law_name", "jurisdiction_code", "tier", "gaza_applicability", "region_note", "version_basis"]
    laws = {}
    for a in articles:
        laws.setdefault(a["law_id"], {k: a[k] for k in law_fields})
    public = {
        "format": 2,
        "as_of": articles[0]["as_of"],
        "laws": laws,
        "articles": [{k: v for k, v in (("id", a["id"]), ("law_id", a["law_id"]), ("article", a["article"]),
                                        ("text", a["text"]), ("source_url", a["source_url"]),
                                        ("amendment_notes", a["amendment_notes"])) if v} for a in articles],
    }
    OUT_PUBLIC.write_text(json.dumps(public, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (OUT_DIR / "chunks.json").write_text(json.dumps(chunks, ensure_ascii=False, separators=(",", ":")),
                                         encoding="utf-8")
    with (OUT_DIR / "legal_chunks.csv").open("w", encoding="utf-8-sig", newline="") as f:
        fields = [k for k in chunks[0] if k != "passage"]
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(chunks)
    manifest = {
        "source_csv": CSV_PATH.name,
        "source_csv_sha256": sha256(CSV_PATH),
        "articles": len(articles),
        "searchable_articles": len(articles) - len(quarantined),
        "quarantined": quarantined,
        "chunks": len(chunks),
        "chunks_sha256": sha256(OUT_DIR / "chunks.json"),
        "max_chunk_chars": max(len(c["text"]) for c in chunks),
        "overlap_chars": OVERLAP,
        "by_tier": dict(Counter(a["tier"] for a in articles)),
        "by_jurisdiction": dict(Counter(a["jurisdiction_code"] for a in articles)),
        "embedding_model": "intfloat/multilingual-e5-small",
        "embedding_prefixes": {"passage": "passage: ", "query": "query: "},
    }
    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
                                           encoding="utf-8")
    print(f"{len(articles)} articles, {len(chunks)} chunks, {len(quarantined)} quarantined. "
          f"Vectors are built separately by rag/embed_index.py.")


if __name__ == "__main__":
    main()
