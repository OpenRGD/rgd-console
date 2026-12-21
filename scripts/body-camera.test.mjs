import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BODY_VIEWS,BODY_FIT_FILL,BODY_FOV_DEG,bodyCameraFit,bodyViewBasis} from '../apps/web/src/lib/body-camera.ts';
import {nominalBody,fitNominalBody,toDisplay} from '../apps/web/src/lib/body-kinematics.ts';
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
test('all local view bases are finite, orthonormal and fit arbitrary aspect ratios',()=>{
 const clouds=[[[0,0,-1],[0,0,1]], [[-1,0,0],[1,0,0]], [[0,-1,0],[0,1,0]], [[-1,-1,-1],[1,1,1],[1,-1,1],[-1,1,-1]], [[0,0,0]]];
 for(const {id} of BODY_VIEWS){
  const {back,right,up}=bodyViewBasis(id);
  for(const vector of [back,right,up])assert.ok(Math.abs(Math.hypot(...vector)-1)<1e-9);
  for(const [a,b] of [[back,right],[back,up],[right,up]])assert.ok(Math.abs(dot(a,b))<1e-9);
  for(const points of clouds)for(const aspect of [.1,.5,1,1.6,3,8]){
   const fit=bodyCameraFit(points,id,aspect);
   assert.ok(fit.position.every(Number.isFinite));
   const tan=Math.tan(BODY_FOV_DEG*Math.PI/360);
   for(const p of points){
    const z=fit.distance-dot(p,fit.back);
    assert.ok(z>0);
    assert.ok(Math.abs(dot(p,fit.right)/(z*tan*aspect))<=BODY_FIT_FILL+1e-9);
    assert.ok(Math.abs(dot(p,fit.up)/(z*tan))<=BODY_FIT_FILL+1e-9);
   }
  }
 }
});
test('camera changes do not mutate nominal body or add missing geometry',()=>{
 const m={links:[{id:'r'},{id:'a'},{id:'b'}],joints:[{id:'one',parent_link:'r',child_link:'a',joint_type:'FIXED',origin_xyz_m:[1,1,2],origin_rpy_rad:[0,0,0]},{id:'two',parent_link:'a',child_link:'b',joint_type:'FIXED',origin_xyz_m:[1,0,0]}]};
 const b=nominalBody(m),before=JSON.stringify(b),fit=fitNominalBody(b),points=b.links.map(l=>toDisplay(l.position,fit));
 for(const v of BODY_VIEWS)bodyCameraFit(points,v.id,1.2);
 assert.equal(JSON.stringify(b),before);assert.equal(b.state,'partial');assert.equal(b.bones.length,1);assert.equal(b.physicalPoseVerified,false);
 assert.ok(bodyCameraFit([], 'isometric', NaN).position.every(Number.isFinite));
});
test('shared interactive viewport keeps camera, joint selection and labels local',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const src=read('apps/web/src/components/body-viewport.tsx'),body=read('apps/web/src/components/sections.tsx'),live=read('apps/web/src/components/robot-live.tsx');
 assert.match(src,/OrbitControls/);assert.match(src,/frameloop="demand"/);assert.match(src,/instance\.dispose\(\)/);assert.match(src,/const requestFrame=\(\)=>invalidate\(\)/);assert.match(src,/addEventListener\('change',requestFrame\)/);assert.match(src,/removeEventListener\('change',requestFrame\)/);
 assert.match(src,/MAX_LABELS=48/);assert.match(src,/e\.delta>5/);assert.match(src,/Trasformazione non risolta/);
 assert.match(body,/onSelectJoint=\{setSelectedJoint\}/);assert.match(live,/onSelectJoint=\{selectBodyJoint\}/);assert.match(live,/selectedJoint=\{activeBodyJoint\}/);
 assert.doesNotMatch(src,/apiWrite\(|fetch\(|new WebSocket|localStorage|snapshot\.motors/);
});
