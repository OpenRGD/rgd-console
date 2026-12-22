import test from 'node:test';
import assert from 'node:assert/strict';
import {validateStaticGlb} from '../apps/web/src/lib/static-glb.ts';
import {nominalBody,fitNominalBody,toDisplay} from '../apps/web/src/lib/body-kinematics.ts';
function fixture(alter=()=>{},binaryAlter=()=>{}){
 const data=Buffer.alloc(44);
 [0,0,0,1,0,0,0,1,0].forEach((v,i)=>data.writeFloatLE(v,4*i));
 [0,1,2].forEach((v,i)=>data.writeUInt16LE(v,36+i*2));binaryAlter(data);
 const g={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
 buffers:[{byteLength:42}],bufferViews:[{buffer:0,byteLength:36,target:34962},{buffer:0,byteOffset:36,byteLength:6,target:34963}],
 accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]},{bufferView:1,componentType:5123,count:3,type:'SCALAR'}]};
 alter(g);
 let j=Buffer.from(JSON.stringify(g));j=Buffer.concat([j,Buffer.alloc((4-j.length%4)%4,32)]);
 const h=Buffer.alloc(20);h.writeUInt32LE(0x46546c67,0);h.writeUInt32LE(2,4);h.writeUInt32LE(20+j.length+8+data.length,8);h.writeUInt32LE(j.length,12);h.writeUInt32LE(0x4e4f534a,16);
 const bin=Buffer.alloc(8);bin.writeUInt32LE(data.length,0);bin.writeUInt32LE(0x004e4942,4);
 return Uint8Array.from(Buffer.concat([h,j,bin,data])).buffer;
}
test('static GLB admits actual bounded triangle, not placeholder geometry',()=>assert.deepEqual(validateStaticGlb(fixture()),{vertices:3,triangles:1}));
test('reject external references, textures/extensions, node graphs, oversized accessors, overlaps',()=>{
 for(const bad of [g=>g.buffers[0].uri='https://example.invalid/mesh.bin',g=>g.images=[{uri:'x'}],g=>g.extensionsUsed=['KHR_draco_mesh_compression'],g=>g.nodes[0].children=[0],g=>g.accessors[0].count=1000000,g=>g.bufferViews[1].byteOffset=0,g=>g.accessors[0].sparse={count:1},g=>g.nodes[0].matrix=new Array(16).fill(1),g=>g.meshes[0].primitives[0].targets=[{POSITION:0}]]){
  assert.throws(()=>validateStaticGlb(fixture(bad)));
 }
});
test('reject binary index/float/size inconsistency independently of JSON bounds',()=>{
 assert.throws(()=>validateStaticGlb(fixture(()=>{},b=>b.writeUInt16LE(3,40))));
 assert.throws(()=>validateStaticGlb(fixture(()=>{},b=>b.writeFloatLE(NaN,0))));
 assert.throws(()=>validateStaticGlb(fixture(()=>{},b=>b.writeFloatLE(2,0))));
 assert.throws(()=>validateStaticGlb(fixture().slice(0,-1)));
});
test('link rotation remains the composed source frame; visual bounds expand view fit only',()=>{
 const body=nominalBody({links:[{id:'root'},{id:'child'}],joints:[{id:'j',parent_link:'root',child_link:'child',joint_type:'FIXED',origin_xyz_m:[1,0,0],origin_rpy_rad:[0,0,Math.PI/2]}]});
 const link=body.links.find(x=>x.id==='child');
 assert.ok(Math.abs(link.rotation[2]-Math.SQRT1_2)<1e-10);
 assert.ok(Math.abs(link.rotation[3]-Math.SQRT1_2)<1e-10);
 assert.deepEqual(link.position,[1,0,0]);
 const f=fitNominalBody(body,[[3,0,0],[-1,0,0]]);
 assert.deepEqual(f.center,[1,0,0]);assert.equal(f.scale,.5);
 assert.deepEqual(toDisplay([3,0,0],f),[1,0,0]);
 assert.equal(body.physicalPoseVerified,false);
});

test('optional opaque uniform material is admitted without allowing texture or shader features',()=>{
 const material={pbrMetallicRoughness:{baseColorFactor:[.4,.5,.6,1],metallicFactor:0,roughnessFactor:.8}};
 const add=g=>{g.materials=[structuredClone(material)];g.meshes[0].primitives[0].material=0;};
 assert.deepEqual(validateStaticGlb(fixture(add)),{vertices:3,triangles:1});
 for(const change of [g=>g.materials[0].pbrMetallicRoughness.baseColorTexture={index:0},g=>g.materials[0].extensions={},g=>g.materials[0].pbrMetallicRoughness.baseColorFactor[3]=.5,g=>g.meshes[0].primitives[0].material=1,g=>g.materials[0].pbrMetallicRoughness.roughnessFactor=2]){
  assert.throws(()=>validateStaticGlb(fixture(g=>{add(g);change(g);})));
 }
});
