"""Tiny backend: serves index.html and real stats at /api/stats. Run: python server.py [port]"""
import json, os, sys, threading, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "shared"))
sys.path.insert(0, os.path.dirname(__file__))
import sysstats  # noqa

ROOT = os.path.dirname(os.path.abspath(__file__)); _cache = {"data": None, "disk_t": 0, "disks": []}

def sampler():
    while True:
        d = sysstats.collect(with_disks=False)
        if time.time() - _cache["disk_t"] > 5:
            _cache["disks"] = sysstats.disks(); _cache["disk_t"] = time.time()
        d["disks"] = _cache["disks"]; _cache["data"] = d; time.sleep(1)

class H(SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def do_GET(s):
        if s.path.startswith("/api/stats"):
            b = json.dumps(_cache["data"] or {}).encode()
            s.send_response(200); s.send_header("Content-Type", "application/json")
            s.send_header("Cache-Control", "no-store"); s.send_header("Content-Length", str(len(b))); s.end_headers(); s.wfile.write(b)
        else: super().do_GET()
    def log_message(s, *a): pass

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    threading.Thread(target=sampler, daemon=True).start(); time.sleep(1.2)
    print(f"Snok-Designer_v1 dashboard → http://127.0.0.1:{port}")
    ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
