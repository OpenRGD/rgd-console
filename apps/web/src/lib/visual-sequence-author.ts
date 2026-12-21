/** Guided synthetic input authoring. Builds requests, never computes decisions. */
import {parseVisualJson,validPreviewRobot} from './visual-json.ts';

export const DRAFT_SCHEMA='console.visual.sequence-draft.v0.1-candidate';
export const MAX_DRAFT_ROWS=32;
export const MAX_INPUT_BYTES=256*1024;
export const PHASE_OPTIONS=[
 ['idle','Disponibile'],['listening','Ascolto'],['thinking','Elaborazione'],['speaking','Parlato'],
 ['error','Errore'],['off','Output spento'],['boot','Avvio'],['connecting','Sincronizzazione'],
 ['transcribing','Trascrizione'],['awaiting_user','Attesa risposta'],['no_input','Nessun input'],
 ['link_lost','Stato non aggiornato'],['rest','Riposo'],
] as const;
export const GESTURE_OPTIONS=[
 ['welcome','Saluto'],['friendly','Amichevole'],['curious','Curiosità'],['surprised','Sorpresa'],
 ['uncertain','Chiarimento'],['ack','Conferma'],['concern','Premura'],
] as const;
export const MIC_OPTIONS=[['disabled','Disabilitato'],['monitoring','Monitoraggio'],['capturing','Acquisizione'],['unknown','Sconosciuto']] as const;
export type Phase=typeof PHASE_OPTIONS[number][0];
export type Gesture=typeof GESTURE_OPTIONS[number][0];
export type Mic=typeof MIC_OPTIONS[number][0];
export type SampleMode='sample'|'repeat'|'missing';
export type RequestMode='none'|'new'|'repeat';
export type DraftRow={
 delay_ms:number;phase:Phase;voice_mode:SampleMode;capture_confirmed:boolean;playback_confirmed:boolean;
 mic_mode:SampleMode;mic:Mic;gaze_mode:SampleMode;gaze_x:number;gaze_y:number;
 link:'ready'|'connecting'|'lost';eyes_enabled:boolean;reduced_motion:boolean;
 request_mode:RequestMode;gesture:Gesture;
};
export type SequenceDraft={schema_version:typeof DRAFT_SCHEMA;robot_id:string;title:string;rows:DraftRow[]};
type Sample={observed_monotonic_ms:number};
type VoiceSample=Sample&{phase:Phase;capture_confirmed:boolean;playback_confirmed:boolean};
type MicSample=Sample&{state:Mic};
type GazeSample=Sample&{x:number;y:number};
type GestureRequest={scene:Gesture;gesture_id:string;requested_monotonic_ms:number};
export type DirectorStep={
 schema_version:'openrgd.visual.expression-director-step.v0.1-candidate';session_id:string;sequence:number;
 composition:{
  schema_version:'openrgd.visual.eye-compose-input.v0.1-candidate';robot_id:string;now_monotonic_ms:number;
  source_kind:'operator_synthetic_preview';voice:VoiceSample|null;microphone:MicSample|null;gaze:GazeSample|null;
  display:{link_state:DraftRow['link'];eyes_enabled:boolean;reduced_motion:boolean};gesture:null;
 };
 gesture_request:GestureRequest|null;
};

