#!/usr/bin/env python3
"""DEV-only backup of Web Sync schema 1 exports; never import into a live profile."""
import argparse
import copy
import hashlib
import hmac
import json
import re
import sys
import uuid
from datetime import datetime, date, timezone
from pathlib import Path

if not __debug__:
    raise RuntimeError('Run without -O: scheduler assertions are required')
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import engine

MAX_BYTES = 8 * 1024 * 1024
MAX_SESSIONS = 512
MAX_ARCHIVE = 64
FIXTURE = Path(__file__).with_name('v041_fixture.json')
EXPORT_KEYS = {'schema_version', 'collection', 'settings', 'progress', 'draft', 'pending', 'last', 'archive'}
FORMAT = 'lalepro-dev-backup'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def keys(obj, expected):
    require(type(obj) is dict and set(obj) == set(expected), 'Unexpected object fields')


def canon(obj):
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf-8')


def equal(a, b):
    return canon(a) == canon(b)


def sha(obj):
    return hashlib.sha256(canon(obj)).hexdigest()


def unique(pairs):
    out = {}
    for k, v in pairs:
        require(k not in out, 'Duplicate JSON key')
        out[k] = v
    return out


def read_json(path):
    with Path(path).open('rb') as f:
        raw = f.read(MAX_BYTES + 1)
    require(len(raw) <= MAX_BYTES, 'File exceeds DEV limit')
    return json.loads(raw.decode('utf-8'), object_pairs_hook=unique,
                      parse_constant=lambda _: require(False, 'Non-finite number'))


def exact_write(path, obj):
    raw = canon(obj) + b'\n'
    require(len(raw) <= MAX_BYTES, 'Output exceeds DEV limit')
    # Exclusive creation; neither regular files nor symlinks are overwritten.
    with Path(path).open('xb') as f:
        f.write(raw)
        f.flush()
        import os
        os.fsync(f.fileno())
    require(equal(read_json(path), obj), 'Readback mismatch')


def fixture():
    f = read_json(FIXTURE)
    require(sha(f['cards']) == 'a0aa2ce26161f10632a0bc87ccf70b50e466aed0deb7c019f235ab339a2f52aa' and sha(f['settings']) == 'f019cd2c96e9f80c3eb63e8c82e2543d5461395e9199da5d19339d3e5ec407de'
            and sha(f['progress']) == 'b783114095bae84c8e295bed2267fb927667735effa40a49c37b3ed1494b2022', 'Unsupported DEV fixture')
    return f


def session_id(s):
    require(type(s) is str and re.fullmatch(r'[A-Za-z0-9_-]{1,128}', s), 'Invalid session ID')


def day(s):
    require(type(s) is str and date.fromisoformat(s).isoformat() == s, 'Invalid date')


def events(xs, empty=False):
    require(type(xs) is list and (empty or len(xs) > 0) and len(xs) <= 100, 'Invalid events')
    for e in xs:
        keys(e, {'card_id', 'direction', 'pass', 'rating'})
        require(type(e['card_id']) is str and re.fullmatch(r'DEV-0(?:0[1-9]|1[0-2])', e['card_id']), 'Non-DEV card')
        require(e['direction'] in ('es-ru', 'ru-es') and type(e['pass']) is int and e['pass'] in (1, 2)
                and e['rating'] in ('known', 'hard', 'unknown'), 'Invalid rating')


def replay(p, f, keep=None):
    keys(p, f['progress'])
    require(type(p['revision']) is int and type(p['sessions']) is list and
            p['revision'] == len(p['sessions']) <= MAX_SESSIONS, 'Invalid revision')
    current = copy.deepcopy(f['progress'])
    prefix = copy.deepcopy(current) if keep == 0 else None
    seen = set()
    for i, s in enumerate(p['sessions']):
        keys(s, {'session_id', 'date', 'events', 'first_pass_counts'})
        session_id(s['session_id']); day(s['date']); events(s['events'])
        require(s['session_id'] not in seen, 'Duplicate session')
        seen.add(s['session_id'])
        current = engine.apply(f['cards'], f['settings'], current,
                               dict(session_id=s['session_id'], date=s['date'], events=s['events'], base_revision=i))
        if keep == i + 1:
            prefix = copy.deepcopy(current)
    require(equal(current, p), 'Progress differs from replay')
    return prefix


