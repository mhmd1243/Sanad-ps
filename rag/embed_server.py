"""Local query-embedding server (TEI-compatible) so hybrid search works locally and over ngrok without HF_TOKEN.

  python rag/embed_server.py            # listens on http://127.0.0.1:8080/embed

Then run the site with (in .env.local):
  EMBEDDINGS_PROVIDER=tei
  EMBEDDINGS_URL=http://127.0.0.1:8080/embed

Same model as rag/embed_index.py. Loopback only; it embeds the text it is sent and logs nothing.
On Vercel this is not used: the deployed site calls Hugging Face with HF_TOKEN instead.
"""
import argparse
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODEL = "intfloat/multilingual-e5-small"
MAX_BODY = 16384


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8080)
    ap.add_argument("--model", default=MODEL)
    args = ap.parse_args()

    from sentence_transformers import SentenceTransformer

    model = SentenceTransformer(args.model)
    model.encode("query: تحميل", normalize_embeddings=True)  # warm up before accepting requests

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            if self.path != "/embed":
                return self.reply(404, {"error": "not found"})
            size = int(self.headers.get("content-length") or 0)
            if size <= 0 or size > MAX_BODY:
                return self.reply(413, {"error": "body too large"})
            try:
                body = json.loads(self.rfile.read(size))
                inputs = body["inputs"]
                texts = [inputs] if isinstance(inputs, str) else list(inputs)
                if not texts or not all(isinstance(t, str) for t in texts) or len(texts) > 8:
                    raise ValueError
            except (ValueError, KeyError, TypeError):
                return self.reply(400, {"error": "expected {\"inputs\": \"query: ...\"}"})
            vecs = model.encode(texts, normalize_embeddings=True, convert_to_numpy=True)
            self.reply(200, vecs.tolist())

        def reply(self, status, payload):
            data = json.dumps(payload).encode()
            self.send_response(status)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *a):  # never log request contents
            pass

    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print(f"Embedding server ready: http://127.0.0.1:{args.port}/embed ({args.model})")
    server.serve_forever()


if __name__ == "__main__":
    main()
