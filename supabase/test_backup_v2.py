import base64
import copy
import hashlib
import os
import tempfile
import unittest
from pathlib import Path
from cryptography.exceptions import InvalidTag
import backup_v2 as b

PROFILE='a'*64
KEY=b'\x11'*32


def source():
    f=b.old.fixture(); s=f['settings']; c=f['cards']
    return dict(schema_version=2,environment='lalepro-dev',collection_id='DEV-041',profile=PROFILE,
                catalogs=[dict(version=1,document=c)],settings=[dict(revision=0,document=s)],
                snapshot=dict(catalog_version=1,settings_revision=0,progress=f['progress']),receipts=[],local=None)


def append(x,cv=1,sv=0,cap=None,day='2026-12-09',rating='known'):
    c=next(r['document'] for r in x['catalogs'] if r['version']==cv)
    s=copy.deepcopy(next(r['document'] for r in x['settings'] if r['revision']==sv)); p=x['snapshot']['progress']
    if cap is not None:s['cards_per_session']=cap
    sid='synthetic-'+str(p['revision']+1); plan=b.engine._plan_verified(c,s,p,day,sid)
    events=[dict(t,rating=rating,**{'pass':1}) for t in plan['first_pass']]
    q=dict(session=dict(session_id=sid,date=day,base_revision=p['revision'],events=events),catalog_version=cv,settings_revision=sv,temporary_attempt_cap=cap)
    candidate=b.step(p,q,{r['version']:r['document'] for r in x['catalogs']},{r['revision']:r['document'] for r in x['settings']})
    x['receipts'].append(dict(revision=candidate['revision'],request=q,summary=candidate['sessions'][-1],committed_at=day+'T12:00:00+00:00'))
    x['snapshot']=dict(catalog_version=cv,settings_revision=sv,progress=candidate)
    return x


