import test from 'node:test';
import assert from 'node:assert/strict';
import {projectOperatorEvidence,CORE_REVISION,MANAGER_REVISION} from '../apps/web/src/lib/operator-evidence.ts';
const d=x=>'sha256:'+x.repeat(64),i=x=>x.repeat(32);
const scope={target:'cal-lab-1',instance:i('1'),prefix:d('2'),scope:d('3'),grant:d('4'),source:d('5'),mode:'source_only'};
const f={schema:'console.operator-evidence.v0.1-lab',classification:'synthetic_offline_comparison',core_revision:CORE_REVISION,manager_revision:MANAGER_REVISION,human_declaration:'MATCHED_DECLARATIONS_ONLY',workload_declaration:'MATCHED_DECLARATIONS_ONLY',human_manager_mapping:'NOT_REPRESENTABLE',as_of:100,expires_at:200,scope,grants_authority:false};
const review={target_id:scope.target,service_instance_id:scope.instance,scope_sha256:scope.scope,grant_sha256:scope.grant,source_sha256:scope.source,plan:{prefix_sha256:scope.prefix,mode:scope.mode},job_id:i('6'),plan_sha256:d('7')};
const state={mode:'isolated-lab',grants_authority:false,target:scope.target,instance:scope.instance,install_mode:scope.mode,job_id:review.job_id,decision:{review,review_sha256:d('8'),state:'PENDING'},error:null};
const check=(v,status)=>{assert.equal(v.status,status);for(const k of ['identity_verified','appointment_verified','holder_verified','current_authority_verified','grants_authority','actuation_enabled'])assert.equal(v[k],false);};
test('matched declarations never prove identity, holder, mapping, authority or hardware permission',()=>{
 const v=projectOperatorEvidence(f,state,150);check(v,'MATCHED_DECLARATIONS_ONLY');assert.equal(v.human_manager_mapping,'NOT_REPRESENTABLE');
 assert.ok(!('scope' in v));assert.ok(!('principal' in v));assert.ok(!('grant' in v));
});
test('withhold on missing, untrusted or changed evidence, and exclusive expiry',()=>{
 for(const bad of [null,{...f,grants_authority:true},{...f,core_revision:'other'},{...f,manager_revision:'other'},{...f,principal:'spoof'},{...f,act:{sub:'delegated'}},{...f,human_manager_mapping:'MATCHED'},{...f,expires_at:1000+100},{...f,scope:{...scope,source:'invalid'}}])check(projectOperatorEvidence(bad,state,150),'UNAVAILABLE');
 for(const now of [99,200,201])check(projectOperatorEvidence(f,state,now),'STALE');
});
test('foreign context, owner scope, mode, job and decision never reuse evidence',()=>{
 for(const patch of [{target:'foreign'},{instance:i('0')},{install_mode:'build'}])check(projectOperatorEvidence(f,{...state,...patch},150),'CONTEXT_MISMATCH');
 for(const patch of [{scope_sha256:d('0')},{grant_sha256:d('0')},{source_sha256:d('0')},{target_id:'foreign'},{service_instance_id:i('0')},{job_id:i('0')},{plan:{...review.plan,prefix_sha256:d('0')}},{plan:{...review.plan,mode:'build'}}])check(projectOperatorEvidence(f,{...state,decision:{...state.decision,review:{...review,...patch}}},150),'CONTEXT_MISMATCH');
 for(const patch of [{error:'INSTANCE_CHANGED'},{decision:null},{mode:'unavailable'},{grants_authority:true}])check(projectOperatorEvidence(f,{...state,...patch},150),'UNAVAILABLE');
});
