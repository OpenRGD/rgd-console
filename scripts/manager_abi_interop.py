"""Actual Console Rust consumer -> pinned Python Manager, isolated CI only.

The service is real; graph records are synthetic and authenticated by real
test TUF roles. A separate negative peer fixture sends malformed responses
to exercise independent Rust rejection. No robot, provider execution or install.
"""
import json
import os
from pathlib import Path
import select
import signal
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import unittest
from uuid import uuid4

from proposal import parse,digest,encode_proposal
from service_contract import request,validate_response
from planning_fixture import A,B,C,E,CAT,LID,fixture_catalog,fixture_host,fixture_policy,fixture_request
from rgd_registry import core as legacy
from rgd_module_manager.installation import InstallationEngine,approval_phrase
from rgd_module_manager.jobs import JobJournal
from rgd_module_manager.service import ManagerService
from rgd_module_manager.transport import UnixServer
from rgd_module_manager.planning import open_planning_session
from test_installation import inputs
from test_trusted_review import CatalogFixture
from test_catalog_preview import preview_metadata
from tools.review_trusted_candidate import MemoryMetadata,BASE

GRAPH={A:[B,C],B:[E],C:[E],E:[]}
KEY={"module_id":"org.openrgd.calibration","module_version":"0.2.0"}
BIN=os.environ["RGD_RUST_CLIENT"]
MAX=65536

def serve(root,sock,preview):
    engine=InstallationEngine(root)
    journal=JobJournal(engine)
    kwargs={}
    if preview:
        cat=encode_proposal(fixture_catalog(GRAPH))
        signer=CatalogFixture();cache=root/"preview-cache";cache.mkdir()
        session=open_planning_session(catalog_raw=cat,catalog_id=CAT,ledger_id=LID,
             cache_dir=cache,metadata_base_url=BASE,fetcher=MemoryMetadata(preview_metadata(signer,cat,1)),
             bootstrap=signer.bootstrap,prior_raw=None)
        kwargs={"preview_session":session,"host_raw":encode_proposal(fixture_host()),
                "policy_raw":encode_proposal(fixture_policy(sorted(GRAPH)))}
    with UnixServer(sock,ManagerService(engine,journal,**kwargs)) as server:
        print("READY",flush=True)
        try:server.serve_forever()
        except KeyboardInterrupt:pass

