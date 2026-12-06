"""Actual version-aware Console API + private Agent + owner Registry installed CLIs.

CI-only, synthetic source/profile; no Docker/production data, no devices. Reuse
CAL owner's exact D4A private-catalog/installer helper (never publish catalog).
"""
import argparse
from contextlib import contextmanager
import hashlib
import http.client
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import zipfile

ROOT=Path(__file__).resolve().parents[1]
BASELINE='dba4e7d7ed4bcef4f57d8a1510dbaad0f9a96fb9'
OWNER_PIN='d4ead1d0907530c210a4350027521ceb87377fbb'
MODULE='org.openrgd.calibration'
DESCRIPTION='spec/01_foundation/description.jsonc'
OLD='0.2.0'
NEW='0.2.1'
WRAPPER='console.calibration-inspection.versioned.v0.1-candidate'

def pin(path,expected):
    assert subprocess.check_output(['git','-C',str(path),'rev-parse','HEAD'],text=True).strip()==expected

def require(ok,label):
    if not ok: raise AssertionError(label)

def request(port,path,data=None,content='application/json',expected=200,header=True):
    connection=http.client.HTTPConnection('127.0.0.1',port,timeout=70)
    headers={'Content-Type':content}
    if header:headers['X-OpenRGD-Console']='onboarding.v1'
    try:
        connection.request('POST' if data is not None else 'GET',path,body=data,headers=headers)
        response=connection.getresponse()
        raw=response.read(5*1024*1024)
        if response.status!=expected:
            raise AssertionError(f'{path}: expected {expected}, received {response.status}; {raw[:500]!r}')
        if not raw:return None
        return json.loads(raw) if response.getheader('Content-Type','').startswith('application/json') else raw
    finally:connection.close()

@contextmanager
def process(argv,env,cwd,log,port,health):
    with log.open('wb') as output:
        proc=subprocess.Popen(argv,env=env,cwd=cwd,stdout=output,stderr=subprocess.STDOUT)
        try:
            for _ in range(100):
                require(proc.poll() is None,'Service exited before readiness')
                try:
                    request(port,health);break
                except (OSError,http.client.HTTPException):time.sleep(.15)
            else:raise RuntimeError('Service readiness timeout')
            yield
        finally:
            proc.terminate()
            try:proc.wait(timeout=8)
            except subprocess.TimeoutExpired:proc.kill();proc.wait()
            if sys.exc_info()[0] is not None:
                output.flush()
                print(log.read_text(errors='replace')[-4000:],file=sys.stderr)

def blob(raw):
    b=io.BytesIO()
    with zipfile.ZipFile(b,'w',zipfile.ZIP_STORED) as z:z.writestr(DESCRIPTION,raw)
    return b.getvalue()

def sha(raw):return 'sha256:'+hashlib.sha256(raw).hexdigest()

def json_bytes(value):return json.dumps(value,separators=(',',':')).encode()

def seed(raw):
    data=blob(raw);boundary='cal-versioned-test'
    body=(('--'+boundary+'\r\nContent-Disposition: form-data; name="file"; filename="synthetic.rgd.zip"\r\nContent-Type: application/zip\r\n\r\n').encode()+data+('\r\n--'+boundary+'--\r\n').encode())
    model=request(8198,'/api/v1/models/import',body,'multipart/form-data; boundary='+boundary,201)
    require(model['source_sha256']==sha(data),'Archive bytes')
    robot=request(8198,'/api/v1/instances',json_bytes({'model_id':model['model_id'],'name':'Synthetic CAL fixture'}),expected=201)
    require(robot['adapter_id']=='console.unbound.v1','Unbound test instance')
    return robot['id'],model,data

