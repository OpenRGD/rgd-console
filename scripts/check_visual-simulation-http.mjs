/** Actual HTTP request roundtrip against the isolated Next+Python lab. */
import assert from 'node:assert/strict';
import {buildDirectorSteps,lessonDraft,LESSONS} from '../apps/web/src/lib/visual-sequence-author.ts';
import {validateLabStatus,validateSimulationResult,LAB_ORIGIN} from '../apps/web/src/lib/visual-simulation-client.ts';
const headers={'X-OpenRGD-Visual-Lab':'1',Origin:LAB_ORIGIN,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'};
const statusUrl=LAB_ORIGIN+'/__visual_simulation/status';
const runUrl=LAB_ORIGIN+'/__visual_simulation/run';
const status=await fetch(statusUrl,{headers});
assert.equal(status.status,200);validateLabStatus(await status.json());
const page=await fetch(LAB_ORIGIN+'/visual-effects');
assert.equal(page.status,200);assert.match(await page.text(),/Laboratorio delle espressioni/);
const resultCounts=[];
const robot='fixture-lab';
for(const [i,l] of LESSONS.entries()){
 const steps=buildDirectorSteps(lessonDraft(robot,l.id),(i+1).toString(16).padStart(32,'0'));
 const r=await fetch(runUrl,{method:'POST',headers,body:JSON.stringify(steps)});
 assert.equal(r.status,200);
 const trace=validateSimulationResult(await r.json(),steps,robot);
 resultCounts.push(trace.length);
 if(l.id==='interrupt'){assert.equal(trace[1].previous_gesture_transition,'interrupted');assert.equal(trace[2].gesture_decision,'duplicate_ignored');}
 if(l.id==='stale')assert.equal(trace[2].composition.functional_scene,'connecting');
}
const valid=buildDirectorSteps(lessonDraft(robot,'hello'),'a'.repeat(32));
const post=(body,h=headers)=>fetch(runUrl,{method:'POST',headers:h,body});
for(const [body,h,expected] of [
 [JSON.stringify(valid),{...headers,Origin:'https://elsewhere.example'},403],
 [JSON.stringify(valid),{...headers,'X-OpenRGD-Visual-Lab':'0'},403],
 [JSON.stringify(valid),{...headers,'Sec-Fetch-Site':'cross-site'},403],
 [JSON.stringify(valid),{...headers,'Content-Type':'text/plain'},400],
 [' '.repeat(256*1024+1),headers,400],
 ['[]',headers,422],
 ['[{"schema_version":"x","schema_version":"y"}]',headers,422],
 [JSON.stringify(valid.map(f=>({...f,hardware_commands_sent:true}))),headers,422],
 [JSON.stringify(valid.map(f=>({...f,composition:{...f.composition,source_kind:'live'}}))),headers,422],
 [JSON.stringify([valid[0],{...valid[1],session_id:'b'.repeat(32)}]),headers,422],
 [JSON.stringify(Array(33).fill(valid[0])),headers,422],
]){
 const r=await post(body,h);assert.equal(r.status,expected,body.slice(0,60));await r.text();
 assert.equal(r.headers.get('access-control-allow-origin'),null);
}
for(const p of ['/api/v1/robots','/modules','/live','/boot','/__visual_simulation/unknown']){
 const r=await fetch(LAB_ORIGIN+p,{headers});assert.equal(r.status,404,p);
}
const r=await post(JSON.stringify(valid));assert.equal(r.status,200);validateSimulationResult(await r.json(),valid,robot);
console.log(JSON.stringify({actualHttp:true,lessonFrames:resultCounts,negativeCases:11,otherRoutesBlocked:5,recovery:true,physicalAuthority:false}));
