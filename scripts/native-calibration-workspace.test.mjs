import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CAL_PINS,nativeCalibrationBinding,calibrationAvailability,calibrationEndpoint,calibrationRequest,matchesCalibrationScope} from '../apps/web/src/lib/native-calibration-workspace.ts';
const hex='a'.repeat(64),modelId='rgd-'+hex.slice(0,20);
const a={id:'fixture-a',name:'A',kind:'physical',rgd_model_id:modelId};
const b={...a,id:'fixture-b'};
const model={model_id:modelId,name:'Fixture',source_sha256:'sha256:'+hex,source_format:'openrgd-source-profile-zip',integrity_state:'canonical_not_verified',source_file:'fixture.zip',imported_at:'2026-11-29T00:00:00Z',profile_state:'partial_foundation',geometry_state:'declared_joint_topology_only',module_refs:[],missing_modules:[],warnings:[],links:[],joints:[],sensors:[]};
const binding=nativeCalibrationBinding(a,model,'ready','epoch-a');
const evidence='declared_profile_only_not_physical_observation',stamp='2026-11-29T00:00:00Z';
function envelope(version='legacy'){
 const legacy=version==='legacy',v=legacy?'0.2.0':version;
 return {schema_version:legacy?'console.calibration-inspection.v0.4b':'console.calibration-inspection.versioned.v0.1-candidate',robot_id:a.id,source_model_id:modelId,source_profile_sha256:model.source_sha256,source_integrity:'canonical_not_verified',generated_at:stamp,evidence_class:evidence,actuation_enabled:false,physical_calibration_certified:false,
 inspection:{inspection_contract:legacy?'console.passive-calibration.v0.4b':'console.passive-calibration.versioned.v0.1-candidate',module_id:'org.openrgd.calibration',module_version:v,...(legacy?{}:{source_commit:CAL_PINS[v]}),binary_sha256:'sha256:'+'b'.repeat(64),evidence_class:evidence,actuation_enabled:false,physical_calibration_certified:false,report:{report_version:'0.2.0',model_id:'owner-declared-model',profile_id:null,profile_state:null,profile_binding:'no_profile',export_preview:null,coverage:{candidate_fields:0,declared_fields:0,saved_evidence_fields:0,without_saved_measurements:0,without_declared_values:0},current_robot_position_observed:false,physical_drift_evaluated:false,claims_physical_calibration_certified:false,parameters:[],findings:[],source_digests:[{role:'description',path:'description.jsonc',raw_file_sha256:hex}]}}};
}
test('native CAL requires existing physical instance and exact available model, never falls back',()=>{
 assert.equal(binding.status,'ready');
 assert.equal(nativeCalibrationBinding(null,null,'none',null).status,'no-selection');
 assert.equal(nativeCalibrationBinding({...a,kind:'simulated'},model,'ready','x').status,'not-physical');
 assert.equal(nativeCalibrationBinding({...a,rgd_model_id:null},null,'none','x').status,'no-model');
 assert.equal(nativeCalibrationBinding(a,null,'loading','x').status,'loading-model');
 assert.equal(nativeCalibrationBinding(a,null,'unavailable','x').status,'unavailable-model');
 assert.notEqual(binding.scopeKey,nativeCalibrationBinding(b,model,'ready','epoch-b').scopeKey);
 const revised={...model,source_sha256:'sha256:'+hex.slice(0,20)+'c'.repeat(44)};
 assert.notEqual(binding.scopeKey,nativeCalibrationBinding(a,revised,'ready','epoch-a').scopeKey);
});
test('historical and fresh reports must match instance, full digest, explicit route/version and passive invariants',()=>{
 for(const version of ['legacy','0.2.0','0.2.1']){
  const good=envelope(version);
  assert.ok(matchesCalibrationScope(good,version,binding));
  for(const bad of [{...good,robot_id:b.id},{...good,source_model_id:'other'},{...good,source_profile_sha256:'sha256:'+hex.slice(0,20)+'d'.repeat(44)},{...good,actuation_enabled:true},{...good,evidence_class:'physical'},{...good,inspection:{...good.inspection,report:{...good.inspection.report,current_robot_position_observed:true}}}]){
   assert.equal(matchesCalibrationScope(bad,version,binding),false);
  }
  assert.equal(matchesCalibrationScope(good,version==='legacy'?'0.2.0':'legacy',binding),false);
 }
 const v=envelope('0.2.1');v.inspection.source_commit=CAL_PINS['0.2.0'];assert.equal(matchesCalibrationScope(v,'0.2.1',binding),false);
});
test('catalog projection refuses missing, wrong pin, unsafe, duplicate and unready software',()=>{
 const d={id:'org.openrgd.calibration',version:'0.2.0',source:{commit_sha:CAL_PINS['0.2.0']},maturity:'candidate',safety:{non_actuating:true,automatic_motion_on_load:false,active_calibration_supported:false},permissions_required:[],integration:{interface:'command_line_json',read_only_command:'inspect'}};
 const entry={descriptor:d,installation:{state:'ready',binary_sha256:'sha256:'+'b'.repeat(64)}};
 const c={manager_contract:'console.module-manager.v0.4a',registry_contract:'0.1.0-candidate',auto_install:false,actuation_enabled:false,catalog:[entry]};
 assert.equal(calibrationAvailability(c,'0.2.0'),'ready');assert.equal(calibrationAvailability(c,'0.2.1'),'not_listed');
 assert.equal(calibrationAvailability(null,'0.2.0'),'unknown');
 assert.equal(calibrationAvailability({...c,auto_install:true},'0.2.0'),'unknown');
 assert.equal(calibrationAvailability({...c,catalog:[entry,entry]},'0.2.0'),'incompatible');
 assert.equal(calibrationAvailability({...c,catalog:[{...entry,descriptor:{...d,source:{commit_sha:'wrong'}}}]},'0.2.0'),'incompatible');
 assert.equal(calibrationAvailability({...c,catalog:[{...entry,installation:{state:'ready',binary_sha256:null}}]},'0.2.0'),'incompatible');
 for(const state of ['not_installed','source_only','tampered'])assert.equal(calibrationAvailability({...c,catalog:[{...entry,installation:{state,binary_sha256:null}}]},'0.2.0'),state);
});
test('legacy and versioned routes are explicit; UI has one inspector, no upload or install path',()=>{
 assert.equal(calibrationEndpoint(a.id,'legacy'),'/robots/fixture-a/calibration');
 assert.equal(calibrationEndpoint(a.id,'0.2.0'),'/robots/fixture-a/calibration/versioned/0.2.0');
 assert.equal(calibrationEndpoint(a.id,'0.2.1'),'/robots/fixture-a/calibration/versioned/0.2.1');
 assert.deepEqual(calibrationRequest('legacy'),{});
 assert.deepEqual(calibrationRequest('0.2.1'),{module_id:'org.openrgd.calibration',module_version:'0.2.1'});
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const ui=read('apps/web/src/components/calibration-inspector.tsx'),manager=read('apps/web/src/components/module-manager.tsx'),shell=read('apps/web/src/components/console-shell.tsx');
 assert.match(ui,/<CalibrationInspector key=\{binding.scopeKey\}/);
 assert.match(ui,/matchesCalibrationScope\(payload,version,binding\)/);
 assert.match(ui,/apiWrite<Preview>\(endpoint\+'\/inspect'/);
 assert.doesNotMatch(ui,/calibration-robot|\/models\/import|\/modules\/install|apiGet<RobotRecord|localStorage/);
 assert.doesNotMatch(manager,/<CalibrationInspector/);
 assert.match(manager,/href="\/calibration"/);
 assert.match(shell,/<NativeCalibrationStudio binding=\{calibrationBinding\}/);
 assert.match(ui,/useModuleCatalog\(\)/);assert.match(manager,/useModuleCatalog\(\)/);
});