def draft_for(f, p, sid, when, ratings):
    session_id(sid); day(when); events(ratings, empty=True)
    plan = engine.plan(f['cards'], f['settings'], p, when, sid)
    queue = [dict(x, **{'pass': 1}) for x in plan['first_pass']]
    cap = plan['attempt_cap']
    done = []
    for e in ratings:
        require(queue and len(done) < cap, 'Invalid draft queue')
        card = queue.pop(0)
        require(equal(card, {k: e[k] for k in ('card_id', 'direction', 'pass')}), 'Draft order mismatch')
        done.append(e)
        if card['pass'] == 1 and e['rating'] != 'known' and len(done) + len(queue) < cap:
            queue.append(dict(card, **{'pass': 2}))
    return dict(id=sid, day=when, base_revision=p['revision'], catalog_version=1,
                settings_revision=0, queue=queue, cap=cap, events=done)


def conflict(c):
    if c is None:
        return
    require(type(c) is dict and set(c) in ({'kind', 'message'}, {'kind', 'code', 'message'}), 'Invalid conflict')
    require(c['kind'] in ('conflict', 'blocked', 'verify'), 'Invalid conflict kind')
    # Preserve known DEV diagnostic strings; reject free-form upstream text rather than package secrets.
    require(c['message'] in ('STALE_REVISION', 'SNAPSHOT_CONFLICT', 'SESSION_ID_CONFLICT',
            'Некорректный ответ RPC', 'Нет подтверждения занятия', 'Расхождение серверного и локального алгоритмов'),
            'Unsupported diagnostic; retain original export separately')
    require(c.get('code') in (None, '40001', '23505'), 'Unsupported diagnostic code')


def packet(x, f, current=None, archived=False, last=False):
    keys(x, {'request', 'candidate', 'receipt' if last else 'conflict'})
    r = x['request']; keys(r, {'p_collection', 'p_catalog_version', 'p_settings_revision', 'p_session', 'p_cap'})
    require(r['p_collection'] == 'DEV-041' and type(r['p_catalog_version']) is int and r['p_catalog_version'] == 1
            and type(r['p_settings_revision']) is int and r['p_settings_revision'] == 0 and r['p_cap'] is None, 'Invalid packet version')
    t = r['p_session']; keys(t, {'session_id', 'date', 'base_revision', 'events'})
    session_id(t['session_id']); day(t['date']); events(t['events'])
    base = t['base_revision']; require(type(base) is int and 0 <= base < MAX_SESSIONS, 'Invalid base revision')
    candidate = x['candidate']; prefix = replay(candidate, f, base)
    require(prefix is not None and candidate['revision'] == base + 1, 'Invalid candidate revision')
    draft_for(f, prefix, t['session_id'], t['date'], t['events'])
    require(equal(engine.apply(f['cards'], f['settings'], prefix, t), candidate), 'Candidate mismatch')
    if last:
        require(x['receipt'] in ('applied', 'already_applied') and current['revision'] >= base + 1
                and equal(replay(current, f, base + 1), candidate), 'Invalid last receipt')
    else:
        conflict(x['conflict'])
        if archived:
            require(x['conflict'] is not None, 'Archived packet lacks conflict')
        else:
            require(equal(prefix, current), 'Pending base differs from snapshot')


def validate_export(x):
    f = fixture(); keys(x, EXPORT_KEYS)
    require(type(x['schema_version']) is int and x['schema_version'] == 1, 'Unsupported export version')
    require(equal(x['collection'], f['cards']) and equal(x['settings'], f['settings']), 'Only fixed DEV-041 fixture supported')
    p = x['progress']; replay(p, f)
    require(x['draft'] is None or x['pending'] is None, 'Simultaneous draft and pending')
    if x['draft'] is not None:
        d = x['draft']
        require(equal(draft_for(f, p, d['id'], d['day'], d['events']), d), 'Draft mismatch')
    if x['pending'] is not None:
        packet(x['pending'], f, p)
    if x['last'] is not None:
        packet(x['last'], f, p, last=True)
    require(type(x['archive']) is list and len(x['archive']) <= MAX_ARCHIVE, 'Invalid archive')
    for a in x['archive']:
        packet(a, f, archived=True)
    return x