const own=(o:object,k:string)=>Object.prototype.hasOwnProperty.call(o,k);
function exact(x:unknown,keys:string[]):x is Record<string,unknown>{
 return x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>own(x,k));
}
const option=(x:unknown,opts:readonly (readonly [string,string])[])=>typeof x==='string'&&opts.some(([key])=>key===x);
const mode=(x:unknown)=>x==='sample'||x==='repeat'||x==='missing';
const numeric=(x:unknown,min:number,max:number)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
const boolean=(x:unknown)=>typeof x==='boolean';
const rowKeys=['delay_ms','phase','voice_mode','capture_confirmed','playback_confirmed','mic_mode','mic','gaze_mode','gaze_x','gaze_y','link','eyes_enabled','reduced_motion','request_mode','gesture'];
export function newRow(delay_ms=1000,phase:Phase='idle'):DraftRow{
 return {delay_ms,phase,voice_mode:'sample',capture_confirmed:phase==='listening',playback_confirmed:phase==='speaking',
  mic_mode:'sample',mic:phase==='listening'?'capturing':'unknown',gaze_mode:'sample',gaze_x:0,gaze_y:0,
  link:'ready',eyes_enabled:true,reduced_motion:false,request_mode:'none',gesture:'friendly'};
}
/** Choosing a phase suggests explicit fictional facts, not measured state. */
export function changePhase(row:DraftRow,phase:Phase):DraftRow{
 return {...row,phase,voice_mode:'sample',capture_confirmed:phase==='listening',playback_confirmed:phase==='speaking',
  mic_mode:'sample',mic:phase==='listening'?'capturing':'unknown'};
}
/** Explicit authoring tools, not a policy engine. Preserve the time slots. */
export function clearGestureRequests(draft:SequenceDraft):SequenceDraft{
 return {...draft,rows:draft.rows.map(row=>({...row,request_mode:'none'}))};
}
export function stateOnlyDraft(draft:SequenceDraft,phase:Phase):SequenceDraft{
 return {...draft,rows:draft.rows.map(row=>newRow(row.delay_ms,phase))};
}
export function newDraft(robotId:string,title='La mia prima sequenza',rows:DraftRow[]=[newRow(0)]):SequenceDraft{
 return {schema_version:DRAFT_SCHEMA,robot_id:robotId,title,rows:rows.map(r=>({...r}))};
}
export function validateDraft(input:unknown,robotId:string):SequenceDraft{
 if(!validPreviewRobot(robotId)||!exact(input,['schema_version','robot_id','title','rows'])||
    input.schema_version!==DRAFT_SCHEMA||input.robot_id!==robotId||
    typeof input.title!=='string'||!input.title.trim()||input.title.length>80||/[\u0000-\u001f\u007f]/.test(input.title)||
    !Array.isArray(input.rows)||input.rows.length<1||input.rows.length>MAX_DRAFT_ROWS)
  throw new Error('Bozza non valida o destinata a un altro profilo.');
 let hasRequest=false;
 for(let i=0;i<input.rows.length;i++){
  const r:unknown=input.rows[i];
  if(!exact(r,rowKeys)||!Number.isSafeInteger(r.delay_ms)||!numeric(r.delay_ms,i===0?0:1,i===0?0:10000)||
     !option(r.phase,PHASE_OPTIONS)||!option(r.gesture,GESTURE_OPTIONS)||!option(r.mic,MIC_OPTIONS)||
     !mode(r.voice_mode)||!mode(r.mic_mode)||!mode(r.gaze_mode)||
     !boolean(r.capture_confirmed)||!boolean(r.playback_confirmed)||!boolean(r.eyes_enabled)||!boolean(r.reduced_motion)||
     !numeric(r.gaze_x,-.6,.6)||!numeric(r.gaze_y,-.6,.6)||
     !['ready','connecting','lost'].includes(r.link as string)||
     !['none','new','repeat'].includes(r.request_mode as string))
   throw new Error('Passaggio '+(i+1)+': dati non validi. Il tempo iniziale deve essere 0; gli altri intervalli 1–10000 ms.');
  if(i===0&&[r.voice_mode,r.mic_mode,r.gaze_mode].includes('repeat'))
   throw new Error('Passaggio 1: non esiste un campione precedente.');
  if(r.request_mode==='repeat'&&!hasRequest)
   throw new Error('Passaggio '+(i+1)+': manca una richiesta di gesto precedente da ripetere.');
  if(r.request_mode==='new')hasRequest=true;
 }
 return input as SequenceDraft;
}
export function readDraft(raw:string,robotId:string):SequenceDraft{
 return validateDraft(parseVisualJson(raw,MAX_INPUT_BYTES),robotId);
}
/** Export explicit full synthetic snapshots. Repeated source timestamps are
 * copied, never renewed. No TTL/priority/gesture compatibility is evaluated. */
