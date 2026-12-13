import os,sys,json
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'supabase'/'personal'))
import personal_backup_v2 as b
from cryptography.exceptions import InvalidTag
root=Path(sys.argv[1]);manifest=json.loads(Path(sys.argv[2]).read_text());build=manifest['build'];profile=b.profile_for('00000000-0000-4000-8000-000000000001')
for name in ('chromium','webkit'):
 key=root/(name+'.lpkey');os.chmod(key,0o600);k=b.common.load_key(key);enc=b.common.read_json(root/(name+'.personal.lpbackup.json'),b.WIRE)
 x=b.restore(enc,k,profile,root/('restored-'+name),build)
 b.require(x['local']['draft']['events'][0]['rating']=='hard' and x['snapshot']['progress']['revision']==0,'Browser source mismatch')
 b.require(len(x['local']['draft']['events'])==1,'Wrong draft count')
 try:b.decrypt(enc,k,'0'*64,build)
 except ValueError:pass
 else:raise AssertionError('Foreign profile accepted')
 try:b.decrypt(enc,k,profile,b.BUILD)
 except ValueError:pass
 else:raise AssertionError('Wrong build accepted')
 try:b.decrypt(enc,os.urandom(32),profile,build)
 except InvalidTag:pass
 else:raise AssertionError('Wrong key accepted')
 print('PASS '+name+' actual WebCrypto download -> Python isolated restore, wrong profile/build/key denied')
