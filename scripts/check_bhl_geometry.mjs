/** Actual Core -> Rust -> shared Three.js placement, with real BHL assets. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {nominalBody} from '../apps/web/src/lib/body-kinematics.ts';
import {visualPlacement} from '../apps/web/src/lib/body-asset-transform.ts';
import {validateStaticGlb} from '../apps/web/src/lib/static-glb.ts';
const dir=process.argv[2],read=name=>readFileSync(join(dir,name));
const report=JSON.parse(read('report.json')),model=JSON.parse(read('imported.json'));
const body=nominalBody(model);
assert.equal(body.state,'nominal');
assert.equal(body.links.length,27);
assert.equal(body.bones.length,26);
assert.equal(body.physicalPoseVerified,false);
assert.equal(model.integrity_state,'canonical_not_verified');
assert.equal(model.source_sha256,report.archive_sha256);
assert.equal(model.joints.filter(j=>j.joint_type==='REVOLUTE').length,22);
const manifest=JSON.parse(read('manifest.json'));
assert.equal(manifest.assets.length,26);
const digest=b=>'sha256:'+createHash('sha256').update(b).digest('hex');
assert.equal(digest(read('manifest.json')),report.manifest_sha256);
let vertices=0,triangles=0,bytes=0,maxMatrixError=0;
for(const a of manifest.assets){
 const evidence=report.assets.find(x=>x.asset_id===a.asset_id), frame=body.links.find(x=>x.id===a.link_id);
 assert.ok(evidence&&frame);assert.equal(evidence.link_id,a.link_id);
 assert.equal(a.license_id,'CC-BY-SA-4.0');
 const raw=read('assets/'+a.asset_id+'.glb');
 assert.equal(digest(raw),a.sha256);assert.equal(a.sha256,evidence.glb_sha256);
 const info=validateStaticGlb(Uint8Array.from(raw).buffer);
 assert.deepEqual(info,{vertices:evidence.vertices,triangles:evidence.triangles});
 const matrix=visualPlacement(frame,a).elements;
 matrix.forEach((v,i)=>{const error=Math.abs(v-evidence.model_from_gltf_column_major[i]);maxMatrixError=Math.max(error,maxMatrixError);assert.ok(error<1e-10,a.asset_id+' matrix index '+i+' error '+error);});
 vertices+=info.vertices;triangles+=info.triangles;bytes+=raw.length;
}
assert.equal(vertices,report.vertices);assert.equal(triangles,report.triangles);assert.equal(bytes,report.glb_bytes);
assert.ok(vertices<=240000&&triangles<=300000&&bytes<=8*1024*1024);
console.log('PASS 26 real GLBs; 27 links / 26 joint frames; actual Core/Rust/Three placement; independent URDF matrix max error '+maxMatrixError);
