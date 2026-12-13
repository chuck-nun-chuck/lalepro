#!/usr/bin/env python3
"""Local-only JSON progress backup for a fixed, independently trusted catalog/settings.

This is a convenience recovery copy, NOT an encrypted or authenticated archive.
It neither connects to a server nor restores into a live profile.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
import engine

FORMAT = "lalepro-local-progress"
MAX_BYTES = 16 * 1024 * 1024


def digest(value):
    return hashlib.sha256(engine.canonical(value).encode("utf-8")).hexdigest()


def read(path):
    with Path(path).open("rb") as f:
        data = f.read(MAX_BYTES + 1)
    engine.require(len(data) <= MAX_BYTES, "File too large")
    return json.loads(data.decode("utf-8"), object_pairs_hook=engine.unique,
                      parse_constant=lambda _: engine.require(False, "Non-finite number"))


def pack(cards, settings, progress):
    engine.validate(cards, settings, progress)
    payload = dict(format=FORMAT, version=1, collection_id=cards["collection_id"],
                   catalog_sha256=digest(cards), settings_sha256=digest(settings),
                   progress=progress)
    return dict(payload=payload, sha256=digest(payload))


def verify(archive, cards, settings):
    engine.fields(archive, "payload sha256")
    p = archive["payload"]
    engine.fields(p, "format version collection_id catalog_sha256 settings_sha256 progress")
    engine.require(p["format"] == FORMAT and type(p["version"]) is int and p["version"] == 1,
                   "Unsupported backup")
    engine.require(archive["sha256"] == digest(p), "Backup checksum mismatch")
    engine.require(p["collection_id"] == cards["collection_id"] and
                   p["catalog_sha256"] == digest(cards) and p["settings_sha256"] == digest(settings),
                   "Trusted catalog/settings mismatch")
    engine.validate(cards, settings, p["progress"])
    return p["progress"]


def write_exclusive(path, value):
    """No overwrite, private permissions on POSIX, no partial output on write failure."""
    path = Path(path)
    data = (json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode("utf-8")
    engine.require(len(data) <= MAX_BYTES, "Output too large")
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
    except BaseException:
        path.unlink(missing_ok=True)
        raise


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("pack", "verify", "restore"))
    parser.add_argument("--cards", required=True, help="Independently trusted catalog JSON")
    parser.add_argument("--settings", required=True, help="Independently trusted fixed settings JSON")
    parser.add_argument("--input", required=True, help="Progress JSON (pack) or backup JSON")
    parser.add_argument("--output", help="New private file; never an existing profile")
    args = parser.parse_args(argv)
    if (args.command != "verify") != bool(args.output):
        parser.error("--output is required for pack/restore and forbidden for verify")
    try:
        cards, settings, source = map(read, (args.cards, args.settings, args.input))
        if args.command == "pack":
            write_exclusive(args.output, pack(cards, settings, source))
        else:
            progress = verify(source, cards, settings)
            if args.command == "restore":
                write_exclusive(args.output, progress)
        print("PASS local JSON " + args.command)
        return 0
    except (OSError, ValueError, AssertionError, KeyError, TypeError, RecursionError):
        # Do not echo backup content or paths.
        print("FAIL: invalid input, incompatible version or unsafe output path", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
