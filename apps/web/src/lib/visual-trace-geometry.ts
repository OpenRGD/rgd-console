/** Presentation geometry for the actual sampled Director trace.
 * No state, interpolation, duration of a gesture or runtime policy is inferred.
 */
import type {DirectorFrame} from './visual-director-timeline.ts';
export type TraceSample={
 index:number;offsetMs:number;spanMs:number|null;startPct:number;spanPct:number;
 functionalScene:string;gesture:string|null;color:string;
};
export function traceGeometry(frames:readonly DirectorFrame[]){
 const start=frames[0]?.now_monotonic_ms??0;
 const duration=frames.length?frames[frames.length-1].now_monotonic_ms-start:0;
 const samples:TraceSample[]=frames.map((f,index)=>{
  const offsetMs=f.now_monotonic_ms-start;
  const spanMs=index+1<frames.length?frames[index+1].now_monotonic_ms-f.now_monotonic_ms:null;
  return {index,offsetMs,spanMs,startPct:duration>0?offsetMs/duration*100:0,
   spanPct:duration>0?(spanMs??0)/duration*100:0,functionalScene:f.composition.functional_scene,
   gesture:f.composition.social_overlay?.scene??null,color:f.composition.ring_intent.color};
 });
 return {duration,samples};
}
