import base64,copy,hashlib,os,tempfile,unittest
from pathlib import Path
from cryptography.exceptions import InvalidTag
import personal_backup_v2 as b
UID='00000000-0000-4000-8000-000000000001'
OTHER='00000000-0000-4000-8000-000000000002'
PROFILE=b.profile_for(UID)
DAY='2026-12-09'
KEY=b'\x11'*32 # deterministic unit test only
def source():
    f=b.FIXTURE()
    return dict(schema_version=2,environment=b.ENV,project_id=b.PROJECT,origin=b.ORIGIN,build=b.BUILD,capture_kind='rehearsal',captured_at='2026-12-31T12:00:00+00:00',collection_id=b.COLLECTION,owner_id=UID,profile=PROFILE,catalogs=[dict(version=1,document=f['cards'])],settings=[dict(revision=0,document=f['settings'])],snapshot=dict(catalog_version=1,settings_revision=0,progress=f['progress']),receipts=[],cloud_events=[],local=None)
def maps(x):
    return {r['version']:r['document'] for r in x['catalogs']},{r['revision']:r['document'] for r in x['settings']}
def append(x,cv=1,sv=0,cap=None,day=DAY,rating='known',q=None):
    c,s=maps(x);p=x['snapshot']['progress'];effective=copy.deepcopy(s[sv])
    if cap is not None:effective['cards_per_session']=cap
    sid='session-'+str(p['revision']+1)
    if q is None:
        plan=b.engine._plan_verified(c[cv],effective,p,day,sid)
        es=[dict(plan['first_pass'][0],rating=rating,**{'pass':1})]
        q=dict(session=dict(session_id=sid,date=day,base_revision=p['revision'],events=es),catalog_version=cv,settings_revision=sv,temporary_attempt_cap=cap)
    t=q['session'];candidate=b.common.step(p,q,c,s)
    x['receipts'].append(dict(owner_id=UID,collection_id=b.COLLECTION,session_id=t['session_id'],revision=candidate['revision'],request=q,summary=candidate['sessions'][-1],committed_at=t['date']+'T12:00:00+00:00'))
    for i,e in enumerate(t['events'],1):
        x['cloud_events'].append(dict(owner_id=UID,collection_id=b.COLLECTION,session_id=t['session_id'],ordinal=i,card_id=e['card_id'],direction=e['direction'],rating=e['rating'],review_date=t['date'],**{'pass':e['pass']}))
    x['snapshot']=dict(catalog_version=q['catalog_version'],settings_revision=q['settings_revision'],progress=candidate)
    return x
def local(x):
    c,s=maps(x);v=x['snapshot'];p=copy.deepcopy(v['progress'])
    return dict(uid=UID,gen=1,snapshot=dict(collection_id=b.COLLECTION,catalog_version=v['catalog_version'],settings=s[v['settings_revision']],progress=p,revision=p['revision'],cards=c[v['catalog_version']]),draft=None,pending=None,last=None,archive=[])
def draft(x,rating='hard'):
    l=x['local'];s=l['snapshot'];p=s['progress'];d=b.common.old.draft_for(dict(cards=s['cards'],settings=s['settings']),p,'local-draft',DAY,[])
    e=dict(d['queue'][0],rating=rating);l['draft']=b.common.old.draft_for(dict(cards=s['cards'],settings=s['settings']),p,'local-draft',DAY,[e]);return x
def pending(x):
    l=x['local'];d=l['draft'];c,s=maps(x);t=dict(session_id=d['id'],date=d['day'],base_revision=d['base_revision'],events=d['events'])
    r=dict(p_collection=b.COLLECTION,p_catalog_version=d['catalog_version'],p_settings_revision=d['settings_revision'],p_session=t,p_cap=None)
    l['pending']=dict(request=r,candidate=b.common.step(l['snapshot']['progress'],b.packet_request(r),c,s),conflict=None);l['draft']=None;return x
