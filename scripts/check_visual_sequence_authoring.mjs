/** End-to-end offline author -> pinned Python Director CLI -> browser reader. */
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {buildDirectorSteps,lessonDraft,LESSONS,newDraft,newRow} from '../apps/web/src/lib/visual-sequence-author.ts';
import {readDirectorTimeline,TimelineImportHint} from '../apps/web/src/lib/visual-director-timeline.ts';
const owner=resolve(process.argv[2]);
const out=mkdtempSync(join(tmpdir(),'visual-author-'));
const robot='fixture-author',session='a'.repeat(32);
const results={};
try{
 for(const lesson of LESSONS){
  const draft=lessonDraft(robot,lesson.id);
  const frames=buildDirectorSteps(draft,session);
  const path=join(out,lesson.id+'.input.json');
  writeFileSync(path,JSON.stringify(frames,null,2));
  const raw=execFileSync('python3',[join(owner,'scripts/expression_director_preview.py'),'--input',path],{encoding:'utf8',timeout:20000});
  const trace=readDirectorTimeline(raw,robot);
  assert.equal(trace.length,frames.length);
  assert.ok(trace.every(f=>f.hardware_commands_sent===false&&f.actuation_enabled===false&&f.composition.source_authenticated===false));
  assert.throws(()=>readDirectorTimeline(raw,'other-preview'),e=>e instanceof TimelineImportHint&&e.message.includes('fixture-author'));
  results[lesson.id]=trace;
 }
 const h=results.hello;
 assert.equal(h[0].gesture_decision,'admitted');assert.equal(h[1].previous_gesture_transition,'expired');
 assert.equal(h[2].composition.functional_scene,'listening');assert.equal(h[2].gesture_decision,'admitted');
 assert.equal(h[4].composition.functional_scene,'speaking');
 const i=results.interrupt;
 assert.equal(i[1].previous_gesture_transition,'interrupted');assert.equal(i[2].gesture_decision,'duplicate_ignored');
 assert.equal(i[3].gesture_decision,'admitted');assert.equal(i[4].previous_gesture_transition,'expired');
 const s=results.stale;
 assert.equal(s[1].composition.gaze_status,'expired_centered');
 assert.equal(s[2].composition.functional_scene,'connecting');
 assert.equal(s[3].composition.functional_scene,'idle');
 // An edited draft uses a second explicit scope and arbitrary controls.
 const modified=newDraft('other-preview','My experiment',[
  {...newRow(0,'listening'),capture_confirmed:false},
  {...newRow(500,'speaking'),eyes_enabled:false,request_mode:'new',gesture:'friendly'},
  {...newRow(500,'idle'),link:'lost'},
  newRow(500,'idle'),
 ]);
 const input=join(out,'edited.input.json');writeFileSync(input,JSON.stringify(buildDirectorSteps(modified,'b'.repeat(32))));
 const trace=readDirectorTimeline(execFileSync('python3',[join(owner,'scripts/expression_director_preview.py'),'--input',input],{encoding:'utf8',timeout:20000}),'other-preview');
 assert.equal(trace[0].composition.functional_scene,'connecting');
 assert.equal(trace[1].composition.blank_pixels_intent,true);
 assert.equal(trace[1].gesture_decision,'incompatible');
 assert.equal(trace[2].composition.eyes_scene,'link_lost');
 assert.equal(trace[3].composition.functional_scene,'idle');
 console.log(JSON.stringify({authorLessons:LESSONS.length,lessonFrames:Object.values(results).reduce((a,b)=>a+b.length,0),editedFrames:trace.length,engine:'pinned Python CLI',physicalAuthority:false}));
}finally{rmSync(out,{recursive:true,force:true});}
