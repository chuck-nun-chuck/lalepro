#!/usr/bin/env python3
"""Verify/restore F7 browser backup using an independently pinned accepted release manifest."""
import argparse,json,re,sys
from pathlib import Path
import personal_backup_v2 as b
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('command',choices=['verify','restore']);p.add_argument('--release',required=True);p.add_argument('--build',required=True);p.add_argument('--profile',required=True);p.add_argument('--key',required=True);p.add_argument('input');p.add_argument('output',nargs='?');a=p.parse_args()
 try:
  m=b.common.read_json(a.release);b.require(m['version']=='0.4.4f.7-rc1' and m['origin']==b.ORIGIN and m['environment']==b.ENV and m['synthetic_only'] is True and re.fullmatch('[a-f0-9]{24}',a.build) and m['build']==a.build,'Wrong independently pinned release')
  k=b.common.load_key(a.key);enc=b.common.read_json(a.input,b.WIRE)
  if a.command=='verify':b.require(a.output is None,'Unexpected output');x=b.decrypt(enc,k,a.profile,a.build)
  else:b.require(a.output is not None,'New private output required');x=b.restore(enc,k,a.profile,a.output,a.build)
  print(json.dumps(b.summary(x)));return 0
 except Exception as e:print('STOP: '+type(e).__name__,file=sys.stderr);return 1
if __name__=='__main__':sys.exit(main())
