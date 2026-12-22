import test from 'node:test';
import assert from 'node:assert/strict';
import {MANAGER_BRIDGE} from '../apps/web/src/lib/manager-bridge-contract.ts';
import {installationDraft,refreshedInstallationDraft,encodeInstallationDraft,operationExplanation} from '../apps/web/src/lib/module-installation-draft.ts';
const scope={contract:MANAGER_BRIDGE,mode:'autonomous',state:'ok',instance:'a'.repeat(32),grants_authority:false};
const key={module_id:'org.openrgd.calibration',module_version:'0.2.0'};
const state={installation:'absent',integrity:'unknown',compatibility:'unknown',activation:'unknown',execution:'unknown',health:'unknown',binary_sha256:null};
const entry={...key,display_name:'Calibration',catalog_state:'LEGACY_CANDIDATE',declaration_sha256:'sha256:'+'b'.repeat(64),dependencies:null,functional_roles:null,local_status:state,installable:false,grants_authority:false};
const catalog={...scope,view:'inventory',source_kind:'LEGACY_LOCAL',source_sha256:'sha256:'+'c'.repeat(64),discovery_sources:['LEGACY_LOCAL'],entries:[entry]};
const life={...scope,view:'lifecycle',status:{...key,...state,activation:'disabled',recovery_required:false,operational_status:'NOT_ESTABLISHED',physical_operation_verified:false,actuation_enabled:false}};
test('exact non-authorizing owner request only; never plan, prefix, approval or job',()=>{
 for(const mode of ['source_only','build']){
  const result=installationDraft(catalog,entry,life,mode);
  assert.equal(result.kind,'draft');
  assert.deepEqual(result.request,{schema_version:'openrgd.legacy-install-request.v0.1-candidate',...key,mode,grants_authority:false});
  assert.equal(encodeInstallationDraft(result.request),JSON.stringify({grants_authority:false,mode,...key,schema_version:'openrgd.legacy-install-request.v0.1-candidate'})+'\n');
 }
 assert.equal(installationDraft(catalog,entry,life,'').reason,'MODE');
 assert.equal(installationDraft(catalog,entry,life,'run').reason,'MODE');
});
test('refuse preview, foreign or duplicate release, invalid identities and authority claims',()=>{
 for(const c of [{...catalog,source_kind:'CATALOG_PREVIEW'},{...catalog,grants_authority:true},{...catalog,entries:[entry,entry]},{...catalog,entries:[{...entry,declaration_sha256:'sha256:'+'d'.repeat(64)}]},{...catalog,entries:[{...entry,installable:true}]},{...catalog,entries:[{...entry,catalog_state:'REVOKED'}]}])assert.equal(installationDraft(c,entry,life,'build').kind,'blocked');
 assert.equal(installationDraft(catalog,{...entry,module_id:'../x'},life,'source_only').reason,'IDENTITY');
 assert.equal(installationDraft(catalog,{...entry,module_version:'latest'},life,'source_only').reason,'IDENTITY');
});
test('refuse stale lifecycle, non-absent or ambiguous software and physical authority',()=>{
 assert.equal(installationDraft(catalog,entry,null,'build').reason,'LIFECYCLE');
 for(const v of [{...life,instance:'d'.repeat(32)},{...life,status:{...life.status,module_version:'0.2.1'}},{...life,status:{...life.status,installation:'present'}},{...life,status:{...life.status,integrity:'mismatch'}},{...life,status:{...life.status,recovery_required:true}},{...life,status:{...life.status,activation:'enabled'}},{...life,status:{...life.status,actuation_enabled:true}}])assert.equal(installationDraft(catalog,entry,v,'build').kind,'blocked');
});
test('fresh read requires same service, same catalog commitment and exact selected declaration',()=>{
 assert.equal(refreshedInstallationDraft(catalog,entry,catalog,life,'build').kind,'draft');
 for(const c of [{...catalog,instance:'d'.repeat(32)},{...catalog,source_sha256:'sha256:'+'d'.repeat(64)},{...catalog,entries:[]},{...catalog,entries:[{...entry,declaration_sha256:'sha256:'+'d'.repeat(64)}]}])assert.equal(refreshedInstallationDraft(catalog,entry,c,life,'build').kind,'blocked');
});
test('job history conveys outcome without asserting live installation, retries or progress',()=>{
 assert.match(operationExplanation({state:'QUEUED'}),/nessuna installazione/);
 assert.match(operationExplanation({state:'SUCCEEDED'}),/non certifica/);
 assert.match(operationExplanation({state:'RECOVERY_REQUIRED'}),/senza retry automatico/);
 assert.match(operationExplanation({state:'UNRECOGNIZED'}),/non riconosciuto/);
});
