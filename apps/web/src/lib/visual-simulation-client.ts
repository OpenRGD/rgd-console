/** Explicit opt-in, same-origin local simulation client. No runtime API fallback. */
import {parseVisualJson} from './visual-json.ts';
import {parseDirectorTimeline, MAX_DIRECTOR_FILE, type DirectorFrame} from './visual-director-timeline.ts';
import type {DirectorStep} from './visual-sequence-author.ts';

export const LAB_ORIGIN='http://127.0.0.1:3111';
import {VISUAL_DIRECTOR_COMMIT} from './consumer-contract-pins.ts';
export const OWNER_COMMIT=VISUAL_DIRECTOR_COMMIT;
const SCHEMA='console.visual.simulation-lab.v0.1-candidate';
const fields=['schema_version','owner_commit','preview_only','non_actuating','physical_output_observed','actuation_enabled'];
export type SimulationRun={title:string;frames:DirectorFrame[]};

export function labAllowed(origin:string,build:string|undefined){
 return build==='1'&&origin===LAB_ORIGIN;
}
function checkEnvelope(value:unknown,result:boolean):Record<string,unknown>{
 const expected=result?[...fields,'frames']:fields;
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Risposta del laboratorio non valida.');
 const v=value as Record<string,unknown>;
 if(Object.keys(v).length!==expected.length||!expected.every(k=>Object.hasOwn(v,k))||
    v.schema_version!==SCHEMA||v.owner_commit!==OWNER_COMMIT||v.preview_only!==true||
    v.non_actuating!==true||v.physical_output_observed!==false||v.actuation_enabled!==false)
  throw new Error('Versione o confine di simulazione non compatibile.');
 return v;
}
export function validateLabStatus(value:unknown){checkEnvelope(value,false);}
export function validateSimulationResult(value:unknown,steps:DirectorStep[],robotId:string):DirectorFrame[]{
 const envelope=checkEnvelope(value,true);
 const frames=parseDirectorTimeline(envelope.frames,robotId);
 if(frames.length!==steps.length||frames.some((f,i)=>f.session_id!==steps[i].session_id||
     f.sequence!==steps[i].sequence||f.now_monotonic_ms!==steps[i].composition.now_monotonic_ms))
  throw new Error('Il risultato non corrisponde alla sequenza richiesta.');
 return frames;
}
function requireLab(){
 if(typeof window==='undefined'||!labAllowed(window.location.origin,process.env.NEXT_PUBLIC_RGD_VISUAL_LAB))
  throw new Error('Apri il laboratorio locale dedicato per simulare.');
}
async function readBounded(response:Response,max:number){
 if(!response.ok){
  if(response.status===429)throw new Error('Il motore è occupato: riprova tra poco.');
  if(response.status===400||response.status===422)throw new Error('Sequenza rifiutata dal motore. Controlla i passaggi o usa l’esportazione offline.');
  throw new Error('Laboratorio non disponibile. Verifica la connessione locale.');
 }
 if(!response.headers.get('content-type')?.startsWith('application/json'))throw new Error('Risposta non riconosciuta.');
 const reader=response.body?.getReader();
 if(!reader)throw new Error('Risposta vuota.');
 const decoder=new TextDecoder('utf-8',{fatal:true});let text='',size=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>max){await reader.cancel();throw new Error('Risultato oltre il limite.');}
   text+=decoder.decode(value,{stream:true});
  }
  text+=decoder.decode();
 }finally{reader.releaseLock();}
 return parseVisualJson(text,max);
}
export async function checkSimulationLab(signal:AbortSignal){
 requireLab();
 const response=await fetch('/__visual_simulation/status',{
  method:'GET',headers:{'X-OpenRGD-Visual-Lab':'1'},credentials:'omit',cache:'no-store',redirect:'error',signal});
 validateLabStatus(await readBounded(response,4096));
}
export async function simulateSequence(steps:DirectorStep[],robotId:string,signal:AbortSignal){
 requireLab();
 const response=await fetch('/__visual_simulation/run',{
  method:'POST',headers:{'X-OpenRGD-Visual-Lab':'1','Content-Type':'application/json'},
  body:JSON.stringify(steps),credentials:'omit',cache:'no-store',redirect:'error',signal});
 return validateSimulationResult(await readBounded(response,MAX_DIRECTOR_FILE),steps,robotId);
}
