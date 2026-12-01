'use client';
import {useEffect,useRef,useState} from 'react';
import {CompositionOutputs} from './eye-composition-preview';
import {fetchResearch,RHYTHM_OWNER,sampleIndexAt,requireSameResearchTimeline,PROFILE_IDS,type ProfileId,type ResearchBundle,type Scenario} from '@/lib/visual-rhythm-research';

const TITLES={turn:'Turno Voice senza gesti',social:'Turno Voice con gesti sociali','idle-gaze':'Attesa, sguardo e blink periodico'} as const;
const button='rounded-lg border border-line px-3 py-2 text-xs text-slate-200 disabled:opacity-40';
const modes=['static','periodic','contextual'] as const;
const labels={static:'Statica',periodic:'Periodica · C.4A',contextual:'Contestuale',reference:'Natural · riferimento'};
const PROFILES={
 minimal:{title:'Minimal',description:'Essenziale · pochi movimenti'},
 natural:{title:'Natural',description:'Equilibrato · riferimento'},
 attentive:{title:'Attentive',description:'Sguardo più reattivo'},
 expressive:{title:'Expressive',description:'Gesti più marcati'},
} as const;

export function VisualRhythmResearch({visible}:{visible:boolean}){
 const [data,setData]=useState<ResearchBundle|null>(null);
 const [reference,setReference]=useState<ResearchBundle|null>(null);
 const [requested,setRequested]=useState<ProfileId>('natural');
 const [scenario,setScenario]=useState<Scenario['id']>('turn');
 const [index,setIndex]=useState(0);
 const [speed,setSpeed]=useState(1);
 const [playing,setPlaying]=useState(false);
 const [reduced,setReduced]=useState(false);
 const [loading,setLoading]=useState(false);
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
 const cardModes:readonly ('static'|'periodic'|'contextual'|'reference')[]=mode==='profiles'?['reference','contextual']:modes;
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
 async function load(profile:ProfileId=requested){
  request.current?.abort();
  const controller=new AbortController();request.current=controller;
  const restore=data?currentIndex.current:0;
  setRequested(profile);setPlaying(false);setData(null);setLoading(true);setError('');seek(restore);
  try{
   const bundle=await fetchResearch(controller.signal,profile);
   const natural=profile==='natural'?bundle:(reference??await fetchResearch(controller.signal,'natural'));
   requireSameResearchTimeline(natural,bundle);
   if(request.current!==controller||controller.signal.aborted)return;
   setReference(natural);setData(bundle);
   const size=bundle.scenarios.find(s=>s.id===scenario)?.samples.length??1;
   seek(Math.min(restore,size-1));
   setMode(profile==='natural'?'all':'profiles');
  }catch(e){if(request.current===controller&&!controller.signal.aborted)setError(e instanceof Error?e.message:'Dataset non disponibile.');}
  finally{if(request.current===controller){request.current=null;setLoading(false);}}
 }
 function exportProfile(){
  if(!data)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(data.profile,null,2)+'\n'],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='visual-rhythm-'+data.profile.profile_id+'.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function changeScenario(id:Scenario['id']){seek(0);setScenario(id);}
 return <section className="panel min-w-0 overflow-hidden" aria-label="Laboratorio comparativo ritmo espressivo">
  <header className="space-y-2 border-b border-line p-5">
   <p className="eyebrow text-mint">VISUAL · C.4C.2 · ricerca offline</p>
   <h2 className="text-xl font-semibold">Scegli il ritmo espressivo</h2>
   <p className="max-w-3xl text-xs leading-5 text-muted">Tre rappresentazioni degli stessi eventi sintetici: target statico, campioni periodici e contestuali calcolati dal motore Python proprietario. Nessuna interpolazione aggiunta dal browser.</p>
   <p className="text-xs text-amber-200">Ambito fisso demo-rhythm-research · non associato al robot selezionato · nessun dispositivo.</p>
   <p className="break-all font-mono text-[10px] text-muted">Owner ricerca: {RHYTHM_OWNER}</p>
   <div role="group" aria-label="Profili espressivi" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
    {PROFILE_IDS.map(id=><button type="button" key={id} disabled={loading} aria-pressed={currentProfile===id}
     onClick={()=>void load(id)}
     className={'min-w-0 rounded-xl border p-3 text-left '+(currentProfile===id?'border-mint/60 bg-mint/10':'border-line bg-[#111e2b]')}>
     <span className="block text-sm font-semibold">{PROFILES[id].title}</span>
     <span className="mt-1 block text-xs text-muted">{PROFILES[id].description}</span>
    </button>)}
   </div>
   <div className="flex flex-wrap items-center gap-2">
    <button type="button" className={button} disabled={loading} onClick={()=>void load()}>{loading?'Caricamento…':data?'Ricarica dataset sintetico':'Carica dataset sintetico'}</button>
    {data&&<span role="status" className="text-xs text-mint">Profilo calcolato: {PROFILES[data.profile.profile_id].title}</span>}
   </div>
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
   <div className={'grid gap-3 '+(mode==='all'?'xl:grid-cols-3':mode==='profiles'?'md:grid-cols-2':'')}>
    {cardModes.filter(m=>mode==='all'||mode==='profiles'||mode===m).map(m=>{
     const d=m==='static'?null:m==='reference'?referenceRow?.contextual??null:row[m];
     const title=m==='contextual'?PROFILES[currentProfile].title+' · Contestuale':labels[m];
     const pose=d?.eyes??target.expression.eyes;
     return <section key={m} data-testid={'rhythm-'+m} className="min-w-0 rounded-xl border border-line p-3" aria-label={title}>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <CompositionOutputs data={target} sampledEyes={pose} staticFrame compact/>
      <p className="mt-2 break-words font-mono text-[10px] text-muted">Apertura L/R: {pose.left.openness.toFixed(3)} / {pose.right.openness.toFixed(3)} · gaze X: {pose.left.gaze_x.toFixed(3)}</p>
      {d?<details className="mt-2 text-[11px] text-muted"><summary className="cursor-pointer">Dettagli del campione</summary><dl className="mt-2 grid grid-cols-2 gap-1">
       <dt>Blink ({d.blink_kind})</dt><dd>{d.blink.toFixed(2)}</dd><dt>Micro</dt><dd>{d.micro.toFixed(2)}</dd><dt>Respiro visivo</dt><dd>{d.breath.toFixed(2)}</dd>
       <dt>Geometria residua</dt><dd>{d.geometry_ms} ms</dd><dt>Gaze residuo</dt><dd>{d.gaze_ms} ms</dd><dt>Cue</dt><dd className="break-words">{d.cue}</dd>
       <dt>Interruzione / soppressione</dt><dd className="break-words">{d.cut??d.suppression??'—'}</dd>
      </dl></details>:<p className="mt-2 text-xs text-muted">Target puro del Composer, senza animazione.</p>}
     </section>;
    })}
   </div>
   <section aria-label="Eventi timeline ritmo" className="rounded-xl border border-line p-4">
    <h3 className="text-sm font-semibold">Eventi espliciti del turno</h3>
    <p className="mt-1 text-xs text-muted">Salta al campione dell’evento: nessun evento audio è misurato.</p>
    <div className="mt-3 flex flex-wrap gap-2">{samples.flatMap((s,i)=>s.event&&s.event!=='heartbeat'?[<button key={i} className={button+' break-all'} type="button" onClick={()=>seek(i)} aria-pressed={i===index}>{s.t} ms · {s.event}</button>]:[])}</div>
   </section>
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
    <p className="mt-3 break-all font-mono text-[10px]">{data.profile_digest}</p>
    <p className="mt-2">Valori calcolati dal profilo Python, non modificati dal browser. Esporta il JSON per una prova custom offline; nessuna configurazione robot.</p>
    <button type="button" className={button+' mt-2'} onClick={exportProfile}>Esporta profilo JSON</button>
   </details>}
  </div>}
 </section>;
}
