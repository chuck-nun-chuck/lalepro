from engine import *
from copy import deepcopy
from pathlib import Path
root=Path(__file__).parent
c,s,p=(read(root/f) for f in ('cards.json','settings.json','progress.example.json'))
assert Counter(x['type'] for x in c['cards'])=={'word':20,'chunk':15,'phrase':15}
assert all(x['examples'][0]['translation'] for x in c['cards'])
assert len(p['review_log'])==0 and p['revision']==0
q=plan(c,s,p,'2026-12-08','test-1'); assert len(q['first_pass'])==6
rs=['known','hard','unknown','known','known','known']
events=[dict(x,rating=r,**{'pass':1}) for x,r in zip(q['first_pass'],rs)]
events += [dict(q['first_pass'][2],rating='known',**{'pass':2})]
session=dict(session_id=q['session_id'],date=q['date'],base_revision=q['base_revision'],events=events)
p1=apply(c,s,p,session)
assert p1['revision']==1 and len(p1['review_log'])==7 and p['revision']==0
assert apply(c,s,p1,session)==p1
assert p1['states']['ES-CAFE-003:es-ru']['stage']==0
assert p1['states']['ES-CAFE-001:es-ru']['due']=='2026-12-09'
assert 'ES-CAFE-001:ru-es' not in p1['states']
q2=plan(c,s,p1,'2026-12-09','test-2'); assert len(q2['first_pass'])==12
q2events=[dict(x,rating='known',**{'pass':1}) for x in q2['first_pass']]
p2=apply(c,s,p1,dict(session_id=q2['session_id'],date=q2['date'],base_revision=1,events=q2events)); assert p2['states']['ES-CAFE-001:es-ru']['due']=='2026-12-12'
try: apply(c,s,p2,dict(session,session_id='stale'))
except ValueError: pass
else: raise AssertionError('stale accepted')
try: apply(c,s,p1,dict(session,events=events[:-1]))
except ValueError: pass
else: raise AssertionError('conflict accepted')
assert len(plan(c,s,p2,'2026-12-20')['first_pass'])<=16
# adapt load after sufficiently many weak responses
weak=deepcopy(p2); weak['review_log']=[dict(e,rating='unknown') for e in weak['review_log']]; assert limits(s,weak)[2]==2
print('PASS: counts, examples, scheduling, independent directions, remedial attempts, idempotency, stale revision, session conflict, load limits, adaptive load')
