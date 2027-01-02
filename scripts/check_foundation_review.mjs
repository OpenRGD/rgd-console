/** Exercise the real Core reader and the two Rust exports from model-metadata-interop. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {positionLabel, readReview, compareFile, compareHost, MAX_REPORT} from '../apps/web/src/lib/foundation-review.ts';

const [core,fixtures]=process.argv.slice(2);
assert.ok(core && fixtures);
const digest=bytes=>'sha256:'+createHash('sha256').update(bytes).digest('hex');
const dir=mkdtempSync(join(tmpdir(),'console-review-'));
const robot=join(dir,'robot.json'), instance='instance-0001';
function run(stored,archive,out,expected) {
  const cmd=spawnSync('python3',['-B','scripts/review_registered_model.py',
    '--core',core,'--robot',robot,'--stored-model',stored,'--archive',archive,'--out',out],
    {encoding:'utf8',timeout:30000});
  assert.equal(cmd.status,expected,cmd.stderr);
}
try {
  for(const partial of [false,true]){
    const stored=join(fixtures,partial?'model-fixtures/console-model.json':'external-fixture/model.json');
    const archive=join(fixtures,partial?'model-fixtures/urdf-derived.rgd':'external-fixture/reference.rgd');
    const modelBytes=readFileSync(stored), model=JSON.parse(modelBytes), zipHash=digest(readFileSync(archive));
    const robotBytes=JSON.stringify({id:instance,name:'fixture',model:model.name,manufacturer:'fixture',kind:'physical',adapter_id:'console.unbound.v1',rgd_model_id:model.model_id});
    writeFileSync(robot,robotBytes);
    const context={robot:digest(robotBytes),model:digest(modelBytes)};
    const out=join(dir,partial?'partial.json':'nominal.json');
    run(stored,archive,out,partial?2:0);
    const bytes=readFileSync(out), report=JSON.parse(bytes);
    assert.equal(statSync(out).mode & 0o077,0);
    run(stored,archive,out,1); // no overwrite
    run(stored,archive,out+'.repeat',partial?2:0);
    assert.deepEqual(readFileSync(out+'.repeat'),bytes);
    assert.deepEqual(readFileSync(out),bytes);
    assert.deepEqual(readFileSync(stored),modelBytes);
    assert.equal(digest(readFileSync(archive)),zipHash);
    const accept=r=>readReview(r,instance,model,context);
    assert.equal(report.archive_sha256,zipHash);
    assert.equal(accept(report)?.status,partial?'PARTIAL':'INTERPRETED_NOMINAL');
    assert.equal(readReview(report,instance,model,{...context,robot:context.model}),null);
    assert.equal(readReview(report,instance,model,{...context,model:context.robot}),null);
    assert.equal(readReview(report,'instance-0002',model,context),null);
    assert.equal(readReview(report,instance,{...model,source_format:'other'},context),null);
    for(const patch of [{authority:'ACTIVE'},{physical_pose_verified:true},{review_required:false},
      {archive_sha256:zipHash.slice(0,27)},{core_commit:'main'},{stored:{links:0,joints:0}},{extra:true}]){
      assert.equal(accept({...report,...patch}),null);
    }
    const blocked={...report,status:'WITHHELD',coverage:null,view:null,diagnostics:['MIXED_LAYOUT']};
    assert.equal(accept(blocked)?.view,null);
    assert.equal(accept({...blocked,view:{}}),null);
    const originalFetch=globalThis.fetch;
    try {
      const file=new File([bytes],'report.json');
      const base='/api/v1/robots/'+instance;
      const calls=[];
      let changed=false;
      let hostStatus=200;
      globalThis.fetch=async (path,options)=>{
        assert.equal(options.method,'GET');
        assert.equal(options.cache,'no-store');
        assert.equal(options.body,undefined);
        calls.push(path);
        if(path===base+'/nominal-review'){
          assert.equal(options.headers['X-OpenRGD-Console'],'nominal-review.v1');
          return new Response(hostStatus===200?bytes:null,{status:hostStatus,headers:{'Content-Type':'application/json'}});
        }
        if(path===base)return new Response(robotBytes);
        assert.equal(path,base+'/model');
        return new Response(changed?Buffer.concat([modelBytes,Buffer.from(' ')]):modelBytes);
      };
      const signal=new AbortController().signal;
      assert.equal((await compareFile(file,instance,model,signal))?.status,report.status);
      assert.deepEqual(calls,[base,base+'/model']);
      assert.equal((await compareHost(instance,model,signal))?.status,partial?undefined:report.status);
      assert.deepEqual(calls.slice(2),[base+'/nominal-review',base,base+'/model']);
      changed=true;
      assert.equal(await compareHost(instance,model,signal),null);
      for(hostStatus of [204,404])assert.equal(await compareHost(instance,model,signal),undefined);
      hostStatus=409;
      await assert.rejects(compareHost(instance,model,signal));
      assert.equal(await compareFile(file,instance,model,signal),null);
    } finally { globalThis.fetch=originalFetch; }
    if(partial){
      assert.equal(report.view,null);
      assert.ok(report.diagnostics.includes('MISSING_FRAME'));
      continue;
    }
    const joints=report.view.joints;
    for (const display_label of [null,'Modello dichiarato']) {
      const labeled={...report,view:{...report.view,display_label}};
      assert.equal(accept(labeled)?.view.display_label,display_label);
      assert.equal(JSON.stringify(model),JSON.stringify(JSON.parse(modelBytes)));
    }
    assert.equal(positionLabel(joints.find(j=>j.joint_type==='PRISMATIC')),'0 … 0.2 m');
    assert.equal(positionLabel(joints.find(j=>j.joint_type==='FIXED')),'Non applicabili');
    assert.match(positionLabel(joints.find(j=>j.joint_type==='REVOLUTE')),/ rad$/);
    for(const change of [
      r=>r.status='PARTIAL', r=>r.coverage.joints++, r=>r.view.joints[0].origin_rpy_rad=null,
      r=>r.view.display_label={name:'unexpected'}, r=>r.view.display_label='a\nb',
      r=>r.view.display_label='x'.repeat(257), r=>r.view.joints[0].id=' invalid ',
      r=>r.view.joints[1].id=r.view.joints[0].id, r=>r.view.joints.find(j=>j.joint_type==='PRISMATIC').position.unit='rad',
      r=>r.view.joints.find(j=>j.joint_type==='FIXED').position={unit:'rad',lower:0,upper:0},
    ]){
      const changed=structuredClone(report);
      change(changed);
      assert.equal(accept(changed),null);
    }
    const bad=join(dir,'changed.json'), refused=join(dir,'refused.json');
    writeFileSync(bad,JSON.stringify({...model,source_sha256:zipHash.slice(0,27)+'0'.repeat(44)}));
    run(bad,archive,refused,1);
    assert.equal(existsSync(refused),false);
    const signal=new AbortController().signal;
    for(const text of ['{"a":1,"a":2}', 'x'.repeat(MAX_REPORT+1)]){
      await assert.rejects(compareFile(new File([text],'test.json'),instance,model,signal));
    }
  }
  console.log('PASS offline Foundation comparison, binding, units, withholding and preservation');
} finally { rmSync(dir,{recursive:true,force:true}); }
