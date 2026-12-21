import test from 'node:test';
import assert from 'node:assert/strict';
import {operatorTasks} from '../apps/web/src/lib/operator-workbench.ts';
import {CAL_PINS} from '../apps/web/src/lib/native-calibration-workspace.ts';
const sha='a'.repeat(64),id='rgd-'+sha.slice(0,20);
const robot={id:'robot-a',name:'A',kind:'physical',rgd_model_id:id};
const model={model_id:id,name:'Test model',source_sha256:'sha256:'+sha,source_format:'openrgd-source-profile-zip',integrity_state:'canonical_not_verified',source_file:'model.zip',imported_at:'2026-12-01T00:00:00Z',profile_state:'partial_foundation',geometry_state:'declared_joint_topology_only',module_refs:[],missing_modules:['example'],warnings:[],links:[],joints:[{id:'joint-a'}],sensors:[{id:'sensor-a'}]};
const entry={descriptor:{id:'org.openrgd.calibration',version:'0.2.0',source:{commit_sha:CAL_PINS['0.2.0']},maturity:'candidate',safety:{non_actuating:true,automatic_motion_on_load:false,active_calibration_supported:false},permissions_required:[],integration:{interface:'command_line_json',read_only_command:'inspect'}},installation:{state:'ready',binary_sha256:'sha256:'+'b'.repeat(64)}};
const catalog={manager_contract:'console.module-manager.v0.4a',registry_contract:'0.1.0-candidate',auto_install:false,actuation_enabled:false,catalog:[entry]};
const tasks=(r=robot,m=model,s='ready',c=catalog,loading=false)=>Object.fromEntries(operatorTasks(r,m,s,'scope',c,loading).map(t=>[t.id,t]));
test('actual model and compatible installed software lead to the corresponding existing task',()=>{
 const t=tasks();assert.equal(t.model.action.href,'/body');assert.match(t.model.detail,/1 giunti.*1 sensori.*1 riferimenti mancanti/);
 assert.equal(t.calibration.state,'Ispezione passiva disponibile');assert.equal(t.calibration.action.href,'/calibration');assert.match(t.calibration.detail,/CAL 0.2.0/);assert.match(t.calibration.detail,/non calibrazione fisica/);
 assert.equal(t.visual.action.href,'/visual-effects');assert.match(t.software.detail,/1 binari con digest/);
});
test('missing, foreign and loading model never offer CAL execution',()=>{
 for(const t of [tasks({...robot,rgd_model_id:null},null,'none'),tasks(robot,null,'loading'),tasks({...robot,rgd_model_id:'rgd-'+'c'.repeat(20)},model),tasks({...robot,kind:'simulated'})]){
  assert.notEqual(t.calibration.state,'Ispezione passiva disponibile');
  assert.notEqual(t.calibration.action.href,'/calibration');
 }
 assert.equal(tasks({...robot,rgd_model_id:null},null,'none').model.action.href,'/onboarding');
});
test('unavailable, tampered, foreign pin, duplicate and unknown software never imply passive inspection readiness',()=>{
 for(const c of [null,{...catalog,catalog:[]},{...catalog,catalog:[entry,entry]},{...catalog,catalog:[{...entry,descriptor:{...entry.descriptor,source:{commit_sha:'wrong'}}}]},{...catalog,catalog:[{...entry,installation:{state:'tampered',binary_sha256:null}}]},{...catalog,catalog:[{...entry,installation:{state:'ready',binary_sha256:null}}]}]){
  const t=tasks(robot,model,'ready',c);assert.equal(t.calibration.state,'Software non pronto');assert.equal(t.calibration.action.href,'/modules');assert.equal(t.calibration.secondary.href,'/calibration');
 }
 assert.equal(tasks(robot,model,'ready',null,true).calibration.state,'Verifica software');
});
