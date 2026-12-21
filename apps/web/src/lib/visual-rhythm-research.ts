/** Read-only finite trace projection, NOT a second policy engine. */
import {parseVisualJson} from './visual-json.ts';
import {parseCompositionResult,type CompositionResult} from './eye-composition-result.ts';
import {validExpression} from './visual-expression.ts';
import {labAllowed} from './visual-simulation-client.ts';

export const RHYTHM_OWNER='5bc4e991c407fa248e6d3ec23900118d9b46f897';
export const PROFILE_IDS=['minimal','natural','attentive','expressive'] as const;
export type PresetId=typeof PROFILE_IDS[number];
export type ProfileId=PresetId|'custom';
export type RhythmParameters={geometry_ms:number;gaze_ms:number;active_gaze_ms:number;
 blink_interval_pct:number;blink_duration_pct:number;micro_duration_ms:number;micro_intensity_pct:number;
 breath_period_pct:number;breath_intensity_pct:number;contextual_blink:boolean};
export type ResearchProfile={schema_version:'openrgd.visual.rhythm-profile.v0.1-candidate';profile_id:ProfileId;
 parameters:RhythmParameters;preview_only:true;non_actuating:true;grants_authority:false};
export const RHYTHM_ROBOT='demo-rhythm-research';
const MAX=2*1024*1024;
type Eyes=CompositionResult['expression']['eyes'];
export type Ornament={eyes:Eyes;blink:number;blink_kind:string;micro:number;breath:number;cue:string;
 suppression:string|null;cut:string|null;geometry_ms:number;gaze_ms:number;gaze_duration_ms:number};
