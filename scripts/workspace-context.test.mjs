import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseRobotQuery,initialRobotIntent,resolveRobot,sameIntent,validRobotRegistry,workspaceScope,matchingModel,matchesRobot,mergeWorkspaceEvents,scopedValue} from '../apps/web/src/lib/workspace-context.ts';
const sha='a'.repeat(64), id='rgd-'+sha.slice(0,20);
const A={id:'robot-a',name:'A',model:'test',manufacturer:'fixture',kind:'physical',adapter_id:'console.unbound.v1',rgd_model_id:id};
const B={...A,id:'robot-b',name:'B'};
const C={...A,id:'robot-c',rgd_model_id:null};
const model={model_id:id,source_sha256:'sha256:'+sha,source_format:'openrgd-source-profile-zip',integrity_state:'canonical_not_verified',
 name:'fixture',source_file:'test.zip',imported_at:'2026-11-29T00:00:00Z',profile_state:'partial_foundation',geometry_state:'declared_joint_topology_only',
 module_refs:[],missing_modules:[],warnings:[],links:[{id:'root'}],joints:[],sensors:[]};
test('explicit links and persisted IDs are resolved against registry; no fallback for invalid or missing',()=>{
 assert.deepEqual(parseRobotQuery('?robot=robot-a&embedded=1'),{kind:'robot',id:A.id});
 for(const query of ['?robot=','?robot=robot-a&robot=robot-b','?robot=%2Fetc','?robot=UPPER','?robot=a%0A'])assert.deepEqual(parseRobotQuery(query),{kind:'invalid'});
 assert.equal(parseRobotQuery('?embedded=1'),null);
 assert.equal(resolveRobot([A,B],initialRobotIntent('?robot=robot-b',A.id)),B);
 assert.equal(resolveRobot([A,B],initialRobotIntent('?robot=missing',A.id)),null);
 assert.equal(resolveRobot([A,B],initialRobotIntent('', 'missing')),null);
 assert.equal(resolveRobot([A,B],initialRobotIntent('',null)),A);
 assert.equal(resolveRobot([],initialRobotIntent('',null)),null);
 assert.equal(sameIntent({kind:'robot',id:A.id},{kind:'robot',id:B.id}),false);
});
test('registry validation, model digest and association are local references, not a canonical claim',()=>{
 assert.ok(validRobotRegistry([A,B,C]));assert.ok(!validRobotRegistry([A,A]));
 assert.ok(!validRobotRegistry([{...A,rgd_model_id:'untrusted'}]));
 assert.ok(matchingModel(model,id));
 for(const wrong of [{...model,source_sha256:'sha256:'+'b'.repeat(64)},{...model,model_id:'rgd-'+'b'.repeat(20)},{...model,integrity_state:'verified'},{...model,joints:[null]}])
  assert.equal(matchingModel(wrong,id),false);
});
test('same model different robot, A-B-A and refreshed registry never reuse foreign or late result',()=>{
 const a=workspaceScope(A,1,1),b=workspaceScope(B,2,1),a2=workspaceScope(A,3,1);
 assert.notEqual(a,b);assert.notEqual(a,a2);assert.notEqual(a,workspaceScope(A,1,2));
 assert.notEqual(a,workspaceScope({...A,rgd_model_id:null},1,1));
 assert.equal(scopedValue(a,{scope:a,value:model}),model);
 for(const scope of [null,b,a2,workspaceScope(A,1,2)])assert.equal(scopedValue(scope,{scope:a,value:model}),null);
 assert.ok(matchesRobot({robot_id:A.id,source_kind:'physical'},A));
 assert.ok(!matchesRobot({robot_id:B.id,source_kind:'physical'},A));
 assert.ok(!matchesRobot({robot_id:A.id,source_kind:'simulated'},A));
 const newest={event_id:'event-a'},older={event_id:'event-a',other:true};
 assert.deepEqual(mergeWorkspaceEvents([newest],[older,{event_id:'event-b'}]),[newest,{event_id:'event-b'}]);
});
test('one root provider, one read-only subscription, shared model consumers; isolated lab bypass',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const hook=read('apps/web/src/hooks/use-console.ts'),layout=read('apps/web/app/layout.tsx');
 assert.equal((hook.match(/new WebSocket\(/g)||[]).length,1);
 assert.match(hook,/useContext\(WorkspaceContext\)/);
 assert.match(hook,/controller\.signal|abort\.signal/);
 assert.match(hook,/frame\.robot_id!==selectedId\|\|!matchesRobot\(frame\.data,robot\)/);
 assert.match(layout,/<ConsoleWorkspaceProvider disabled=\{process.env.NEXT_PUBLIC_RGD_VISUAL_LAB === '1'\}>/);
 assert.match(hook,/const enabled=!disabled&&\(/);
 assert.match(hook,/if\(!enabled\)return;/);
 for(const p of ['sections.tsx','robot-live.tsx','onboarding.tsx']){
  const s=read('apps/web/src/components/'+p);
  assert.doesNotMatch(s,/apiGet<ImportedModel>\(/);
 }
 assert.doesNotMatch(hook,/apiWrite\(|localStorage\.setItem\([^,]+,\s*(model|snapshot|imu)/);
});
