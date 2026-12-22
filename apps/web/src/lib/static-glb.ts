/** Deliberately narrow static GLB 2.0 preview profile. Not a general glTF
 * parser, CAD converter or collision/physical geometry validator. Verify the
 * packed geometry bounds before giving the exact buffer to Three GLTFLoader.
 */
import {parseVisualJson} from './visual-json.ts';

export const MAX_STATIC_GLB_BYTES=2*1024*1024;
export const MAX_STATIC_VERTICES=60_000;
export const MAX_STATIC_TRIANGLES=100_000;
type Obj=Record<string,unknown>;
export type StaticGlbInfo={vertices:number;triangles:number};
const bad=()=>{throw new Error('GLB non compatibile con il profilo statico limitato.');};
const obj=(x:unknown):Obj=>x&&typeof x==='object'&&!Array.isArray(x)?x as Obj:bad() as never;
function keys(x:unknown,allowed:string[],required:string[]=[]):Obj{
 const o=obj(x);
 if(Object.keys(o).some(k=>!allowed.includes(k))||required.some(k=>!Object.prototype.hasOwnProperty.call(o,k)))bad();
 return o;
}
function list(x:unknown,max:number):unknown[]{if(!Array.isArray(x)||x.length<1||x.length>max)bad();return x as unknown[];}
function int(x:unknown,min:number,max:number):number{if(typeof x!=='number'||!Number.isSafeInteger(x)||x<min||x>max)bad();return x as number;}
function str(x:unknown){if(x!==undefined&&(typeof x!=='string'||x.length>512))bad();}
function vector(x:unknown,n:number){if(!Array.isArray(x)||x.length!==n||x.some(a=>typeof a!=='number'||!Number.isFinite(a)||Math.abs(a)>10_000))bad();return x as number[];}
type View={start:number;length:number;target:unknown};
type Accessor={view:number;start:number;count:number;component:number;type:string;length:number;low?:number[];high?:number[]};