class Interop(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(prefix="rgd-rust-")
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name);self.sock=self.root/"manager.sock"
        self.engine=InstallationEngine(self.root);self.journal=JobJournal.initialize(self.engine)
        self.item=legacy.entry(KEY["module_id"],KEY["module_version"])
    def start(self,preview=False):
        self.proc=subprocess.Popen([sys.executable,str(Path(__file__).resolve()),"serve",str(self.root),str(self.sock),str(int(preview))],
            stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        self.addCleanup(self.stop)
        self.assertTrue(select.select([self.proc.stdout],[],[],12)[0],"service startup timeout")
        self.assertEqual(self.proc.stdout.readline(),b"READY\n")
    def stop(self):
        if self.proc.poll() is None:
            self.proc.send_signal(signal.SIGINT)
            try:self.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:self.proc.kill();self.proc.wait(timeout=5)
        self.proc.stdout.close();self.proc.stderr.close()
    def submit(self,extra=b""):
        args=inputs(self.root,self.item);args["policy_raw"]+=extra
        plan=self.engine.prepare(**args)
        return self.journal.submit(job_id=uuid4().hex,plan_raw=plan,confirmation=approval_phrase(plan),**args)
    def client(self,raw,uid=None):
        return subprocess.run([BIN,str(self.sock),str(os.geteuid() if uid is None else uid)],
                             input=raw,capture_output=True,timeout=12)
    def rpc(self,method,params,code=None):
        raw=request(uuid4().hex,method,params)
        p=self.client(raw)
        self.assertEqual(p.returncode,0 if code is None else 2,p.stderr.decode())
        # The Rust consumer printed a reserialization. The exact request
        # digest and semantic response are independently checked by Core.
        result=validate_response(raw,p.stdout)
        self.assertEqual(result["status"],"OK" if code is None else "ERROR")
        if code is not None:self.assertEqual(result["error"],{"code":code})
        return result
    def test_real_legacy_queries_and_exact_keys(self):
        self.start()
        info=self.rpc("manager.describe",{})
        self.assertEqual(info["result"]["discovery_sources"],["LEGACY_LOCAL"])
        self.assertFalse(info["result"]["mutation_supported"])
        rows=self.rpc("discovery.list",{"source_kind":"LEGACY_LOCAL"})
        entry=self.rpc("discovery.status",{"source_kind":"LEGACY_LOCAL",**KEY})
        self.assertEqual(entry["result"]["entry"],rows["result"]["entries"][0])
        self.assertEqual(entry["result"]["source_sha256"],rows["result"]["source_sha256"])
        life=self.rpc("lifecycle.status",KEY)["result"]
        self.assertEqual([life[k] for k in ("installation","activation","execution","health")],
                         ["absent","disabled","unknown","unknown"])
        self.assertEqual(info["service_instance_id"],entry["service_instance_id"])
        self.rpc("discovery.status",{"source_kind":"LEGACY_LOCAL","module_id":"org.example.missing","module_version":"1.0.0"},"NOT_FOUND")
        self.rpc("discovery.list",{"source_kind":"CATALOG_PREVIEW"},"SOURCE_UNAVAILABLE")
    def test_durable_jobs_and_no_replay_after_restart(self):
        first=self.submit();self.journal.cancel(first["job_id"]);second=self.submit(b" ")
        before=self.journal.path.read_bytes();self.start()
        info=self.rpc("manager.describe",{})
        page=self.rpc("jobs.list",{"after_job_id":None,"limit":1})["result"]
        rest=self.rpc("jobs.list",{"after_job_id":page["next_after_job_id"],"limit":1})["result"]
        self.assertEqual({page["jobs"][0]["job_id"],rest["jobs"][0]["job_id"]},{first["job_id"],second["job_id"]})
        self.assertEqual(self.rpc("jobs.get",{"job_id":second["job_id"]})["result"]["state"],"QUEUED")
        self.stop();self.start()
        self.assertNotEqual(info["service_instance_id"],self.rpc("manager.describe",{})["service_instance_id"])
        self.assertEqual(self.rpc("jobs.get",{"job_id":second["job_id"]})["result"]["state"],"QUEUED")
        self.assertEqual(self.journal.path.read_bytes(),before)
    def test_signed_graph_real_service_and_exact_lock_digest(self):
        self.start(preview=True)
        info=self.rpc("manager.describe",{})["result"];snapshot=info["preview_snapshot_sha256"]
        self.assertEqual(snapshot,digest(encode_proposal(fixture_catalog(GRAPH))))
        d=self.rpc("discovery.list",{"source_kind":"CATALOG_PREVIEW"})["result"]
        self.assertEqual(d["source_sha256"],snapshot)
        entry=self.rpc("discovery.status",{"source_kind":"CATALOG_PREVIEW","module_id":A[0],"module_version":A[1]})["result"]
        self.assertEqual(entry["source_sha256"],snapshot)
        args={"catalog_sha256":snapshot,"request":fixture_request([A])}
        result=self.rpc("planning.preview",args)["result"]
        self.assertEqual([(r["module_id"],r["module_version"]) for r in result["lock"]["releases"]],[E,B,C,A])
        self.assertEqual(result["lock_sha256"],digest(encode_proposal(result["lock"])))
        self.assertEqual(self.rpc("planning.preview",args)["result"],result)
        self.assertFalse(result["lock"]["installable"])
        self.rpc("planning.preview",{**args,"catalog_sha256":"sha256:"+"f"*64},"CATALOG_CHANGED")
    def test_unknown_mutation_and_unsafe_path_rejected_locally(self):
        self.start();before=self.journal.path.read_bytes()
        q=parse(request(uuid4().hex,"manager.describe",{}))
        for bad in ({**q,"method":"jobs.run"},{**q,"params":{"path":"/secret"}},
                    {**q,"abi_version":"9.9.9"}):
            p=self.client(encode_proposal(bad))
            self.assertEqual(p.returncode,2)
            self.assertEqual(p.stdout,b"")
        self.assertEqual(self.client(encode_proposal(q),uid=os.geteuid()+1).returncode,2)
        self.assertEqual(self.journal.path.read_bytes(),before)
        self.assertEqual(self.rpc("manager.describe",{})["status"],"OK")
    def peer(self,q,reply):
        # Deliberately adversarial protocol response, separate from real
        # Manager positive tests. Same UID so only ABI checks can reject it.
        if self.sock.exists():self.sock.unlink()
        with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as listener:
            listener.bind(str(self.sock));self.sock.chmod(0o600);listener.listen(1)
            listener.settimeout(8)
            def server():
                with listener.accept()[0] as s:
                    s.settimeout(6)
                    b=bytearray()
                    while True:
                        part=s.recv(4096)
                        if not part:break
                        b.extend(part)
                    if bytes(b)!=struct.pack("!I",len(q))+q:return
                    try:s.sendall(reply)
                    except OSError:pass
            t=threading.Thread(target=server);t.start()
            try:p=self.client(q)
            finally:t.join(timeout=10);self.assertFalse(t.is_alive())
        return p
    def test_rust_rejects_forged_correlation_duplicate_fields_and_frames(self):
        q=request("1"*32,"manager.describe",{})
        reply=ManagerService(self.engine,self.journal).handle(q)
        valid=parse(reply)
        # Test negative frame and strict schema/correlation paths.
        for raw in (encode_proposal({**valid,"request_sha256":"sha256:"+"0"*64}),
                    encode_proposal({**valid,"grants_authority":True}),
                    reply.replace(b'"status":"OK"',b'"status":"OK","status":"OK"'),
                    encode_proposal({**valid,"result":{**valid["result"],"mutation_supported":True}})):
            p=self.peer(q,struct.pack("!I",len(raw))+raw)
            self.assertEqual(p.returncode,2,p.stdout.decode());self.assertEqual(p.stdout,b"")
        for framed in (struct.pack("!I",0),struct.pack("!I",MAX+1),
                       struct.pack("!I",len(reply)+1)+reply,
                       struct.pack("!I",len(reply))+reply+b"x"):
            p=self.peer(q,framed);self.assertEqual(p.returncode,2);self.assertEqual(p.stdout,b"")
    def test_rust_rejects_semantic_graph_and_source_conflicts(self):
        q=request("1"*32,"discovery.list",{"source_kind":"LEGACY_LOCAL"})
        r=parse(ManagerService(self.engine,self.journal).handle(q))
        r["result"]["entries"][0]["local_status"]["health"]="healthy"
        raw=encode_proposal(r);self.assertEqual(self.peer(q,struct.pack("!I",len(raw))+raw).returncode,2)
        q=request("2"*32,"jobs.list",{"after_job_id":None,"limit":1})
        j=self.submit()
        r=parse(ManagerService(self.engine,self.journal).handle(q))
        r["result"]["next_after_job_id"]="f"*32 if j["job_id"]!="f"*32 else "e"*32
        raw=encode_proposal(r);self.assertEqual(self.peer(q,struct.pack("!I",len(raw))+raw).returncode,2)

if __name__=="__main__":
    if len(sys.argv)>1 and sys.argv[1]=="serve":
        serve(Path(sys.argv[2]),Path(sys.argv[3]),sys.argv[4]=="1")
    else:unittest.main(verbosity=2)
