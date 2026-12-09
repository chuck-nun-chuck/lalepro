import copy,json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import engine
import learning_backup as io
import learning_history_backup as b
personal="--personal" in sys.argv[2:];flags=["--personal"] if personal else []
root=Path(sys.argv[1]);owner="00000000-0000-4000-8000-000000000001"
for name in ("chromium","webkit"):
    path=root/(name+".json");archive=io.read(path)
    restored=b.verify(archive,owner,personal)
    assert restored["progress"]["revision"]==2 and len(restored["settings_history"])==2 and len(restored["events"])==2
    try:b.verify(archive,owner,not personal)
    except engine.ContractError:pass
    else:raise AssertionError("Wrong profile mode accepted")
    output=root/(name+"-restore.json")
    assert b.main(["restore","--input",str(path),"--owner",owner,"--output",str(output),*flags])==0
    assert engine.same(io.read(output),restored)
    assert engine.same(io.read(root/(name+"-browser-restore.json")),restored)
    assert b.main(["restore","--input",str(path),"--owner",owner,"--output",str(output),*flags])==1
    assert b.main(["verify","--input",str(path),"--owner","00000000-0000-4000-8000-000000000002",*flags])==1
    bad=copy.deepcopy(archive);bad["payload"]["source"]["events"].pop();bad["sha256"]=io.digest(bad["payload"])
    try:b.verify(bad,owner,personal)
    except engine.ContractError:pass
    else:raise AssertionError("Corrupt ledger accepted")
    print("PASS independent Python restore "+name+", version history, wrong owner, tamper, no overwrite")