class BackupV2(unittest.TestCase):
    def test_historical_caps_and_settings(self):
        x=append(source(),cap=100)
        self.assertEqual(len(x['receipts'][0]['request']['session']['events']),12)
        s=copy.deepcopy(x['settings'][0]['document']);s.update(revision=1,cards_per_session=5,interval_days=[2,4,8,14,30,60,120])
        x['settings'].append(dict(revision=1,document=s));x['catalogs'].append(dict(version=2,document=x['catalogs'][0]['document']))
        append(x,cv=2,sv=1,cap=10,day='2026-12-10',rating='hard')
        self.assertEqual(b.validate(x,PROFILE),x)
        self.assertEqual(b.decrypt(b.encrypt(x,KEY,PROFILE),KEY,PROFILE),x)
        for cap in (5,10,20,100): self.assertEqual(b.validate(append(source(),cap=cap),PROFILE)['receipts'][0]['request']['temporary_attempt_cap'],cap)

    def test_missing_and_modified_receipts(self):
        x=append(source(),cap=100)
        for mutate in (lambda a:a['receipts'].clear(),lambda a:a['receipts'][0]['request'].update(temporary_attempt_cap=None),lambda a:a['receipts'][0]['request'].update(settings_revision=3),lambda a:a['receipts'][0]['summary'].update(first_pass_counts={}),lambda a:a['snapshot']['progress']['states']['DEV-001:es-ru'].update(stage=7)):
            y=copy.deepcopy(x);mutate(y)
            with self.assertRaises((ValueError,TypeError)):b.validate(y,PROFILE)

    def test_encryption_and_tamper(self):
        x=append(source()); a=b.encrypt(x,KEY,PROFILE); z=b.encrypt(x,KEY,PROFILE)
        self.assertNotEqual(a['header']['nonce'],z['header']['nonce']);self.assertNotEqual(a['ciphertext'],z['ciphertext'])
        self.assertNotIn('DEV-001',b.canon(a).decode());self.assertNotIn(PROFILE,b.canon(a).decode())
        with self.assertRaises(InvalidTag):b.decrypt(a,b'\x22'*32,PROFILE)
        with self.assertRaises(ValueError):b.decrypt(a,KEY,'b'*64)
        z=copy.deepcopy(a);z['header']['created_at']='2026-01-01T00:00:00+00:00'
        with self.assertRaises(InvalidTag):b.decrypt(z,KEY,PROFILE)
        z=copy.deepcopy(a); ct=bytearray(base64.b64decode(z['ciphertext']));ct[0]^=1;z['ciphertext']=base64.b64encode(ct).decode()
        with self.assertRaises(ValueError):b.decrypt(z,KEY,PROFILE)
        z['sha256']=hashlib.sha256(ct).hexdigest()
        with self.assertRaises(InvalidTag):b.decrypt(z,KEY,PROFILE)

    def test_file_protection(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); key=root/'key'; b.keygen(key); k=b.load_key(key);self.assertEqual(len(k),32)
            with self.assertRaises(FileExistsError):b.keygen(key)
            os.chmod(key,0o644)
            with self.assertRaises(ValueError):b.load_key(key)
            os.chmod(key,0o600);link=root/'alias';link.symlink_to(key)
            with self.assertRaises(OSError):b.load_key(link)
            with self.assertRaises(FileExistsError):b.write_private(link,b'bad')
            x=append(source());a=b.encrypt(x,k,PROFILE);out=root/'new'
            b.restore(a,k,PROFILE,out);before=(out/'restored-source.json').read_bytes()
            with self.assertRaises(FileExistsError):b.restore(a,k,PROFILE,out)
            self.assertEqual(before,(out/'restored-source.json').read_bytes());self.assertEqual((out/'restored-source.json').stat().st_mode&0o777,0o600)
            with self.assertRaises(InvalidTag):b.restore(a,b'\x22'*32,PROFILE,root/'wrong')
            self.assertFalse((root/'wrong').exists())

    def test_compare(self):
        a=source();z=append(copy.deepcopy(a));y=append(copy.deepcopy(a),rating='hard')
        self.assertEqual(b.relation(a,z,PROFILE),'older');self.assertEqual(b.relation(z,a,PROFILE),'newer')
        self.assertEqual(b.relation(z,z,PROFILE),'same');self.assertEqual(b.relation(z,y,PROFILE),'divergent')

    def test_local_draft_pending_last_archive(self):
        x=source();f=b.old.fixture();d=b.old.draft_for(f,f['progress'],'local','2026-12-09',[])
        e=dict(d['queue'][0],rating='hard');d=b.old.draft_for(f,f['progress'],'local','2026-12-09',[e]);x['local']=dict(draft=d,pending=None,last=None,archive=[])
        self.assertEqual(b.validate(x,PROFILE),x)
        x['local']['draft']=None
        q=dict(session=dict(session_id='local',date=d['day'],base_revision=0,events=[e]),catalog_version=1,settings_revision=0,temporary_attempt_cap=None)
        packet=dict(request=dict(p_collection='DEV-041',p_catalog_version=1,p_settings_revision=0,p_session=q['session'],p_cap=None),candidate=b.step(f['progress'],q,{1:f['cards']},{0:f['settings']}),conflict=dict(kind='conflict',code='40001',message='STALE_REVISION'))
        x['local']['pending']=packet;self.assertEqual(b.validate(x,PROFILE),x)
        x['local']['pending']=None;x['local']['archive']=[packet];append(x)
        last=x['receipts'][0]['request'];x['local']['last']=dict(request=dict(p_collection='DEV-041',p_catalog_version=1,p_settings_revision=0,p_session=last['session'],p_cap=None),candidate=x['snapshot']['progress'],receipt='applied')
        self.assertEqual(b.decrypt(b.encrypt(x,KEY,PROFILE),KEY,PROFILE),x)
        x['local']['archive'][0]['candidate']['note']='bad'
        with self.assertRaises(ValueError):b.validate(x,PROFILE)

if __name__=='__main__':unittest.main()
