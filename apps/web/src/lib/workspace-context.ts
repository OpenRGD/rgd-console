/** Console-local workspace selection and response guards, not identity or authorization. */
import type { ConsoleEvent, ImportedModel, RobotRecord } from './contracts.ts';

export type RobotIntent = {kind:'default'} | {kind:'robot';id:string} | {kind:'invalid'};
const robotId = (v:unknown):v is string => typeof v==='string' && v.length>0 && v.length<=256 && !/[^a-z0-9-]/.test(v);
const modelId = (v:unknown):v is string => typeof v==='string' && v.length===24 && /^rgd-[a-f0-9]{20}$/.test(v);
const digest = (v:unknown):v is string => typeof v==='string' && v.length===71 && /^sha256:[a-f0-9]{64}$/.test(v);
const record = (v:unknown):v is Record<string,unknown> => !!v && typeof v==='object' && !Array.isArray(v);
const stringList = (v:unknown):v is string[] => Array.isArray(v) && v.every(x=>typeof x==='string');
const idList = (v:unknown):boolean => Array.isArray(v) && v.every(x=>record(x)&&typeof x.id==='string');

export function parseRobotQuery(search:string):RobotIntent|null {
 const values=new URLSearchParams(search).getAll('robot');
 if(!values.length)return null;
 return values.length===1&&robotId(values[0])?{kind:'robot',id:values[0]}:{kind:'invalid'};
}
export function initialRobotIntent(search:string,stored:string|null):RobotIntent {
 return parseRobotQuery(search)??(stored===null?{kind:'default'}:robotId(stored)?{kind:'robot',id:stored}:{kind:'invalid'});
}
export function sameIntent(a:RobotIntent|null,b:RobotIntent):boolean {
 return a!==null&&a.kind===b.kind&&(a.kind!=='robot'||(b.kind==='robot'&&a.id===b.id));
}
export function resolveRobot(robots:readonly RobotRecord[],intent:RobotIntent|null):RobotRecord|null {
 if(intent?.kind==='robot')return robots.find(r=>r.id===intent.id)??null;
 // Initial default is fixed to a registered ID when the first registry read succeeds.
 return intent?.kind==='default'?robots[0]??null:null;
}
export function validRobotRegistry(value:unknown):value is RobotRecord[] {
 if(!Array.isArray(value))return false;
 const seen=new Set<string>();
 for(const r of value){
  if(!record(r)||!robotId(r.id)||seen.has(r.id)||typeof r.name!=='string'||typeof r.model!=='string'||
    typeof r.manufacturer!=='string'||typeof r.adapter_id!=='string'||
    (r.kind!=='physical'&&r.kind!=='simulated')||
    (r.rgd_model_id!=null&&!modelId(r.rgd_model_id)))return false;
  seen.add(r.id);
 }
 return true;
}
export function workspaceScope(robot:RobotRecord|null,selectionEpoch:number,registryRevision:number):string|null {
 return robot?JSON.stringify([selectionEpoch,registryRevision,robot.id,robot.rgd_model_id??null,robot.kind,robot.adapter_id]):null;
}
export function matchingModel(value:unknown,expectedId:string):value is ImportedModel {
 if(!record(value)||!modelId(expectedId)||value.model_id!==expectedId||!digest(value.source_sha256)||
   expectedId!=='rgd-'+value.source_sha256.slice(7,27))return false;
 return value.source_format==='openrgd-source-profile-zip'&&value.integrity_state==='canonical_not_verified'&&
  typeof value.name==='string'&&typeof value.source_file==='string'&&typeof value.imported_at==='string'&&
  (value.profile_state==='structurally_inspected'||value.profile_state==='partial_foundation')&&
  (value.geometry_state==='declared_joint_topology_only'||value.geometry_state==='no_joint_topology')&&
  stringList(value.module_refs)&&stringList(value.missing_modules)&&stringList(value.warnings)&&
  idList(value.links)&&idList(value.joints)&&idList(value.sensors);
}
/** Shared local model projection for Studio consumers. No identity, grants or transport. */
export type ConsumerModel = {status:'loading'|'unavailable'} |
 {status:'none';scopeKey:string;digest:null} |
 {status:'ready';scopeKey:string;digest:string;model:ImportedModel};
export function resolveConsumerModel(robot:RobotRecord,model:ImportedModel|null,modelStatus:string,scope:string):ConsumerModel {
 const expected=robot.rgd_model_id??null;
 if(!expected)return model===null&&modelStatus==='none'?{status:'none',scopeKey:JSON.stringify([scope,null]),digest:null}:{status:'unavailable'};
 if(modelStatus==='loading')return {status:'loading'};
 if(modelStatus!=='ready'||!model||!matchingModel(model,expected))return {status:'unavailable'};
 return {status:'ready',scopeKey:JSON.stringify([scope,model.source_sha256]),digest:model.source_sha256,model};
}
export function matchesRobot(value:unknown,robot:Pick<RobotRecord,'id'|'kind'>):boolean {
 return record(value)&&value.robot_id===robot.id&&value.source_kind===robot.kind;
}
export function mergeWorkspaceEvents(first:readonly ConsoleEvent[],second:readonly ConsoleEvent[]):ConsoleEvent[] {
 const seen=new Set<string>();
 return [...first,...second].filter(e=>{if(seen.has(e.event_id))return false;seen.add(e.event_id);return true;}).slice(0,80);
}
export function scopedValue<T>(current:string|null,entry:{scope:string;value:T}|null):T|null {
 return current!==null&&entry?.scope===current?entry.value:null;
}