export function buildDirectorSteps(draft:SequenceDraft,sessionId:string):DirectorStep[]{
 const d=validateDraft(draft,draft.robot_id);
 if(!/^[a-f0-9]{32}$(?![\s\S])/.test(sessionId))throw new Error('ID sessione non valido.');
 let now=0,voice:VoiceSample|null=null,microphone:MicSample|null=null,gaze:GazeSample|null=null,last:GestureRequest|null=null;
 const frames:DirectorStep[]=[];
 for(let i=0;i<d.rows.length;i++){
  const r=d.rows[i];now+=r.delay_ms;
  if(r.voice_mode==='missing')voice=null;
  else if(r.voice_mode==='sample')voice={phase:r.phase,observed_monotonic_ms:now,capture_confirmed:r.capture_confirmed,playback_confirmed:r.playback_confirmed};
  if(r.mic_mode==='missing')microphone=null;
  else if(r.mic_mode==='sample')microphone={state:r.mic,observed_monotonic_ms:now};
  if(r.gaze_mode==='missing')gaze=null;
  else if(r.gaze_mode==='sample')gaze={x:r.gaze_x,y:r.gaze_y,observed_monotonic_ms:now};
  let req:GestureRequest|null=null;
  if(r.request_mode==='new'){last={scene:r.gesture,gesture_id:(i+1).toString(16).padStart(32,'0'),requested_monotonic_ms:now};req=last;}
  else if(r.request_mode==='repeat')req=last;
  frames.push({schema_version:'openrgd.visual.expression-director-step.v0.1-candidate',session_id:sessionId,sequence:i,
   composition:{schema_version:'openrgd.visual.eye-compose-input.v0.1-candidate',robot_id:d.robot_id,now_monotonic_ms:now,
    source_kind:'operator_synthetic_preview',voice:voice?{...voice}:null,microphone:microphone?{...microphone}:null,gaze:gaze?{...gaze}:null,
    display:{link_state:r.link,eyes_enabled:r.eyes_enabled,reduced_motion:r.reduced_motion},gesture:null},
   gesture_request:req?{...req}:null});
 }
 if(new TextEncoder().encode(JSON.stringify(frames,null,2)).length>MAX_INPUT_BYTES)throw new Error('Sequenza oltre il limite.');
 return frames;
}

/** Educational scenarios, not a second expression library or rule engine. */
export const LESSONS=[
 {id:'hello',title:'Il primo saluto',tag:'FACILE',description:'Disponibile, saluto, ascolto e risposta. Scopri come cambia il colore funzionale.',tip:'Modifica il gesto del primo passaggio e confronta le decisioni del motore.'},
 {id:'interrupt',title:'Un imprevisto!',tag:'SFIDA',description:'Chiedi un gesto mentre il robot parla, poi inserisci un errore e ripeti la richiesta.',tip:'Osserva se il gesto interrotto può tornare con lo stesso ID.'},
 {id:'stale',title:'Il tempo conta',tag:'ESPERIMENTO',description:'Ripeti gli stessi campioni mentre avanza il tempo, senza rinnovare la loro data.',tip:'Confronta l’ultimo passaggio con uno in cui Voice riceve un nuovo campione.'},
] as const;
export type LessonId=typeof LESSONS[number]['id'];
export function lessonDraft(robotId:string,id:LessonId):SequenceDraft{
 if(id==='hello')return newDraft(robotId,LESSONS[0].title,[
  {...newRow(0),request_mode:'new',gesture:'welcome'},newRow(1900,'idle'),
  {...newRow(500,'listening'),request_mode:'new',gesture:'ack'},
  newRow(800,'thinking'),{...newRow(600,'speaking'),request_mode:'new',gesture:'friendly'},
  newRow(1600,'idle'),
 ]);
 if(id==='interrupt')return newDraft(robotId,LESSONS[1].title,[
  {...newRow(0,'speaking'),request_mode:'new',gesture:'friendly'},
  newRow(500,'error'),{...newRow(500,'idle'),request_mode:'repeat'},
  {...newRow(500,'idle'),request_mode:'new',gesture:'curious'},newRow(2100,'idle'),
 ]);
 if(id==='stale')return newDraft(robotId,LESSONS[2].title,[
  {...newRow(0,'speaking'),gaze_x:.4},
  {...newRow(701,'speaking'),voice_mode:'repeat',mic_mode:'repeat',gaze_mode:'repeat'},
  {...newRow(1300,'speaking'),voice_mode:'repeat',mic_mode:'repeat',gaze_mode:'repeat'},
  newRow(500,'idle'),
 ]);
 throw new Error('Lezione non riconosciuta.');
}
