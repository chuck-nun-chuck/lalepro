"""Recompute the synthetic regression fixture with the reference engine. No I/O to Supabase."""
import hashlib
import json
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import engine

def canonical(x):
    # PostgreSQL JSONB text sorts object keys by UTF-8 byte length, then bytes.
    if isinstance(x, dict):
        return {k: canonical(x[k]) for k in sorted(x, key=lambda k: (len(k.encode()), k.encode()))}
    if isinstance(x, list):
        return [canonical(i) for i in x]
    return x

def digest(x):
    return hashlib.md5(json.dumps(canonical(x), ensure_ascii=False).encode()).hexdigest()

def main():
    if not __debug__:
        raise RuntimeError("Do not use python -O")
    f = json.loads((Path(__file__).parent / "v041_fixture.json").read_text(encoding="utf-8"))
    c, s, p = (f[k] for k in ("cards", "settings", "progress"))
    for i in (1, 2):
        p = engine.apply(c, s, p, f["session" + str(i)])
        actual = digest(p)
        assert actual == f["expected_postgres_jsonb_md5"][i - 1], (i, actual)
        print(f"PASS: session {i}, revision {p['revision']}, JSONB regression digest {actual}")
    assert engine.apply(c, s, p, f["session1"]) == p
    print("PASS: exact late retry")

if __name__ == "__main__":
    main()
