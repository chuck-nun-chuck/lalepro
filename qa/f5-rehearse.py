#!/usr/bin/env python3
"""Actual synthetic browser captures: encrypt, restore, compare; no cloud writes."""
import copy,json,os,sys,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'supabase'/'personal'))
import personal_backup_v2 as b
from cryptography.exceptions import InvalidTag
root=Path(sys.argv[1]);expected=b.common.read_json(root/'expected-profile.json')['profile']
with tempfile.TemporaryDirectory(prefix='lalepro-f5-rehearsal-') as tmp:
    path=Path(tmp);keyfile=path/'test.lpkey';b.common.keygen(keyfile);key=b.common.load_key(keyfile)
    docs={m:b.validate(b.common.read_json(root/(m+'.json')),expected) for m in ('idle','draft','pending')}
    for name,x in docs.items():
        enc=b.encrypt(x,key,expected);wire=path/(name+'.personal.lpbackup.json')
        b.common.write_private(wire,b.canon(enc)+b'\n')
        restored=b.restore(b.common.read_json(wire,b.WIRE),key,expected,path/('restore-'+name))
        b.require(b.same(x,restored),'Restore mismatch')
        b.require(b.assess(x,restored,expected)['exact'],'Compare mismatch')
        b.require(not b.assess(x,restored,expected)['live_write'],'Write not allowed')
        b.require((path/('restore-'+name)/'restored-source.json').stat().st_mode&0o777==0o600,'Plaintext permissions')
        print('PASS actual synthetic '+name+' AES-GCM roundtrip '+json.dumps(b.summary(restored),sort_keys=True))
    for mode in ('draft','pending'):
        a=b.assess(docs['idle'],docs[mode],expected);b.require(a['relation']=='same' and not a['local_equal'] and a['decision']=='manual_review_only','Missing local divergence')
    b.require(b.pending_status(docs['pending'])=='uncommitted','Unexpected pending state')
    wrong=os.urandom(32)
    try:b.restore(enc,wrong,expected,path/'wrong-key')
    except InvalidTag:pass
    else:raise AssertionError('Wrong key accepted')
    b.require(not (path/'wrong-key').exists(),'Wrong key created restore output')
    try:b.restore(enc,key,'0'*64,path/'wrong-profile')
    except ValueError:pass
    else:raise AssertionError('Wrong profile accepted')
    b.require(not (path/'wrong-profile').exists(),'Wrong profile created restore output')
    print('PASS isolated recovery, local divergence, wrong key/profile rejection; no live writes')
