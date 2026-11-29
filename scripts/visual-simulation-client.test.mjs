import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {labAllowed,validateLabStatus,validateSimulationResult,OWNER_COMMIT} from '../apps/web/src/lib/visual-simulation-client.ts';
import {buildDirectorSteps,lessonDraft} from '../apps/web/src/lib/visual-sequence-author.ts';
const status={schema_version:'console.visual.simulation-lab.v0.1-candidate',owner_commit:OWNER_COMMIT,
 preview_only:true,non_actuating:true,physical_output_observed:false,actuation_enabled:false};
const fixture=JSON.parse(readFileSync(new URL('../apps/web/src/fixtures/visual-sequence-demos.synthetic.json',import.meta.url),'utf8'));
const steps=buildDirectorSteps(lessonDraft('preview-demo','hello'),'1'.padStart(32,'0'));
test('client bridge only enabled in explicitly built local lab',()=>{
 assert.equal(labAllowed('http://127.0.0.1:3111','1'),true);
 for(const origin of ['http://127.0.0.1:8088','http://localhost:3111','https://console.example','http://127.0.0.1:3111.evil.example'])
  assert.equal(labAllowed(origin,'1'),false);
 assert.equal(labAllowed('http://127.0.0.1:3111',undefined),false);
 validateLabStatus(status);
 for(const patch of [{owner_commit:'wrong'},{actuation_enabled:true},{physical_output_observed:true},{network:'live'}])
  assert.throws(()=>validateLabStatus({...status,...patch}));
});
test('response must match exact request session, robot, sequence and times',()=>{
 const response={...status,frames:fixture.traces.hello};
 assert.equal(validateSimulationResult(response,steps,'preview-demo').length,6);
 for(const patch of [{physical_output_observed:true},{owner_commit:'wrong'},{frames:response.frames.slice(1)},
  {frames:response.frames.map(f=>({...f,session_id:'f'.repeat(32)}))},
  {frames:response.frames.map((f,i)=>({...f,now_monotonic_ms:f.now_monotonic_ms+i}))},
  {frames:[{...response.frames[0],hardware_commands_sent:true},...response.frames.slice(1)]}])
   assert.throws(()=>validateSimulationResult({...response,...patch},steps,'preview-demo'));
 assert.throws(()=>validateSimulationResult(response,steps,'other-preview'));
});
test('normal web configuration remains standalone and has no simulation API route',()=>{
 const source=readFileSync(new URL('../apps/web/next.config.mjs',import.meta.url),'utf8');
 assert.match(source,/RGD_VISUAL_LAB_BUILD === '1' \? \{\} : \{ output: 'standalone' \}/);
 const launcher=readFileSync(new URL('../scripts/visual-simulation-lab.sh',import.meta.url),'utf8');
 assert.match(launcher,/-p 127\.0\.0\.1:3111:3000/);
 assert.match(launcher,/--read-only/);assert.match(launcher,/--cap-drop=ALL/);
 assert.doesNotMatch(launcher,/--privileged|--device|--network host|docker\.sock/);
});
