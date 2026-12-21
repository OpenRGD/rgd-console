'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Clock, Download, LockKeyhole, Pause, Play, RotateCcw, Upload } from 'lucide-react';
import { CompositionFrameView } from './eye-composition-preview';
import { MAX_DIRECTOR_FILE, MAX_PLAYBACK_GAP_MS, playbackDelay, readDirectorTimeline, TimelineImportHint } from '@/lib/visual-director-timeline';
import type { DirectorFrame, PlaybackSpeed } from '@/lib/visual-director-timeline';
import { LESSONS, type LessonId } from '@/lib/visual-sequence-author';
import { loadLessonDemo, DEMO_SCOPE } from '@/lib/visual-sequence-demo';
import type {SimulationRun} from '@/lib/visual-simulation-client';
import { VisualTraceGraph } from './visual-trace-graph';
import './visual-director-timeline.css';

const DECISION_LABELS:Record<DirectorFrame['gesture_decision'],string>={
  not_requested:'Nessuna richiesta',duplicate_ignored:'Duplicato ignorato',session_capacity_reached:'Capacità sessione raggiunta',
  late_request:'Richiesta tardiva',expired_request:'Richiesta scaduta',incompatible:'Incompatibile',admitted:'Ammessa',
};
const TRANSITION_LABELS:Record<DirectorFrame['previous_gesture_transition'],string>={
  none:'Nessuna',expired:'Scaduta',interrupted:'Interrotta',replaced:'Sostituita',
};
const DECISION_HELP:Record<DirectorFrame['gesture_decision'],string>={
  not_requested:'In questo passaggio non è stato richiesto un nuovo gesto.',
  admitted:'Il Director ha ammesso il gesto in questo passaggio.',
  duplicate_ignored:'La stessa richiesta era già stata consumata: non viene riavviata.',
  session_capacity_reached:'Il limite di identificativi della sessione è stato raggiunto.',
  late_request:'La richiesta è arrivata troppo tardi per questa sequenza.',
  expired_request:'Il gesto richiesto aveva già esaurito il suo tempo.',
  incompatible:'Il Director non ha ammesso il gesto nelle condizioni di questo passaggio.',
};
function relativeTime(frame:DirectorFrame,first:DirectorFrame){
  return ((frame.now_monotonic_ms-first.now_monotonic_ms)/1000).toFixed(3)+' s';
}

