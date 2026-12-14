"""Offline exact release ZIP gate. No extraction, network or credentials."""
import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path

def sha(data):
    return hashlib.sha256(data).hexdigest()

def verify(path, commit, version):
    expected = {"_headers","app.js","backup.js","catalog.js","core.js","engine.js","features.js","index.html","recovery.js","release.json","style.css","sw.js","SHA256SUMS"}
    # The OAuth consent page is released but never precached by the service worker.
    oauth = {"oauth-consent.html","oauth-guards.js","oauth-consent.js"}
    expected |= oauth
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        assert len(names) == len(expected) and set(names) == expected
        assert all(not x.is_dir() and x.file_size < 8 * 1024 * 1024 for x in z.infolist())
        assert z.testzip() is None
        data = {n:z.read(n) for n in names}
    m = json.loads(data["release.json"])
    assert m["version"] == version and m["qa_only"] is False
    assert m["source_commit"] == commit and re.fullmatch(r"[a-f0-9]{24}", m["build"])
    assert m["origin"] == "https://lalepro-personal.pages.dev"
    assert m["api"] == "https://dlnvoxuvsrhbpygixhsa.supabase.co"
    assert set(m["assets_sha256"]) == expected - {"release.json","SHA256SUMS"}
    assert all(sha(data[n]) == h for n,h in m["assets_sha256"].items())
    sums = {}
    for line in data["SHA256SUMS"].decode().splitlines():
        h,n = line.split("  ",1)
        assert n not in sums
        sums[n] = h
    assert set(sums) == expected - {"SHA256SUMS"}
    assert all(sha(data[n]) == h for n,h in sums.items())
    worker = data["sw.js"].decode()
    hashes = json.loads(re.search(r"const HASHES=(\{[^\n]*?\}), PREFIX=",worker).group(1))
    assert set(hashes) == expected - oauth - {"_headers","release.json","SHA256SUMS","sw.js"}
    assert all(sha(data[n]) == h for n,h in hashes.items())
    assert f'BUILD="{m["build"]}"' in worker and f'VERSION="{version}"' in worker
    assert b'DB="lalepro-learning-personal-v055"' in data["app.js"]
    assert b'lalepro-learning-personal-v055:' in data["recovery.js"]
    assert m["build"].encode() in data["index.html"]
    assert b"Personal learning" in data["core.js"]
    assert b"sb_secret_" not in b"".join(data.values())
    assert b"service_role" not in b"".join(data.values())
    return {"version":version,"build":m["build"],"source_commit":commit,"zip_sha256":sha(Path(path).read_bytes()),"files":len(names),"worker_assets":len(hashes)}

if __name__ == "__main__":
    assert len(sys.argv)==4 and re.fullmatch(r"[a-f0-9]{40}",sys.argv[2])
    print(json.dumps(verify(*sys.argv[1:]),sort_keys=True))
