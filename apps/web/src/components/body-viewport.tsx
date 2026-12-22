'use client';

import { Canvas,useFrame,useThree,type ThreeEvent } from '@react-three/fiber';
import { Component,useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode } from 'react';
import { PerspectiveCamera,Quaternion,Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { nominalBody,fitNominalBody,toDisplay,type Vec3,type NominalInput } from '@/lib/body-kinematics';
import { BODY_FOV_DEG,BODY_VIEWS,bodyCameraFit,type BodyView } from '@/lib/body-camera';
import {useBodyVisualAssets,VisualAssetControls,BodyMeshes,type VisualAssetSource} from './body-visual-assets';

const CAMERA={position:[3,-3,2] as Vec3,fov:BODY_FOV_DEG,near:.01,far:2000,up:[0,0,1] as Vec3};
const GL={antialias:true,powerPreference:'low-power' as const};
const MAX_LABELS=48;
const buttonStyle='rounded-md border border-line px-2.5 py-1.5 text-xs text-slate-200 transition-colors hover:border-mint/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-mint disabled:opacity-40';

/** Shared view-only renderer. Controls mutate camera, never model or robot. */
class ViewportBoundary extends Component<{children:ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){return this.state.failed?<div className="grid h-full place-items-center p-6 text-xs text-muted">WebGL non disponibile. La topologia testuale resta accessibile.</div>:this.props.children;}
}
type ViewRequest={view:BodyView;sequence:number};
function CameraRig({points,request}:{points:readonly Vec3[];request:ViewRequest}){
 const {camera,gl,invalidate,size}=useThree();
 const controls=useRef<OrbitControls|null>(null);
 useLayoutEffect(()=>{
  camera.up.set(0,0,1);
  const instance=new OrbitControls(camera,gl.domElement);
  instance.enableDamping=false;
  instance.enableRotate=true;instance.enableZoom=true;instance.enablePan=true;
  instance.screenSpacePanning=true;
  instance.minDistance=.15;instance.maxDistance=1500;
  const requestFrame=()=>invalidate();
  instance.addEventListener('change',requestFrame);
  controls.current=instance;
  return ()=>{controls.current=null;instance.removeEventListener('change',requestFrame);instance.dispose();};
 },[camera,gl,invalidate]);
 useLayoutEffect(()=>{
  const instance=controls.current;
  if(!instance||!(camera instanceof PerspectiveCamera)||!size.width||!size.height)return;
  const fit=bodyCameraFit(points,request.view,size.width/size.height);
  camera.position.set(...fit.position);
  camera.up.set(0,0,1);camera.zoom=1;
  camera.updateProjectionMatrix();
  instance.target.set(0,0,0);
  instance.update();invalidate();
 },[camera,invalidate,points,request,size.width,size.height]);
 return null;
}

