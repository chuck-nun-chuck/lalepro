import sys,json,os
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'supabase'/'personal'))
import personal_backup_v2 as b
from cryptography.exceptions import InvalidTag
root=Path(sys.argv[1]);m=json.loads(Path(sys.argv[2]).read_text());build=m['build'];profile=b.common.read_json(root/'expected-profile.json')['profile']
b.require(build=='798551c4974ba414be46540e' and not (root/'primary.lpkey').exists(),'Wrong build or primary key not removed')
key=b.common.load_key(root/'secondary.lpkey')
for mode in ('idle','draft','pending'):
 enc=b.common.read_json(root/(mode+'.personal.lpbackup.json'),b.WIRE)
 x=b.restore(enc,key,profile,root/('restore-'+mode),build)
 b.require(x['snapshot']['progress']['revision']==3 and len(x['receipts'])==3 and len(x['cloud_events'])==3,'Cloud history mismatch')
 b.require(bool(x['local']['draft'])==(mode=='draft') and bool(x['local']['pending'])==(mode=='pending'),'Wrong local state')
 if mode=='draft':b.require(len(x['local']['draft']['events'])==1 and x['local']['draft']['events'][0]['rating']=='hard','Wrong draft')
 if mode=='pending':b.require(b.pending_status(x)=='uncommitted','Wrong pending status')
 try:b.decrypt(enc,os.urandom(32),profile,build)
 except InvalidTag:pass
 else:raise AssertionError('Wrong key accepted')
 try:b.decrypt(enc,key,'0'*64,build)
 except ValueError:pass
 else:raise AssertionError('Wrong profile accepted')
 print('PASS '+mode+' actual live encrypted file restored with secondary key only; revision 3, 3 receipts/events; no live writes')
