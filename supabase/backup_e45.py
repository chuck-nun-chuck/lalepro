"""Offline DEV recovery assessment. Never writes cloud or active browser state."""
import argparse
import json
import backup_v2 as b

def assess(saved, current, expected):
    relation = b.relation(saved, current, expected)
    local_equal = b.same(saved['local'], current['local'])
    exact = b.same(saved, current)
    return dict(relation=relation, local_equal=local_equal, exact=exact,
                saved_revision=saved['snapshot']['progress']['revision'],
                current_revision=current['snapshot']['progress']['revision'],
                saved_local_present=saved['local'] is not None,
                current_local_present=current['local'] is not None,
                decision='identical' if exact else 'manual_review_only',
                live_write=False)

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--key', required=True)
    p.add_argument('--profile', required=True)
    p.add_argument('backup')
    p.add_argument('current')
    a = p.parse_args()
    try:
        saved = b.decrypt(b.read_json(a.backup, b.WIRE), b.load_key(a.key), a.profile)
        current = b.read_json(a.current)
        print(json.dumps(assess(saved, current, a.profile)))
    except Exception as e:
        print('STOP: ' + type(e).__name__)
        return 1
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