def pack(x):
    validate_export(x)
    body = dict(format=FORMAT, version=1, environment='lalepro-dev', collection_id='DEV-041',
                catalog_version=1, settings_revision=0, backup_id=str(uuid.uuid4()),
                created_at=datetime.now(timezone.utc).isoformat(timespec='seconds'), payload=copy.deepcopy(x))
    return dict(body=body, sha256=sha(body))


def verify(b):
    keys(b, {'body', 'sha256'}); d = b['body']
    keys(d, {'format', 'version', 'environment', 'collection_id', 'catalog_version', 'settings_revision',
             'backup_id', 'created_at', 'payload'})
    require(type(b['sha256']) is str and re.fullmatch(r'[0-9a-f]{64}', b['sha256']) and
            hmac.compare_digest(b['sha256'], sha(d)), 'SHA-256 mismatch')
    for k, v in dict(format=FORMAT, version=1, environment='lalepro-dev', collection_id='DEV-041',
                     catalog_version=1, settings_revision=0).items():
        require(equal(d[k], v), 'Unsupported backup version or environment')
    u = uuid.UUID(d['backup_id']); require(u.version == 4 and str(u) == d['backup_id'], 'Invalid backup ID')
    stamp = datetime.fromisoformat(d['created_at'])
    require(stamp.tzinfo == timezone.utc and stamp.isoformat(timespec='seconds') == d['created_at'], 'Invalid timestamp')
    return validate_export(d['payload'])


def compare(saved, current):
    a = verify(saved)['progress']; b = validate_export(current)['progress']
    if equal(a, b):
        return 'same'
    if a['revision'] < b['revision'] and equal(a['sessions'], b['sessions'][:a['revision']]):
        return 'older'
    if b['revision'] < a['revision'] and equal(b['sessions'], a['sessions'][:b['revision']]):
        return 'newer'
    return 'divergent'


def restore(b, directory):
    x = verify(b)
    # Never open IndexedDB, Supabase or an active progress.json. No apply mode exists.
    target = Path(directory)
    target.mkdir(mode=0o700, parents=False, exist_ok=False)
    exact_write(target / 'restored-backup.json', b)
    exact_write(target / 'restored-export.json', x)
    require(equal(verify(read_json(target / 'restored-backup.json')), read_json(target / 'restored-export.json')),
            'Restored readback mismatch')
    return x


def summary(x):
    return dict(revision=x['progress']['revision'], sessions=len(x['progress']['sessions']),
                ratings=len(x['progress']['review_log']), draft=x['draft'] is not None,
                pending=x['pending'] is not None, archived=len(x['archive']))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    p = sub.add_parser('pack'); p.add_argument('export'); p.add_argument('output')
    p = sub.add_parser('verify'); p.add_argument('backup')
    p = sub.add_parser('compare'); p.add_argument('backup'); p.add_argument('current_export')
    p = sub.add_parser('restore'); p.add_argument('backup'); p.add_argument('new_directory')
    args = parser.parse_args()
    try:
        if args.command == 'pack':
            b = pack(read_json(args.export)); exact_write(args.output, b)
            result = dict(sha256=b['sha256'], **summary(verify(read_json(args.output))))
        elif args.command == 'verify':
            result = summary(verify(read_json(args.backup)))
        elif args.command == 'compare':
            result = dict(relation=compare(read_json(args.backup), read_json(args.current_export)), live_write=False)
        else:
            result = summary(restore(read_json(args.backup), args.new_directory))
        print(json.dumps(result, ensure_ascii=False))
    except (ValueError, KeyError, TypeError, AssertionError, OSError, AttributeError, RecursionError, OverflowError) as e:
        print('STOP: backup validation or file operation failed (' + type(e).__name__ + ')', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
