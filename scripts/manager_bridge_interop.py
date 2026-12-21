"""Real pinned Manager -> existing Rust CLI -> native Next HTTP + browser.
CI only, new private prefix, no provider execution or operational robot.
"""
import json
import os
from pathlib import Path
import select
import signal
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from urllib.parse import urlencode
from http.client import HTTPConnection
from uuid import uuid4

from manager_abi_interop import BIN, KEY, GRAPH, A
from rgd_module_manager.installation import InstallationEngine, approval_phrase
from rgd_module_manager.jobs import JobJournal
from rgd_registry import core as legacy
from test_installation import inputs

ROOT=Path(__file__).resolve().parents[1]
WEB=ROOT/'apps/web/.next/standalone/server.js'
SERVICE=ROOT/'scripts/manager_abi_interop.py'
BROWSER=ROOT/'scripts/check_manager_bridge_browser.mjs'
LEGACY='LEGACY_LOCAL'
PREVIEW='CATALOG_PREVIEW'
CONTRACT='console.manager-bridge.v0.1-candidate'

class BridgeInterop(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(prefix='rgd-bridge-')
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.sock=self.root/'manager.sock'
        self.engine=InstallationEngine(self.root)
        self.journal=JobJournal.initialize(self.engine)
        self.item=legacy.entry(KEY['module_id'],KEY['module_version'])
        self.owner=None
        self.addCleanup(self.stop_owner)
        self.web=None
        self.addCleanup(self.stop_web)
    def submit(self,extra=b''):
        args=inputs(self.root,self.item)
        args['policy_raw']+=extra
        plan=self.engine.prepare(**args)
        return self.journal.submit(job_id=uuid4().hex,plan_raw=plan,confirmation=approval_phrase(plan),**args)
    def start_owner(self,preview=False):
        self.owner=subprocess.Popen([sys.executable,str(SERVICE),'serve',str(self.root),str(self.sock),str(int(preview))],
                                    stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        self.assertTrue(select.select([self.owner.stdout],[],[],12)[0],'Manager startup timeout')
        ready=self.owner.stdout.readline()
        self.assertEqual(ready,b'READY\n')
    def stop_owner(self):
        if self.owner is None:return
        p=self.owner
        self.owner=None
        if p.poll() is None:
            p.send_signal(signal.SIGINT)
            try:p.wait(timeout=5)
            except subprocess.TimeoutExpired:p.kill();p.wait(timeout=5)
        p.stdout.close();p.stderr.close()
    def start_web(self,enabled=True):
        self.assertTrue(WEB.is_file(),'Run actual Next standalone build first')
        with socket.socket() as s:
            s.bind(('127.0.0.1',0))
            self.port=s.getsockname()[1]
        self.origin=f'http://127.0.0.1:{self.port}'
        env={k:v for k,v in os.environ.items() if not k.startswith('CONSOLE_MANAGER_')}
        env.update({'HOSTNAME':'127.0.0.1','PORT':str(self.port),'NODE_ENV':'production','NEXT_TELEMETRY_DISABLED':'1'})
        if enabled:
            env.update({'CONSOLE_MANAGER_BRIDGE':'local-readonly-v1','CONSOLE_MANAGER_CLIENT':str(Path(BIN).resolve()),
                        'CONSOLE_MANAGER_SOCKET':str(self.sock),'CONSOLE_MANAGER_ORIGIN':self.origin})
        self.log=self.root/'web.log'
        with self.log.open('wb') as log:
            self.web=subprocess.Popen(['node',str(WEB)],cwd=WEB.parent,env=env,stdout=log,stderr=subprocess.STDOUT)
        deadline=time.monotonic()+35
        while time.monotonic()<deadline:
            self.assertIsNone(self.web.poll(),self.log.read_text()[-4000:])
            try:
                status,_,_=self.http({'view':'inventory','source':LEGACY})
                self.assertEqual(status,200,self.log.read_text()[-4000:])
                return
            except (OSError,ConnectionError):time.sleep(.15)
        self.fail('Next startup timeout: '+self.log.read_text()[-4000:])
    def stop_web(self):
        if self.web is None:return
        p=self.web
        self.web=None
        if p.poll() is None:
            p.terminate()
            try:p.wait(timeout=5)
            except subprocess.TimeoutExpired:p.kill();p.wait(timeout=5)
    def http(self,q,method='GET',headers=None):
        path='/manager-api?'+urlencode(q)
        c=HTTPConnection('127.0.0.1',self.port,timeout=18)
        try:
            c.request(method,path,headers=headers or {})
            res=c.getresponse()
            raw=res.read(150_001)
            self.assertLessEqual(len(raw),150_000)
            try:value=json.loads(raw)
            except (ValueError,UnicodeError):value=None
            return res.status,value,dict(res.getheaders())
        finally:c.close()
    def good(self,params):
        status,value,headers=self.http(params)
        self.assertEqual(status,200,value)
        self.assertEqual(value['contract'],CONTRACT)
        self.assertEqual(value['mode'],'autonomous')
        self.assertEqual(value['state'],'ok')
        self.assertFalse(value['grants_authority'])
        self.assertIn('no-store',headers.get('Cache-Control',headers.get('cache-control','')))
        return value
    def error(self,params,code,status,headers=None):
        http,value,_=self.http(params,headers=headers)
        self.assertEqual(http,status,value)
        self.assertEqual(value,{'contract':CONTRACT,'grants_authority':False,'mode':'autonomous','state':'unavailable','code':code})
    def test_explicit_legacy_mode(self):
        self.start_web(enabled=False)
        status,value,_=self.http({'view':'inventory','source':LEGACY})
        self.assertEqual(status,200)
        self.assertEqual(value,{'contract':CONTRACT,'grants_authority':False,'mode':'legacy'})
    def test_real_inventory_lifecycle_jobs_restart_and_fail_closed(self):
        first=self.submit()
        self.journal.cancel(first['job_id'])
        second=self.submit(b' ')
        before=self.journal.path.read_bytes()
        self.start_owner()
        self.start_web()
        req={'view':'inventory','source':LEGACY}
        inv=self.good(req)
        self.assertEqual(inv['discovery_sources'],[LEGACY])
        self.assertEqual(inv['source_kind'],LEGACY)
        row=next(e for e in inv['entries'] if all(e[k]==v for k,v in KEY.items()))
        self.assertFalse(row['installable'])
        self.assertEqual(row['local_status']['installation'],'absent')
        instance=inv['instance']
        q={'view':'lifecycle','instance':instance,**KEY}
        life=self.good(q)['status']
        self.assertEqual([life[k] for k in ('installation','activation','execution','health')],['absent','disabled','unknown','unknown'])
        self.assertEqual(life['operational_status'],'NOT_ESTABLISHED')
        self.assertFalse(life['physical_operation_verified'])
        self.assertFalse(life['actuation_enabled'])
        jobs={'view':'jobs','instance':instance,'limit':'1'}
        page=self.good(jobs)
        self.assertIsNotNone(page['next_after_job_id'])
        rest=self.good({**jobs,'after':page['next_after_job_id']})
        self.assertEqual({j['job_id'] for j in page['jobs']+rest['jobs']},{first['job_id'],second['job_id']})
        self.assertEqual({j['state'] for j in page['jobs']+rest['jobs']},{'CANCELLED','QUEUED'})
        self.error({'view':'inventory','source':PREVIEW},'SOURCE_UNAVAILABLE',409)
        self.error({**req,'method':'jobs.run'},'INVALID_QUERY',400)
        self.error([('view','inventory'),('source',LEGACY),('source',PREVIEW)],'INVALID_QUERY',400)
        self.error(req,'ORIGIN_REJECTED',403,{'Origin':'https://example.invalid'})
        self.error(req,'ORIGIN_REJECTED',403,{'Host':'example.invalid'})
        self.assertEqual(self.http(req,method='POST')[0],405)
        self.assertEqual(self.http(req,method='HEAD')[0],405)
        # Actual browser operates the native Modules page; no other API is fabricated.
        subprocess.run(['node',str(BROWSER),self.origin],check=True,timeout=100)
        self.stop_owner()
        self.error(req,'BACKEND_UNAVAILABLE',503)
        self.start_owner()
        self.error(q,'SERVICE_CHANGED',409)
        new=self.good(req)
        self.assertNotEqual(new['instance'],instance)
        self.assertEqual(self.journal.path.read_bytes(),before)
    def test_real_authenticated_preview_stays_separate(self):
        self.start_owner(preview=True)
        self.start_web()
        old=self.good({'view':'inventory','source':LEGACY})
        new=self.good({'view':'inventory','source':PREVIEW})
        self.assertEqual(old['instance'],new['instance'])
        self.assertEqual(set(new['discovery_sources']),{LEGACY,PREVIEW})
        self.assertNotEqual(new['source_sha256'],old['source_sha256'])
        self.assertEqual({(e['module_id'],e['module_version']) for e in new['entries']},set(GRAPH))
        self.assertTrue(all(not e['installable'] and e['local_status']['installation']=='unknown' for e in new['entries']))
        a=next(e for e in new['entries'] if (e['module_id'],e['module_version'])==A)
        self.assertEqual({(d['module_id'],d['module_version']) for d in a['dependencies']},set(GRAPH[A]))

if __name__=='__main__':
    unittest.main(verbosity=2)
