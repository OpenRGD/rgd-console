'use client';
import {useEffect,useState} from 'react';
import {Box3,Euler,Matrix4,Mesh,Quaternion,Vector3,type Object3D} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import type {ThreeEvent} from '@react-three/fiber';
import type {NominalBody,Vec3,fitNominalBody} from '@/lib/body-kinematics';
import {parseVisualJson} from '@/lib/visual-json';
import {validateStaticGlb,MAX_STATIC_GLB_BYTES} from '@/lib/static-glb';
import {Pill} from './ui';

export type VisualAssetSource={robotId:string;modelId:string;sourceDigest:string;scopeKey:string};
type Row={asset_id:string;link_id:string;role:string;media_format:string;sha256:string;size_bytes:number;origin_xyz_m:Vec3;origin_rpy_rad:Vec3;mesh_scale_xyz:Vec3;provenance:string;license_id:string;attribution_ref?:string};
type Manifest={schema_version:string;evidence_class:string;source_profile_ref:string;coordinate_frame:{up_axis:string;forward_axis:string;linear_unit:string;angular_unit:string};assets:Row[];attribution?:{id:string;name:string;license:string;source:string;modifications?:string}[]};
type LoadedMesh={row:Row;scene:Object3D;transform:Matrix4;points:Vec3[];jointId:string|null};
type AssetState={scope:string;status:'loading'|'ready'|'absent'|'error';meshes:LoadedMesh[];skipped:string[];evidence:string|null;manifestDigest:string|null;credits:string[]};
const initial=(scope:string,status:AssetState['status']):AssetState=>({scope,status,meshes:[],skipped:[],evidence:null,manifestDigest:null,credits:[]});
const MAX_MESHES=32,MAX_TOTAL_BYTES=8*1024*1024,MAX_VERTICES=240_000,MAX_TRIANGLES=300_000;
const digest=(s:unknown):s is string=>typeof s==='string'&&/^sha256:[a-f0-9]{64}(?![\s\S])/.test(s);
const vec=(x:unknown,max:number,positive=false):x is Vec3=>Array.isArray(x)&&x.length===3&&x.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=max&&(!positive||n>0));
function need(ok:unknown,msg='Asset non verificabile.'):asserts ok{if(!ok)throw new Error(msg);}
async function readBounded(res:Response,limit:number,signal:AbortSignal){
 need(res.ok&&res.body,'Archivio visuale non disponibile.');
 const reader=res.body.getReader(),chunks:Uint8Array[]=[];let total=0;
 try{while(true){signal.throwIfAborted();const {value,done}=await reader.read();if(done)break;total+=value.byteLength;need(total<=limit,'Asset oltre il budget.');chunks.push(value);}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 const data=new Uint8Array(total);let at=0;for(const x of chunks){data.set(x,at);at+=x.length;}
 return data;
}
async function sha(b:Uint8Array):Promise<string>{
 need(globalThis.crypto?.subtle,'SHA-256 locale non disponibile.');
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',Uint8Array.from(b).buffer));
 return 'sha256:'+Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('');
}
function dispose(scene:Object3D){
 scene.traverse(o=>{if(o instanceof Mesh){o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();}});
}
function placement(frame:NominalBody['links'][number],row:Row){
 const q=new Quaternion().setFromEuler(new Euler(...row.origin_rpy_rad,'ZYX'));
 return new Matrix4().compose(new Vector3(...frame.position),new Quaternion(...frame.rotation),new Vector3(1,1,1))
  .multiply(new Matrix4().compose(new Vector3(...row.origin_xyz_m),q,new Vector3(...row.mesh_scale_xyz)))
  // Explicit preview convention: glTF Y-up -> model Z-up / X-forward.
  .multiply(new Matrix4().makeRotationX(Math.PI/2));
}
function bounds(scene:Object3D,transform:Matrix4):Vec3[]{
 scene.updateMatrixWorld(true);
 const b=new Box3().setFromObject(scene).applyMatrix4(transform);
 need(!b.isEmpty()&&[...b.min.toArray(),...b.max.toArray()].every(n=>Number.isFinite(n)&&Math.abs(n)<=1_000_000),'Geometria oltre il budget.');
 const result:Vec3[]=[];for(const x of [b.min.x,b.max.x])for(const y of [b.min.y,b.max.y])for(const z of [b.min.z,b.max.z])result.push([x,y,z]);return result;
}
function endpoint(source:VisualAssetSource,asset?:string){
 return '/api/v1/robots/'+encodeURIComponent(source.robotId)+'/visual-assets'+(asset?'/'+encodeURIComponent(asset):'')+'?'+new URLSearchParams({source_sha256:source.sourceDigest});
}
async function collect(source:VisualAssetSource,body:NominalBody,signal:AbortSignal,owned:LoadedMesh[]):Promise<AssetState>{
 const response=await fetch(endpoint(source),{cache:'no-store',signal,redirect:'error'});
 const raw=await readBounded(response,3*1024*1024,signal);
 const v=parseVisualJson(new TextDecoder('utf-8',{fatal:true}).decode(raw),3*1024*1024) as Record<string,unknown>;
 need(v&&v.schema_version==='console.visual-assets.v0.1-candidate'&&v.model_id===source.modelId&&v.source_sha256===source.sourceDigest&&v.physical_pose_verified===false&&v.canonical_integrity_verified===false&&v.actuation_enabled===false,'Ambito visuale non corrispondente.');
 if(v.status==='not_declared'){need(v.manifest_json===null&&v.manifest_sha256===null);return initial(source.scopeKey,'absent');}
 need(v.status==='archive_verified_candidate'&&typeof v.manifest_json==='string'&&digest(v.manifest_sha256));
 const bytes=new TextEncoder().encode(v.manifest_json);
 need(bytes.length<=1024*1024&&await sha(bytes)===v.manifest_sha256,'Digest manifest visuale non corrispondente.');
 const manifest=parseVisualJson(v.manifest_json,1024*1024) as Manifest;
 need(manifest&&manifest.schema_version==='rgd.visual-assets.v0.1-candidate'&&['UPSTREAM_MODEL_REFERENCE_UNVERIFIED','AS_BUILT_OVERLAY_OPERATOR_REPORTED_UNVERIFIED'].includes(manifest.evidence_class)&&Array.isArray(manifest.assets)&&manifest.assets.length<=128);
 const state=initial(source.scopeKey,'ready');state.evidence=manifest.evidence_class;state.manifestDigest=v.manifest_sha256;
 state.credits=(manifest.attribution??[]).map(c=>c.name+' · '+c.license+' · '+c.source+(c.modifications?' · '+c.modifications:''));
 if(manifest.coordinate_frame?.up_axis!=='Z_UP'||manifest.coordinate_frame?.forward_axis!=='X_FORWARD'||manifest.coordinate_frame?.linear_unit!=='m'||manifest.coordinate_frame?.angular_unit!=='rad'){
  state.skipped.push('Sistema di coordinate non supportato da questo profilo.');return state;
 }
 const ids=new Set<string>(),frames=new Map(body.links.map(l=>[l.id,l]));
 let bytesUsed=0,vertices=0,triangles=0,requests=0;
 for(const row of manifest.assets){
  signal.throwIfAborted();
  need(row&&typeof row.asset_id==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,79}(?![\s\S])/.test(row.asset_id)&&!ids.has(row.asset_id));ids.add(row.asset_id);
  if(row.role!=='visual_runtime'||row.media_format!=='glb')continue;
  const frame=frames.get(row.link_id);
  if(!frame){state.skipped.push(row.asset_id+': frame nominale non disponibile.');continue;}
  if(!vec(row.origin_xyz_m,10_000)||!vec(row.origin_rpy_rad,1000)||!vec(row.mesh_scale_xyz,1000,true)){
   state.skipped.push(row.asset_id+': trasformazione oltre il budget.');continue;
  }
  need(digest(row.sha256)&&Number.isSafeInteger(row.size_bytes)&&row.size_bytes>0&&typeof row.license_id==='string'&&row.license_id.length>0);
  if(row.size_bytes>MAX_STATIC_GLB_BYTES||bytesUsed+row.size_bytes>MAX_TOTAL_BYTES||requests>=MAX_MESHES){state.skipped.push(row.asset_id+': budget di anteprima superato.');continue;}
  requests++;bytesUsed+=row.size_bytes;
  const res=await fetch(endpoint(source,row.asset_id),{cache:'no-store',signal,redirect:'error'});
  need(res.headers.get('x-openrgd-source-sha256')===source.sourceDigest&&res.headers.get('x-openrgd-asset-sha256')===row.sha256&&res.headers.get('content-type')?.split(';')[0]==='model/gltf-binary','Asset di una fonte diversa o non verificabile.');
  const raw=await readBounded(res,MAX_STATIC_GLB_BYTES,signal);
  need(raw.byteLength===row.size_bytes&&await sha(raw)===row.sha256,'Digest del GLB non corrispondente.');
  signal.throwIfAborted();
  const buffer=Uint8Array.from(raw).buffer;
  let info;
  try{info=validateStaticGlb(buffer);}catch{state.skipped.push(row.asset_id+': GLB fuori dal profilo statico.');continue;}
  if(vertices+info.vertices>MAX_VERTICES||triangles+info.triangles>MAX_TRIANGLES){state.skipped.push(row.asset_id+': budget geometrico superato.');continue;}
  // Actual standard loader consumes the exact checked buffer, not an URL.
  // The strict profile contains no textures, extension, external URI or
  // graph capable of requesting additional resources.
  let scene:Object3D|null=null;
  try{
   scene=(await new GLTFLoader().parseAsync(buffer,'')).scene;
   signal.throwIfAborted();
   const meshes:Mesh[]=[];scene.traverse(o=>{if(o instanceof Mesh)meshes.push(o);});
   need(meshes.length===1&&meshes[0].geometry.getAttribute('position').count===info.vertices);
   if(!meshes[0].geometry.getAttribute('normal'))meshes[0].geometry.computeVertexNormals();
   const transform=placement(frame,row),points=bounds(scene,transform);
   const item={row,scene,transform,points,jointId:body.bones.find(x=>x.childLink===row.link_id)?.jointId??null};
   owned.push(item);state.meshes.push(item);scene=null;vertices+=info.vertices;triangles+=info.triangles;
  }catch{if(scene)dispose(scene);signal.throwIfAborted();state.skipped.push(row.asset_id+': caricamento GLB non riuscito.');}
 }
 return state;
}
export function useBodyVisualAssets(source:VisualAssetSource|undefined,body:NominalBody){
 const [requested,setRequested]=useState(false);
 const [state,setState]=useState<AssetState|null>(null);
 const scope=source?.scopeKey;
 useEffect(()=>{
  if(!requested||!source){setState(null);return;}
  const controller=new AbortController(),owned:LoadedMesh[]=[];
  setState(initial(source.scopeKey,'loading'));
  void collect(source,body,controller.signal,owned).then(result=>{
   if(!controller.signal.aborted)setState(result);
  }).catch(()=>{
   for(const a of owned.splice(0))dispose(a.scene);
   if(!controller.signal.aborted)setState(initial(source.scopeKey,'error'));
  });
  return()=>{controller.abort();for(const a of owned.splice(0))dispose(a.scene);};
 },[requested,scope,body]); // scope commits the full selected robot and model archive
 const visible=requested&&state?.scope===scope?state:null;
 return {state:visible,requested,setRequested};
}
export function VisualAssetControls({source,state,requested,onChange}:{source:VisualAssetSource;state:AssetState|null;requested:boolean;onChange:(v:boolean)=>void}){
 return <div data-testid="body-visual-assets" data-source-digest={source.sourceDigest} data-mesh-count={state?.meshes.length??0} data-status={state?.status??'idle'} className="space-y-2 rounded-lg border border-line p-3 text-xs">
  <div className="flex flex-wrap items-center justify-between gap-2"><strong>Geometria visuale · GLB</strong><label className="flex items-center gap-2 text-slate-200"><input type="checkbox" checked={requested} onChange={e=>onChange(e.target.checked)}/> Mostra mesh GLB</label></div>
  <p className="text-muted">Asset dell'archivio selezionato, riferimento nominale. Anteprima statica senza texture; nessuna verifica fisica o collisione.</p>
  {state?.status==='loading'?<p role="status">Verifica e caricamento degli asset…</p>:state?.status==='absent'?<p role="status">Nessun manifest visuale dichiarato; rimane lo scheletro nominale.</p>:state?.status==='error'?<p role="alert" className="text-amber">Asset non verificabili; rimane lo scheletro nominale.</p>:state?.status==='ready'?<>
   <div className="flex flex-wrap gap-2"><Pill tone={state.meshes.length?'mint':'amber'}>{state.meshes.length} mesh caricate</Pill><Pill tone="neutral">{state.evidence==='AS_BUILT_OVERLAY_OPERATOR_REPORTED_UNVERIFIED'?'As-built dichiarato · non verificato':'Riferimento sorgente · non verificato'}</Pill></div>
   {state.skipped.length>0&&<details><summary className="text-amber">{state.skipped.length} asset non rappresentati</summary><ul className="mt-2 max-h-40 overflow-auto space-y-1">{state.skipped.map((s,i)=><li key={i}>{s}</li>)}</ul></details>}
   <details><summary>Provenienza e licenze</summary><p className="mt-2 break-all text-muted">{state.manifestDigest}</p>{state.meshes.map(m=><p key={m.row.asset_id} className="mt-1 break-all">{m.row.asset_id} · {m.row.link_id} · {m.row.provenance} · {m.row.license_id}</p>)}{state.credits.map((x,i)=><p key={i} className="mt-1 break-all text-muted">{x}</p>)}</details>
  </>:null}
 </div>;
}
export function BodyMeshes({state,fit,onSelect}:{state:AssetState|null;fit:ReturnType<typeof fitNominalBody>;onSelect:(joint:string|null)=>void}){
 return <>{state?.meshes.map(m=>{
  const matrix=new Matrix4().makeScale(fit.scale,fit.scale,fit.scale).multiply(new Matrix4().makeTranslation(-fit.center[0],-fit.center[1],-fit.center[2])).multiply(m.transform);
  return <group key={m.row.asset_id} matrix={matrix} matrixAutoUpdate={false} onClick={(e:ThreeEvent<MouseEvent>)=>{if(e.delta<=5){e.stopPropagation();onSelect(m.jointId);}}}><primitive object={m.scene} dispose={null}/></group>;
 })}</>;
}
