/** Read-only consumer of complete synthetic Director timelines. No arbitration. */
import { parseCompositionResult, type CompositionResult } from './eye-composition-result.ts';
import { parseVisualJson, validPreviewRobot } from './visual-json.ts';

export const MAX_DIRECTOR_FILE = 2 * 1024 * 1024;
export const MAX_DIRECTOR_STEPS = 128;
const ID = /^[a-f0-9]{32}$(?![\s\S])/;
const DECISIONS = ['not_requested','duplicate_ignored','session_capacity_reached','late_request','expired_request','incompatible','admitted'] as const;
const TRANSITIONS = ['none','expired','interrupted','replaced'] as const;
type Decision = typeof DECISIONS[number];
type Transition = typeof TRANSITIONS[number];
const isId = (x:unknown):x is string => typeof x==='string' && ID.test(x);
const isCount = (x:unknown):x is number => typeof x==='number' && Number.isSafeInteger(x) && x>=0;
const keys = ['schema_version','robot_id','session_id','sequence','now_monotonic_ms','source_kind',
  'gesture_decision','previous_gesture_transition','ended_gesture_id','active_gesture_id',
  'seen_gesture_count','composition','source_authenticated','hardware_commands_sent',
  'physical_output_observed','actuation_enabled','preview_only','non_actuating'];

export type DirectorFrame = {
  schema_version:'openrgd.visual.expression-director-result.v0.1-candidate';
  robot_id:string; session_id:string; sequence:number; now_monotonic_ms:number;
  source_kind:'operator_synthetic_preview'; gesture_decision:Decision;
  previous_gesture_transition:Transition; ended_gesture_id:string|null;
  active_gesture_id:string|null; seen_gesture_count:number; composition:CompositionResult;
  source_authenticated:false; hardware_commands_sent:false; physical_output_observed:false;
  actuation_enabled:false; preview_only:true; non_actuating:true;
};
function exactFrame(x:unknown):x is Record<string,unknown>{
  return x!==null && typeof x==='object' && !Array.isArray(x) &&
    Object.keys(x).length===keys.length && keys.every(k=>Object.prototype.hasOwnProperty.call(x,k));
}

export function parseDirectorTimeline(input:unknown,robotId:string):DirectorFrame[]{
  if(!validPreviewRobot(robotId)||!Array.isArray(input)||input.length<1||input.length>MAX_DIRECTOR_STEPS)
    throw new Error('Timeline o ambito non valido.');
  const frames:DirectorFrame[]=[];
  for(const x of input){
    if(!exactFrame(x)||x.schema_version!=='openrgd.visual.expression-director-result.v0.1-candidate'||
      x.robot_id!==robotId||!isId(x.session_id)||!isCount(x.sequence)||!isCount(x.now_monotonic_ms)||
      x.source_kind!=='operator_synthetic_preview'||x.source_authenticated!==false||
      x.hardware_commands_sent!==false||x.physical_output_observed!==false||x.actuation_enabled!==false||
      x.preview_only!==true||x.non_actuating!==true||
      !DECISIONS.includes(x.gesture_decision as Decision)||!TRANSITIONS.includes(x.previous_gesture_transition as Transition)||
      !(x.ended_gesture_id===null||isId(x.ended_gesture_id))||
      !(x.active_gesture_id===null||isId(x.active_gesture_id))||
      !isCount(x.seen_gesture_count)||x.seen_gesture_count>256)
      throw new Error('Risultato Director non valido.');
    const c=parseCompositionResult(x.composition,robotId);
    if(x.active_gesture_id!==(c.social_overlay?.gesture_id??null)||
       (x.previous_gesture_transition==='none')!==(x.ended_gesture_id===null)||
       (x.ended_gesture_id!==null&&x.ended_gesture_id===x.active_gesture_id)||
       (x.gesture_decision==='admitted'&&x.active_gesture_id===null))
      throw new Error('Metadati del frame incoerenti.');
    const prev=frames[frames.length-1];
    if(prev&&(x.session_id!==prev.session_id||x.sequence<=prev.sequence||
      x.now_monotonic_ms<prev.now_monotonic_ms||x.seen_gesture_count<prev.seen_gesture_count))
      throw new Error('Sessione, sequenza o tempo incoerenti.');
    frames.push({...x,composition:c} as DirectorFrame);
  }
  return frames;
}
export class TimelineImportHint extends Error {}
export function readDirectorTimeline(raw:string,robotId:string):DirectorFrame[]{
  const value=parseVisualJson(raw,MAX_DIRECTOR_FILE);
  if(Array.isArray(value)&&value.length>0&&exactFrame(value[0])&&
     validPreviewRobot(value[0].robot_id)&&value[0].robot_id!==robotId){
    // Validate the complete other-scope trace before offering a safe hint.
    parseDirectorTimeline(value,value[0].robot_id);
    throw new TimelineImportHint('Il file è per il profilo '+value[0].robot_id+
      ', ma hai aperto '+robotId+'. Torna in alto, cambia Ambito anteprima e premi Apri profilo.');
  }
  if(Array.isArray(value)&&value.length>0&&value[0]&&typeof value[0]==='object'&&
     value[0].schema_version==='openrgd.visual.expression-director-step.v0.1-candidate')
    throw new TimelineImportHint('Hai selezionato un file input: elaboralo prima con il Director Python e carica il file result.');
  if(value&&typeof value==='object'&&!Array.isArray(value)&&
     (value as Record<string,unknown>).schema_version==='console.visual.sequence-draft.v0.1-candidate')
    throw new TimelineImportHint('Hai selezionato una bozza: usa Apri bozza nel Laboratorio delle espressioni.');
  return parseDirectorTimeline(value,robotId);
}

/** Presentation timing only. Never invent or recompute a Director decision.
 * Long gaps compressed for a bounded interactive preview, not a real clock.
 */
export const MAX_PLAYBACK_GAP_MS=5000;
export type PlaybackSpeed=0.5|1|2;
export function playbackDelay(current:DirectorFrame,next:DirectorFrame,speed:PlaybackSpeed):number{
  return Math.min(MAX_PLAYBACK_GAP_MS,Math.max(0,(next.now_monotonic_ms-current.now_monotonic_ms)/speed));
}
