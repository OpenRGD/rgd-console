import json,os,sys
from pathlib import Path
from operation_lab import Peer,reference
assert os.geteuid()==24003
root=Path(sys.argv[1]);port=int(sys.argv[2]);instance=sys.argv[3]
phase=sys.argv[4] if len(sys.argv)>4 else "approve"
data=json.load(sys.stdin)
peer=Peer(root,port,instance,"operator")
ref=reference(data["decision"])
assert data["intent"]["job_id"]==ref["job_id"]
caps=peer.invoke("operations.describe",{})
assert caps["role"]=="operator" and "jobs.submit" not in caps["methods"]
key={k:ref[k] for k in ("job_id","plan_sha256")}
if phase=="reconcile":
    job=peer.invoke("jobs.get",{"job_id":ref["job_id"]})
    assert job["plan_sha256"]==ref["plan_sha256"] and job["state"] in ("RUNNING","RECOVERY_REQUIRED")
    assert peer.send("jobs.receipt",key)["error"]=="NO_RECEIPT"
    peer.invoke("jobs.reconcile",key)
    assert peer.invoke("jobs.get",{"job_id":ref["job_id"]})["state"]=="SUCCEEDED"
    print("PASS independent reconciliation without rerun")
else:
    seen=peer.invoke("install.review",{"job_id":ref["job_id"]})
    assert seen["review"]==data["decision"]["review"] and seen["review_sha256"]==ref["review_sha256"]
    if phase=="approve":
        assert seen==data["decision"] and seen["state"]=="PENDING"
        mode=seen["review"]["plan"]["mode"]
        assert mode in ("source_only","build") and caps["modes"]==[mode]
        consent=mode=="build"
        assert peer.send("install.approve",{**ref,"confirm_build_scripts":not consent})["error"]=="BUILD_CONSENT"
        approved=peer.invoke("install.approve",{**ref,"confirm_build_scripts":consent})
        assert approved["state"]=="APPROVED" and approved["review"]==seen["review"]
        print("PASS independent operator approval: "+mode)
    elif phase=="revoke":
        assert seen["state"]=="APPROVED"
        revoked=peer.invoke("install.revoke",ref)
        assert revoked["state"]=="REVOKED"
        print("PASS independent revocation")
    elif phase=="cancel":
        assert peer.invoke("jobs.get",{"job_id":ref["job_id"]})["state"]=="QUEUED"
        peer.invoke("jobs.cancel",key)
        assert peer.invoke("jobs.get",{"job_id":ref["job_id"]})["state"]=="CANCELLED"
        print("PASS independent queued cancellation")
    else:
        raise RuntimeError("Unknown lab phase")
