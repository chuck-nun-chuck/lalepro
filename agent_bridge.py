#!/usr/bin/env python3
"""LaLePro Agent Integration 0.3: prepare a lesson and validate a result.

Uses the reference engine. Never overwrites progress or settings. Keep all
session packets, events and candidates in a private working directory.
"""
import argparse
import hashlib
import json
from pathlib import Path
import engine

VERSION = 1


def require(condition, message):
    if not condition:
        raise ValueError(message)


def fingerprint(*objects):
    data = json.dumps(objects, ensure_ascii=False, sort_keys=True,
                      separators=(',', ':'), allow_nan=False)
    return hashlib.sha256(data.encode('utf-8')).hexdigest()


def effective(settings, cap):
    require(cap is None or (type(cap) is int and 5 <= cap <= 100),
            'Invalid temporary attempt cap')
    return dict(settings, **({'cards_per_session': cap} if cap is not None else {}))


def prepare(cards, settings, progress, day, cap=None, session_id=None):
    require(__debug__, 'Do not run with Python -O: engine uses assertions')
    s = effective(settings, cap)
    plan = engine.plan(cards, s, progress, day, session_id)
    by_id = {c['id']: c for c in cards['cards']}
    items = []
    for task in plan['first_pass']:
        c = by_id[task['card_id']]
        forward = task['direction'] == 'es-ru'
        items.append(dict(task, front=c['text'] if forward else c['meaning'],
                          back=c['meaning'] if forward else c['text'],
                          speech_text=c['text'], speech_locale='es-ES',
                          speech_before_reveal=forward,
                          examples=c['examples'] if s['show_examples'] else []))
    return {'bridge_version': VERSION, 'snapshot': fingerprint(cards, settings, progress),
            'temporary_attempt_cap': cap, 'plan': plan, 'items': items,
            'ratings': ['unknown', 'hard', 'known']}


def candidate(cards, settings, progress, packet, events):
    require(__debug__, 'Do not run with Python -O: engine uses assertions')
    require(packet['bridge_version'] == VERSION, 'Unsupported packet version')
    p = packet['plan']
    require(isinstance(p['session_id'], str) and bool(p['session_id']), 'Invalid session ID')
    require(isinstance(events, list) and bool(events), 'No actual ratings')
    for e in events:
        require(isinstance(e, dict) and set(e) == {'card_id', 'direction', 'pass', 'rating'},
                'Unexpected event fields')
        require(type(e['pass']) is int and e['pass'] in (1, 2), 'Invalid pass')
        require(e['rating'] in engine.RATINGS and e['direction'] in engine.DIRECTIONS,
                'Invalid rating or direction')
    session = {k: p[k] for k in ('session_id', 'date', 'base_revision')}
    session['events'] = events
    s = effective(settings, packet['temporary_attempt_cap'])
    existing = next((x for x in progress['sessions'] if x['session_id'] == p['session_id']), None)
    if existing is not None:
        # Engine checks exact retry and rejects ID conflicts, without incrementing revision.
        return engine.apply(cards, s, progress, session)
    require(packet['snapshot'] == fingerprint(cards, settings, progress),
            'Snapshot changed: reload and reconcile; never overwrite newer progress')
    expected = prepare(cards, settings, progress, p['date'], packet['temporary_attempt_cap'], p['session_id'])
    require(packet == expected, 'Packet does not match reference plan')
    return engine.apply(cards, s, progress, session)


def write_new(path, data, protected):
    path = Path(path)
    require(path.resolve() not in {Path(p).resolve() for p in protected}, 'Protected input path')
    # Exclusive creation also rejects existing output paths and symlinks.
    with path.open('x', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2, allow_nan=False)
        f.write('\n')


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--root', required=True, help='Private directory with cards/settings/progress JSON')
    sub = ap.add_subparsers(dest='command', required=True)
    plan = sub.add_parser('plan')
    plan.add_argument('--date')
    plan.add_argument('--cap', type=int)
    plan.add_argument('--out', required=True)
    apply = sub.add_parser('apply')
    apply.add_argument('--packet', required=True)
    apply.add_argument('--events', required=True, help='JSON array of actual ratings')
    apply.add_argument('--out', required=True)
    args = ap.parse_args()
    paths = [Path(args.root) / f for f in ('cards.json', 'settings.json', 'progress.json')]
    c, s, p = map(engine.read, paths)
    if args.command == 'plan':
        data = prepare(c, s, p, args.date or engine.today(s), args.cap)
    else:
        paths.extend([args.packet, args.events])
        data = candidate(c, s, p, engine.read(args.packet), engine.read(args.events))
    write_new(args.out, data, paths)


if __name__ == '__main__':
    main()
