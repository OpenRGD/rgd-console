'use client';
import {memo,useEffect,useMemo,useRef,useState} from 'react';
import './visual-rhythm-research.css';
import type {ChangeEvent} from 'react';
import {CompositionOutputs} from './eye-composition-preview';
import {fetchResearch,fetchCustomResearch,customDraft,importRhythmDraft,profileCanonical,RHYTHM_OWNER,sampleIndexAt,requireSameResearchTimeline,PROFILE_IDS,type PresetId,type ResearchProfile,type RhythmParameters,type ResearchBundle,type Scenario} from '@/lib/visual-rhythm-research';

const TITLES={turn:'Turno Voice senza gesti',social:'Turno Voice con gesti sociali','idle-gaze':'Attesa, sguardo e blink periodico'} as const;
const button='rounded-lg border border-line px-3 py-2 text-xs text-slate-200 disabled:opacity-40';
const modes=['static','periodic','contextual'] as const;
const SampledOutputs=memo(CompositionOutputs);
const labels={static:'Statica',periodic:'Periodica · C.4A',contextual:'Contestuale',reference:'Natural · riferimento'};
const PROFILES={
 minimal:{title:'Minimal',description:'Essenziale · pochi movimenti'},
 natural:{title:'Natural',description:'Equilibrato · riferimento'},
 attentive:{title:'Attentive',description:'Sguardo più reattivo'},
 expressive:{title:'Expressive',description:'Gesti più marcati'},
 custom:{title:'Personalizzato',description:'Profilo sperimentale calcolato'},
} as const;

type NumericKey=Exclude<keyof RhythmParameters,'contextual_blink'>;
function MixerSlider({label,value,min,max,unit,low,high,onChange}:{label:string;value:number;min:number;max:number;unit:string;low:string;high:string;onChange:(value:number)=>void}){
 return <label className="block min-w-0 rounded-xl border border-line p-3 text-xs">
  <span className="flex items-center justify-between gap-2"><strong className="text-slate-100">{label}</strong><output className="font-mono text-mint">{value}{unit}</output></span>
  <input aria-label={label} aria-valuetext={value+unit} className="mt-3 w-full accent-emerald-400" type="range" min={min} max={max} step={1} value={value} onChange={e=>onChange(Number(e.target.value))}/>
  <span className="mt-1 flex justify-between gap-2 text-[10px] text-muted"><span>{low}</span><span>{high}</span></span>
 </label>;
}