export type ResearchSample={t:number;target:number;event:string|null;decision:string;resync:boolean;periodic:Ornament;contextual:Ornament};
export type Scenario={id:'turn'|'social'|'idle-gaze';targets:CompositionResult[];samples:ResearchSample[]};
export type ResearchBundle={owner_commit:string;profile:ResearchProfile;profile_digest:string;scenarios:Scenario[]};
const events=['voice.ready','turn.started','capture.started','capture.ended','transcription.started','inference.started','playback.started','playback.ended','turn.completed','turn.cancelled','voice.error','heartbeat'];
const cuts=['source_unavailable','fault','eyes_disabled','display_unavailable','reduced_motion','critical_scene','initial_or_recovery'];
function exact(v:unknown,keys:string[]):v is Record<string,unknown>{
 return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
}
function need(ok:unknown):asserts ok {if(!ok)throw Error('Traccia di ricerca non valida.');}
const oneOf=(x:unknown,a:string[])=>typeof x==='string'&&a.includes(x);
const bounded=(x:unknown,max:number)=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=max;
const integer=(x:unknown,max:number)=>bounded(x,max)&&Number.isSafeInteger(x);
function parseOrnament(x:unknown,target:CompositionResult):Ornament{
 need(exact(x,['eyes','blink','blink_kind','micro','breath','cue','suppression','cut','geometry_ms','gaze_ms','gaze_duration_ms']));
 need(validExpression({...target.expression,eyes:x.eyes}));
 need(bounded(x.blink,1)&&bounded(x.micro,1)&&bounded(x.breath,1));
 need(oneOf(x.blink_kind,['none','spontaneous','contextual'])&&oneOf(x.cue,['not_requested','suppressed','missed_window','busy','refractory','blink_scheduled','micro_scheduled']));
 need(x.suppression===null||oneOf(x.suppression,['functional_cut','gesture_geometry_cut','social_overlay']));
 need(x.cut===null||oneOf(x.cut,cuts));
 need(integer(x.geometry_ms,360)&&integer(x.gaze_ms,180)&&integer(x.gaze_duration_ms,180));
 return x as unknown as Ornament;
}
export function parseProfile(value:unknown,expected:ProfileId):ResearchProfile{
 need(exact(value,['schema_version','profile_id','parameters','preview_only','non_actuating','grants_authority']));
 need(value.schema_version==='openrgd.visual.rhythm-profile.v0.1-candidate'&&value.profile_id===expected&&
      value.preview_only===true&&value.non_actuating===true&&value.grants_authority===false);
 const p=value.parameters;
 const bounds={geometry_ms:[160,360],gaze_ms:[80,180],active_gaze_ms:[60,120],blink_interval_pct:[75,150],
  blink_duration_pct:[80,120],micro_duration_ms:[160,400],micro_intensity_pct:[0,150],
  breath_period_pct:[75,150],breath_intensity_pct:[0,150]};
 need(exact(p,[...Object.keys(bounds),'contextual_blink']));
 for(const [key,[lo,hi]] of Object.entries(bounds)){
  const v=p[key];need(typeof v==='number'&&Number.isSafeInteger(v)&&v>=lo&&v<=hi);
 }
 need(typeof p.contextual_blink==='boolean'&&Number(p.active_gaze_ms)<=Number(p.gaze_ms));
 return value as unknown as ResearchProfile;
}
export function customDraft(value:ResearchProfile):ResearchProfile{
 return {...value,profile_id:'custom',parameters:{...value.parameters}};
}
/** Imported named parameters are a custom draft, never trusted preset identity. */
export function importRhythmDraft(raw:string):ResearchProfile{
 const v=parseVisualJson(raw,8192);
 need(!!v&&typeof v==='object'&&!Array.isArray(v));
 const id=(v as Record<string,unknown>).profile_id;
 need(typeof id==='string'&&[...PROFILE_IDS,'custom'].includes(id));
 return customDraft(parseProfile(v,id as ProfileId));
}
export function parseResearchBundle(value:unknown,expected:ProfileId='natural'):ResearchBundle{
 need(exact(value,['schema_version','owner_commit','robot_id','nominal_sample_ms','preview_only','non_actuating','source_authenticated','hardware_commands_sent','physical_output_observed','actuation_enabled','profile','profile_digest','scenarios']));
 need(value.schema_version==='console.visual.rhythm-research.v0.2-candidate'&&value.owner_commit===RHYTHM_OWNER&&value.robot_id===RHYTHM_ROBOT&&value.nominal_sample_ms===20);
 need(value.preview_only===true&&value.non_actuating===true&&value.source_authenticated===false&&value.hardware_commands_sent===false&&value.physical_output_observed===false&&value.actuation_enabled===false);
 const profile=parseProfile(value.profile,expected);
 need(typeof value.profile_digest==='string'&&/^sha256:[a-f0-9]{64}$(?![\\s\\S])/.test(value.profile_digest));
 const profile_digest=value.profile_digest;
 need(Array.isArray(value.scenarios)&&value.scenarios.length===3);
 const scenarios:Scenario[]=value.scenarios.map((s,i)=>{
  need(exact(s,['id','targets','samples'])&&s.id===['turn','social','idle-gaze'][i]);
  need(Array.isArray(s.targets)&&s.targets.length>=1&&s.targets.length<=400);
  const targets=s.targets.map(x=>parseCompositionResult(x,RHYTHM_ROBOT));
  need(Array.isArray(s.samples)&&s.samples.length>=2&&s.samples.length<=400);
  let prev=-1;
  const samples:ResearchSample[]=s.samples.map(x=>{
   need(exact(x,['t','target','event','decision','resync','periodic','contextual']));
   need(integer(x.t,10000)&&typeof x.t==='number'&&(prev<0?x.t===0:x.t>prev&&x.t-prev<=20));
   prev=x.t;
   need(integer(x.target,targets.length-1)&&typeof x.target==='number');
   need(x.event===null||oneOf(x.event,events));
   need(oneOf(x.decision,['no_event','accepted','blocked_resync'])&&typeof x.resync==='boolean');
   need((x.event===null)===(x.decision==='no_event'));
   const target=targets[x.target];
   return {t:x.t,target:x.target,event:x.event as string|null,decision:x.decision as string,resync:x.resync,
    periodic:parseOrnament(x.periodic,target),contextual:parseOrnament(x.contextual,target)};
  });
  return {id:s.id as Scenario['id'],targets,samples};
 });
 return {owner_commit:RHYTHM_OWNER,profile,profile_digest,scenarios};
}
/** Compare exact common targets, source event/time and periodic reference, never align by guessed time. */
export function requireSameResearchTimeline(a:ResearchBundle,b:ResearchBundle){
 need(a.owner_commit===b.owner_commit&&a.scenarios.length===b.scenarios.length);
 for(let i=0;i<a.scenarios.length;i++){
  const x=a.scenarios[i],y=b.scenarios[i];
  need(x.id===y.id&&JSON.stringify(x.targets)===JSON.stringify(y.targets)&&x.samples.length===y.samples.length);
  for(let j=0;j<x.samples.length;j++){
   const {contextual:_x,...xr}=x.samples[j],{contextual:_y,...yr}=y.samples[j];
   need(JSON.stringify(xr)===JSON.stringify(yr));
  }
 }
}
/** Exact owner record uses only ASCII keys and integer/boolean/string primitives. */
export function profileCanonical(value:unknown):string{
 if(value!==null&&typeof value==='object'&&!Array.isArray(value)){
  const v=value as Record<string,unknown>;
  return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+profileCanonical(v[k])).join(',')+'}';
 }
 return JSON.stringify(value);
}
export function sampleIndexAt(samples:ResearchSample[],time:number):number{
 let lo=0,hi=samples.length-1;
 while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(samples[mid].t<=time)lo=mid;else hi=mid-1;}
 return lo;
}
function requireResearchLab(){
 if(typeof window==='undefined'||!labAllowed(window.location.origin,process.env.NEXT_PUBLIC_RGD_VISUAL_LAB))throw Error('Apri il laboratorio locale.');
}
export async function fetchResearch(signal:AbortSignal,profile:PresetId='natural'){
 requireResearchLab();
 if(!PROFILE_IDS.includes(profile))throw Error('Profilo non valido.');
 const path='/__visual_simulation/rhythm'+(profile==='natural'?'':'/'+profile);
 const res=await fetch(path,{headers:{'X-OpenRGD-Visual-Lab':'1'},credentials:'omit',cache:'no-store',redirect:'error',signal});
 return readResearch(res,profile);
}
export async function fetchCustomResearch(profile:ResearchProfile,signal:AbortSignal){
 requireResearchLab();
 const requested=parseProfile(profile,'custom');
 const canonical=profileCanonical(requested);
 const res=await fetch('/__visual_simulation/rhythm/custom',{method:'POST',
  headers:{'X-OpenRGD-Visual-Lab':'1','Content-Type':'application/json'},
  body:canonical,credentials:'omit',cache:'no-store',redirect:'error',signal});
 const bundle=await readResearch(res,'custom');
 need(profileCanonical(bundle.profile)===canonical);
 return bundle;
}
async function readResearch(res:Response,profile:ProfileId){
 if(res.status===429)throw Error('Motore occupato. Riprova con Calcola anteprima.');
 if(res.status===422||res.status===400)throw Error('Profilo rifiutato dal motore Python. Verifica le regolazioni.');
 if(!res.ok||!res.headers.get('content-type')?.startsWith('application/json'))throw Error('Dataset di ricerca non disponibile nella build locale.');
 const reader=res.body?.getReader();if(!reader)throw Error('Risposta vuota.');
 const decoder=new TextDecoder('utf-8',{fatal:true});let raw='',size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
  if(size>MAX){await reader.cancel();throw Error('Dataset oltre il limite.');}
  raw+=decoder.decode(value,{stream:true});
 }raw+=decoder.decode();}finally{reader.releaseLock();}
 const bundle=parseResearchBundle(parseVisualJson(raw,MAX),profile);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(profileCanonical(bundle.profile)));
 const hex=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
 need(bundle.profile_digest==='sha256:'+hex);
 return bundle;
}