export function VisualDirectorTimeline({robotId,simulation,visible,onEditSequence}:{robotId:string;simulation:SimulationRun|null;visible:boolean;onEditSequence:()=>void}){
  const input=useRef<HTMLInputElement>(null);
  const revision=useRef(0);
  const [frames,setFrames]=useState<DirectorFrame[]>([]);
  const [index,setIndex]=useState(0);
  const [playing,setPlaying]=useState(false);
  const [speed,setSpeed]=useState<PlaybackSpeed>(1);
  const [filename,setFilename]=useState('');
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(false);
  const [demoLabel,setDemoLabel]=useState<string|null>(null);
  const [runLabel,setRunLabel]=useState<string|null>(null);
  const source=useRef<'none'|'simulation'|'file'|'demo'>('none');
  const frame=frames[index];
  useEffect(()=>()=>{revision.current+=1;},[]);
  useEffect(()=>{
    if(simulation){
      revision.current+=1;source.current='simulation';
      setFrames(simulation.frames);setIndex(0);setPlaying(simulation.frames.length>1&&visible);
      setFilename('');setDemoLabel(null);setRunLabel(simulation.title);setLoading(false);setError('');
    }else if(source.current==='simulation'){
      revision.current+=1;source.current='none';
      setPlaying(false);setFrames([]);setIndex(0);setRunLabel(null);setError('');
    }
  },[simulation]);
  useEffect(()=>{if(!visible)setPlaying(false);},[visible]);
  useEffect(()=>{
    if(!visible||!playing||!frame||index>=frames.length-1)return;
    const nextIndex=index+1;
    const timer=window.setTimeout(()=>{
      setIndex(nextIndex);
      if(nextIndex===frames.length-1)setPlaying(false);
    },playbackDelay(frame,frames[nextIndex],speed));
    return()=>window.clearTimeout(timer);
  },[playing,frames,index,frame,speed,visible]);

  function clear(){
    revision.current+=1;source.current='none';setPlaying(false);setFrames([]);setIndex(0);
    setFilename('');setError('');setLoading(false);setDemoLabel(null);setRunLabel(null);
  }
  async function importTimeline(event:ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0];
    event.target.value='';
    if(!file)return;
    const token=++revision.current;source.current='file';
    setPlaying(false);setLoading(true);setFrames([]);setIndex(0);setError('');setFilename('');setDemoLabel(null);setRunLabel(null);
    try{
      if(file.size<1||file.size>MAX_DIRECTOR_FILE)throw new Error('size');
      const raw=await file.text();
      if(token!==revision.current)return;
      const result=readDirectorTimeline(raw,robotId);
      setFrames(result);setFilename(file.name.slice(0,100));
    }catch(e){
      if(token===revision.current)setError(e instanceof TimelineImportHint?e.message:'Timeline rifiutata: scegli il risultato JSON completo del Director. Formato o sessione non validi.');
    }finally{
      if(token===revision.current)setLoading(false);
    }
  }
  function playDemo(id:LessonId){
    clear();
    try{
      const result=loadLessonDemo(id);source.current='demo';
      setFrames(result);setIndex(0);setDemoLabel(LESSONS.find(l=>l.id===id)?.title??id);
      setPlaying(result.length>1);
    }catch{setError('Esempio didattico non disponibile. Puoi importare un risultato JSON del Director.');}
  }
  function select(i:number){setPlaying(false);setIndex(i);}
  function toggle(){
    if(frames.length<2)return;
    if(playing){setPlaying(false);return;}
    if(index===frames.length-1)setIndex(0);
    setPlaying(true);
  }
  function exportFrame(){
    if(!frame)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(frame.composition,null,2)+'\n'],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;
    link.download='expression-director-frame-'+frame.robot_id+'-'+frame.sequence+'.preview.json';
    link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const gapCapped=frames.some((f,i)=>i>0&&(f.now_monotonic_ms-frames[i-1].now_monotonic_ms)/speed>MAX_PLAYBACK_GAP_MS);
  return <section id="expression-timeline" className="panel overflow-hidden scroll-mt-6" aria-label="Expression Timeline Studio">
    <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-5 sm:p-6">
      <div><p className="eyebrow flex items-center gap-2"><Clock size={16}/> Expression Director · 0.2D</p>
        <h2 className="mt-2 text-lg font-semibold">Expression Timeline Studio</h2>
        <p className="mt-2 max-w-3xl text-xs leading-6 text-muted">Riproduzione delle decisioni già calcolate dal motore Visual Feedback.
          La Console mostra i campioni originali, non genera nuovi eventi né interpreta una sessione live.</p></div>
      <span className="inline-flex items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-[10px] font-semibold text-amber-200"><LockKeyhole size={14}/> OFFLINE · NO HARDWARE</span>
    </header>
    <div className="space-y-3 border-b border-line bg-[#0b1824] p-5">
      <details className="rounded-xl border border-line bg-[#0b1722] p-4">
        <summary className="cursor-pointer text-sm font-semibold text-slate-300">Demo originali · non usano la bozza modificata</summary>
        <p className="mt-2 text-xs leading-5 text-muted">Tre esempi fissi già elaborati dal Director Python, nel profilo didattico <code>{DEMO_SCOPE}</code>. Per vedere la tua sequenza modificata, usa Simula nell’editor.</p>
        <div className="mt-3 flex flex-wrap gap-2">{LESSONS.map(l=><button key={l.id} type="button" onClick={()=>playDemo(l.id)} className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-slate-300"><Play size={14}/> Demo: {l.title}</button>)}</div>
      </details>
      <p className="text-xs leading-6 text-muted">Importa l'array JSON completo prodotto da <code>python3 scripts/expression_director_preview.py</code>.
        Ambito sintetico selezionato: <code className="text-slate-200">{robotId}</code>. Max 128 frame / 2 MiB.</p>
      <div className="flex flex-wrap items-center gap-3">
        <input ref={input} type="file" accept=".json,application/json" onChange={importTimeline} className="sr-only" aria-label="Apri timeline Director JSON"/>
        <button type="button" onClick={()=>input.current?.click()} className="inline-flex items-center gap-2 rounded-lg border border-mint/40 bg-mint/10 px-4 py-2 text-xs font-semibold text-mint"><Upload size={15}/> Importa timeline</button>
        {(frames.length>0||loading||error)&&<button type="button" onClick={clear} className="rounded-lg border border-line px-3 py-2 text-xs">Chiudi / annulla import</button>}
        {filename&&<span className="max-w-full break-all text-xs text-muted">{filename}</span>}
      </div>
      {loading&&<p role="status" className="text-xs text-muted">Validazione file locale…</p>}
      {error&&<p role="alert" className="rounded-md border border-rose-400/30 bg-rose-400/10 p-3 text-xs text-rose-200">{error}</p>}
    </div>
    {frame?<div className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs text-muted">
        <span>Traccia: <strong className="text-slate-200">{demoLabel?'Demo · '+demoLabel:runLabel?'Simulazione locale · '+runLabel:'Risultato importato'}</strong></span>
        <span>· Ambito della traccia: <code className="text-mint">{frame.robot_id}</code></span>
        {demoLabel&&<span className="text-amber-200">Demo separata · il profilo {robotId} non è cambiato</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onEditSequence} className="rounded-lg border border-mint/40 px-3 py-2 text-xs font-semibold text-mint">← Modifica sequenza</button>
        <button type="button" onClick={toggle} disabled={frames.length<2} className="inline-flex items-center gap-2 rounded-lg bg-mint px-4 py-2 text-xs font-semibold text-[#07141b] disabled:opacity-40">
          {playing?<Pause size={15}/>:<Play size={15}/>} {playing?'Pausa':index===frames.length-1?'Ripeti questa traccia':'Riproduci questa traccia'}
        </button>
        <button type="button" onClick={()=>select(0)} className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs"><RotateCcw size={14}/> Inizio</button>
        <button type="button" disabled={index===0} onClick={()=>select(index-1)} className="rounded-lg border border-line px-3 py-2 text-xs disabled:opacity-40">Precedente</button>
        <button type="button" disabled={index===frames.length-1} onClick={()=>select(index+1)} className="rounded-lg border border-line px-3 py-2 text-xs disabled:opacity-40">Successivo</button>
        <label className="flex items-center gap-2 text-xs text-muted">Velocità
          <select className="rounded-lg border border-line bg-[#0b1824] px-2 py-2 text-slate-200" value={speed} onChange={e=>{setPlaying(false);setSpeed(Number(e.target.value) as PlaybackSpeed);}}>
            <option value={0.5}>0.5×</option><option value={1}>1×</option><option value={2}>2×</option>
          </select></label>
        <button type="button" onClick={exportFrame} className="ml-auto inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs"><Download size={14}/> Esporta frame</button>
      </div>
      <VisualTraceGraph frames={frames} index={index} onSelect={select}/>
      <div className="rounded-xl border border-line bg-[#0b1722] p-4">
        <div className="flex flex-wrap justify-between gap-2 text-xs">
          <span>Frame {index+1}/{frames.length} · sequenza {frame.sequence}</span>
          <span className="font-mono text-mint">{relativeTime(frame,frames[0])} / {relativeTime(frames[frames.length-1],frames[0])}</span>
        </div>
        <input aria-label="Seleziona frame timeline" type="range" min={0} max={frames.length-1} step={1} value={index}
          onChange={e=>select(Number(e.target.value))} disabled={frames.length===1} className="mt-4 w-full accent-emerald-400"/>
        <p className="mt-2 text-[11px] leading-5 text-muted">Tempi relativi ai campioni originali. Pausa e ricerca per frame; nessuna interpolazione o simulazione di nuovi tick. {gapCapped?'Le attese superiori a 5 s sono abbreviate durante la riproduzione.':''}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-line p-3"><p className="eyebrow">DECISIONE DIRECTOR</p><p className="mt-2 text-sm font-semibold text-mint">{DECISION_LABELS[frame.gesture_decision]}</p></div>
        <div className="rounded-lg border border-line p-3"><p className="eyebrow">TRANSIZIONE GESTO</p><p className="mt-2 text-sm font-semibold">{TRANSITION_LABELS[frame.previous_gesture_transition]}</p></div>
        <div className="rounded-lg border border-line p-3"><p className="eyebrow">ID CONSUMATI</p><p className="mt-2 font-mono text-sm">{frame.seen_gesture_count} / 256</p></div>
      </div>
      <div className="rounded-lg border border-mint/20 bg-mint/5 p-3 text-xs leading-5"><strong className="text-mint">Cosa è successo? </strong>{DECISION_HELP[frame.gesture_decision]} {frame.previous_gesture_transition!=='none'&&<span>Gesto precedente: {TRANSITION_LABELS[frame.previous_gesture_transition].toLowerCase()}.</span>}</div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-[11px] text-muted">
        <span>Sessione: <code>{frame.session_id}</code></span><span>Gesto attivo: <code>{frame.active_gesture_id??'—'}</code></span><span>Terminato: <code>{frame.ended_gesture_id??'—'}</code></span>
      </div>
      <div className="ve-director-snapshot rounded-xl border border-line"><CompositionFrameView data={frame.composition}/></div>
      <div className="max-h-[360px] overflow-auto rounded-xl border border-line">
        <table className="w-full min-w-[710px] text-left text-xs">
          <caption className="border-b border-line p-3 text-left text-[11px] text-muted">Traccia originale · seleziona un frame</caption>
          <thead className="sticky top-0 z-10 bg-[#0b1722] text-muted"><tr>{['Frame','Tempo','Stato','Espressione','Decisione','Transizione','Ring'].map(h=><th key={h} scope="col" className="px-3 py-3">{h}</th>)}</tr></thead>
          <tbody>{frames.map((f,i)=><tr key={f.sequence} className={'border-t border-line '+(i===index?'bg-mint/10':'')}>
            <td className="px-3 py-2"><button type="button" aria-current={i===index?'step':undefined} onClick={()=>select(i)} className="rounded-md border border-line px-2 py-1 font-mono text-mint">{f.sequence}</button></td>
            <td className="whitespace-nowrap px-3 py-2 font-mono">{relativeTime(f,frames[0])}</td>
            <td className="px-3 py-2">{f.composition.functional_scene}</td><td className="px-3 py-2">{f.composition.social_overlay?.scene??'—'}</td>
            <td className="px-3 py-2">{DECISION_LABELS[f.gesture_decision]}</td><td className="px-3 py-2">{TRANSITION_LABELS[f.previous_gesture_transition]}</td>
            <td className="whitespace-nowrap px-3 py-2 font-mono"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full border border-slate-400" style={{backgroundColor:f.composition.ring_intent.color}}/>{f.composition.ring_intent.color}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="text-[11px] text-amber-200">Anteprima statica di ogni campione, non prova di emissione fisica, autenticità o validità operativa. Nessuna modifica al catalogo o ai dispositivi.</p>
    </div>:<div className="grid min-h-[145px] place-items-center p-6 text-center text-xs text-muted"><div><p>Nessuna timeline caricata.</p><button type="button" onClick={onEditSequence} className="mt-3 rounded-lg border border-mint/30 bg-mint/10 px-4 py-2 font-semibold text-mint">Torna a costruire la sequenza →</button></div></div>}
  </section>;
}
