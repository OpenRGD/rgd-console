import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDirectorSteps,changePhase,clearGestureRequests,stateOnlyDraft,lessonDraft,LESSONS,MAX_DRAFT_ROWS,newDraft,newRow,readDraft,validateDraft} from '../apps/web/src/lib/visual-sequence-author.ts';
import {readDirectorTimeline,TimelineImportHint} from '../apps/web/src/lib/visual-director-timeline.ts';
const session='1'.repeat(32),robot='fixture-one';
const build=d=>buildDirectorSteps(d,session);

test('three lessons are independent editable drafts and export exact synthetic steps',()=>{
 for(const lesson of LESSONS){
  const d=lessonDraft(robot,lesson.id),other=lessonDraft(robot,lesson.id);
  assert.deepEqual(readDraft(JSON.stringify(d),robot),d);
  const before=structuredClone(d),frames=build(d);
  assert.deepEqual(before,d);
  assert.equal(frames[0].composition.now_monotonic_ms,0);
  frames.forEach((f,i)=>{
   assert.equal(f.sequence,i);assert.equal(f.session_id,session);
   assert.equal(f.composition.robot_id,robot);assert.equal(f.composition.gesture,null);
   assert.equal(f.composition.source_kind,'operator_synthetic_preview');
   assert.equal(Object.keys(f).length,5);assert.equal(Object.keys(f.composition).length,9);
   if(i)assert.ok(f.composition.now_monotonic_ms>frames[i-1].composition.now_monotonic_ms);
  });
  d.rows[0].gaze_x=.3;assert.notEqual(d.rows[0].gaze_x,other.rows[0].gaze_x);
 }
});
test('suggested phase facts are fictional and fresh only when explicitly sampled',()=>{
 const base=newRow(0),listening=changePhase(base,'listening'),speaking=changePhase(base,'speaking');
 assert.equal(listening.capture_confirmed,true);assert.equal(listening.mic,'capturing');
 assert.equal(speaking.playback_confirmed,true);assert.equal(speaking.mic,'unknown');
 assert.equal(base.phase,'idle');
 const frames=build(lessonDraft(robot,'stale'));
 assert.deepEqual(frames[1].composition.voice,frames[0].composition.voice);
 assert.deepEqual(frames[2].composition.gaze,frames[0].composition.gaze);
 assert.equal(frames[2].composition.now_monotonic_ms,2001);
 assert.equal(frames[2].composition.voice.observed_monotonic_ms,0);
});
test('duplicate requests preserve identity and original request time',()=>{
 const frames=build(lessonDraft(robot,'interrupt'));
 assert.deepEqual(frames[2].gesture_request,frames[0].gesture_request);
 assert.notEqual(frames[3].gesture_request.gesture_id,frames[0].gesture_request.gesture_id);
 assert.equal(frames[2].composition.gesture,null);
});
test('missing then repeated samples remain absent, later new samples use the new time',()=>{
 const d=newDraft(robot,'Missing',[newRow(0),{...newRow(),voice_mode:'missing',gaze_mode:'missing',mic_mode:'missing'},
  {...newRow(),voice_mode:'repeat',gaze_mode:'repeat',mic_mode:'repeat'},newRow()]);
 const frames=build(d);
 for(const f of frames.slice(1,3)){assert.equal(f.composition.voice,null);assert.equal(f.composition.gaze,null);assert.equal(f.composition.microphone,null);}
 assert.equal(frames[3].composition.voice.observed_monotonic_ms,3000);
});
test('wrong profile, malformed fields, ambiguous JSON, times and replay prerequisites fail closed',()=>{
 const d=lessonDraft(robot,'hello');
 for(const x of [{...d,robot_id:'fixture-two'},{...d,hardware_commands_sent:true},{...d,title:''},{...d,rows:[]},
  {...d,rows:Array(MAX_DRAFT_ROWS+1).fill(d.rows[0])}]){
  assert.throws(()=>validateDraft(x,robot));
 }
 for(const patch of [{delay_ms:1},{voice_mode:'repeat'},{request_mode:'repeat'},{gaze_x:1},{eyes_enabled:1},{phase:'unknown'},
  {request_mode:'arbitrary'},{gesture:'unreviewed'},{source_authenticated:true},{capture_confirmed:'yes'}]){
  const bad={...d,rows:[{...d.rows[0],...patch},...d.rows.slice(1)]};
  assert.throws(()=>validateDraft(bad,robot));
 }
 assert.throws(()=>validateDraft({...d,rows:[d.rows[0],{...d.rows[1],delay_ms:0}]},robot));
 assert.throws(()=>readDraft('{"schema_version":"x","schema_version":"y"}',robot));
 assert.throws(()=>buildDirectorSteps(d,'not-a-session'));
});
test('exported draft and input are not accepted as timeline results and provide targeted hints',()=>{
 const d=lessonDraft(robot,'hello');
 assert.throws(()=>readDirectorTimeline(JSON.stringify(d),robot),e=>e instanceof TimelineImportHint&&/bozza/.test(e.message));
 assert.throws(()=>readDirectorTimeline(JSON.stringify(build(d)),robot),e=>e instanceof TimelineImportHint&&/input/.test(e.message));
});

test('base-state experiment resets requests, gaze and special flags but preserves timing and draft scope',()=>{
 const d=lessonDraft(robot,'interrupt');const before=structuredClone(d);
 const s=stateOnlyDraft(d,'thinking');
 assert.deepEqual(d,before);assert.equal(s.robot_id,d.robot_id);assert.equal(s.title,d.title);
 assert.deepEqual(s.rows.map(r=>r.delay_ms),d.rows.map(r=>r.delay_ms));
 assert.ok(s.rows.every(r=>r.phase==='thinking'&&r.request_mode==='none'&&r.gaze_x===0&&r.gaze_y===0&&r.voice_mode==='sample'&&r.eyes_enabled&&r.link==='ready'));
 assert.ok(build(s).every(f=>f.gesture_request===null&&f.composition.voice.phase==='thinking'));
 const c=clearGestureRequests(d);assert.deepEqual(c.rows,d.rows.map(row=>({...row,request_mode:'none'})));
});