def last(x):
    r=x['receipts'][-1]['request'];l=x['local']
    l['last']=dict(request=dict(p_collection=b.COLLECTION,p_catalog_version=r['catalog_version'],p_settings_revision=r['settings_revision'],p_session=r['session'],p_cap=r['temporary_attempt_cap']),candidate=x['snapshot']['progress'],receipt='applied')
    return x

class Personal(unittest.TestCase):
    def assertRejected(self,x):
        with self.assertRaises((ValueError,TypeError,KeyError,AttributeError,IndexError)):b.validate(x,PROFILE)
    def roundtrip(self,x):
        a=b.encrypt(x,KEY,PROFILE);self.assertEqual(b.decrypt(a,KEY,PROFILE),x);return a
    def test_idle_draft_pending_archive_last(self):
        for mode in ('idle','draft','pending','archive','last'):
            with self.subTest(mode=mode):
                x=source();x['local']=local(x)
                if mode in ('draft','pending','archive'):draft(x)
                if mode in ('pending','archive'):pending(x)
                if mode=='archive':
                    a=x['local']['pending'];a['conflict']=dict(kind='conflict',code='40001',message='STALE_REVISION')
                    append(x);x['local']=local(x);x['local']['archive']=[a];last(x)
                if mode=='last':append(x);x['local']=local(x);last(x)
                self.roundtrip(x)
    def test_lost_response_and_stale(self):
        x=source();x['local']=local(x);pending(draft(x))
        self.assertEqual(b.pending_status(x),'uncommitted')
        y=copy.deepcopy(x);append(y,q=b.packet_request(y['local']['pending']['request']))
        self.assertEqual(b.pending_status(y),'already_committed');self.roundtrip(y)
        z=copy.deepcopy(x);append(z);self.assertEqual(b.pending_status(z),'stale_manual_review');self.roundtrip(z)
        v=copy.deepcopy(x);q=b.packet_request(v['local']['pending']['request']);q=copy.deepcopy(q);q['session']['events'][0]['rating']='known';append(v,q=q)
        self.assertEqual(b.pending_status(v),'session_id_conflict');self.roundtrip(v)
        self.assertEqual(b.assess(x,y,PROFILE)['relation'],'older')
        self.assertEqual(b.assess(y,x,PROFILE)['relation'],'newer')
        self.assertEqual(b.assess(y,z,PROFILE)['relation'],'divergent')
        self.assertEqual(b.assess(x,x,PROFILE)['decision'],'identical')
        self.assertFalse(b.assess(x,y,PROFILE)['live_write'])
    def test_history_caps(self):
        x=append(source(),cap=5)
        c,s=maps(x);s1=copy.deepcopy(s[0]);s1.update(revision=1,cards_per_session=10,interval_days=[2,4,8,14,30,60,120])
        x['settings'].append(dict(revision=1,document=s1));x['catalogs'].append(dict(version=2,document=c[1]))
        append(x,cv=2,sv=1,cap=10,day='2026-12-10',rating='hard')
        self.roundtrip(x)
        for key in ('catalogs','settings'):
            y=copy.deepcopy(x);y[key].pop(0);self.assertRejected(y)
        y=copy.deepcopy(x);y['capture_kind']='browser';self.assertRejected(y)
        for cap in (5,10,20,100):self.roundtrip(append(source(),cap=cap))
    def test_receipt_event_and_identity_tamper(self):
        x=append(source())
        for change in (
            lambda y:y.update(environment='lalepro-dev'),lambda y:y.update(project_id='other'),lambda y:y.update(origin='https://other.invalid'),lambda y:y.update(owner_id=OTHER),
            lambda y:y['receipts'].clear(),lambda y:y['receipts'][0].update(owner_id=OTHER),lambda y:y['receipts'][0].update(revision=2),
            lambda y:y['receipts'][0].update(session_id='wrong'),lambda y:y['receipts'][0]['request'].update(settings_revision=3),
            lambda y:y['receipts'][0]['summary'].update(first_pass_counts={}),lambda y:y['cloud_events'].clear(),lambda y:y['cloud_events'][0].update(owner_id=OTHER),
            lambda y:y['cloud_events'][0].update(rating='unknown'),lambda y:y['cloud_events'].append(copy.deepcopy(y['cloud_events'][0])),
            lambda y:y['snapshot']['progress'].update(note='other'),lambda y:y['catalogs'][0]['document']['cards'][0].update(text='private'),
            lambda y:y['receipts'][0].update(committed_at='2026-12-01T00:00:00+00:00'),lambda y:y.update(captured_at='2026-12-01T00:00:00+00:00'),
            lambda y:y.update(unexpected='token')):
            y=copy.deepcopy(x);change(y);self.assertRejected(y)
        x['local']=local(x);x['local']['uid']=OTHER;self.assertRejected(x)
    def test_local_tamper(self):
        x=source();x['local']=local(x);pending(draft(x))
        for change in (lambda y:y['local']['pending']['candidate'].update(note='tampered'),lambda y:y['local']['snapshot']['progress'].update(revision=1),lambda y:y['local'].update(gen=0),lambda y:y['local']['pending']['request'].update(p_collection='other'),lambda y:y['local']['pending'].update(conflict=dict(kind='blocked',message='untrusted secret'))):
            y=copy.deepcopy(x);change(y);self.assertRejected(y)
    def test_crypto_and_exclusive_restore(self):
        x=append(source());a=self.roundtrip(x);z=self.roundtrip(x)
        self.assertNotEqual(a['header']['nonce'],z['header']['nonce']);self.assertNotEqual(a['ciphertext'],z['ciphertext'])
        self.assertNotIn(UID,b.canon(a).decode());self.assertNotIn(PROFILE,b.canon(a).decode())
        with self.assertRaises(InvalidTag):b.decrypt(a,b'\x22'*32,PROFILE)
        with self.assertRaises(ValueError):b.decrypt(a,KEY,b.profile_for(OTHER))
        y=copy.deepcopy(a);y['header']['format']='lalepro-dev-encrypted-backup'
        with self.assertRaises(ValueError):b.decrypt(y,KEY,PROFILE)
        y=copy.deepcopy(a);y['header']['created_at']='2026-01-01T00:00:00+00:00'
        with self.assertRaises(InvalidTag):b.decrypt(y,KEY,PROFILE)
        y=copy.deepcopy(a);ct=bytearray(base64.b64decode(y['ciphertext']));ct[0]^=1;y['ciphertext']=base64.b64encode(ct).decode()
        with self.assertRaises(ValueError):b.decrypt(y,KEY,PROFILE)
        y['sha256']=hashlib.sha256(ct).hexdigest()
        with self.assertRaises(InvalidTag):b.decrypt(y,KEY,PROFILE)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);key=root/'private.lpkey';b.common.keygen(key);k=b.common.load_key(key);enc=b.encrypt(x,k,PROFILE)
            with self.assertRaises(FileExistsError):b.common.keygen(key)
            os.chmod(key,0o644)
            with self.assertRaises(ValueError):b.common.load_key(key)
            os.chmod(key,0o600);link=root/'alias';link.symlink_to(key)
            with self.assertRaises(OSError):b.common.load_key(link)
            out=root/'restore';self.assertEqual(b.restore(enc,k,PROFILE,out),x)
            self.assertEqual(out.stat().st_mode&0o777,0o700);self.assertEqual((out/'restored-source.json').stat().st_mode&0o777,0o600)
            before=(out/'restored-source.json').read_bytes()
            with self.assertRaises(FileExistsError):b.restore(enc,k,PROFILE,out)
            self.assertEqual(before,(out/'restored-source.json').read_bytes())
            with self.assertRaises(InvalidTag):b.restore(enc,b'\x22'*32,PROFILE,root/'wrong')
            self.assertFalse((root/'wrong').exists())
if __name__=='__main__':unittest.main()
