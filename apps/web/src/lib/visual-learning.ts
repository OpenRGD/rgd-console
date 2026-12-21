/** Guided exercises and gallery projection. The pack is the exact owner artifact.
 * Tutorial feedback reads returned decisions, not a duplicate policy engine.
 */
import {validExpression,type EyeExpression} from './visual-expression.ts';
import {PHASE_OPTIONS,GESTURE_OPTIONS,newRow,type DraftRow,type Phase,type Gesture,type LessonId} from './visual-sequence-author.ts';
import type {DirectorFrame} from './visual-director-timeline.ts';
export const GALLERY_OWNER='1cd2d4ba5b86dba428a89e18b1e31317db82cc6b';
export type GalleryEntry={scene:string;expression:EyeExpression;kind:'phase'|'gesture'|'reference'};
export type GalleryAction={kind:'append';scene:string}|{kind:'lesson';lesson:LessonId};
export function parseGalleryPack(value:unknown):GalleryEntry[]{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Pack non valido.');
 const p=value as Record<string,unknown>;
 if(p.schema_version!=='openrgd.visual.eye-pack.v0.1-candidate'||p.pack_id!=='core_eyes_v01'||
    p.revision!==1||!p.expressions||typeof p.expressions!=='object'||Array.isArray(p.expressions)||
    !p.scene_expressions||typeof p.scene_expressions!=='object'||Array.isArray(p.scene_expressions))throw Error('Repertorio non compatibile.');
 const expressions=p.expressions as Record<string,unknown>;
 const scenes=Object.entries(p.scene_expressions);
 if(scenes.length!==21||Object.keys(expressions).length!==21)throw Error('Repertorio incompleto.');
 const entries:GalleryEntry[]=scenes.map(([scene,id])=>{
  if(typeof id!=='string'||!Object.hasOwn(expressions,id))throw Error('Ricetta mancante.');
  const expression=expressions[id];
  if(!validExpression(expression)||expression.expression_id!==id||expression.origin!=='operator')throw Error('Ricetta non valida.');
  const kind=PHASE_OPTIONS.some(([k])=>k===scene)?'phase':GESTURE_OPTIONS.some(([k])=>k===scene)?'gesture':scene==='input_accepted'?'reference':null;
  if(!kind)throw Error('Scena non prevista.');
  return {scene,expression,kind};
 });
 if(new Set(entries.map(e=>e.expression.expression_id)).size!==21)throw Error('Ricette duplicate.');
 return entries;
}
export function rowFromGallery(scene:string,delay_ms=1000):DraftRow|null{
 if(PHASE_OPTIONS.some(([k])=>k===scene))return newRow(delay_ms,scene as Phase);
 if(GESTURE_OPTIONS.some(([k])=>k===scene))return {...newRow(delay_ms,'idle'),request_mode:'new',gesture:scene as Gesture};
 return null; // input_accepted is a recipe, not a Director phase.
}
export const LEARNING_GUIDES:Record<LessonId,{title:string;question:string;steps:string[];success:string;hint:string}>={
 hello:{title:'Missione 1 · Una conversazione',question:'Come cambia lo stato mentre il robot accoglie e risponde?',
  steps:['Seleziona il passaggio 1 e prova un gesto diverso dal saluto.','Calcola l’anteprima e seleziona i passaggi 3 e 5 per confrontare ascolto e risposta.','Simula la sequenza e confronta le due corsie della timeline.'],
  success:'Hai osservato ascolto e risposta e almeno un gesto ammesso. Confronta la corsia del ring con quella del gesto.',
  hint:'Cerca una scena di ascolto, una di parlato e almeno una decisione Ammessa nel risultato.'},
 interrupt:{title:'Missione 2 · Priorità e interruzioni',question:'Un gesto interrotto può riapparire con lo stesso identificativo?',
  steps:['Osserva il gesto richiesto nel passaggio 1.','Calcola l’anteprima, poi seleziona i passaggi 2 e 3: errore e ripetizione.','Simula e cerca Interrotta e Duplicato ignorato. Prova a sostituire l’errore con Disponibile e confronta.'],
  success:'Il risultato contiene un’interruzione e un duplicato ignorato: hai osservato come il Director evita il ritorno di un gesto già consumato.',
  hint:'Prova a ripristinare l’errore dopo il gesto e la ripetizione della stessa richiesta.'},
 stale:{title:'Missione 3 · Il tempo delle informazioni',question:'Cosa accade quando lo stesso campione non viene rinnovato?',
  steps:['Apri i controlli avanzati del passaggio 2 e osserva Ripeti il precedente.','Calcola l’anteprima e confronta i passaggi 1, 2 e 3.','Simula. Poi cambia il passaggio 3 in Nuovo campione sintetico per Voice e confronta il risultato.'],
  success:'Hai osservato uno sguardo scaduto e un fallback a sincronizzazione. Un dato ripetuto non è necessariamente un dato nuovo.',
  hint:'Mantieni i campioni originali e confronta il risultato dopo gli intervalli della missione.'},
};
export function tutorialFeedback(id:LessonId,frames:readonly DirectorFrame[]):boolean{
 if(id==='hello')return frames.some(f=>f.composition.functional_scene==='listening')&&frames.some(f=>f.composition.functional_scene==='speaking')&&frames.some(f=>f.gesture_decision==='admitted');
 if(id==='interrupt')return frames.some(f=>f.previous_gesture_transition==='interrupted')&&frames.some(f=>f.gesture_decision==='duplicate_ignored');
 return frames.some(f=>f.composition.gaze_status==='expired_centered')&&frames.some(f=>f.composition.functional_scene==='connecting');
}
