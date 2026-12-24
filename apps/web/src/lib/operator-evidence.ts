/**
 * Display-only synthetic evidence projection. No credentials, policy, authority,
 * owner RPC, mapping or effect. Not a Core/Manager/PERIPH wire contract.
 */
export const CORE_REVISION='f658019b4c2a31b56303629ac1ae46762e68553c';
export const MANAGER_REVISION='6c36aa8b197bf74ae7a19a0de6faedff571a120b';
const schema='console.operator-evidence.v0.1-lab';
type Reason='MATCHED_DECLARATIONS_ONLY'|'UNAVAILABLE'|'CONTEXT_MISMATCH'|'STALE';
export type OperatorEvidence={
 schema:typeof schema;classification:'synthetic_offline_comparison';
 status:Reason;as_of:number|null;expires_at:number|null;
 human_declaration:'MATCHED_DECLARATIONS_ONLY'|'UNAVAILABLE';
 workload_declaration:'MATCHED_DECLARATIONS_ONLY'|'UNAVAILABLE';
 human_manager_mapping:'NOT_REPRESENTABLE'|'UNAVAILABLE';
 identity_verified:false;appointment_verified:false;holder_verified:false;
 current_authority_verified:false;grants_authority:false;actuation_enabled:false;
};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const keys=(x:unknown,ks:string[]):x is Record<string,unknown>=>obj(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.prototype.hasOwnProperty.call(x,k));
const sha=(x:unknown)=>typeof x==='string'&&/^sha256:[a-f0-9]{64}$/.test(x);
const id=(x:unknown)=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const label=(x:unknown)=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(x);
const stamp=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0&&x<=9999999999;
function withheld(status:Reason):OperatorEvidence{
 return {schema,classification:'synthetic_offline_comparison',status,as_of:null,expires_at:null,
 human_declaration:'UNAVAILABLE',workload_declaration:'UNAVAILABLE',human_manager_mapping:'UNAVAILABLE',
 identity_verified:false,appointment_verified:false,holder_verified:false,current_authority_verified:false,grants_authority:false,actuation_enabled:false};
}
export function projectOperatorEvidence(fixture:unknown,state:unknown,now:number):OperatorEvidence{
 // Fixture bytes originate solely in the trusted disposable test harness.
 // Shape and matching declarations are NOT proof of identity or currentness.
 if(!keys(fixture,['schema','classification','core_revision','manager_revision','human_declaration','workload_declaration','human_manager_mapping','as_of','expires_at','scope','grants_authority'])||
 fixture.schema!==schema||fixture.classification!=='synthetic_offline_comparison'||fixture.core_revision!==CORE_REVISION||
 fixture.manager_revision!==MANAGER_REVISION||fixture.human_declaration!=='MATCHED_DECLARATIONS_ONLY'||
 fixture.workload_declaration!=='MATCHED_DECLARATIONS_ONLY'||fixture.human_manager_mapping!=='NOT_REPRESENTABLE'||
 fixture.grants_authority!==false||!stamp(fixture.as_of)||!stamp(fixture.expires_at)||
 fixture.expires_at<=fixture.as_of||fixture.expires_at-fixture.as_of>900||!stamp(now))return withheld('UNAVAILABLE');
 const scope=fixture.scope;
 if(!keys(scope,['target','instance','prefix','scope','grant','source','mode'])||
 !label(scope.target)||!id(scope.instance)||![scope.prefix,scope.scope,scope.grant,scope.source].every(sha)||
 !['source_only','build'].includes(String(scope.mode)))return withheld('UNAVAILABLE');
 if(now<fixture.as_of||now>=fixture.expires_at)return withheld('STALE');
 if(!obj(state)||state.mode!=='isolated-lab'||state.grants_authority!==false||state.error)return withheld('UNAVAILABLE');
 if(state.target!==scope.target||state.instance!==scope.instance||state.install_mode!==scope.mode)return withheld('CONTEXT_MISMATCH');
 if(!obj(state.decision)||!obj(state.decision.review))return withheld('UNAVAILABLE');
 const review=state.decision.review;
 if(!obj(review.plan)||review.target_id!==scope.target||review.service_instance_id!==scope.instance||
 review.scope_sha256!==scope.scope||review.grant_sha256!==scope.grant||review.source_sha256!==scope.source||
 review.plan.prefix_sha256!==scope.prefix||review.plan.mode!==scope.mode||review.job_id!==state.job_id||
 !id(review.job_id)||!sha(review.plan_sha256)||!sha(state.decision.review_sha256))return withheld('CONTEXT_MISMATCH');
 return {...withheld('MATCHED_DECLARATIONS_ONLY'),as_of:fixture.as_of,expires_at:fixture.expires_at,
 human_declaration:'MATCHED_DECLARATIONS_ONLY',workload_declaration:'MATCHED_DECLARATIONS_ONLY',human_manager_mapping:'NOT_REPRESENTABLE'};
}