export function validateStaticGlb(raw:ArrayBuffer):StaticGlbInfo{
 if(raw.byteLength<28||raw.byteLength>MAX_STATIC_GLB_BYTES)bad();
 const d=new DataView(raw),u=(p:number)=>d.getUint32(p,true);
 if(u(0)!==0x46546c67||u(4)!==2||u(8)!==raw.byteLength||u(16)!==0x4e4f534a)bad();
 const n=u(12),end=20+n;
 if(n===0||n>256*1024||n%4!==0||end+8>raw.byteLength||u(end+4)!==0x004e4942||u(end)%4!==0||end+8+u(end)!==raw.byteLength)bad();
 const binStart=end+8,binSize=u(end);
 const json=parseVisualJson(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(raw,20,n)),256*1024);
 const g=keys(json,['asset','scene','scenes','nodes','meshes','buffers','bufferViews','accessors','materials'],['asset','scene','scenes','nodes','meshes','buffers','bufferViews','accessors']);
 const asset=keys(g.asset,['version','generator','copyright'],['version']);
 if(asset.version!=='2.0'||g.scene!==0)bad();str(asset.generator);str(asset.copyright);
 const scene=keys(list(g.scenes,1)[0],['nodes','name'],['nodes']);str(scene.name);
 if(JSON.stringify(scene.nodes)!=='[0]')bad();
 const node=keys(list(g.nodes,1)[0],['mesh','name'],['mesh']);str(node.name);if(node.mesh!==0)bad();
 const mesh=keys(list(g.meshes,1)[0],['primitives','name'],['primitives']);str(mesh.name);
 const prim=keys(list(mesh.primitives,1)[0],['attributes','indices','mode','material'],['attributes']);
 // Optional single opaque uniform material, no texture, extension or shader.
 if(g.materials!==undefined){
  if(prim.material!==0)bad();
  const material=keys(list(g.materials,1)[0],['name','pbrMetallicRoughness'],['pbrMetallicRoughness']);
  str(material.name);
  const pbr=keys(material.pbrMetallicRoughness,['baseColorFactor','metallicFactor','roughnessFactor'],['baseColorFactor']);
  const rgba=vector(pbr.baseColorFactor,4);
  if(rgba.some(v=>v<0||v>1)||rgba[3]!==1)bad();
  for(const name of ['metallicFactor','roughnessFactor']){
   const value=pbr[name];if(value!==undefined&&(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1))bad();
  }
 }else if(prim.material!==undefined)bad();
 if(prim.mode!==undefined&&prim.mode!==4)bad();
 const attrs=keys(prim.attributes,['POSITION','NORMAL'],['POSITION']);
 const buffer=keys(list(g.buffers,1)[0],['byteLength'],['byteLength']);
 const bytes=int(buffer.byteLength,1,binSize);
 if(binSize-bytes>3)bad();
 for(let i=bytes;i<binSize;i++)if(d.getUint8(binStart+i)!==0)bad();
 const views:View[]=list(g.bufferViews,3).map(v=>{
  const x=keys(v,['buffer','byteOffset','byteLength','target'],['buffer','byteLength']);
  if(x.buffer!==0||(x.target!==undefined&&x.target!==34962&&x.target!==34963))bad();
  const start=int(x.byteOffset??0,0,bytes-1),length=int(x.byteLength,1,bytes);
  if(start%4!==0||start+length>bytes)bad();
  return {start,length,target:x.target};
 });
 for(let i=0;i<views.length;i++)for(let j=i+1;j<views.length;j++){
  const a=views[i],b=views[j];if(a.start<b.start+b.length&&b.start<a.start+a.length)bad();
 }
 const accessors:Accessor[]=list(g.accessors,3).map(v=>{
  const a=keys(v,['bufferView','byteOffset','componentType','count','type','min','max','normalized'],['bufferView','componentType','count','type']);
  const view=int(a.bufferView,0,views.length-1),component=int(a.componentType,5121,5126);
  if(![5121,5123,5125,5126].includes(component)||(a.normalized!==undefined&&a.normalized!==false))bad();
  const type=a.type;if(type!=='VEC3'&&type!=='SCALAR')bad();
  const width=component===5121?1:component===5123?2:4,dimension=type==='VEC3'?3:1;
  const count=int(a.count,1,dimension===3?MAX_STATIC_VERTICES:MAX_STATIC_TRIANGLES*3);
  const offset=int(a.byteOffset??0,0,views[view].length-1),length=count*width*dimension;
  if((views[view].start+offset)%width!==0||offset+length>views[view].length)bad();
  const low=a.min===undefined?undefined:vector(a.min,dimension),high=a.max===undefined?undefined:vector(a.max,dimension);
  if(low&&high&&low.some((x,i)=>x>high[i]))bad();
  return {view,start:binStart+views[view].start+offset,count,component,type:type as string,length,low,high};
 });
 const position=int(attrs.POSITION,0,accessors.length-1),normal=attrs.NORMAL===undefined?null:int(attrs.NORMAL,0,accessors.length-1),indices=prim.indices===undefined?null:int(prim.indices,0,accessors.length-1);
 const used=[position,...(normal===null?[]:[normal]),...(indices===null?[]:[indices])];
 if(new Set(used).size!==used.length||used.length!==accessors.length||new Set(accessors.map(a=>a.view)).size!==views.length||views.length!==accessors.length)bad();
 const pos=accessors[position];
 if(pos.component!==5126||pos.type!=='VEC3'||pos.count<3||views[pos.view].target===34963||!pos.low||!pos.high)bad();
 for(let i=0;i<pos.count;i++)for(let j=0;j<3;j++){
  const value=d.getFloat32(pos.start+12*i+4*j,true);
  // Declared accessor bounds are not trusted as actual geometry.
  if(!Number.isFinite(value)||Math.abs(value)>10_000||value<pos.low![j]-1e-5||value>pos.high![j]+1e-5)bad();
 }
 if(normal!==null){
  const a=accessors[normal];
  if(a.component!==5126||a.type!=='VEC3'||a.count!==pos.count||views[a.view].target===34963)bad();
  for(let i=0;i<a.count;i++){const xyz=[0,1,2].map(j=>d.getFloat32(a.start+12*i+4*j,true));const length=Math.hypot(...xyz);if(!Number.isFinite(length)||length<.5||length>1.5)bad();}
 }
 const elements=indices===null?pos.count:accessors[indices].count;
 if(elements%3!==0||elements/3>MAX_STATIC_TRIANGLES)bad();
 if(indices!==null){
  const a=accessors[indices];if(a.type!=='SCALAR'||![5121,5123,5125].includes(a.component)||views[a.view].target===34962)bad();
  for(let i=0;i<a.count;i++){
   const index=a.component===5121?d.getUint8(a.start+i):a.component===5123?d.getUint16(a.start+2*i,true):d.getUint32(a.start+4*i,true);
   if(index>=pos.count)bad();
  }
 }
 return {vertices:pos.count,triangles:elements/3};
}