function pick(e:ThreeEvent<MouseEvent>,joint:string|null,select:(joint:string|null)=>void){
 // A drag to rotate/pan is not a joint selection.
 if(e.delta>5)return;
 e.stopPropagation();select(joint);
}
function Bone({from,to,jointId,selected,onSelect}:{from:Vec3;to:Vec3;jointId:string;selected:boolean;onSelect:(j:string|null)=>void}){
 const a=new Vector3(...from),b=new Vector3(...to),delta=b.clone().sub(a),length=delta.length();
 if(length<1e-7)return null;
 const q=new Quaternion().setFromUnitVectors(new Vector3(0,1,0),delta.normalize());
 const radius=selected ? .026 : .018;
 return <mesh position={a.add(b).multiplyScalar(.5)} quaternion={q} onClick={e=>pick(e,jointId,onSelect)}>
  <cylinderGeometry args={[radius,radius,length,10]}/>
  <meshStandardMaterial color={selected?'#ffbe72':'#79bfc9'} emissive={selected?'#8c4618':'#000000'} emissiveIntensity={selected ? .55 : 0} roughness={.65}/>
 </mesh>;
}
type DisplayLink={id:string;position:Vec3;jointId:string|null};
function ProjectedLabels({links,nodes,enabled}:{links:DisplayLink[];nodes:Map<string,HTMLSpanElement>;enabled:boolean}){
 const {invalidate}=useThree();
 useEffect(()=>{invalidate();return ()=>{for(const node of nodes.values())node.style.visibility='hidden';};},[links,nodes,enabled,invalidate]);
 useFrame(({camera,size})=>{
  if(!enabled)return;
  camera.updateMatrixWorld();
  const occupied:{x:number;y:number}[]=[];
  const vector=new Vector3();
  for(const link of links){
   const node=nodes.get(link.id);
   if(!node)continue;
   vector.set(...link.position).project(camera);
   const x=(vector.x+1)*size.width/2+8,y=(1-vector.y)*size.height/2-13;
   // Fixed budget and conservative overlap suppression; labels are optional,
   // not a complete topology list or a physical/occlusion claim.
   const visible=Number.isFinite(x)&&Number.isFinite(y)&&vector.z>=-1&&vector.z<=1
    &&x>=0&&y>=0&&x+Math.min(156,size.width*.48)<=size.width&&y+20<=size.height
    &&!occupied.some(p=>Math.abs(p.x-x)<160&&Math.abs(p.y-y)<22);
   node.style.visibility=visible?'visible':'hidden';
   if(visible){node.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px)';occupied.push({x,y});}
  }
 });
 return null;
}
export default function BodyViewport({model,selectedJoint=null,onSelectJoint,assetSource}:{model:(NominalInput & {model_id?:string})|null;selectedJoint?:string|null;onSelectJoint?:(joint:string|null)=>void;assetSource?:VisualAssetSource}){
 const body=useMemo(()=>nominalBody(model),[model]);
 const assets=useBodyVisualAssets(assetSource,body);
 const assetPoints=useMemo(()=>assets.state?.meshes.flatMap(m=>m.points)??[],[assets.state]);
 const fit=useMemo(()=>fitNominalBody(body,assetPoints),[body,assetPoints]);
 const [request,setRequest]=useState<ViewRequest>({view:'isometric',sequence:0});
 const [showLabels,setShowLabels]=useState(false);
 const [showSkeleton,setShowSkeleton]=useState(true);
 const nodes=useRef(new Map<string,HTMLSpanElement>()).current;
 const links=useMemo(()=>{
  const byChild=new Map(body.bones.map(b=>[b.childLink,b.jointId]));
  return body.links.map(link=>({id:link.id,position:toDisplay(link.position,fit),jointId:byChild.get(link.id)??null}));
 },[body,fit]);
 const points=useMemo(()=>[...links.map(l=>l.position),...assetPoints.map(p=>toDisplay(p,fit))],[links,assetPoints,fit]);
 const selected=selectedJoint&&model?.joints.some(j=>j.id===selectedJoint)?selectedJoint:null;
 const selectedBone=body.bones.find(b=>b.jointId===selected);
 const labels=useMemo(()=>[...links].sort((a,b)=>Number(b.jointId===selected&&selected!==null)-Number(a.jointId===selected&&selected!==null)).slice(0,MAX_LABELS),[links,selected]);
 const show=(body.state==='nominal'||body.state==='partial')&&body.bones.length>0;
 const select=(joint:string|null)=>{if(joint===null||model?.joints.some(j=>j.id===joint))onSelectJoint?.(joint);};
 const choose=(view:BodyView)=>setRequest(prev=>({view,sequence:prev.sequence+1}));
 return <div className="space-y-3">
  {assetSource&&show&&<VisualAssetControls source={assetSource} state={assets.state} requested={assets.requested} onChange={assets.setRequested}/>}
  {show&&<div className="space-y-2 rounded-xl border border-line bg-[#0d1822] p-3">
   <div role="group" aria-label="Viste del modello nominale" className="flex flex-wrap items-center gap-2">
    {BODY_VIEWS.map(v=><button key={v.id} type="button" title={v.hint} onClick={()=>choose(v.id)} className={buttonStyle}>{v.label}</button>)}
    <button type="button" className={buttonStyle} onClick={()=>choose(request.view)}>Reinquadra</button>
    {assets.state?.meshes.length? <label className="inline-flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={showSkeleton} onChange={e=>setShowSkeleton(e.target.checked)}/> Scheletro</label>:null}
    <label className="ml-auto inline-flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={showLabels} onChange={e=>setShowLabels(e.target.checked)}/> Nomi link</label>
   </div>
   <p className="text-[11px] leading-5 text-muted">Trascina per ruotare · rotella/pinch per zoom · tasto destro o Shift + trascina per spostare. Le viste seguono gli assi locali, non un fronte fisico verificato.</p>
  </div>}
  <div className="relative h-[360px] overflow-hidden rounded-xl bg-[#0a121b] sm:h-[clamp(420px,58vh,660px)]">
   {show?<ViewportBoundary key={model?.model_id}>
    <Canvas frameloop="demand" dpr={[1,1.5]} camera={CAMERA} gl={GL} style={{touchAction:'none'}} fallback={<div className="grid h-full place-items-center text-xs text-muted">WebGL non disponibile.</div>}>
     <CameraRig points={points} request={request}/>
     <color attach="background" args={['#0a121b']}/>
     <ambientLight intensity={1.2}/><directionalLight position={[2,-2,4]} intensity={1.5}/>
     <axesHelper args={[.45]} position={links.find(l=>l.id===body.root)?.position??[0,0,0]}/>
     <BodyMeshes state={assets.state} fit={fit} onSelect={select}/>
     {(showSkeleton||!assets.state?.meshes.length)&&body.bones.map(b=><Bone key={b.jointId} jointId={b.jointId} from={toDisplay(b.from,fit)} to={toDisplay(b.to,fit)} selected={b.jointId===selected} onSelect={select}/>)}
     {(showSkeleton||!assets.state?.meshes.length)&&links.map(link=>{
      const highlighted=selected!==null&&link.jointId===selected;
      return <mesh key={link.id} position={link.position} onClick={e=>pick(e,link.jointId,select)}>
       <sphereGeometry args={[highlighted ? .065 : .037,12,8]}/><meshStandardMaterial color={highlighted?'#ffbe72':link.id===body.root?'#63e5c0':'#f3bf72'} emissive={highlighted?'#a35a20':'#000000'} emissiveIntensity={highlighted ? .7 : 0}/>
      </mesh>;
     })}
     <ProjectedLabels links={labels} nodes={nodes} enabled={showLabels}/>
    </Canvas>
   </ViewportBoundary>:<div className="grid h-full place-items-center p-8 text-center text-xs text-muted">{body.reason??'Nessuna catena con trasformazioni nominali sufficienti. Nessuna geometria inventata.'}</div>}
   {show&&showLabels&&<div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">{labels.map(l=><span key={l.id} ref={node=>{if(node)nodes.set(l.id,node);else nodes.delete(l.id);}} title={l.id} className="absolute left-0 top-0 max-w-[156px] truncate rounded border border-line bg-[#0b141de9] px-1.5 py-0.5 font-mono text-[10px] text-slate-200" style={{visibility:'hidden',maxWidth:'min(156px,48%)'}}>{l.id}</span>)}</div>}
   <div className="pointer-events-none absolute left-3 top-3 rounded-lg border border-line bg-[#0b141de9] px-3 py-2 text-[11px] text-slate-200">RIFERIMENTO NOMINALE · NON POSA FISICA</div>
  </div>
  {model&&model.joints.length>0&&onSelectJoint&&<div className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-3 text-xs">
   <label className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-muted">Articolazione
    <select aria-label="Seleziona articolazione nominale" value={selected??''} onChange={e=>select(e.target.value||null)} className="min-w-0 max-w-full flex-1 rounded border border-line bg-[#0a141d] px-2 py-1.5 text-slate-100">
     <option value="">Nessuna selezione</option>
     {model.joints.map(j=><option key={j.id} value={j.id}>{j.id}</option>)}
    </select>
   </label>
   {selected&&<span className="break-all text-amber">{selectedBone?'Origine nominale evidenziata':'Trasformazione non risolta'}</span>}
  </div>}
  <div className="rounded-lg border border-line px-4 py-3 text-xs leading-5 text-slate-300">
   <strong>{body.bones.length}/{body.declaredJoints} trasformazioni proiettate</strong> · {body.declaredJoints-body.bones.length} non risolte
   <p className="mt-1 text-muted">Origine matematica, zero cinematico di riferimento (non verifica dei limiti), scala adattata alla vista. Punti e segmenti rappresentano le origini dei frame. Le mesh eventualmente caricate sono riferimenti visuali, non collisioni o posizione fisica.</p>
   {showLabels&&show&&<p className="mt-1 text-muted">Etichette: massimo {MAX_LABELS}, sovrapposizioni nascoste. La topologia dichiarata resta completa nell'inventario.</p>}
   {body.omitted.length>0&&<details className="mt-2"><summary className="cursor-pointer text-amber">Trasformazioni non disponibili</summary><ul className="mt-2 max-h-32 overflow-auto space-y-1">{body.omitted.map(x=><li key={x.jointId} className="break-all">{x.jointId}: {x.reason.replaceAll('_',' ')}</li>)}</ul></details>}
   {body.state==='invalid'&&<p className="text-amber">Topologia non rappresentabile: {body.reason}.</p>}
  </div>
 </div>;
}
