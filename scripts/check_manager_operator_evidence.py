"""Disposable CI reviewer; actual pinned Core comparator, no provider or authority."""
import copy
import hashlib
import json
from pathlib import Path
import sys
import time
from dataclasses import replace
from jsonschema import Draft202012Validator

core, owner = map(Path, sys.argv[1:3])
sys.path.insert(0, str(core / "contracts/identity/principal-binding/v0.1.0"))
from principal_binding import PrincipalProjection, compare_claim, ReviewError
schema = json.loads((owner / "contracts/manager-install/v0.1.0/manager-install.schema.json").read_bytes())
principal_schema = schema["$defs"]["Principal"]
principal_validator = Draft202012Validator(principal_schema)
def encode(row):
    return json.dumps(row, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode()+b"\n"
def sha(raw):
    return "sha256:"+hashlib.sha256(raw).hexdigest()
def claim(kind, issuer, subject, target):
    return dict(schema_version="openrgd_principal_binding_v0.1-candidate", record_type="PrincipalBindingClaim",
                record_id="fixture-"+kind, binding_issuer_ref="fixture-independent-reviewer", proof_refs=["fixture-unresolved"],
                principal=dict(kind=kind, issuer=issuer, subject=subject),
                authentication_context=dict(profile_ref="fixture-profile", client_ref="fixture-client", audience_ref="fixture-audience"),
                target=target, state="DECLARED", grants_authority=False, identity_verified=False, actuation_enabled=False)

# Independent declared expectations, not an authenticated provider observation.
human=claim("HUMAN","https://identity.invalid/fixture","synthetic-human",
            dict(kind="HUMAN_APPOINTMENT",appointment=dict(record_id="fixture-appointment",sha256="sha256:"+"a"*64)))
workload=claim("WORKLOAD","fixture-workload-issuer","synthetic-workload",
               dict(kind="WORKLOAD_SERVICE",service=dict(record_id="fixture-service",sha256="sha256:"+"b"*64)))
hp=PrincipalProjection("HUMAN","https://identity.invalid/fixture","synthetic-human","fixture-profile","fixture-client","fixture-audience")
wp=PrincipalProjection("WORKLOAD","fixture-workload-issuer","synthetic-workload","fixture-profile","fixture-client","fixture-audience")
hr,wr=encode(human),encode(workload)
hd,wd=sha(hr),sha(wr)
def compare(raw, projection, pin):
    out=compare_claim(raw,projection,expected_claim_sha256=pin)
    assert out["status"]=="MATCHED_DECLARATIONS_ONLY"
    assert all(out[k] is False for k in ("identity_verified","target_verified","current_authority_verified","grants_authority","actuation_enabled"))
    return out["status"]
def reject(raw, projection, pin):
    try:
        compare_claim(raw,projection,expected_claim_sha256=pin)
    except ReviewError:
        return
    raise AssertionError("Unexpected comparison success")
h,w=compare(hr,hp,hd),compare(wr,wp,wd)
for field,value in (("kind","WORKLOAD"),("issuer","wrong-issuer"),("subject","foreign-subject"),("profile_ref","wrong-profile"),("client_ref","wrong-client"),("audience_ref","wrong-audience")):
    reject(hr,replace(hp,**{field:value}),hd)
reject(hr,hp,"sha256:"+"0"*64)
reject(wr,hp,wd)
for field,value in (("state","REVOKED"),("act",{"sub":"delegated"}),("may_act",{"sub":"delegated"}),("identity_verified",True),("grants_authority",True)):
    bad=copy.deepcopy(human)
    bad[field]=value
    raw=encode(bad)
    reject(raw,hp,sha(raw))
# Exact owner schema: opaque Core URL issuer cannot be mapped to Manager NAME.
assert not principal_validator.is_valid(dict(issuer=hp.issuer,subject=hp.subject,certificate_sha256="sha256:"+"c"*64))
assert principal_validator.is_valid(dict(issuer=wp.issuer,subject=wp.subject,certificate_sha256="sha256:"+"c"*64))
# Shape success of workload labels is NOT a verified mapping.
context=json.load(sys.stdin)["expected"]
assert set(context)=={"target","instance","prefix","scope","grant","source","modes"} and len(context["modes"])==1
scope={k:context[k] for k in ("target","instance","prefix","scope","grant","source")}
scope["mode"]=context["modes"][0]
now=int(time.time())
# Export only fixed non-authorizing statuses and exact lab context. No raw claims,
# provider subjects, proof refs, credentials, personal fields or claim digest.
print(json.dumps(dict(schema="console.operator-evidence.v0.1-lab",classification="synthetic_offline_comparison",
 core_revision="f658019b4c2a31b56303629ac1ae46762e68553c",manager_revision="6c36aa8b197bf74ae7a19a0de6faedff571a120b",
 human_declaration=h,workload_declaration=w,human_manager_mapping="NOT_REPRESENTABLE",as_of=now,expires_at=now+900,
 scope=scope,grants_authority=False),separators=(",",":")))
