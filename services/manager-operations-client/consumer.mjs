/** Server-only candidate consumer of the exact Manager EXT-01C.6 profile.
 * No HTTP route, browser import, operator credential, general RPC, local
 * journal or runtime deployment. The owner CLI validates the exact wire.
 */
import {execFile} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {isAbsolute} from 'node:path';
import {parseVisualJson} from '../../apps/web/src/lib/visual-json.ts';
import {encodeInstallationDraft,LEGACY_INSTALL_REQUEST} from '../../apps/web/src/lib/module-installation-draft.ts';

export const OWNER_REVISION='6c36aa8b197bf74ae7a19a0de6faedff571a120b';
const CAL='org.openrgd.calibration',VERSION='0.2.0';
const COMMIT='81700401e2fa6d370a86b6c1f5a48802bc5f1fc7';
const DESCRIPTOR='sha256:4fbab765dd05185a497433b393280525234958ecdd41f9de05113f5b1b4559a6';
const METHODS=['install.prepare','install.review','jobs.get','jobs.receipt','jobs.run','jobs.submit','operations.describe'];
const ERRORS=new Set(['DENIED','SCOPE_CHANGED','INSTANCE_CHANGED','SOURCE_CHANGED','NOT_FOUND','PLAN_CHANGED','APPROVAL_REQUIRED','APPROVAL_EXPIRED','REVOKED','BUILD_CONSENT','CONFLICT','BUSY','NOT_QUEUED','NO_RECEIPT','OUTCOME_UNKNOWN','UNAVAILABLE']);
const id=v=>typeof v==='string'&&/^[a-f0-9]{32}(?![\s\S])/.test(v);
const sha=v=>typeof v==='string'&&/^sha256:[a-f0-9]{64}(?![\s\S])/.test(v);
const name=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}(?![\s\S])/.test(v);
const mode=v=>v==='source_only'||v==='build';
const timestamp=v=>Number.isSafeInteger(v)&&v>0&&v<=9999999999;
const now=()=>Math.floor(Date.now()/1000);
const own=(v,k)=>Object.prototype.hasOwnProperty.call(v,k);
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,ks)=>object(v)&&Object.keys(v).length===ks.length&&ks.every(k=>own(v,k));
export const digest=raw=>'sha256:'+createHash('sha256').update(raw).digest('hex');
export class OperationError extends Error{
 constructor(code){super(code);this.code=code;}
}
function require(ok,code='UNCONFIRMED'){if(!ok)throw new OperationError(code);}
function sorted(v){
 if(Array.isArray(v))return v.map(sorted);
 if(object(v))return Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])]));
 return v;
}
// The pinned operation response contains only ASCII labels, booleans,
// integers and objects; reject anything outside the canonical subset.
export function canonical(value){
 const raw=JSON.stringify(sorted(value));
 require(typeof raw==='string'&&/^[\x20-\x7e]*$/.test(raw),'INVALID_REFERENCE');
 return raw+'\n';
}
export function draftBytes(selectedMode){
 require(mode(selectedMode),'INVALID_MODE');
 return encodeInstallationDraft({schema_version:LEGACY_INSTALL_REQUEST,module_id:CAL,module_version:VERSION,mode:selectedMode,grants_authority:false});
}
function checkDraft(raw){
 require(typeof raw==='string'&&Buffer.byteLength(raw)<=1024,'INVALID_DRAFT');
 let v;try{v=parseVisualJson(raw,1024);}catch{throw new OperationError('INVALID_DRAFT');}
 require(object(v)&&mode(v.mode)&&raw===draftBytes(v.mode),'INVALID_DRAFT');
 return v.mode;
}
function exactContext(c){
 return keys(c,['instance','target','prefix','source','scope','grant','modes'])&&id(c.instance)&&name(c.target)&&[c.prefix,c.source,c.scope,c.grant].every(sha)&&Array.isArray(c.modes)&&c.modes.length>0&&c.modes.length<=2&&new Set(c.modes).size===c.modes.length&&c.modes.every(mode);
}
function config(value){
 require(process.platform==='linux'&&typeof process.getuid==='function'&&process.getuid()!==0,'CONFIGURATION');
 require(keys(value,['profile','python','identity','modulePaths','port','expected'])&&value.profile==='isolated-lab-v1','CONFIGURATION');
 const paths=[value.python,value.identity,...(Array.isArray(value.modulePaths)?value.modulePaths:[])];
 require(Array.isArray(value.modulePaths)&&value.modulePaths.length>0&&value.modulePaths.length<=12&&paths.every(p=>typeof p==='string'&&isAbsolute(p)&&!p.includes(':')&&!/[\r\n\0]/.test(p)&&p.length<=1024),'CONFIGURATION');
 require(Number.isInteger(value.port)&&value.port>=1024&&value.port<=65535&&exactContext(value.expected),'CONFIGURATION');
 return Object.freeze({...value,modulePaths:Object.freeze([...value.modulePaths]),expected:Object.freeze({...value.expected,modes:Object.freeze([...value.expected.modes])})});
}
function refOf(d){
 const r=d.review;
 return {job_id:r.job_id,plan_sha256:r.plan_sha256,review_sha256:d.review_sha256};
}
function reference(intent){
 require(keys(intent,['job_id','plan_sha256','review_sha256','request_utf8'])&&id(intent.job_id)&&sha(intent.plan_sha256)&&sha(intent.review_sha256),'INVALID_REFERENCE');
 checkDraft(intent.request_utf8);
 return {job_id:intent.job_id,plan_sha256:intent.plan_sha256,review_sha256:intent.review_sha256};
}
const sameRef=(a,b)=>a.job_id===b.job_id&&a.plan_sha256===b.plan_sha256&&a.review_sha256===b.review_sha256;
function validateCapabilityScope(v,c){
 require(object(v)&&v.role==='console'&&v.profile==='openrgd-install/1'&&v.module_id===CAL&&v.module_version===VERSION&&v.descriptor_sha256===DESCRIPTOR,'SCOPE_CHANGED');
 require(v.prefix_sha256===c.prefix&&sha(v.source_sha256)&&v.scope_sha256===c.scope&&v.grant_sha256===c.grant,'SCOPE_CHANGED');
 require(Array.isArray(v.methods)&&JSON.stringify([...v.methods].sort())===JSON.stringify(METHODS)&&Array.isArray(v.modes)&&JSON.stringify([...v.modes].sort())===JSON.stringify([...c.modes].sort()),'SCOPE_CHANGED');
 require(v.auto_retry===false&&v.auto_start===false&&v.grants_authority===false&&v.approval_seconds===300&&timestamp(v.expires_at)&&v.expires_at>now(),'SCOPE_CHANGED');
 return v;
}
// New plans and approval/write paths always bind the original catalog.
export function validateCapabilities(v,c){
 validateCapabilityScope(v,c);
 require(v.source_sha256===c.source,'SCOPE_CHANGED');
 return v;
}
// Historical read ONLY. The owner's catalog contains local installation state
// and may change after publication. This does not change the retained intent,
// its original review, the pinned grant, or any transport/actor binding.
export function validateHistoricalCapabilities(v,c){
 return validateCapabilityScope(v,c);
}
export function validateDecision(d,c,jobId,raw,expectedRef){
 const r=d?.review,p=r?.plan,selected=checkDraft(raw);
 require(object(r)&&object(p)&&r.job_id===jobId&&id(r.review_id)&&r.service_instance_id===c.instance&&r.target_id===c.target&&r.scope_sha256===c.scope&&r.grant_sha256===c.grant&&r.source_sha256===c.source,'SCOPE_CHANGED');
 require(['PENDING','APPROVED','REVOKED','EXPIRED','CONSUMED'].includes(d.state)&&timestamp(r.expires_at)&&sha(r.plan_sha256)&&sha(d.review_sha256),'UNCONFIRMED');
 require(p.schema_version==='openrgd.legacy-install-plan.v0.1-candidate'&&p.module_id===CAL&&p.module_version===VERSION&&p.mode===selected&&c.modes.includes(selected)&&p.registry_contract==='0.1.0-candidate'&&p.descriptor_sha256===DESCRIPTOR&&p.source_commit===COMMIT&&p.prefix_sha256===c.prefix&&p.request_sha256===digest(raw)&&p.build_scripts_may_execute===(selected==='build')&&p.requires_explicit_approval===true&&p.publisher_verified===false&&p.publication_committed===false&&p.grants_authority===false,'PLAN_CHANGED');
 require(digest(canonical(p))===r.plan_sha256&&digest(canonical(r))===d.review_sha256,'PLAN_CHANGED');
 if(expectedRef)require(sameRef(refOf(d),expectedRef),'PLAN_CHANGED');
 return d;
}
export function validateJob(v,intent){
 require(object(v)&&v.schema_version==='openrgd.local-install-job.v0.1-candidate'&&v.job_id===intent.job_id&&v.module_id===CAL&&v.module_version===VERSION&&v.mode===checkDraft(intent.request_utf8)&&v.plan_sha256===intent.plan_sha256&&v.auto_retry===false&&v.grants_authority===false,'PLAN_CHANGED');
 require(Number.isInteger(v.event_sequence)&&v.event_sequence>=1&&v.event_sequence<=1280,'UNCONFIRMED');
 const reason={QUEUED:'EXPLICIT_SUBMISSION',RUNNING:'EXPLICIT_RUN',SUCCEEDED:'RECEIPT_VERIFIED',FAILED:'ENGINE_REJECTED_NO_FINAL',INTERRUPTED:'NO_COMMIT_EVIDENCE',RECOVERY_REQUIRED:'AMBIGUOUS_LOCAL_STATE',CANCELLED:'EXPLICIT_CANCEL'};
 require(own(reason,v.state)&&v.reason===reason[v.state]&&(v.state==='SUCCEEDED'?sha(v.receipt_sha256):v.receipt_sha256===null),'UNCONFIRMED');
 return v;
}
export function validateReceipt(v,intent,job){
 const r=v?.receipt,built=checkDraft(intent.request_utf8)==='build';
 require(object(r)&&v.job_id===intent.job_id&&v.receipt_sha256===job.receipt_sha256&&digest(canonical(r))===v.receipt_sha256,'PLAN_CHANGED');
 require(r.schema_version==='openrgd.legacy-install-receipt.v0.1-candidate'&&r.module_id===CAL&&r.module_version===VERSION&&r.plan_sha256===intent.plan_sha256&&r.mode===job.mode&&r.descriptor_sha256===DESCRIPTOR&&r.source_commit===COMMIT&&sha(r.source_tree_sha256)&&sha(r.installed_metadata_sha256)&&(built?sha(r.binary_sha256):r.binary_sha256===null)&&r.local_installation_state===(built?'ready':'source_only')&&r.local_installation_committed===true&&r.publisher_verified===false&&r.build_provenance_verified===false&&r.publication_committed===false&&r.runtime_evaluated===false&&r.actuation_enabled===false&&r.grants_authority===false,'PLAN_CHANGED');
 return v;
}
function transport(c,method,params){
 const request={schema_version:'openrgd.manager-install-request.v0.1-candidate',abi_version:'0.1.0',request_id:randomBytes(16).toString('hex'),service_instance_id:c.expected.instance,target_id:c.expected.target,method,params,grants_authority:false};
 const raw=canonical(request);
 return new Promise((resolve,reject)=>{
  // Fixed owner module, trusted provisioned paths. No shell, no request-derived
  // argv/env, no operator identity or inheritance of the parent environment.
  const child=execFile(c.python,['-B','-s','-P','-m','rgd_module_manager.operation_transport','--identity',c.identity,'--port',String(c.port),'call'],{
   cwd:'/',encoding:'utf8',timeout:15000,killSignal:'SIGKILL',maxBuffer:66000,env:{PATH:'/usr/bin:/bin',LANG:'C',PYTHONDONTWRITEBYTECODE:'1',PYTHONPATH:c.modulePaths.join(':')}
  },(error,stdout)=>{
   try{
    const reply=parseVisualJson(stdout,65536);
    require(object(reply)&&reply.schema_version==='openrgd.manager-install-response.v0.1-candidate'&&reply.abi_version==='0.1.0'&&reply.request_id===request.request_id&&reply.method===method&&reply.service_instance_id===c.expected.instance&&reply.target_id===c.expected.target&&reply.request_sha256===digest(raw)&&reply.grants_authority===false);
    if(error){require(error.code===2&&reply.status==='ERROR'&&reply.result===null&&ERRORS.has(reply.error));throw new OperationError(reply.error);}
    require(reply.status==='OK'&&reply.error===null&&object(reply.result));resolve(reply.result);
   }catch(e){reject(e instanceof OperationError?e:new OperationError('UNCONFIRMED'));}
  });
  child.stdin?.on('error',()=>{});child.stdin?.end(raw);
 });
}
/** Trusted server caller only. No route or runtime opt-in shipped. The
 * complete scope is provisioned out of band. On a lost ACK, preserve the
 * caller's original intent and query getJob; never replay a write here.
 */
