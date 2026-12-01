'use client';
import {useEffect,useRef,useState} from 'react';
import {CompositionOutputs} from './eye-composition-preview';
import {fetchResearch,RHYTHM_OWNER,sampleIndexAt,type ResearchBundle,type Scenario} from '@/lib/visual-rhythm-research';

const TITLES={turn:'Turno Voice senza gesti',social:'Turno Voice con gesti sociali','idle-gaze':'Attesa, sguardo e blink periodico'} as const;
const button='rounded-lg border border-line px-3 py-2 text-xs text-slate-200 disabled:opacity-40';
const modes=['static','periodic','contextual'] as const;
const labels={static:'Statica',periodic:'Periodica · C.4A',contextual:'Contestuale · C.4B'};

export function VisualRhythmResearch({visible}:{visible:boolean}){
 const [data,setData]=useState<ResearchBundle|null>(null);
 const [scenario,setScenario]=useState<Scenario['id']>('turn');
 const [index,setIndex]=useState(0);
 const [speed,setSpeed]=useState(1);
 const [playing,setPlaying]=useState(false);
 const [reduced,setReduced]=useState(false);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const [mode,setMode]=useState<'all'|typeof modes[number]>('all');
 const request=useRef<AbortController|null>(null);
 const currentIndex=useRef(0);
 const selected=data?.scenarios.find(s=>s.id===scenario);
 const samples=selected?.samples;
 const row=samples?.[index];
 const target=row?selected?.targets[row.target]:undefined;
 function seek(i:number){setPlaying(false);setIndex(i);currentIndex.current=i;}
 useEffect(()=>{
  if(!visible){setPlaying(false);request.current?.abort();request.current=null;setLoading(false);}
 },[visible]);
 useEffect(()=>()=>request.current?.abort(),[]);
 useEffect(()=>{
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  const update=()=>{setReduced(media.matches);if(media.matches)setPlaying(false);};
  update();media.addEventListener('change',update);
  const hide=()=>{if(document.hidden)setPlaying(false);};
  document.addEventListener('visibilitychange',hide);
  return ()=>{media.removeEventListener('change',update);document.removeEventListener('visibilitychange',hide);};
 },[]);
 useEffect(()=>{
  if(!visible||!playing||reduced||!samples)return;
  const start=performance.now(),offset=samples[currentIndex.current].t;
  let raf=0;
  const step=(now:number)=>{
   const next=sampleIndexAt(samples,offset+(now-start)*speed);
   if(next!==currentIndex.current){currentIndex.current=next;setIndex(next);}
   if(next===samples.length-1){setPlaying(false);return;}
   raf=requestAnimationFrame(step);
  };
  raf=requestAnimationFrame(step);
  return ()=>cancelAnimationFrame(raf);
 },[visible,playing,reduced,samples,speed]);
 async function load(){
  request.current?.abort();
  const controller=new AbortController();request.current=controller;
  setPlaying(false);setData(null);setLoading(true);setError('');seek(0);
  try{
   const bundle=await fetchResearch(controller.signal);
   if(request.current!==controller||controller.signal.aborted)return;
   setData(bundle);
  }catch(e){if(request.current===controller&&!controller.signal.aborted)setError(e instanceof Error?e.message:'Dataset non disponibile.');}
  finally{if(request.current===controller){request.current=null;setLoading(false);}}
 }
 function changeScenario(id:Scenario['id']){seek(0);setScenario(id);}
 return <section className="panel min-w-0 overflow-hidden" aria-label="Laboratorio comparativo ritmo espressivo">
  <header className="space-y-2 border-b border-line p-5">
   <p className="eyebrow text-mint">VISUAL · C.4C.1 · ricerca offline</p>
   <h2 className="text-xl font-semibold">Ritmo espressivo — confronto A/B/C</h2>
   <p className="max-w-3xl text-xs leading-5 text-muted">Tre rappresentazioni degli stessi eventi sintetici: target statico, campioni periodici e contestuali calcolati dal motore Python proprietario. Nessuna interpolazione aggiunta dal browser.</p>
   <p className="text-xs text-amber-200">Ambito fisso demo-rhythm-research · non associato al robot selezionato · nessun dispositivo.</p>
   <p className="break-all font-mono text-[10px] text-muted">Owner ricerca: {RHYTHM_OWNER}</p>
   <button type="button" className={button} disabled={loading} onClick={load}>{loading?'Caricamento…':data?'Ricarica dataset sintetico':'Carica dataset sintetico'}</button>
   {error&&<p role="alert" className="text-xs text-rose-300">{error}</p>}
  </header>
  {selected&&row&&target&&samples&&<div className="space-y-5 p-4 sm:p-5">
   <div className="grid gap-3 md:grid-cols-3">
    <label className="text-xs text-muted">Scenario
     <select aria-label="Scenario ritmo" className="mt-1 block w-full rounded-lg border border-line bg-[#111e2b] p-2 text-slate-100" value={scenario} onChange={e=>changeScenario(e.target.value as Scenario['id'])}>
      {data?.scenarios.map(s=><option key={s.id} value={s.id}>{TITLES[s.id]}</option>)}
     </select>
    </label>
    <label className="text-xs text-muted">Visualizzazione
     <select aria-label="Modalità confronto" className="mt-1 block w-full rounded-lg border border-line bg-[#111e2b] p-2 text-slate-100" value={mode} onChange={e=>setMode(e.target.value as typeof mode)}>
      <option value="all">Affiancate A/B/C</option>{modes.map(m=><option key={m} value={m}>{labels[m]}</option>)}
     </select>
    </label>
    <label className="text-xs text-muted">Velocità riproduzione
     <select aria-label="Velocità ritmo" className="mt-1 block w-full rounded-lg border border-line bg-[#111e2b] p-2 text-slate-100" value={speed} onChange={e=>{setPlaying(false);setSpeed(Number(e.target.value));}}>
      {[.25,.5,1,2].map(s=><option key={s} value={s}>{s}×</option>)}
     </select>
    </label>
   </div>
   <div className="space-y-3 rounded-xl border border-line p-4">
    <div className="flex flex-wrap items-center gap-2">
     <button type="button" className={button} onClick={()=>seek(0)}>Inizio</button>
     <button type="button" className={button} disabled={index===0} onClick={()=>seek(index-1)}>Frame precedente</button>
     <button type="button" className={button} disabled={reduced||(!playing&&index===samples.length-1)} onClick={()=>setPlaying(p=>!p)}>{playing?'Pausa ritmo':'Riproduci ritmo'}</button>
     <button type="button" className={button} disabled={index===samples.length-1} onClick={()=>seek(index+1)}>Frame successivo</button>
     <span data-testid="rhythm-time" className="ml-auto font-mono text-sm">{row.t} ms</span>
    </div>
    <input aria-label="Campione ritmo" className="w-full accent-emerald-400" type="range" min={0} max={samples.length-1} value={index} onChange={e=>seek(Number(e.target.value))}/>
    <div className="flex flex-wrap justify-between gap-2 text-xs text-muted"><span>{index+1}/{samples.length} campioni</span><span>{samples[samples.length-1].t} ms · griglia nominale 20 ms</span></div>
    {reduced&&<p className="text-xs text-muted">Movimento ridotto: riproduzione automatica disattivata; puoi esaminare i singoli campioni.</p>}
    <div className="flex flex-wrap gap-2 text-xs">
     <span className="rounded border border-line p-2">Fase: {target.functional_scene}</span>
     <span className="rounded border border-line p-2">Evento: {row.event??'—'} · {row.decision}</span>
     <span className="rounded border border-line p-2">Gaze: {target.gaze_status}</span>
     <span className="rounded border border-line p-2">Gesto: {target.social_overlay?.scene??'—'}</span>
     {row.resync&&<strong className="rounded border border-amber/40 p-2 text-amber-200">Risincronizzazione richiesta</strong>}
    </div>
   </div>
   <div className={'grid gap-3 '+(mode==='all'?'xl:grid-cols-3':'')}>
    {modes.filter(m=>mode==='all'||mode===m).map(m=>{
     const d=m==='static'?null:row[m];
     const pose=d?.eyes??target.expression.eyes;
     return <section key={m} data-testid={'rhythm-'+m} className="min-w-0 rounded-xl border border-line p-3" aria-label={labels[m]}>
      <h3 className="mb-2 text-sm font-semibold">{labels[m]}</h3>
      <CompositionOutputs data={target} sampledEyes={pose} staticFrame compact/>
      <p className="mt-2 break-words font-mono text-[10px] text-muted">Apertura L/R: {pose.left.openness.toFixed(3)} / {pose.right.openness.toFixed(3)} · gaze X: {pose.left.gaze_x.toFixed(3)}</p>
      {d?<dl className="mt-2 grid grid-cols-2 gap-1 text-[11px] text-muted">
       <dt>Blink ({d.blink_kind})</dt><dd>{d.blink.toFixed(2)}</dd><dt>Micro</dt><dd>{d.micro.toFixed(2)}</dd><dt>Respiro visivo</dt><dd>{d.breath.toFixed(2)}</dd>
       <dt>Geometria residua</dt><dd>{d.geometry_ms} ms</dd><dt>Gaze residuo</dt><dd>{d.gaze_ms} ms</dd><dt>Cue</dt><dd className="break-words">{d.cue}</dd>
       <dt>Interruzione / soppressione</dt><dd className="break-words">{d.cut??d.suppression??'—'}</dd>
      </dl>:<p className="mt-2 text-xs text-muted">Target puro del Composer, senza animazione.</p>}
     </section>;
    })}
   </div>
   <section aria-label="Eventi timeline ritmo" className="rounded-xl border border-line p-4">
    <h3 className="text-sm font-semibold">Eventi espliciti del turno</h3>
    <p className="mt-1 text-xs text-muted">Salta al campione dell’evento: nessun evento audio è misurato.</p>
    <div className="mt-3 flex flex-wrap gap-2">{samples.flatMap((s,i)=>s.event&&s.event!=='heartbeat'?[<button key={i} className={button+' break-all'} type="button" onClick={()=>seek(i)} aria-pressed={i===index}>{s.t} ms · {s.event}</button>]:[])}</div>
   </section>
   <details className="rounded-xl border border-line p-4 text-xs text-muted"><summary className="cursor-pointer">Parametri sperimentali e limiti</summary>
    <p className="mt-2">Geometria 240 ms; gaze 120/80 ms; blink contestuale +80 ms; micro +60 ms / 280 ms; respiro idle 4800 ms, speaking 3600 ms. Sono parametri del candidato Visual, non regolazioni applicate al robot. La velocità qui cambia solo il playback, non la politica Python.</p>
   </details>
  </div>}
 </section>;
}
