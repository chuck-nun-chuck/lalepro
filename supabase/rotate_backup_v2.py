#!/usr/bin/env python3
"""Offline DEV-only re-encryption. Never change the original envelope or keys."""
import argparse
import hmac
import json
import sys
from cryptography.exceptions import InvalidTag
import backup_v2 as b


def rotate(envelope, old_key, new_key, profile, output):
    b.require(type(old_key) is bytes and type(new_key) is bytes and
              len(old_key) == len(new_key) == 32 and
              not hmac.compare_digest(old_key, new_key), 'Distinct 256-bit keys required')
    source = b.decrypt(envelope, old_key, profile)
    candidate = b.encrypt(source, new_key, profile)
    b.require(b.same(b.decrypt(candidate, new_key, profile), source), 'Rotation mismatch')
    b.write_private(output, b.canon(candidate) + b'\n')
    restored = b.decrypt(b.read_json(output, b.WIRE), new_key, profile)
    b.require(b.same(restored, source), 'Rotation readback mismatch')
    return b.summary(restored)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--old-key', required=True)
    p.add_argument('--new-key', required=True)
    p.add_argument('--profile', required=True)
    p.add_argument('input')
    p.add_argument('output')
    a = p.parse_args()
    try:
        result = rotate(b.read_json(a.input, b.WIRE), b.load_key(a.old_key),
                        b.load_key(a.new_key), a.profile, a.output)
        print(json.dumps(result))
    except (ValueError, TypeError, KeyError, AttributeError, IndexError, OverflowError,
            OSError, InvalidTag, RecursionError) as e:
        print('STOP: ' + type(e).__name__, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
