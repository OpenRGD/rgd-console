/** Detached EVOL view only; no model import, registry, telemetry or authorization. */
import Ajv2020 from 'ajv/dist/2020.js';
import schema from '../fixtures/evol-console-comparison.v01.schema.json' with {type:'json'};
import type {NominalInput} from './body-kinematics.ts';
import type {ImportedModel,RobotRecord} from './contracts.ts';
import {resolveConsumerModel,scopedValue} from './workspace-context.ts';
import {EVOL_COMPARISON_COMMIT} from './consumer-contract-pins.ts';
import {parseVisualJson} from './visual-json.ts';

export {EVOL_COMPARISON_COMMIT};
export const MAX_EVOL_VIEW_BYTES=1024*1024;
type Ref={record_id:string;record_digest:string};
type Side='LEFT'|'RIGHT';
type SlotState='UNKNOWN'|'PRESENT_REPORTED'|'REMOVED_REPORTED';
type ReviewSide={
 revision_ref:Ref;source_root:string;reconstruction_sha256:string;archive_raw_sha256:string|null;
 foundation_status:string;visual_status:string;nominal_preview_input:NominalInput|null;
 slot_count:number;cal_review_count:number;association_claim_count:number;
};
type CaseRow={event_ref:Ref;before_revision_ref:Ref;after_revision_ref:Ref|null;
 event_kind:'HARDWARE_MUTATION_REPORT'|'INVENTORY_CORRECTION';
 reported_outcome:string|null;correction_kind:string|null};
export type ComparisonView={
 view_version:'openrgd.evol-console-comparison.v0.1-candidate';
 evidence_class:'supplied_declaration_comparison_unverified';
 order_basis:'DECLARATION_LINKAGE_NOT_CHRONOLOGY';
 comparison_sha256:string;timeline_projection_sha256:string;partial_slice:boolean;
 workspace_anchor_side:Side;left:ReviewSide;right:ReviewSide;body_revisions:Ref[];cases:CaseRow[];
 same_declared_source_root:boolean;inventory_comparison_status:string;
 inventory_rows:{slot_id:string;status:string;left_state:SlotState|null;right_state:SlotState|null}[];
 visual_comparison_status:string;visual_rows:{link_id:string;role:string;asset_id:string;status:string;changed_fields:string[]}[];
 mapping_coverage:string|null;mapping_group_count:number;
 as_known_at_status:'BLOCKED_OWNER_CHRONOLOGY_AND_ACCESS';
 current_assessment_status:'SUPPLIED_SUBJECT_REVIEW_ONLY';
 canonical_history_verified:false;physical_pose_verified:false;effective_calibration_verified:false;
 identity_verified:false;access_verified:false;grants_authority:false;live_replay_enabled:false;actuation_enabled:false;
};
export type ComparisonScope={scopeKey:string;digest:string;model:ImportedModel};
export type ComparisonEntry={scope:string;value:ComparisonView;rawDigest:string};
const ajv=new Ajv2020({strict:true,allErrors:false,validateFormats:false});
const validate=ajv.compile<ComparisonView>(schema);
const digest=(s:unknown):s is string=>typeof s==='string'&&/^sha256:[a-f0-9]{64}(?![\s\S])/.test(s);
const key=(r:Ref)=>JSON.stringify([r.record_id,r.record_digest]);
const same=(a:Ref,b:Ref)=>key(a)===key(b);

