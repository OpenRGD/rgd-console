import type { ImportedModel, RgdLink } from './contracts';
import { nominalBody, type NominalJointInput } from './body-kinematics.ts';
import { nominalRpy } from './model-metadata.ts';
import { matchingModel, validRobotRegistry } from './workspace-context.ts';
import { parseVisualJson } from './visual-json.ts';

export const MAX_REPORT=256*1024;
type Commitments={robot:string; model:string};

async function snapshot(path:string,signal:AbortSignal) {
  const response=await fetch(path,{method:'GET',cache:'no-store',redirect:'error',signal});
  return decodeResponse(response,4*1024*1024);
}

async function decodeResponse(response:Response,max:number) {
  if(response.status!==200||!response.body||Number(response.headers.get('content-length'))>max)throw new Error();
  const stream=response.body.getReader();
  const bytes=new Uint8Array(max);
  let length=0;
  try {
    while(true){
      const {done,value}=await stream.read();
      if(done)break;
      if(length+value.length>max)throw new Error();
      bytes.set(value,length);
      length+=value.length;
    }
  } finally { await stream.cancel(); }
  const raw=bytes.subarray(0,length);
  const digest=await crypto.subtle.digest('SHA-256',raw);
  const hash='sha256:'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  return {hash, value:parseVisualJson(new TextDecoder('utf-8',{fatal:true}).decode(raw),max)};
}

/** Re-read the same two local API responses. No file contents leave this browser. */
export async function compareFile(file:File,instance:string,model:ImportedModel,signal:AbortSignal) {
  if(file.size>MAX_REPORT||!/^instance-[0-9]{4,20}$/.test(instance))throw new Error();
  const raw=parseVisualJson(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()),MAX_REPORT);
  return compareSnapshot(raw,instance,model,signal);
}

/** Optional host-provisioned copy. No POST, client storage, or fallback to earlier data. */
export async function compareHost(instance:string,model:ImportedModel,signal:AbortSignal) {
  if(!/^instance-[0-9]{4,20}$/.test(instance))throw new Error();
  const response=await fetch('/api/v1/robots/'+encodeURIComponent(instance)+'/nominal-review',{
    method:'GET',cache:'no-store',redirect:'error',signal,headers:{'X-OpenRGD-Console':'nominal-review.v1'},
  });
  // Unconfigured, or an older API that only supports the manual file picker.
  if(response.status===204||response.status===404)return undefined;
  if(response.headers.get('content-type')?.split(';')[0]!=='application/json')throw new Error();
  const raw=await decodeResponse(response,MAX_REPORT);
  const review=await compareSnapshot(raw.value,instance,model,signal);
  return review?.view ? review : null;
}

async function compareSnapshot(raw:unknown,instance:string,model:ImportedModel,signal:AbortSignal) {
  const base='/api/v1/robots/'+encodeURIComponent(instance);
  const [robot,stored]=await Promise.all([snapshot(base,signal),snapshot(base+'/model',signal)]);
  const rows=[robot.value];
  if(!validRobotRegistry(rows)||rows[0].id!==instance||rows[0].rgd_model_id!==model.model_id ||
     rows[0].kind!=='physical'||rows[0].adapter_id!=='console.unbound.v1'||
     JSON.stringify(stored.value)!==JSON.stringify(model))return null;
  return readReview(raw,instance,model,{robot:robot.hash,model:stored.hash});
}

type Bound = {unit:'rad'|'m'; lower:number|null; upper:number|null};
export type ReviewJoint = NominalJointInput & {position:Bound|null; axis_xyz:number[]|null};
type Coverage = {links:number; joints:number; mass:number; origin_xyz_m:number;
  origin_rpy_rad:number; axis_xyz:number; position:number};
type Review = {
  status:'INTERPRETED_NOMINAL'|'PARTIAL'|'WITHHELD';
  integrity:'V1_MATCH'|'NO_MANIFEST'|'UNSEALED_OR_LEGACY'|null;
  layout:'DESCRIPTION_MAP'|'LEGACY_SPLIT'|'UNSUPPORTED'|null;
  diagnostics:string[];
  coverage:Coverage|null;
  view:{display_label:string|null; links:RgdLink[]; joints:ReviewJoint[]}|null;
};

function exact(x:object,fields:string) {
  const keys=fields.split(' ');
  return !!x && typeof x==='object' && Object.keys(x).length===keys.length &&
    keys.every(key=>Object.prototype.hasOwnProperty.call(x,key));
}
const count=(n:number, max=512)=>Number.isInteger(n)&&n>=0&&n<=max;
const known=(n:number|null)=>n===null||Number.isFinite(n);
// Core identifiers are printable strings of at most 256 Unicode code points.
const validText=(v:unknown)=>typeof v==='string' && v.length>0 && v===v.trim() &&
  [...v].length<=256 && !/[\p{C}\p{Zl}\p{Zp}]/u.test(v);

