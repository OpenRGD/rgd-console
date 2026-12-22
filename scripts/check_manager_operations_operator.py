import json,os,sys
from pathlib import Path
from operation_lab import Peer,reference
assert os.geteuid()==24003
root=Path(sys.argv[1]);port=int(sys.argv[2]);instance=sys.argv[3]
data=json.load(sys.stdin)
peer=Peer(root,port,instance,"operator")
ref=reference(data["decision"])
assert data["intent"]["job_id"]==ref["job_id"]
caps=peer.invoke("operations.describe",{})
assert caps["role"]=="operator" and "jobs.submit" not in caps["methods"]
seen=peer.invoke("install.review",{"job_id":ref["job_id"]})
assert seen==data["decision"] and seen["state"]=="PENDING"
assert seen["review"]["plan"]["mode"]=="source_only"
assert peer.send("install.approve",{**ref,"confirm_build_scripts":True})["error"]=="BUILD_CONSENT"
approved=peer.invoke("install.approve",{**ref,"confirm_build_scripts":False})
assert approved["state"]=="APPROVED" and approved["review"]==seen["review"]
print("PASS independent enrolled operator reviewed and approved exact source-only plan")
