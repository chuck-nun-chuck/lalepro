"""Offline roundtrip of actual synthetic browser exports; no network or persistent artifacts."""
import os
import copy
import base64
import hashlib
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'supabase'))
import backup_v2 as b
from backup_e45 import assess
from cryptography.exceptions import InvalidTag

def main():
    source_path,current_path,profile,root=sys.argv[1:]
    source=b.read_json(source_path)
    current=b.read_json(current_path)
    key=os.urandom(32)
    envelope=b.encrypt(source,key,profile)
    restored=b.restore(envelope,key,profile,Path(root)/'restored')
    result=assess(restored,current,profile)
    assert result['exact'] and result['local_equal'] and not result['live_write']
    for k,p in [(os.urandom(32),profile),(key,'0'*64 if profile!='0'*64 else '1'*64)]:
        try:
            b.decrypt(envelope,k,p)
        except (ValueError,InvalidTag):
            pass
        else:
            raise AssertionError('Wrong key/profile accepted')
    damaged=copy.deepcopy(envelope)
    raw=bytearray(base64.b64decode(damaged['ciphertext']))
    raw[-1]^=1
    damaged['ciphertext']=base64.b64encode(raw).decode('ascii')
    damaged['sha256']=hashlib.sha256(raw).hexdigest()
    try:
        b.decrypt(damaged,key,profile)
    except InvalidTag:
        pass
    else:
        raise AssertionError('Authenticated ciphertext tampering accepted')
    print('PASS actual export AES-GCM roundtrip, receipt/settings/local parity, wrong key/profile rejection')
if __name__=='__main__':
    main()