export function createOperationConsumer(value){
 const c=config(value),context=c.expected;
 let busy=false;
 const single=async(fn)=>{
  require(!busy,'CONSUMER_BUSY');busy=true;
  try{return await fn();}finally{busy=false;}
 };
 const call=(method,params)=>transport(c,method,params);
 const describe=async()=>validateCapabilities(await call('operations.describe',{}),context);
 const review=async(intent)=>{
  const ref=reference(intent);
  return validateDecision(await call('install.review',{job_id:ref.job_id}),context,ref.job_id,intent.request_utf8,ref);
 };
 const job=async(intent)=>{const ref=reference(intent);return validateJob(await call('jobs.get',{job_id:ref.job_id}),intent);};
 const historicalIntent=async(entry)=>{
  require(keys(entry,['decision','intent']),'INVALID_REFERENCE');
  const intent=entry.intent,ref=reference(intent),initial=entry.decision;
  // Retained prepare response is not a current approval. Validate its exact
  // original envelope/plan against the current independently provisioned
  // stable bindings, using its own historical instance only for that review.
  require(initial?.state==='PENDING'&&id(initial?.review?.service_instance_id),'INVALID_REFERENCE');
  validateDecision(initial,{...context,instance:initial.review.service_instance_id},ref.job_id,intent.request_utf8,ref);
  const caps=validateHistoricalCapabilities(await call('operations.describe',{}),context);
  require(caps.modes.includes(checkDraft(intent.request_utf8)),'SCOPE_CHANGED');
  return intent;
 };
 const receipt=async(intent)=>{
  const ref=reference(intent),q=await job(intent);require(q.state==='SUCCEEDED','NO_RECEIPT');
  return validateReceipt(await call('jobs.receipt',{job_id:ref.job_id,plan_sha256:ref.plan_sha256}),intent,q);
 };
 const approved=async(intent)=>{
  const d=await review(intent);
  require(d.state==='APPROVED','APPROVAL_REQUIRED');
  require(d.review.expires_at>now(),'APPROVAL_EXPIRED');
  await describe();
  return reference(intent);
 };
 return Object.freeze({
  describe:()=>single(describe),
  prepare:(jobId,raw)=>single(async()=>{
   require(id(jobId),'INVALID_REFERENCE');const selected=checkDraft(raw);
   const caps=await describe();require(caps.modes.includes(selected),'INVALID_MODE');
   const d=validateDecision(await call('install.prepare',{job_id:jobId,source_kind:'LEGACY_LOCAL',source_sha256:context.source,request_utf8:raw}),context,jobId,raw);
   require(d.review.expires_at<=caps.expires_at&&d.review.expires_at<=now()+300,'PLAN_CHANGED');
   return {decision:d,intent:{...refOf(d),request_utf8:raw}};
  }),
  review:intent=>single(()=>review(intent)),
  submit:intent=>single(async()=>{const ref=await approved(intent);return validateJob(await call('jobs.submit',ref),intent);}),
  run:intent=>single(async()=>{
   const ref=await approved(intent),q=await job(intent);require(q.state==='QUEUED','NOT_QUEUED');
   return validateJob(await call('jobs.run',ref),intent);
  }),
  getJob:intent=>single(()=>job(intent)),
  receipt:intent=>single(()=>receipt(intent)),
  historicalJob:entry=>single(async()=>job(await historicalIntent(entry))),
  historicalReceipt:entry=>single(async()=>receipt(await historicalIntent(entry)))
 });
}