export function VisualRhythmResearch({visible}:{visible:boolean}){
 const [data,setData]=useState<ResearchBundle|null>(null);
 const [reference,setReference]=useState<ResearchBundle|null>(null);
 const [requested,setRequested]=useState<PresetId>('natural');
 const [draft,setDraft]=useState<ResearchProfile|null>(null);
 const importRevision=useRef(0);
 const [scenario,setScenario]=useState<Scenario['id']>('turn');
 const [index,setIndex]=useState(0);
 const [speed,setSpeed]=useState(1);
 const [playing,setPlaying]=useState(false);
 const [reduced,setReduced]=useState(false);
 const [loading,setLoading]=useState(false);
 const [elapsedMs,setElapsedMs]=useState<number|null>(null);
 const [error,setError]=useState('');
 const [mode,setMode]=useState<'all'|'profiles'|typeof modes[number]>('all');
 const request=useRef<AbortController|null>(null);
 const currentIndex=useRef(0);
 const selected=data?.scenarios.find(s=>s.id===scenario);
 const samples=selected?.samples;
 const row=samples?.[index];
 const referenceRow=reference?.scenarios.find(s=>s.id===scenario)?.samples[index];
 const currentProfile=data?.profile.profile_id??requested;
 const parameters=data?.profile.parameters;
 const dirty=useMemo(()=>!!(draft&&data&&profileCanonical(draft.parameters)!==profileCanonical(data.profile.parameters)),[draft,data]);
 const eventMarkers=useMemo(()=>samples?.flatMap((s,i)=>s.event&&s.event!=='heartbeat'?[{index:i,time:s.t,event:s.event}]:[])??[],[samples]);
 const p=draft?.parameters;
 const cardModes:readonly ('static'|'periodic'|'contextual'|'reference')[]=mode==='profiles'?['reference','contextual']:modes;
 const target=row?selected?.targets[row.target]:undefined;
 function seek(i:number){setPlaying(false);setIndex(i);currentIndex.current=i;}
 useEffect(()=>{
  if(!visible){setPlaying(false);request.current?.abort();request.current=null;importRevision.current+=1;setLoading(false);}
 },[visible]);
 useEffect(()=>()=>{request.current?.abort();request.current=null;importRevision.current+=1;},[]);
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
 async function calculate(profile:PresetId|ResearchProfile){
  request.current?.abort();
  importRevision.current+=1;
  const controller=new AbortController();request.current=controller;
  const restore=data?currentIndex.current:0;
  const started=performance.now();
  setPlaying(false);setLoading(true);setError('');seek(restore);
  try{
   const bundle=typeof profile==='string'?await fetchResearch(controller.signal,profile):await fetchCustomResearch(profile,controller.signal);
   const natural=bundle.profile.profile_id==='natural'?bundle:(reference??await fetchResearch(controller.signal,'natural'));
   requireSameResearchTimeline(natural,bundle);
   if(request.current!==controller||controller.signal.aborted)return;
   setReference(natural);setData(bundle);setDraft(customDraft(bundle.profile));
   setElapsedMs(Math.round(performance.now()-started));
   if(typeof profile==='string')setRequested(profile);
   const size=bundle.scenarios.find(s=>s.id===scenario)?.samples.length??1;
   seek(Math.min(restore,size-1));
   setMode(bundle.profile.profile_id==='natural'?'all':'profiles');
  }catch(e){if(request.current===controller&&!controller.signal.aborted)setError(e instanceof Error?e.message:'Dataset non disponibile.');}
  finally{if(request.current===controller){request.current=null;setLoading(false);}}
 }
 function cancelCalculation(){
  request.current?.abort();request.current=null;importRevision.current+=1;setLoading(false);setPlaying(false);
 }
 function togglePlayback(){
  if(!samples||reduced||loading)return;
  if(playing){setPlaying(false);return;}
  if(currentIndex.current===samples.length-1){currentIndex.current=0;setIndex(0);}
  setPlaying(true);
 }
 function load(profile:PresetId=requested){
  if(dirty&&!window.confirm('Sostituire la bozza non calcolata con il preset selezionato?'))return;
  void calculate(profile);
 }
 function changeNumber(key:NumericKey,value:number){
  importRevision.current+=1;setPlaying(false);setError('');
  setDraft(previous=>previous?{...previous,parameters:{...previous.parameters,[key]:value}}:previous);
 }
 function resetDraft(){
  importRevision.current+=1;setError('');
  if(data)setDraft(customDraft(data.profile));
 }
 async function importDraft(event:ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0];event.target.value='';
  if(!file||!data||loading)return;
  const revision=++importRevision.current;
  setPlaying(false);setError('');
  try{
   if(file.size<1||file.size>8192)throw Error('Profilo vuoto o oltre 8 KiB.');
   const imported=importRhythmDraft(await file.text());
   if(importRevision.current!==revision)return;
   setDraft(imported);
  }catch(e){if(importRevision.current===revision)setError(e instanceof Error?e.message:'Profilo non valido.');}
 }
 function exportProfile(){
  if(!data)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(data.profile,null,2)+'\n'],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='visual-rhythm-'+data.profile.profile_id+'.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function changeScenario(id:Scenario['id']){seek(0);setScenario(id);}
 return <section className="panel ve-rhythm-research min-w-0 overflow-hidden" aria-label="Laboratorio comparativo ritmo espressivo" aria-busy={loading}>
  <header className="space-y-3 border-b border-line p-4 sm:p-5">
   <div className="flex flex-wrap items-start justify-between gap-2">
    <div><p className="eyebrow text-mint">Visual Studio · Laboratorio espressivo</p>
     <h2 className="mt-1 text-xl font-semibold">Scegli il ritmo espressivo</h2>
     <p className="mt-1 text-xs leading-5 text-muted">Scegli un preset, osserva gli occhi, poi personalizza il movimento.</p></div>
    <span className="rounded-full border border-amber/30 bg-amber/5 px-3 py-1 text-[10px] font-semibold text-amber-200">SOLO SIMULAZIONE</span>
   </div>
   <p className="text-[11px] leading-5 text-muted">Stessa sequenza sintetica per tutti i profili. Nessun dispositivo o robot reale collegato.</p>
   <div role="group" aria-label="Profili espressivi" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
    {PROFILE_IDS.map(id=><button type="button" key={id} disabled={loading} aria-pressed={currentProfile===id}
     onClick={()=>void load(id)}
     className={'min-w-0 rounded-xl border p-3 text-left '+(currentProfile===id?'border-mint/60 bg-mint/10':'border-line bg-[#111e2b]')}>
     <span className="block text-sm font-semibold">{PROFILES[id].title}</span>
     <span className="mt-1 block text-xs text-muted">{PROFILES[id].description}</span>
    </button>)}
   </div>
   <div className="flex flex-wrap items-center gap-2">
    {currentProfile!=='custom'&&<button type="button" className={button+(!data?' ve-rhythm-primary':'')} disabled={loading} onClick={()=>load()}>{loading?'Caricamento…':data?'Ricarica dataset sintetico':'Carica dataset sintetico'}</button>}
    {data&&<span role="status" className="ve-rhythm-chip text-xs text-mint">Profilo calcolato: {PROFILES[data.profile.profile_id].title}</span>}
    {elapsedMs!==null&&<span className="text-[11px] text-muted" data-testid="rhythm-roundtrip">Ultima richiesta: {(elapsedMs/1000).toFixed(2)} s</span>}
   </div>
   {loading&&<div className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-3"><p role="status" className="text-xs text-muted">Calcolo in corso nel laboratorio Python; il risultato precedente resta visibile.</p><button type="button" className={button} onClick={cancelCalculation}>Annulla calcolo</button></div>}
   {error&&<p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-400/5 p-3 text-xs text-rose-300">{error}</p>}
  </header>
  {!data&&!loading&&<div className="ve-rhythm-empty p-6 text-center"><div className="ve-rhythm-empty-eyes" aria-hidden="true"><span/><span/></div><h3 className="mt-3 text-sm font-semibold">Il tuo primo esperimento</h3><p className="mt-1 text-xs text-muted">Seleziona un preset oppure carica Natural. Da lì potrai confrontare i profili e creare la tua variante.</p></div>}
  {selected&&row&&target&&samples&&<fieldset disabled={loading} className="min-w-0 space-y-5 p-4 sm:p-5" aria-label="Anteprima calcolata">
   <div className="grid gap-3 md:grid-cols-3">
    <label className="text-xs text-muted">Scenario
     <select aria-label="Scenario ritmo" className="mt-1 block w-full rounded-lg border border-line bg-[#111e2b] p-2 text-slate-100" value={scenario} onChange={e=>changeScenario(e.target.value as Scenario['id'])}>
      {data?.scenarios.map(s=><option key={s.id} value={s.id}>{TITLES[s.id]}</option>)}
     </select>
    </label>
    <label className="text-xs text-muted">Visualizzazione
     <select aria-label="Modalità confronto" className="mt-1 block w-full rounded-lg border border-line bg-[#111e2b] p-2 text-slate-100" value={mode} onChange={e=>setMode(e.target.value as typeof mode)}>
      <option value="all">Affiancate A/B/C</option>{data?.profile.profile_id!=='natural'&&<option value="profiles">Natural vs {PROFILES[currentProfile].title}</option>}{modes.map(m=><option key={m} value={m}>{labels[m]}</option>)}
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
     <button type="button" className={button+' ve-rhythm-primary'} disabled={reduced} onClick={togglePlayback}>{playing?'Pausa ritmo':'Riproduci ritmo'}</button>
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
   <div data-testid="rhythm-stage" className={'ve-rhythm-stage grid gap-3 '+(mode==='all'?'xl:grid-cols-3':mode==='profiles'?'md:grid-cols-2':'')}>
    {cardModes.filter(m=>mode==='all'||mode==='profiles'||mode===m).map(m=>{
     const d=m==='static'?null:m==='reference'?referenceRow?.contextual??null:row[m];
     const title=m==='contextual'?PROFILES[currentProfile].title+' · Contestuale':labels[m];
     const pose=d?.eyes??target.expression.eyes;
     return <section key={m} data-testid={'rhythm-'+m} className="min-w-0 rounded-xl border border-line p-3" aria-label={title}>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <SampledOutputs data={target} sampledEyes={pose} staticFrame compact researchCompact/>
      {d?<details className="mt-2 text-[11px] text-muted"><summary className="cursor-pointer">Dettagli del campione</summary>
       <p className="mt-2 break-words font-mono text-[10px] text-muted">Apertura L/R: {pose.left.openness.toFixed(3)} / {pose.right.openness.toFixed(3)} · gaze X: {pose.left.gaze_x.toFixed(3)}</p><dl className="mt-2 grid grid-cols-2 gap-1">
       <dt>Blink ({d.blink_kind})</dt><dd>{d.blink.toFixed(2)}</dd><dt>Micro</dt><dd>{d.micro.toFixed(2)}</dd><dt>Respiro visivo</dt><dd>{d.breath.toFixed(2)}</dd>
       <dt>Geometria residua</dt><dd>{d.geometry_ms} ms</dd><dt>Gaze residuo</dt><dd>{d.gaze_ms} ms</dd><dt>Cue</dt><dd className="break-words">{d.cue}</dd>
       <dt>Interruzione / soppressione</dt><dd className="break-words">{d.cut??d.suppression??'—'}</dd>
      </dl></details>:<p className="mt-2 text-xs text-muted">Target puro del Composer, senza animazione.</p>}
     </section>;
    })}
   </div>
  </fieldset>}
  {p&&data&&draft&&<fieldset disabled={loading} className="min-w-0 space-y-3 border-t border-line p-4 sm:p-5" aria-label="Expressive Mixer">
   <div className="flex flex-wrap items-center justify-between gap-2">
    <div><h3 className="text-sm font-semibold">Expressive Mixer</h3><p className="mt-1 text-xs text-muted">Regola cinque aspetti del movimento. Calcola quando sei pronto.</p></div>
    <span role="status" className={'rounded-lg border px-3 py-2 text-xs '+(dirty?'border-amber/40 text-amber-200':'border-line text-muted')}>
     {dirty?'Bozza modificata · non calcolata':'Bozza allineata al risultato'}
    </span>
   </div>
   <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
    <MixerSlider label="Fluidità" value={p.geometry_ms} min={160} max={360} unit=" ms" low="Rapida" high="Distesa" onChange={v=>changeNumber('geometry_ms',v)}/>
    <MixerSlider label="Reattività" value={p.active_gaze_ms} min={60} max={Math.min(120,p.gaze_ms)} unit=" ms" low="Rapida" high="Graduale" onChange={v=>changeNumber('active_gaze_ms',v)}/>
    <MixerSlider label="Vivacità" value={p.micro_intensity_pct} min={0} max={150} unit="%" low="Assente" high="Marcata" onChange={v=>changeNumber('micro_intensity_pct',v)}/>
    <MixerSlider label="Ritmo" value={p.blink_interval_pct} min={75} max={150} unit="%" low="Più frequenti" high="Più rari" onChange={v=>changeNumber('blink_interval_pct',v)}/>
    <MixerSlider label="Respiro" value={p.breath_intensity_pct} min={0} max={150} unit="%" low="Assente" high="Marcato" onChange={v=>changeNumber('breath_intensity_pct',v)}/>
   </div>
   <details className="rounded-xl border border-line p-3 text-xs text-muted"><summary className="cursor-pointer">Regolazioni avanzate della bozza</summary>
    <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
     <MixerSlider label="Sguardo normale" value={p.gaze_ms} min={Math.max(80,p.active_gaze_ms)} max={180} unit=" ms" low="Rapido" high="Graduale" onChange={v=>changeNumber('gaze_ms',v)}/>
     <MixerSlider label="Durata blink" value={p.blink_duration_pct} min={80} max={120} unit="%" low="Breve" high="Lungo" onChange={v=>changeNumber('blink_duration_pct',v)}/>
     <MixerSlider label="Durata microespressione" value={p.micro_duration_ms} min={160} max={400} unit=" ms" low="Breve" high="Lunga" onChange={v=>changeNumber('micro_duration_ms',v)}/>
     <MixerSlider label="Periodo respiro" value={p.breath_period_pct} min={75} max={150} unit="%" low="Rapido" high="Lento" onChange={v=>changeNumber('breath_period_pct',v)}/>
    </div>
    <label className="mt-3 flex items-center gap-2"><input type="checkbox" checked={p.contextual_blink} onChange={e=>{importRevision.current+=1;setPlaying(false);setDraft(previous=>previous?{...previous,parameters:{...previous.parameters,contextual_blink:e.target.checked}}:previous);}}/> Blink contestuale</label>
   </details>
   <div className="flex flex-wrap items-center gap-2">
    <button type="button" disabled={!dirty||loading} className="ve-rhythm-primary rounded-lg border px-4 py-2 text-xs font-semibold disabled:opacity-40" onClick={()=>void calculate(draft)}>Calcola anteprima personalizzata</button>
    <button type="button" disabled={!dirty} className={button} onClick={resetDraft}>Annulla modifiche</button>
    <label className={button+' cursor-pointer'}>Importa profilo JSON<input className="sr-only" type="file" accept=".json,application/json" aria-label="Importa profilo JSON" onChange={importDraft}/></label>
   </div>
   <p className="text-[11px] leading-5 text-muted">La bozza non modifica gli occhi finché non viene ricalcolata. I parametri sono esclusivamente di ricerca; il riferimento Natural, i dati sorgente e gli stati funzionali non cambiano.</p>
  </fieldset>}
  {selected&&row&&target&&samples&&<fieldset disabled={loading} className="min-w-0 space-y-3 border-t border-line p-4 sm:p-5" aria-label="Diagnostica esperimento">
   <details aria-label="Eventi timeline ritmo" className="rounded-xl border border-line p-4">
    <summary className="cursor-pointer text-sm font-semibold">Eventi espliciti del turno</summary>
    <p className="mt-1 text-xs text-muted">Salta al campione dell’evento: nessun evento audio è misurato.</p>
    <div className="mt-3 flex flex-wrap gap-2">{eventMarkers.map(s=><button key={s.index} className={button+' break-all'} type="button" onClick={()=>seek(s.index)} aria-pressed={s.index===index}>{s.time} ms · {s.event}</button>)}</div>
   </details>
   {parameters&&data&&<details className="rounded-xl border border-line p-4 text-xs text-muted"><summary className="cursor-pointer font-semibold">Avanzate · parametri effettivi</summary>
    <dl className="mt-3 grid gap-2 sm:grid-cols-2">
     {[
       ['Transizione occhi',parameters.geometry_ms+' ms'],
       ['Sguardo normale / attivo',parameters.gaze_ms+' / '+parameters.active_gaze_ms+' ms'],
       ['Intervallo blink (% ricetta)',parameters.blink_interval_pct+'%'],
       ['Durata blink (% ricetta)',parameters.blink_duration_pct+'%'],
       ['Blink contestuale',parameters.contextual_blink?'Attivo':'Disattivo'],
       ['Microespressione',parameters.micro_intensity_pct+'% · '+parameters.micro_duration_ms+' ms'],
       ['Respiro visivo',parameters.breath_intensity_pct+'%'],
       ['Periodo respiro (% base)',parameters.breath_period_pct+'%'],
     ].map(([label,value])=><div key={label} className="flex justify-between gap-2 rounded border border-line p-2"><dt>{label}</dt><dd className="font-mono text-slate-100">{value}</dd></div>)}
    </dl>
    <p className="mt-3 break-all font-mono text-[10px]">Profilo: {data.profile_digest}</p>
    <p className="mt-1 break-all font-mono text-[10px]">Owner: {RHYTHM_OWNER} · demo-rhythm-research</p>
    <p className="mt-2">Valori dell’ultimo profilo calcolato dal motore Python. Esportazione del risultato applicato, non della bozza. Nessuna configurazione robot.</p>
    <button type="button" className={button+' mt-2'} onClick={exportProfile}>Esporta profilo JSON</button>
   </details>}
  </fieldset>}
 </section>;
}
