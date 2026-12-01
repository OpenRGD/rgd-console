import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseGalleryPack,rowFromGallery,tutorialFeedback,LEARNING_GUIDES} from '../apps/web/src/lib/visual-learning.ts';
import {parseDirectorTimeline} from '../apps/web/src/lib/visual-director-timeline.ts';
import {LESSONS,PHASE_OPTIONS,GESTURE_OPTIONS,buildDirectorSteps,newDraft,newRow} from '../apps/web/src/lib/visual-sequence-author.ts';
const root=new URL('../apps/web/src/fixtures/',import.meta.url);
const pack=JSON.parse(readFileSync(new URL('visual-core-eye-pack.v01.json',root),'utf8'));
const demos=JSON.parse(readFileSync(new URL('visual-sequence-demos.synthetic.json',root),'utf8'));
test('gallery projects all owner recipes and categorizes only supported authoring inputs',()=>{
 const items=parseGalleryPack(pack);
 assert.equal(items.length,21);
 assert.equal(items.filter(e=>e.kind==='phase').length,PHASE_OPTIONS.length);
 assert.equal(items.filter(e=>e.kind==='gesture').length,GESTURE_OPTIONS.length);
 assert.deepEqual(items.filter(e=>e.kind==='reference').map(e=>e.scene),['input_accepted']);
 assert.ok(items.every(e=>e.expression.expression_id===pack.scene_expressions[e.scene]));
 for(const e of items){
  const row=rowFromGallery(e.scene);
  if(e.kind==='reference'){assert.equal(row,null);continue;}
  const draft=newDraft('fixture-gallery','Gallery',[newRow(0),row]);
  const step=buildDirectorSteps(draft,'a'.repeat(32))[1];
  if(e.kind==='phase'){assert.equal(step.composition.voice.phase,e.scene);assert.equal(step.gesture_request,null);}
  else{assert.equal(step.composition.voice.phase,'idle');assert.equal(step.gesture_request.scene,e.scene);}
 }
});
test('gallery refuses mismatched, missing and authority-altered recipes',()=>{
 assert.throws(()=>parseGalleryPack({...pack,revision:2}));
 assert.throws(()=>parseGalleryPack({...pack,scene_expressions:{...pack.scene_expressions,idle:'missing'}}));
 const x=structuredClone(pack);x.expressions.core_idle.hardware_execution_authorized=true;
 assert.throws(()=>parseGalleryPack(x));assert.equal(rowFromGallery('unknown'),null);
});
test('tutorial feedback observes actual pinned owner output, not input or predicted success',()=>{
 for(const lesson of LESSONS){
  const trace=parseDirectorTimeline(demos.traces[lesson.id],'preview-demo');
  assert.ok(LEARNING_GUIDES[lesson.id].steps.length===3);
  assert.equal(tutorialFeedback(lesson.id,[]),false);
  assert.equal(tutorialFeedback(lesson.id,trace),true);
 }
});
