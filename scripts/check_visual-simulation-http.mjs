/** Actual HTTP request roundtrip against the isolated Next+Python lab. */
import assert from 'node:assert/strict';
import http from 'node:http';
import {buildDirectorSteps,lessonDraft,LESSONS,changePhase,stateOnlyDraft,clearGestureRequests} from '../apps/web/src/lib/visual-sequence-author.ts';
import {validateLabStatus,validateSimulationResult,LAB_ORIGIN} from '../apps/web/src/lib/visual-simulation-client.ts';
const headers={'X-OpenRGD-Visual-Lab':'1',Origin:LAB_ORIGIN,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'};
const statusUrl=LAB_ORIGIN+'/__visual_simulation/status';
const runUrl=LAB_ORIGIN+'/__visual_simulation/run';
const status=await fetch(statusUrl,{headers});
assert.equal(status.status,200);validateLabStatus(await status.json());
const page=await fetch(LAB_ORIGIN+'/visual-effects');
assert.equal(page.status,200);
const html=await page.text();assert.match(html,/Laboratorio delle espressioni/);
const assets=[...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map(m=>m[1].replaceAll('&amp;','&')))];
assert.ok(assets.length>=2,'Actual browser assets must be served');
for(const asset of assets){const response=await fetch(LAB_ORIGIN+asset);assert.equal(response.status,200,asset);await response.arrayBuffer();}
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
// Regression: all identical functional phases may still request different gestures.
const original=lessonDraft(robot,'hello');
const uniform={...original,rows:original.rows.map(row=>changePhase(row,'idle'))};
async function runDraft(draft,session){
 const steps=buildDirectorSteps(draft,session);
 const r=await fetch(runUrl,{method:'POST',headers,body:JSON.stringify(steps)});
 assert.equal(r.status,200);
 return validateSimulationResult(await r.json(),steps,robot);
}
const retained=await runDraft(uniform,'c'.repeat(32));
assert.ok(retained.every(f=>f.composition.functional_scene==='idle'&&f.composition.ring_intent.color==='#FFFFFF'));
assert.ok(retained.some(f=>f.composition.social_overlay!==null));
const cleared=await runDraft(clearGestureRequests(uniform),'d'.repeat(32));
assert.ok(cleared.every(f=>f.composition.social_overlay===null&&f.active_gesture_id===null));
for(const [phase,color] of [['idle','#FFFFFF'],['listening','#0050FF'],['thinking','#9600FF'],['speaking','#00FF46'],['error','#FF0000'],['off','#000000']]){
 const trace=await runDraft(stateOnlyDraft(original,phase),'e'.repeat(32));
 assert.equal(trace.length,original.rows.length);
 assert.ok(trace.every(f=>f.composition.functional_scene===phase&&f.composition.ring_intent.color===color&&
   f.composition.social_overlay===null&&f.active_gesture_id===null&&f.gesture_decision==='not_requested'));
 assert.ok(trace.every(f=>JSON.stringify(f.composition.expression)===JSON.stringify(trace[0].composition.expression)));
}
console.log('UNIFORM STATE REGRESSION: retained gestures distinguished; six base-state traces have identical poses and functional ring colors');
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
// Occupy the one slot with a partial request; ensure busy response and recovery.
const held=http.request(runUrl,{method:'POST',headers:{...headers,'Content-Length':'1024'}});
held.on('error',()=>{});held.write('[');
let busy=false;
try{
 // Wait for the first request to reach the handler without relying on engine timing.
 await new Promise(resolve=>setTimeout(resolve,200));
 const occupied=await post(JSON.stringify(valid));busy=occupied.status===429;await occupied.text();
 assert.equal(busy,true,'single slot must reject concurrent request');
}finally{held.destroy();}
let recovered=false;
for(let attempt=0;attempt<10;attempt++){
 const r=await post(JSON.stringify(valid));
 if(r.status===429){await r.text();await new Promise(resolve=>setTimeout(resolve,100));continue;}
 assert.equal(r.status,200);validateSimulationResult(await r.json(),valid,robot);recovered=true;break;
}
assert.equal(recovered,true);
console.log(JSON.stringify({actualHttp:true,staticAssets:assets.length,lessonFrames:resultCounts,negativeCases:11,otherRoutesBlocked:5,busyAndRecovery:true,physicalAuthority:false}));
