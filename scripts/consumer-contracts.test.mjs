import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveConsumerModel} from '../apps/web/src/lib/workspace-context.ts';
import {CAL_PINS,VISUAL_DIRECTOR_COMMIT,PERIPH_CONTRACT_COMMIT} from '../apps/web/src/lib/consumer-contract-pins.ts';
import {PERIPH_SOURCE_COMMIT} from '../apps/web/src/lib/periph-schema-snapshot.ts';
import {OWNER_COMMIT} from '../apps/web/src/lib/visual-simulation-client.ts';
const lock=JSON.parse(readFileSync(new URL('../release/consumer-contracts.v0.1.json',import.meta.url),'utf8'));
test('browser pin projection follows the reviewed source lock and existing generated PERIPH snapshot',()=>{
 assert.equal(CAL_PINS['0.2.0'],lock.owners.cal_legacy.commit);
 assert.equal(CAL_PINS['0.2.1'],lock.owners.cal_candidate.commit);
 assert.equal(VISUAL_DIRECTOR_COMMIT,lock.owners.visual_director.commit);assert.equal(OWNER_COMMIT,VISUAL_DIRECTOR_COMMIT);
 assert.equal(PERIPH_CONTRACT_COMMIT,lock.owners.periph.commit);assert.equal(PERIPH_SOURCE_COMMIT,PERIPH_CONTRACT_COMMIT);
});
test('shared model projection preserves loading, unavailable, model-less and exact digest scope',()=>{
 const sha='a'.repeat(64),id='rgd-'+sha.slice(0,20);
 const a={id:'fixture-a',rgd_model_id:id};
 const model={model_id:id,source_sha256:'sha256:'+sha,source_format:'openrgd-source-profile-zip',integrity_state:'canonical_not_verified',name:'fixture',source_file:'fixture.zip',imported_at:'2026-11-29T00:00:00Z',profile_state:'partial_foundation',geometry_state:'declared_joint_topology_only',module_refs:[],missing_modules:[],warnings:[],links:[],joints:[],sensors:[]};
 const ready=resolveConsumerModel(a,model,'ready','epoch-a');
 assert.equal(ready.status,'ready');assert.equal(ready.digest,model.source_sha256);
 assert.notEqual(ready.scopeKey,resolveConsumerModel({...a,id:'fixture-b'},model,'ready','epoch-b').scopeKey);
 assert.notEqual(ready.scopeKey,resolveConsumerModel(a,{...model,source_sha256:'sha256:'+sha.slice(0,20)+'b'.repeat(44)},'ready','epoch-a').scopeKey);
 assert.equal(resolveConsumerModel(a,null,'loading','epoch-a').status,'loading');
 assert.equal(resolveConsumerModel(a,null,'unavailable','epoch-a').status,'unavailable');
 assert.equal(resolveConsumerModel({...a,rgd_model_id:null},null,'none','epoch-a').status,'none');
 assert.equal(resolveConsumerModel({...a,rgd_model_id:null},model,'ready','epoch-a').status,'unavailable');
});