export function comparisonScope(robot:RobotRecord|null,model:ImportedModel|null,status:string,scope:string|null):ComparisonScope|null{
 if(!robot||!scope)return null;
 const x=resolveConsumerModel(robot,model,status,scope);
 return x.status==='ready'?{scopeKey:x.scopeKey,digest:x.digest,model:x.model}:null;
}
export function visibleComparison(scope:ComparisonScope|null,entry:ComparisonEntry|null):ComparisonView|null{
 return scopedValue(scope?.scopeKey??null,entry);
}
function nominalKey(x:NominalInput):string{
 const links=x.links.map(a=>a.id).sort();
 const joints=x.joints.map(a=>[a.id,a.joint_type,a.parent_link,a.child_link,
  a.origin_xyz_m,a.origin_rpy_rad??null]).sort((a,b)=>String(a[0])<String(b[0])?-1:String(a[0])>String(b[0])?1:0);
 return JSON.stringify([links,joints]);
}
function structuralLinks(v:ComparisonView):boolean{
 if(v.body_revisions.length===0||v.cases.length===0||same(v.left.revision_ref,v.right.revision_ref))return false;
 const ids=new Map<string,string>();
 for(const r of v.body_revisions){
  if(ids.has(r.record_id))return false;
  ids.set(r.record_id,r.record_digest);
 }
 let pos=0;const events=new Set<string>();
 for(const c of v.cases){
  if(events.has(c.event_ref.record_id)||ids.has(c.event_ref.record_id)||!same(c.before_revision_ref,v.body_revisions[pos]))return false;
  events.add(c.event_ref.record_id);
  if(c.event_kind==='INVENTORY_CORRECTION'){
   if(!c.after_revision_ref||c.reported_outcome!==null||c.correction_kind===null)return false;
  }else if(c.reported_outcome===null||c.correction_kind!==null)return false;
  if(c.after_revision_ref){
   pos++;
   if(pos>=v.body_revisions.length||!same(c.after_revision_ref,v.body_revisions[pos]))return false;
  }
 }
 if(pos!==v.body_revisions.length-1)return false;
 for(const s of [v.left,v.right]){
  if(ids.get(s.revision_ref.record_id)!==s.revision_ref.record_digest)return false;
  if(s.nominal_preview_input!==null&&s.foundation_status!=='BOUND_TO_EXACT_ROOT')return false;
  if(s.archive_raw_sha256!==null&&(s.visual_status!=='ARCHIVE_AND_MANIFEST_LOCAL_MATCH'||s.foundation_status!=='BOUND_TO_EXACT_ROOT'))return false;
 }
 if(v.same_declared_source_root!==(v.left.source_root===v.right.source_root))return false;
 if(!v.same_declared_source_root&&(v.inventory_rows.length||v.visual_rows.length))return false;
 return true;
}
export async function admitComparison(raw:ArrayBuffer,expectedDigest:string,scope:ComparisonScope):Promise<ComparisonEntry>{
 if(!digest(expectedDigest)||raw.byteLength===0||raw.byteLength>MAX_EVOL_VIEW_BYTES)throw new Error('Documento o digest non ammesso.');
 if(!globalThis.crypto?.subtle)throw new Error('Verifica locale SHA-256 non disponibile in questo contesto.');
 const bytes=new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',raw));
 const actual='sha256:'+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
 if(actual!==expectedDigest)throw new Error('Digest del documento non corrispondente.');
 let data:unknown;
 try{data=parseVisualJson(new TextDecoder('utf-8',{fatal:true}).decode(raw),MAX_EVOL_VIEW_BYTES);}
 catch{throw new Error('Documento JSON non leggibile.');}
 if(!validate(data)||!structuralLinks(data))throw new Error('Vista EVOL non conforme al candidato o riferimenti incoerenti.');
 const anchor=data.workspace_anchor_side==='LEFT'?data.left:data.right;
 if(anchor.archive_raw_sha256!==scope.digest||anchor.foundation_status!=='BOUND_TO_EXACT_ROOT'||
    anchor.visual_status!=='ARCHIVE_AND_MANIFEST_LOCAL_MATCH'||!anchor.nominal_preview_input||
    nominalKey(anchor.nominal_preview_input)!==nominalKey(scope.model))
  throw new Error('Archivio o topologia di riferimento non corrispondenti al modello selezionato.');
 // Exact bytes and scope correlate a local view; they never authenticate owner,
 // historical body, current Life, permissions or physical provenance.
 return {scope:scope.scopeKey,value:data,rawDigest:actual};
}
