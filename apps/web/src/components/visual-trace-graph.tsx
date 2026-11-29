'use client';
import {traceGeometry} from '@/lib/visual-trace-geometry';
import type {DirectorFrame} from '@/lib/visual-director-timeline';
import {PHASE_OPTIONS,GESTURE_OPTIONS} from '@/lib/visual-sequence-author';

export function phaseLabel(id:string){return PHASE_OPTIONS.find(([key])=>key===id)?.[1]??id;}
export function gestureLabel(id:string|null){return id===null?'Nessun gesto':GESTURE_OPTIONS.find(([key])=>key===id)?.[1]??id;}
function seconds(ms:number){return (ms/1000).toFixed(3).replace(/\.?0+$/,'')+' s';}

export function VisualTraceGraph({frames,index,onSelect}:{frames:DirectorFrame[];index:number;onSelect:(index:number)=>void}){
 const {samples,duration}=traceGeometry(frames);
 if(!samples.length)return null;
 const selected=samples[index];
 return <section aria-label="Timeline grafica dei campioni" className="rounded-xl border border-line bg-[#0b1722] p-4">
  <div className="flex flex-wrap items-start justify-between gap-2">
   <div><h3 className="text-sm font-semibold">La storia, a colpo d’occhio</h3>
    <p className="mt-1 text-xs leading-5 text-muted">Due corsie: stato funzionale (colore dell’anello) e gesto sociale effettivamente ammesso.</p></div>
   <span className="rounded-lg border border-mint/25 bg-mint/5 px-2 py-1 font-mono text-xs text-mint">{seconds(duration)}</span>
  </div>
  <div className="mt-4 overflow-x-auto pb-2">
   <div className="min-w-[510px]">
    <div className="mb-1 ml-[82px] flex justify-between font-mono text-[10px] text-muted"><span>0 s</span><span>{seconds(duration)}</span></div>
    <div className="grid grid-cols-[74px_minmax(0,1fr)] items-center gap-x-2 gap-y-2">
     <span className="text-[11px] font-semibold text-slate-300">Stato</span>
     <div className="ve-trace-track" aria-label="Intervalli tra campioni dello stato funzionale">
      {samples.filter(s=>s.spanPct>0).map(s=><button key={s.index} type="button"
       className="ve-trace-block ve-trace-state" aria-label={'Stato '+phaseLabel(s.functionalScene)+', campione '+(s.index+1)}
       aria-pressed={s.index===index} title={phaseLabel(s.functionalScene)+' · '+seconds(s.offsetMs)+' → '+seconds(s.offsetMs+(s.spanMs??0))}
       style={{left:s.startPct+'%',width:s.spanPct+'%',backgroundColor:s.color}}
       onClick={()=>onSelect(s.index)}>{s.spanPct>=9&&phaseLabel(s.functionalScene)}</button>)}
      <div className="ve-trace-cursor" style={{left:selected.startPct+'%'}} aria-hidden="true"/>
     </div>
     <span className="text-[11px] font-semibold text-slate-300">Gesto</span>
     <div className="ve-trace-track ve-trace-social-track" aria-label="Intervalli tra campioni del gesto sociale">
      {samples.filter(s=>s.spanPct>0&&s.gesture!==null).map(s=><button key={s.index} type="button"
       className="ve-trace-block ve-trace-social" aria-label={'Gesto '+gestureLabel(s.gesture)+', campione '+(s.index+1)}
       aria-pressed={s.index===index} title={gestureLabel(s.gesture)+' · '+seconds(s.offsetMs)}
       style={{left:s.startPct+'%',width:s.spanPct+'%'}} onClick={()=>onSelect(s.index)}>{s.spanPct>=9&&gestureLabel(s.gesture)}</button>)}
      <div className="ve-trace-cursor" style={{left:selected.startPct+'%'}} aria-hidden="true"/>
     </div>
    </div>
    {duration===0&&<p className="mt-2 text-[11px] text-muted">Tutti i campioni sono allo stesso istante. Selezionali dall’elenco qui sotto.</p>}
    <div className="mt-4 flex gap-2 overflow-x-auto pb-1" aria-label="Campioni selezionabili">
     {samples.map(s=><button type="button" key={s.index} onClick={()=>onSelect(s.index)}
       aria-label={'Campione '+(s.index+1)+' · '+seconds(s.offsetMs)} aria-pressed={index===s.index}
       className={'min-w-[90px] shrink-0 rounded-lg border p-2 text-left '+(index===s.index?'border-mint bg-mint/10':'border-line bg-[#101b26]')}>
       <span className="flex items-center gap-2 text-xs font-semibold"><span className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-400" style={{backgroundColor:s.color}}/>#{s.index+1}</span>
       <span className="mt-1 block font-mono text-[10px] text-muted">{seconds(s.offsetMs)}</span>
       <span className="mt-1 block max-w-[120px] truncate text-[11px]">{phaseLabel(s.functionalScene)}</span>
      </button>)}
    </div>
   </div>
  </div>
  <p className="mt-2 text-[11px] leading-5 text-muted">Larghezza proporzionale al tempo fra due campioni. Non indica una durata fisica del gesto. Il campione finale (o a tempo uguale) è selezionabile anche se non ha un intervallo. La corsia dei gesti usa un colore grafico, non il colore del ring.</p>
 </section>;
}
