/** View-space camera math only. No source geometry or physical pose mutation. */
import type {Vec3} from './body-kinematics';
export type BodyView = 'isometric'|'front'|'side'|'top';
export const BODY_VIEWS: ReadonlyArray<{id:BodyView;label:string;hint:string}> = [
 {id:'isometric',label:'Isometrica',hint:'Vista prospettica del riferimento locale'},
 {id:'front',label:'Frontale +X',hint:'Osserva lungo -X locale'},
 {id:'side',label:'Laterale +Y',hint:'Osserva lungo -Y locale'},
 {id:'top',label:'Superiore +Z',hint:'Osserva quasi lungo -Z locale'},
];
export const BODY_FOV_DEG=45;
export const BODY_FIT_FILL=.78;
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=(v:Vec3):Vec3=>{const n=Math.hypot(...v);return [v[0]/n,v[1]/n,v[2]/n];};
export function bodyViewBasis(view:BodyView){
 // OrbitControls uses local Z-up; keep top just off its singular pole.
 const directions:Record<BodyView,Vec3>={isometric:[1,-1,.55],front:[1,0,0],side:[0,1,0],top:[0,-.00001,1]};
 const back=unit(directions[view]),right=unit(cross([0,0,1],back)),up=unit(cross(back,right));
 return {back,right,up};
}
/** Fit projected points (already display-normalized) with depth-aware margins.
 * Fit both width and height, not the longest world-space dimension alone.
 */
export function bodyCameraFit(points:readonly Vec3[],view:BodyView,aspect:number){
 const {back,right,up}=bodyViewBasis(view);
 const a=Number.isFinite(aspect)&&aspect>0?Math.max(.01,Math.min(100,aspect)):1;
 const tanV=Math.tan(BODY_FOV_DEG*Math.PI/360)*BODY_FIT_FILL,tanH=tanV*a;
 // Reserve display-space marker/segment padding even for coincident frames.
 const padding=.09;
 let distance=1.1;
 for(const p of points){
  if(!p.every(Number.isFinite))continue;
  const depth=dot(p,back);
  distance=Math.max(distance,depth+.25,
   depth+padding+(Math.abs(dot(p,right))+padding)/tanH,
   depth+padding+(Math.abs(dot(p,up))+padding)/tanV);
 }
 return {position:back.map(x=>x*distance) as Vec3,distance,right,up,back};
}
