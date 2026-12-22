import test from 'node:test';
import assert from 'node:assert/strict';
import {draftBytes,canonical,digest,validateCapabilities,validateDecision,createOperationConsumer} from '../services/manager-operations-client/consumer.mjs';
const d=x=>'sha256:'+x.repeat(64),i=x=>x.repeat(32);
const c={instance:i('a'),target:'cal-lab-1',prefix:d('b'),source:d('c'),scope:d('d'),grant:d('e'),modes:['source_only']};
const expires_at=Math.floor(Date.now()/1000)+200;
const raw=draftBytes('source_only');
const cap={profile:'openrgd-install/1',role:'console',module_id:'org.openrgd.calibration',module_version:'0.2.0',methods:['operations.describe','install.prepare','install.review','jobs.submit','jobs.run','jobs.get','jobs.receipt'],modes:c.modes,prefix_sha256:c.prefix,descriptor_sha256:'sha256:4fbab765dd05185a497433b393280525234958ecdd41f9de05113f5b1b4559a6',source_sha256:c.source,scope_sha256:c.scope,grant_sha256:c.grant,expires_at,approval_seconds:300,auto_retry:false,auto_start:false,grants_authority:false};
function decision(){
 const plan={schema_version:'openrgd.legacy-install-plan.v0.1-candidate',module_id:cap.module_id,module_version:cap.module_version,mode:'source_only',registry_contract:'0.1.0-candidate',descriptor_sha256:cap.descriptor_sha256,source_commit:'81700401e2fa6d370a86b6c1f5a48802bc5f1fc7',host_profile:'linux-x86_64',prefix_sha256:c.prefix,policy_sha256:d('f'),request_sha256:digest(raw),build_scripts_may_execute:false,requires_explicit_approval:true,publisher_verified:false,publication_committed:false,grants_authority:false};
 const review={job_id:i('1'),plan_sha256:digest(canonical(plan)),service_instance_id:c.instance,target_id:c.target,scope_sha256:c.scope,grant_sha256:c.grant,source_sha256:c.source,expires_at,review_id:i('2'),plan};
 return {review,review_sha256:digest(canonical(review)),state:'PENDING'};
}
test('exact source-only/build draft bytes; final LF; no implicit approval',()=>{
 for(const mode of ['source_only','build']){const v=draftBytes(mode);assert.equal(v.at(-1),'\n');assert.deepEqual(JSON.parse(v),{schema_version:'openrgd.legacy-install-request.v0.1-candidate',module_id:'org.openrgd.calibration',module_version:'0.2.0',mode,grants_authority:false});}
 assert.throws(()=>draftBytes('start'));assert.equal(canonical({z:1,a:{d:false,b:2}}),'{"a":{"b":2,"d":false},"z":1}\n');
});
test('capability role, source, grant, allowed methods and modes must be exact',()=>{
 assert.equal(validateCapabilities(cap,c),cap);
 for(const bad of [{...cap,role:'operator'},{...cap,methods:[...cap.methods,'install.approve']},{...cap,scope_sha256:d('0')},{...cap,source_sha256:d('0')},{...cap,modes:['source_only','build']},{...cap,expires_at:1},{...cap,auto_start:true}])assert.throws(()=>validateCapabilities(bad,c));
});
test('decision binds exact canonical plan, review, request and owner context',()=>{
 const v=decision(),ref={job_id:v.review.job_id,plan_sha256:v.review.plan_sha256,review_sha256:v.review_sha256};
 assert.equal(validateDecision(v,c,ref.job_id,raw,ref),v);
 for(const mutate of [x=>x.review.plan.mode='build',x=>x.review.plan.prefix_sha256=d('0'),x=>x.review.plan.build_scripts_may_execute=true,x=>x.review.service_instance_id=i('0'),x=>x.review.review_id=i('0'),x=>x.review_sha256=d('0'),x=>x.review.plan.request_sha256=d('0')]){
  const x=decision();mutate(x);assert.throws(()=>validateDecision(x,c,ref.job_id,raw,ref));
 }
 assert.throws(()=>validateDecision(v,c,ref.job_id,raw.trim(),ref));
 assert.throws(()=>validateDecision(v,c,ref.job_id,raw,{...ref,review_sha256:d('0')}));
});
test('no default activation or caller-defined generic RPC',()=>{
 assert.throws(()=>createOperationConsumer({}));assert.throws(()=>createOperationConsumer({profile:'production'}));
});