function validJoint(j:ReviewJoint):boolean {
  if(!exact(j,'id joint_type parent_link child_link axis_xyz origin_xyz_m origin_rpy_rad position') ||
     !validText(j.id) || !['REVOLUTE','CONTINUOUS','PRISMATIC','FIXED'].includes(j.joint_type??'') ||
     !nominalRpy(j.origin_xyz_m) || !nominalRpy(j.origin_rpy_rad))return false;
  if(j.joint_type==='FIXED')return j.position===null && j.axis_xyz===null;
  if(!nominalRpy(j.axis_xyz)?.some(n=>n!==0))return false;
  const p=j.position;
  if(p===null)return true;
  const unit=j.joint_type==='REVOLUTE'?'rad':j.joint_type==='PRISMATIC'?'m':null;
  return exact(p,'unit lower upper') && !!unit && p.unit===unit && known(p.lower) && known(p.upper)
    && (p.lower!==null||p.upper!==null) && (p.lower===null||p.upper===null||p.lower<=p.upper);
}

/** Accept only evidence bound to the current registry snapshot. Never hydrate an ImportedModel. */
export function readReview(raw:unknown, instance:string, model:ImportedModel, current:Commitments):Review|null {
  if(!raw || typeof raw!=='object' || !/^instance-[0-9]{4,20}$/.test(instance) ||
     !matchingModel(model,model.model_id))return null;
  const r=raw as Review & Record<string,unknown> & {stored?:{links:number;joints:number}};
  if(!exact(r,'schema core_commit instance_id model_id archive_sha256 model_response_sha256 robot_response_sha256 stored authority review_required status physical_pose_verified coverage integrity layout diagnostics view') ||
     !/^sha256:[a-f0-9]{64}$/.test(current.robot) || !/^sha256:[a-f0-9]{64}$/.test(current.model) ||
     r.robot_response_sha256!==current.robot || r.model_response_sha256!==current.model ||
     !r.stored || !exact(r.stored,'links joints') || r.schema!=='console.foundation-review.v0.1-candidate' ||
     r.core_commit!=='6eab1ded1f336e7e4b881f933f30db6143df0f4b' ||
     r.authority!=='SOURCE_ONLY' || r.review_required!==true || r.physical_pose_verified!==false ||
     r.instance_id!==instance || r.model_id!==model.model_id || r.archive_sha256!==model.source_sha256 ||
     r.stored?.links!==model.links.length || r.stored?.joints!==model.joints.length ||
     ![null,'V1_MATCH','UNSEALED_OR_LEGACY','NO_MANIFEST'].includes(r.integrity) ||
     ![null,'LEGACY_SPLIT','DESCRIPTION_MAP','UNSUPPORTED'].includes(r.layout) ||
     !Array.isArray(r.diagnostics) || r.diagnostics.length>128 || !r.diagnostics.every(x=>typeof x==='string' && /^[A-Z0-9_]{1,80}$/.test(x)))return null;
  const c=r.coverage;
  if(r.status==='WITHHELD')return r.view===null && c===null ? r : null;
  if(!r.integrity || !r.layout || r.layout==='UNSUPPORTED' || !c ||
    !exact(c,'links joints origin_xyz_m origin_rpy_rad mass position axis_xyz') || !count(c.links) || !count(c.joints) ||
    !count(c.mass,c.links) || ![c.origin_xyz_m,c.origin_rpy_rad,c.position,c.axis_xyz].every(n=>count(n,c.joints)))return null;
  if(r.status==='PARTIAL')return r.view===null ? r : null;
  if(r.status!=='INTERPRETED_NOMINAL'||!r.view||!exact(r.view,'links joints display_label')||
     r.diagnostics.some(x=>x!=='FIXED_AXIS_IGNORED'&&x!=='LEGACY_LIMITS_WITHHELD'))return null;
  const {links,joints,display_label}=r.view;
  if((display_label!==null && !validText(display_label)) ||
     !Array.isArray(links) || !Array.isArray(joints) || links.length!==c.links || joints.length!==c.joints ||
     !links.every(l=>exact(l,'id mass_kg') && validText(l.id) && known(l.mass_kg) && (l.mass_kg===null || l.mass_kg>=0)) ||
     links.filter(l=>l.mass_kg!==null).length!==c.mass || !joints.every(validJoint) ||
     joints.filter(j=>j.position!==null).length!==c.position || joints.filter(j=>j.axis_xyz!==null).length!==c.axis_xyz ||
     c.origin_xyz_m!==c.joints || c.origin_rpy_rad!==c.joints || nominalBody(r.view).state!=='nominal')return null;
  return r;
}

export function positionLabel(j:ReviewJoint):string {
  if(j.joint_type==='FIXED'||j.joint_type==='CONTINUOUS')return 'Non applicabili';
  const p=j.position;
  return p ? (p.lower??'?')+' … '+(p.upper??'?')+' '+p.unit : 'Non dichiarati';
}