def main():
    p=argparse.ArgumentParser()
    for key in ('registry','accepted','owner','old-console','api'):
        p.add_argument('--'+key,type=Path,required=True)
    a=p.parse_args()
    pin(a.owner,OWNER_PIN);pin(a.old_console,BASELINE)
    spec=importlib.util.spec_from_file_location('owner_d4a',a.owner/'scripts/test_d4a_parallel_install.py')
    helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
    with tempfile.TemporaryDirectory(prefix='console-cal-d4c-') as td:
        work=Path(td);catalog=work/'private-registry';prefix=work/'prefix'
        env=helper.cli_env()
        helper.private_catalog(a.registry.resolve(),a.accepted.resolve(),catalog,env)
        old,old_root,old_binary=helper.install(catalog,prefix,OLD,env)
        new,new_root,new_binary=helper.install(catalog,prefix,NEW,env)
        original_old=helper.tree_hashes(old_root)
        original_new=helper.tree_hashes(new_root)
        source_only_prefix=work/'source-only-prefix'
        source_only=helper.registry_cli(catalog,'install',MODULE,'--version',NEW,'--prefix',str(source_only_prefix),env=env)
        require(source_only['status']=='source_only','Expected actual source-only installation')
        # Fresh process, no Git/Cargo on PATH. Not a network namespace.
        empty=work/'no-tools';empty.mkdir()
        runtime_env={**env,'PATH':str(empty),'PYTHONPATH':str(catalog),'PYTHONDONTWRITEBYTECODE':'1'}
        api_env={**runtime_env,'CONSOLE_BIND':'127.0.0.1:8198','CONSOLE_DATA_DIR':str(work/'workspace'),
                 'CONSOLE_ROBOTS_FILE':str(ROOT/'deploy/rc-lab/robots.json'),
                 'CONSOLE_MODULES_FILE':str(ROOT/'.github/fixtures/modules.json'),
                 'CONSOLE_MODULE_AGENT_URL':'http://127.0.0.1:8090','CONSOLE_IMU_INGEST_TOKEN':'','CONSOLE_IMU_ALLOWED_ROBOT_IDS':'','CONSOLE_ALLOWED_ORIGINS':''}
        def agent(source, installed_prefix=prefix):
            directory=source/'services/module-agent'
            return process([sys.executable,'-B','-c','from pathlib import Path;from server import serve;serve(bind="127.0.0.1",port=8090,prefix=Path('+repr(str(installed_prefix))+'))'],
                           {**runtime_env,'PYTHONPATH':str(directory)+os.pathsep+str(catalog)},work,work/'agent.log',8090,'/internal/v1/healthz')
        sys.path.insert(0,str(ROOT/'services/module-agent'))
        from calibration_contract import validator_for
        schemas={v:validator_for(json.loads((ROOT/'contracts/console/v1'/name).read_text())) for v,name in
            [('legacy','calibration-inspection.v0.4b.schema.json'),('versioned','calibration-inspection.versioned.v0.1-candidate.schema.json')]}
        raw=b'{"meta_group":{"model_id_str":"synthetic"},"joint_topology_map":{},"sensors_mounting_map":{}}'
        cr_case=next(x for x in json.loads((a.accepted/'tests/fixtures/cal-021-a/bundle-syntax-corpus.v1.json').read_text())['cases'] if x['id']=='cr-comment')['raw'].encode()
        with agent(ROOT):
            with process([str(a.api.resolve())],api_env,work,work/'api.log',8198,'/healthz'):
                robot,model,original=seed(raw)
                path='/api/v1/robots/'+robot+'/calibration'
                def versioned(v,expected=200,body=None):
                    return request(8198,path+'/versioned/'+v+'/inspect',json_bytes(body if body is not None else {'module_id':MODULE,'module_version':v}),expected=expected)
                def last(v):return request(8198,path+'/versioned/'+v+'/last')
                legacy=request(8198,path+'/inspect',b'{}')
                schemas['legacy'].validate(legacy)
                legacy_path=work/'workspace/calibration_previews'/f'{robot}.json'
                legacy_bytes=legacy_path.read_bytes()
                for v,resolved in [(OLD,old),(NEW,new)]:
                    require(last(v) is None,'Unexpected prior cache')
                    result=versioned(v);schemas['versioned'].validate(result)
                    i=result['inspection']
                    require(i['module_version']==v and i['source_commit']==resolved['source_commit'] and i['binary_sha256']==resolved['binary_sha256'],'Wrong selected binary')
                    require(i['report']['source_digests'][0]['raw_file_sha256']==sha(raw),'Exact original digest')
                    require(result['source_profile_sha256']==sha(original) and last(v)==result,'Versioned cache mismatch')
                old_report,new_report=last(OLD),last(NEW)
                require(legacy_path.read_bytes()==legacy_bytes,'Legacy cache modified')
                request(8198,path+'/versioned/'+NEW+'/inspect',json_bytes({'module_id':MODULE,'module_version':NEW}),expected=403,header=False)
                for v,body in [(NEW,{'module_id':MODULE,'module_version':OLD}),('latest',{'module_id':MODULE,'module_version':'latest'}),(NEW,{'module_id':'wrong.module','module_version':NEW}),(NEW,{'module_id':MODULE,'module_version':NEW,'binary':'/tmp/forbidden'})]:
                    versioned(v,422,body)
                request(8090,'/internal/v1/calibration/versioned/0.2.0/inspect',blob(cr_case),'application/zip',422)
                result=request(8090,'/internal/v1/calibration/versioned/0.2.1/inspect',blob(cr_case),'application/zip')
                require(result['module_version']==NEW and result['report']['source_digests'][0]['raw_file_sha256']==sha(cr_case),'Version-specific CR policy')
                # Wrong private descriptor pin must fail before executable resolution.
                descriptor=catalog/'registry/modules'/MODULE/(NEW+'.json')
                descriptor_bytes=descriptor.read_bytes()
                wrong=json.loads(descriptor_bytes)
                wrong['source']['commit_sha']=old['source_commit']
                descriptor.write_text(json.dumps(wrong),encoding='utf-8')
                try:
                    error=versioned(NEW,422)
                    require('CAL_DESCRIPTOR_NOT_ADMITTED' in error['message'],'Wrong descriptor did not fail at admission')
                    require(last(NEW)==new_report,'Wrong descriptor modified cache')
                finally:descriptor.write_bytes(descriptor_bytes)
                require(helper.tree_hashes(new_root)==original_new,'New installation changed before tamper')
                # Tamper disposable executable, refuse and preserve both cache rows.
                new_binary.write_bytes(b'SYNTHETIC_TEST_TAMPER')
                versioned(NEW,422)
                require(last(NEW)==new_report and last(OLD)==old_report,'Failure changed cached report')
                explicit=versioned(OLD)
                require(explicit['inspection']['binary_sha256']==old['binary_sha256'],'Explicit rollback did not use old binary')
                require(last(NEW)==new_report and legacy_path.read_bytes()==legacy_bytes,'Rollback modified other version')
                require(helper.tree_hashes(old_root)==original_old,'Legacy installation changed')
                require((work/'workspace/imports'/f"{model['model_id']}.zip").read_bytes()==original,'ZIP changed')
                print('PASS real installed 0.2.0/0.2.1 -> real Agent -> API, exact identities, distinct cache, invalid selection, CR policy, tamper refusal and explicit rollback',flush=True)
            # API restart with retained workspace, still new Agent.
            with process([str(a.api.resolve())],api_env,work,work/'api-restart.log',8198,'/healthz'):
                require(request(8198,path+'/versioned/'+NEW+'/last')==new_report,'Cache restart mismatch')
                require(request(8198,path+'/last')==legacy,'Legacy cache restart mismatch')
        # Actual source-only install in a different private prefix; no fallback.
        with agent(ROOT,source_only_prefix):
            with process([str(a.api.resolve())],api_env,work,work/'api-source-only.log',8198,'/healthz'):
                request(8198,path+'/versioned/'+NEW+'/inspect',json_bytes({'module_id':MODULE,'module_version':NEW}),expected=422)
                require(request(8198,path+'/versioned/'+NEW+'/last')==new_report,'Source-only changed cache')
        print('PASS wrong descriptor and real source-only installation rejected, no implicit fallback',flush=True)
        # Mixed image: new API cannot silently invoke old Agent's legacy route.
        with agent(a.old_console.resolve()):
            with process([str(a.api.resolve())],api_env,work,work/'api-mixed.log',8198,'/healthz'):
                request(8198,path+'/versioned/'+NEW+'/inspect',json_bytes({'module_id':MODULE,'module_version':NEW}),expected=404)
                require(request(8198,path+'/versioned/'+NEW+'/last')==new_report,'Mixed image altered cache')
                result=request(8198,path+'/inspect',b'{}')
                schemas['legacy'].validate(result)
                require(result['inspection']['module_version']==OLD,'Legacy route incompatible')
        print('PASS retained-cache API restart and real previous Agent mixed-version rejection; explicit legacy route remains compatible',flush=True)
if __name__=='__main__':main()
