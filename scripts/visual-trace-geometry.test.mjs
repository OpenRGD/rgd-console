import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {traceGeometry} from '../apps/web/src/lib/visual-trace-geometry.ts';
import {parseDirectorTimeline} from '../apps/web/src/lib/visual-director-timeline.ts';
const b=JSON.parse(readFileSync(new URL('../apps/web/src/fixtures/visual-sequence-demos.synthetic.json',import.meta.url),'utf8'));
const trace=parseDirectorTimeline(b.traces.hello,'preview-demo');
test('graph uses original samples, exact elapsed intervals and original ring colors',()=>{
 const g=traceGeometry(trace);
 assert.equal(g.duration,trace.at(-1).now_monotonic_ms-trace[0].now_monotonic_ms);
 assert.equal(g.samples.length,trace.length);assert.equal(g.samples[0].offsetMs,0);
 assert.equal(g.samples.at(-1).startPct,100);assert.equal(g.samples.at(-1).spanMs,null);
 assert.ok(Math.abs(g.samples.reduce((n,s)=>n+s.spanPct,0)-100)<1e-9);
 for(const [i,s] of g.samples.entries()){
  assert.equal(s.color,trace[i].composition.ring_intent.color);
  assert.equal(s.gesture,trace[i].composition.social_overlay?.scene??null);
 }
});
test('one frame, zero elapsed and equal timestamp samples remain selectable without invented duration',()=>{
 assert.deepEqual(traceGeometry([]),{duration:0,samples:[]});
 const one=traceGeometry(trace.slice(0,1));assert.equal(one.duration,0);assert.equal(one.samples[0].spanMs,null);
 const same=trace.map(f=>({...f,now_monotonic_ms:42}));
 const zero=traceGeometry(same);assert.equal(zero.duration,0);assert.equal(zero.samples.length,trace.length);
 assert.ok(zero.samples.every(s=>s.startPct===0&&s.spanPct===0));
 const repeated=traceGeometry([trace[0],{...trace[1],now_monotonic_ms:trace[0].now_monotonic_ms},trace[2]]);
 assert.equal(repeated.samples[0].spanMs,0);assert.equal(repeated.samples[1].startPct,0);
 assert.equal(repeated.samples[1].spanPct,100);
});
