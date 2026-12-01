/** Actual isolated HTTP research bundle; read-only and no renderer authority. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {parseResearchBundle,sampleIndexAt,RHYTHM_OWNER,PROFILE_IDS,requireSameResearchTimeline,profileCanonical} from '../apps/web/src/lib/visual-rhythm-research.ts';
const origin='http://127.0.0.1:3111',url=origin+'/__visual_simulation/rhythm';
const headers={'X-OpenRGD-Visual-Lab':'1',Origin:origin,'Sec-Fetch-Site':'same-origin'};
const r=await fetch(url,{headers});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');
const bytes=await r.text();assert.ok(Buffer.byteLength(bytes)<=2*1024*1024);
const raw=JSON.parse(bytes);const b=parseResearchBundle(raw);assert.equal(b.owner_commit,RHYTHM_OWNER);
assert.deepEqual(b.scenarios.map(s=>s.id),['turn','social','idle-gaze']);
assert.ok(b.scenarios.every(s=>s.samples.length>300&&s.samples.length<=400));
assert.ok(b.scenarios[0].samples.some(x=>x.contextual.blink_kind==='contextual'&&x.contextual.blink>0));
assert.ok(b.scenarios[0].samples.some(x=>x.contextual.micro>0));
assert.ok(b.scenarios[1].samples.some(x=>x.contextual.suppression==='social_overlay'));
assert.ok(b.scenarios[2].samples.some(x=>x.periodic.blink>0));
assert.ok(b.scenarios[2].samples.some(x=>x.contextual.breath>0));
assert.ok(b.scenarios[2].samples.some(x=>x.contextual.eyes.left.gaze_x!==0));
assert.ok(b.scenarios[0].samples.some(x=>x.resync));
assert.equal(sampleIndexAt(b.scenarios[0].samples,19),0);
assert.equal(sampleIndexAt(b.scenarios[0].samples,20),1);
for(const [path,opts,code] of [
 [url,{},403],[url,{headers:{...headers,Origin:'https://elsewhere.example'}},403],
 [url,{headers:{...headers,'Sec-Fetch-Site':'cross-site'}},403],
 [url,{headers,method:'POST',body:'{}'},405],[url+'?file=anything',{headers},404],
]){const n=await fetch(path,opts);assert.equal(n.status,code);assert.equal(n.headers.get('access-control-allow-origin'),null);await n.text();}
for(const mutate of [
 x=>x.owner_commit='0'.repeat(40),
 x=>x.hardware_commands_sent=true,
 x=>x.scenarios[0].samples[0].target=9999,
 x=>x.scenarios[0].samples[1].t=0,
 x=>x.scenarios[0].samples[0].contextual.eyes.left.openness=2,
 x=>x.scenarios[0].targets[0].robot_id='foreign',
]){const x=structuredClone(raw);mutate(x);assert.throws(()=>parseResearchBundle(x));}
const repeated=await fetch(url,{headers});assert.equal(await repeated.text(),bytes);
const bundles={};
for(const id of PROFILE_IDS){
 const response=await fetch(url+'/'+id,{headers});assert.equal(response.status,200);
 const profile=parseResearchBundle(await response.json(),id);
 assert.equal(profile.profile_digest,'sha256:'+createHash('sha256').update(profileCanonical(profile.profile)).digest('hex'));
 requireSameResearchTimeline(b,profile);bundles[id]=profile;
}
assert.equal(bundles.natural.profile_digest,b.profile_digest);
assert.equal(new Set(Object.values(bundles).map(x=>x.profile_digest)).size,4);
assert.ok(bundles.minimal.scenarios.every(s=>s.samples.every(x=>x.contextual.micro===0&&x.contextual.breath===0&&x.contextual.blink_kind!=='contextual')));
assert.ok(bundles.expressive.scenarios[0].samples.some((x,i)=>JSON.stringify(x.contextual.eyes)!==JSON.stringify(bundles.minimal.scenarios[0].samples[i].contextual.eyes)));
for(const name of ['custom','unknown','minimal?profile=expressive','minimal/extra']){
 const response=await fetch(url+'/'+name,{headers});assert.equal(response.status,404);
}
assert.throws(()=>parseResearchBundle({...raw,profile:{...raw.profile,profile_id:'minimal'}},'natural'));

console.log(JSON.stringify({rhythmOwner:RHYTHM_OWNER,scenarios:b.scenarios.map(s=>({id:s.id,samples:s.samples.length})),deterministic:true,profileIds:Object.keys(bundles),crossProfileParity:true,negativeCases:16,physicalAuthority:false}));
