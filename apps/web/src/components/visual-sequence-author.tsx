'use client';

import {useEffect,useRef,useState} from 'react';
import {useDraftBaseline,useReportDraftDirty} from '@/hooks/use-draft-state';
import type {ChangeEvent} from 'react';
import {BookOpen,ChevronDown,ChevronUp,Copy,Download,Gamepad2,Play,Plus,Trash2,Upload} from 'lucide-react';
import {checkSimulationLab,labAllowed,simulateSequence,type SimulationRun} from '@/lib/visual-simulation-client';
import {buildDirectorSteps,changePhase,clearGestureRequests,stateOnlyDraft,GESTURE_OPTIONS,lessonDraft,LESSONS,MAX_DRAFT_ROWS,MAX_INPUT_BYTES,MIC_OPTIONS,newDraft,newRow,PHASE_OPTIONS,readDraft,validateDraft} from '@/lib/visual-sequence-author';
import type {DraftRow,Gesture,LessonId,Mic,Phase,RequestMode,SampleMode} from '@/lib/visual-sequence-author';
import type {DirectorFrame} from '@/lib/visual-director-timeline';
import {LEARNING_GUIDES,rowFromGallery,tutorialFeedback,type GalleryAction} from '@/lib/visual-learning';
import {CompositionOutputs} from './eye-composition-preview';
import {phaseLabel,gestureLabel} from './visual-trace-graph';

const INPUT_NAME='director-sequence.input.json';
const RESULT_NAME='director-sequence.result.json';
const COMMAND='python3 scripts/expression_director_preview.py --input "'+INPUT_NAME+'" > "'+RESULT_NAME+'"';
const control='mt-1 w-full rounded-lg border border-line bg-[#0b1824] p-2 text-xs text-slate-100';
const button='inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs font-medium hover:border-mint/40 disabled:opacity-40';
const primary='inline-flex items-center gap-2 rounded-lg border border-mint/40 bg-mint/10 px-4 py-2 text-xs font-semibold text-mint hover:bg-mint/20';
function download(name:string,data:unknown){
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download=name;a.click();
 window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function SampleSelect({label,value,onChange,first}:{label:string;value:SampleMode;onChange:(v:SampleMode)=>void;first:boolean}){
 return <label className="text-xs text-muted">{label}<select className={control} value={value} onChange={e=>onChange(e.target.value as SampleMode)}>
  <option value="sample">Nuovo campione sintetico</option><option value="repeat" disabled={first}>Ripeti il precedente (stesso timestamp)</option><option value="missing">Assente</option>
 </select></label>;
}
export function VisualSequenceAuthor({robotId,onSimulation,onShowTimeline,visible,galleryAction,onDirtyChange}:{robotId:string;onSimulation:(run:SimulationRun|null)=>void;onShowTimeline:()=>void;visible:boolean;galleryAction:GalleryAction|null;onDirtyChange?:(dirty:boolean)=>void}){
 const [draft,setDraft]=useState(()=>lessonDraft(robotId,'hello'));
 const {dirty,markClean}=useDraftBaseline(draft);
 useReportDraftDirty(dirty,onDirtyChange);
 const [selected,setSelected]=useState<LessonId|null>('hello');
 const [advanced,setAdvanced]=useState(false);
 const [rowIndex,setRowIndex]=useState(0);
 const [basePhase,setBasePhase]=useState<Phase>('idle');
 const [draftEdited,setDraftEdited]=useState(false);
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const [exported,setExported]=useState(false);
 const [loading,setLoading]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 const revision=useRef(0);
 const pending=useRef<AbortController|null>(null);
 const [lab,setLab]=useState<'checking'|'ready'|'offline'|'disabled'>('checking');
 const [running,setRunning]=useState(false);
 const [previewFrames,setPreviewFrames]=useState<DirectorFrame[]|null>(null);
 const [autoPreview,setAutoPreview]=useState(false);
 const handledGalleryAction=useRef<GalleryAction|null>(null);
 const [probe,setProbe]=useState(0);
 useEffect(()=>{
  if(!labAllowed(window.location.origin,process.env.NEXT_PUBLIC_RGD_VISUAL_LAB)){setLab('disabled');return;}
  const controller=new AbortController();
  let disposed=false;
  const deadline=window.setTimeout(()=>controller.abort(),3000);
  setLab('checking');
  checkSimulationLab(controller.signal).then(()=>{if(!disposed&&!controller.signal.aborted)setLab('ready');})
   .catch(()=>{if(!disposed)setLab('offline');})
   .finally(()=>window.clearTimeout(deadline));
  return()=>{disposed=true;window.clearTimeout(deadline);controller.abort();};
 },[probe]);
 useEffect(()=>()=>{revision.current+=1;pending.current?.abort();pending.current=null;},[]);
 function invalidateRun(){
  pending.current?.abort();pending.current=null;setRunning(false);setPreviewFrames(null);onSimulation(null);
 }
 function changed(){revision.current+=1;invalidateRun();setDraftEdited(true);setLoading(false);setExported(false);setMessage('');setError('');}
 function edit(i:number,patch:Partial<DraftRow>){
  changed();setDraft(d=>({...d,rows:d.rows.map((r,j)=>j===i?{...r,...patch}:r)}));
 }
 function move(i:number,delta:number){
  const j=i+delta;if(j<0||j>=draft.rows.length)return;
  changed();setRowIndex(j);
  setDraft(d=>{
   // Delays are attached to time slots; moving content does not change timing.
   const rows=d.rows.map(r=>({...r}));
   const a=rows[i],b=rows[j];rows[i]={...b,delay_ms:a.delay_ms};rows[j]={...a,delay_ms:b.delay_ms};
   return {...d,rows};
  });
 }
 function add(){
  if(draft.rows.length>=MAX_DRAFT_ROWS)return;
  changed();setRowIndex(draft.rows.length);setDraft(d=>({...d,rows:[...d.rows,newRow(1000)]}));
 }
 function duplicate(i:number){
  if(draft.rows.length>=MAX_DRAFT_ROWS)return;
  changed();setRowIndex(i+1);setDraft(d=>({...d,rows:[...d.rows.slice(0,i+1),{...d.rows[i],delay_ms:d.rows[i].delay_ms||1000},...d.rows.slice(i+1)]}));
 }
 function remove(i:number){
  if(draft.rows.length<=1)return;
  changed();setRowIndex(Math.min(i,draft.rows.length-2));setDraft(d=>({...d,rows:d.rows.filter((_,j)=>j!==i).map((r,j)=>j===0?{...r,delay_ms:0}:r)}));
 }
 function loadLesson(id:LessonId|null){
  const next=id===null?newDraft(robotId):lessonDraft(robotId,id);
  changed();setSelected(id);setDraft(next);markClean(next);setDraftEdited(false);setRowIndex(0);
  setAdvanced(id==='interrupt'||id==='stale');
 }
 function choose(id:LessonId|null){
  if(dirty&&!window.confirm('Sostituire la sequenza non salvata?'))return;
  loadLesson(id);
 }
 useEffect(()=>{
  if(!galleryAction||handledGalleryAction.current===galleryAction)return;
  handledGalleryAction.current=galleryAction;
  if(galleryAction.kind==='lesson'){loadLesson(galleryAction.lesson);return;}
  const row=rowFromGallery(galleryAction.scene);
  if(!row||draft.rows.length>=MAX_DRAFT_ROWS){setError('Impossibile aggiungere la ricetta: repertorio non selezionabile o sequenza piena.');return;}
  changed();setRowIndex(draft.rows.length);
  setDraft(d=>({...d,rows:[...d.rows,row]}));setMessage('Ricetta aggiunta come nuovo passaggio. Simula per verificarne il risultato.');
 },[galleryAction]);
 function removeGestures(){
  changed();setDraft(clearGestureRequests);setMessage('Tutte le richieste di gesto rimosse; stati, tempi e sguardo conservati.');
 }
 function onlyBaseState(){
  if(!window.confirm('Impostare lo stesso stato base in tutti i passaggi? Tempi e nome rimangono; gesti, sguardo e opzioni avanzate saranno azzerati.'))return;
  changed();setDraft(d=>stateOnlyDraft(d,basePhase));setMessage('Tutti i passaggi hanno ora lo stesso stato base. Premi Simula per verificare.');
 }
 function save(){
  try{download('director-sequence.draft.json',validateDraft(draft,robotId));markClean(draft);setMessage('Download della bozza avviato.');setError('');}
  catch(e){setError(e instanceof Error?e.message:'Bozza non valida.');}
 }
 async function load(event:ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0];event.target.value='';if(!file)return;
  if(dirty&&!window.confirm('Sostituire la sequenza non salvata?'))return;
  invalidateRun();const token=++revision.current;setLoading(true);setError('');setMessage('');
  try{
   if(file.size<1||file.size>MAX_INPUT_BYTES)throw new Error('size');
   const parsed=readDraft(await file.text(),robotId);
   if(token!==revision.current)return;
   setDraft(parsed);markClean(parsed);setSelected(null);setDraftEdited(false);setRowIndex(0);setAdvanced(true);setExported(false);setMessage('Bozza caricata. Nessun dispositivo collegato.');
  }catch{if(token===revision.current)setError('Bozza rifiutata: seleziona un file .draft.json valido per il profilo '+robotId+'.');}
  finally{if(token===revision.current)setLoading(false);}
 }
 function exportInput(){
  try{
   const session=Array.from(window.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
   download(INPUT_NAME,buildDirectorSteps(draft,session));
   setExported(true);setError('');setMessage('Input esportato! Ora usa il motore Python e importa il risultato nella timeline.');
  }catch(e){setError(e instanceof Error?e.message:'Sequenza non valida.');}
 }
 async function runSimulation(mode:'play'|'preview'='play'){
  if(lab!=='ready'||pending.current||loading||!visible)return;
  const token=++revision.current;
  const controller=new AbortController();pending.current=controller;
  const deadline=window.setTimeout(()=>controller.abort(),15000);
  setRunning(true);setError('');setMessage('');
  if(mode==='play')onSimulation(null);
  try{
   const session=Array.from(window.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
   const steps=buildDirectorSteps(draft,session);
   const frames=await simulateSequence(steps,robotId,controller.signal);
   if(token!==revision.current||controller.signal.aborted)return;
   setPreviewFrames(frames);
   if(mode==='play'){
    onSimulation({title:draft.title+(draftEdited?' · modificata':''),frames});setMessage('Sequenza elaborata. Guarda il risultato nella timeline!');
   }else setMessage('Anteprima aggiornata: seleziona un passaggio per esplorare il risultato.');
   // Workspace opens the result tab only for an explicit playback request.
  }catch(e){
   if(token===revision.current)setError(controller.signal.aborted?'Simulazione interrotta o scaduta. Riprova.':e instanceof Error?e.message:'Simulazione non disponibile.');
  }finally{
   window.clearTimeout(deadline);
   if(pending.current===controller){pending.current=null;setRunning(false);}
  }
 }
 function cancelSimulation(){revision.current+=1;setAutoPreview(false);invalidateRun();setMessage('Simulazione annullata. La bozza è conservata; l’anteprima automatica è sospesa.');setError('');}
 async function copyCommand(){
  try{await navigator.clipboard.writeText(COMMAND);setMessage('Comando copiato. Eseguilo nella repository Visual Feedback, con il file input nella stessa cartella.');}
  catch{setMessage('Copia manualmente il comando qui sotto.');}
 }
 let elapsed=0;
 const selectedRow=Math.min(rowIndex,draft.rows.length-1);
 const times=draft.rows.map(r=>{elapsed+=r.delay_ms;return elapsed;});
 elapsed=0;
 let validation='';
 try{validateDraft(draft,robotId);}catch(e){validation=e instanceof Error?e.message:'Bozza non valida.';}
 const currentPreview=previewFrames?.[selectedRow]??null;
 // Opt-in: debounce an edited draft once, never a polling loop or a new request
 // on mere step selection. Existing revision/abort guards reject late responses.
 useEffect(()=>{
  if(!autoPreview||!visible||lab!=='ready'||validation||loading||previewFrames)return;
  const token=revision.current;
  const timer=window.setTimeout(()=>{if(token===revision.current)void runSimulation('preview');},500);
  return()=>window.clearTimeout(timer);
 },[draft,autoPreview,visible,lab,validation,loading,previewFrames]);
 return <section id="sequence-author" aria-label="Laboratorio sequenze espressive" className="panel overflow-hidden scroll-mt-6">
  <header className="border-b border-line p-5 sm:p-6">
   <div className="flex flex-wrap items-start justify-between gap-3">
    <div><p className="eyebrow flex items-center gap-2"><Gamepad2 size={16}/> Expression Director · 0.2E–G</p>
     <h2 className="mt-2 text-xl font-semibold">Laboratorio delle espressioni</h2>
     <p className="mt-2 max-w-3xl text-xs leading-6 text-muted">Crea una piccola storia: scegli cosa succede, quando succede e quale gesto vuoi chiedere. Non serve conoscere il JSON.</p></div>
    <span className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-[10px] font-semibold text-amber-200">GIOCO DIDATTICO · SOLO SIMULAZIONE</span>
   </div>
   <p className="mt-4 text-xs font-semibold text-mint">Scegli una missione · Modifica un passaggio · Simula e osserva</p>
  </header>
  <div className="space-y-5 p-5 sm:p-6">
   <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">Scegli una missione</h3><button type="button" onClick={()=>choose(null)} className={button}><Plus size={14}/> Sequenza vuota</button></div>
   <div className="grid gap-3 lg:grid-cols-3">{LESSONS.map(l=><button key={l.id} type="button" aria-pressed={selected===l.id} onClick={()=>choose(l.id)}
    className={'rounded-xl border p-4 text-left hover:border-mint/50 '+(selected===l.id?'border-mint/50 bg-mint/5':'border-line bg-[#0b1824]')}>
    <span className="text-[10px] font-semibold tracking-widest text-mint">{l.tag}</span><span className="mt-2 block text-sm font-semibold">{l.title}</span>
    <span className="mt-2 block text-xs leading-5 text-muted">{l.description}</span></button>)}</div>
   {selected&&<details className="rounded-xl border border-mint/25 bg-mint/5 p-3" open>
    <summary className="cursor-pointer text-xs font-semibold text-mint"><BookOpen size={15} className="mr-2 inline"/>{LEARNING_GUIDES[selected].title}</summary>
    <p className="mt-2 text-xs text-slate-200">{LEARNING_GUIDES[selected].question}</p>
    <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs leading-5 text-muted">{LEARNING_GUIDES[selected].steps.map(step=><li key={step}>{step}</li>)}</ol>
    {previewFrames?<p role="status" className="mt-3 rounded-lg border border-line p-3 text-xs leading-5 text-mint">{tutorialFeedback(selected,previewFrames)?LEARNING_GUIDES[selected].success:LEARNING_GUIDES[selected].hint}</p>:<p className="mt-2 text-[11px] text-muted">Il riscontro appare dopo un calcolo reale della sequenza.</p>}
   </details>}
   <div className="flex flex-wrap items-end gap-3 border-y border-line py-4">
    <label className="min-w-[200px] flex-1 text-xs text-muted">Nome della sequenza<input className={control} value={draft.title} maxLength={80} onChange={e=>{changed();setDraft(d=>({...d,title:e.target.value}));}}/></label>
    <button type="button" onClick={()=>setAdvanced(a=>!a)} aria-pressed={advanced} className={button}>{advanced?'Mostra controlli essenziali':'Mostra controlli avanzati'}</button>
    <button type="button" onClick={save} className={button}><Download size={14}/> Salva bozza</button>
    <button type="button" onClick={()=>input.current?.click()} className={button}><Upload size={14}/> Apri bozza</button>
    <input ref={input} type="file" accept=".json,application/json" className="sr-only" aria-label="Apri bozza sequenza JSON" onChange={load}/>
   </div>
   <div className="rounded-xl border border-mint/30 bg-mint/5 p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
     <div><p className="text-sm font-semibold">{lab==='ready'?'Motore Python pronto':lab==='checking'?'Controllo motore…':'Modalità offline'}</p>
      <p className="mt-1 text-xs leading-5 text-muted">{lab==='ready'?'Ogni simulazione usa il Director originale. Non comanda alcun dispositivo.':lab==='offline'?'Il laboratorio non risponde. Puoi riprovare o usare le demo e l’export.':lab==='disabled'?'Le demo e l’export funzionano qui; per simulare direttamente apri il laboratorio locale dedicato.':'Verifica del collegamento al laboratorio locale.'}</p></div>
     <div className="flex flex-wrap gap-2">
      {lab==='offline'&&<button type="button" className={button} onClick={()=>setProbe(n=>n+1)}>Riprova collegamento</button>}
      {running?<button type="button" className={button} onClick={cancelSimulation}>Annulla</button>:<button type="button" disabled={lab!=='ready'||!!validation||loading} className={primary+' disabled:opacity-40'} onClick={()=>void runSimulation('play')}><Play size={16}/> Simula la sequenza</button>}
      {running&&<span role="status" className="self-center text-xs text-mint">Director al lavoro…</span>}
     </div>
    </div>
    {error&&<p className="mt-2 text-xs text-rose-200" role="alert">{error}</p>}
   </div>
   <details className="rounded-xl border border-line bg-[#0b1722] p-4">
    <summary className="cursor-pointer text-sm font-semibold">Esperimento rapido · uno stato per tutti</summary>
    <p className="mt-2 text-xs leading-5 text-muted">Lo stato funzionale e i gesti sociali sono indipendenti. Cambiare soltanto lo stato di una carta non elimina il suo gesto. Se vuoi vedere esclusivamente la posa base, prova questi controlli.</p>
    <div className="mt-3 flex flex-wrap items-end gap-2">
     <label className="min-w-[180px] text-xs text-muted">Stato base per tutti<select className={control} value={basePhase} onChange={e=>setBasePhase(e.target.value as Phase)}>{PHASE_OPTIONS.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
     <button type="button" className={button} onClick={onlyBaseState}>Solo stato base</button>
     <button type="button" className={button} onClick={removeGestures}>Rimuovi tutti i gesti</button>
    </div>
    <p className="mt-2 text-[11px] leading-5 text-muted">Solo stato base rinnova i campioni sintetici a ogni passaggio e riporta lo sguardo al centro; mantiene i tempi. Rimuovi tutti i gesti conserva le altre impostazioni. Dopo ogni modifica premi Simula per creare una nuova traccia.</p>
   </details>
   {draftEdited&&<p className="text-xs font-medium text-mint">Bozza modificata · il prossimo calcolo userà questi passaggi, non la demo originale.</p>}
   <p className="text-xs leading-5 text-muted">Profilo: <strong className="text-slate-200">{robotId}</strong> · {draft.rows.length}/{MAX_DRAFT_ROWS} passaggi. Le carte descrivono richieste e fatti inventati, non il risultato dell’arbitraggio. Le durate dei gesti appartengono al repertorio Visual Feedback.</p>
   <div className="grid items-start gap-4 lg:grid-cols-[minmax(200px,240px)_minmax(0,1fr)]">
    <div className="rounded-xl border border-line bg-[#0b1722] p-3">
     <div className="mb-3 flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Passaggi</h3><span className="text-xs text-muted">{draft.rows.length}</span></div>
     <div className="ve-sequence-list space-y-1" aria-label="Elenco passaggi sequenza">
      {draft.rows.map((r,i)=><button type="button" key={i} aria-label={'Modifica passaggio '+(i+1)}
       aria-pressed={selectedRow===i} onClick={()=>setRowIndex(i)}
       className={'flex w-full items-start gap-3 rounded-lg border px-3 py-2.5 text-left '+(selectedRow===i?'border-mint/40 bg-mint/10':'border-transparent hover:bg-white/5')}>
        <span className="mt-1 w-6 shrink-0 font-mono text-xs text-mint">{i+1}</span>
        <span className="min-w-0 flex-1"><span className="block text-xs font-semibold">{r.voice_mode==='sample'?PHASE_OPTIONS.find(([id])=>id===r.phase)?.[1]:r.voice_mode==='repeat'?'Campione precedente':'Voice assente'}</span>
         <span className="mt-1 block text-[11px] text-muted">{r.request_mode==='new'?GESTURE_OPTIONS.find(([id])=>id===r.gesture)?.[1]:r.request_mode==='repeat'?'Ripeti gesto':'Nessun nuovo gesto'}</span></span>
        <span className="shrink-0 font-mono text-[10px] text-muted">{(times[i]/1000).toFixed(3)} s</span>
      </button>)}
     </div>
     <button type="button" disabled={draft.rows.length>=MAX_DRAFT_ROWS} onClick={add} className={primary+' mt-3 w-full justify-center disabled:opacity-40'}><Plus size={16}/> Aggiungi passaggio</button>
    </div>
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(250px,.75fr)]">
    <div className="min-w-0">{draft.rows.map((r,i)=>{
    elapsed+=r.delay_ms;
    if(i!==selectedRow)return null;
    const advancedRow=r.voice_mode!=='sample'||r.mic_mode!=='sample'||r.gaze_mode!=='sample'||r.request_mode==='repeat'||!r.eyes_enabled||r.link!=='ready'||r.reduced_motion||r.capture_confirmed!==(r.phase==='listening')||r.playback_confirmed!==(r.phase==='speaking')||r.mic!==(r.phase==='listening'?'capturing':'unknown');
    return <article key={i} className="rounded-xl border border-line bg-[#0b1722] p-4">
     <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-3"><span className="grid h-8 w-8 place-items-center rounded-lg border border-mint/30 bg-mint/10 font-mono text-sm text-mint">{i+1}</span>
       <div><p className="text-sm font-semibold">Passaggio {i+1}</p><p className="font-mono text-[11px] text-muted">t = {(elapsed/1000).toFixed(3)} s</p></div></div>
      <div className="flex flex-wrap gap-2">
       <button type="button" onClick={()=>move(i,-1)} disabled={i===0} className={button} aria-label={'Sposta passaggio '+(i+1)+' su'}><ChevronUp size={15}/></button>
       <button type="button" onClick={()=>move(i,1)} disabled={i===draft.rows.length-1} className={button} aria-label={'Sposta passaggio '+(i+1)+' giù'}><ChevronDown size={15}/></button>
       <button type="button" onClick={()=>duplicate(i)} disabled={draft.rows.length>=MAX_DRAFT_ROWS} className={button}><Copy size={14}/> Duplica</button>
       <button type="button" onClick={()=>remove(i)} disabled={draft.rows.length===1} className={button} aria-label={'Elimina passaggio '+(i+1)}><Trash2 size={14}/></button>
      </div>
     </div>
     <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <label className="text-xs text-muted">Attesa dal precedente (secondi)<input type="number" min={i===0?0:0.001} max={i===0?0:10} step={0.001} disabled={i===0} className={control} value={r.delay_ms/1000} onChange={e=>edit(i,{delay_ms:Math.round(Number(e.target.value)*1000)})}/></label>
      <label className="text-xs text-muted">Cosa sta facendo?
       <select className={control} disabled={r.voice_mode!=='sample'} value={r.phase} onChange={e=>edit(i,changePhase(r,e.target.value as Phase))}>
        {PHASE_OPTIONS.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
      <label className="text-xs text-muted">Quale espressione chiedere?
       <select className={control} value={r.request_mode==='new'?r.gesture:r.request_mode} onChange={e=>{
        const v=e.target.value;edit(i,v==='none'||v==='repeat'?{request_mode:v}:{request_mode:'new',gesture:v as Gesture});
       }}><option value="none">Nessun nuovo gesto</option>{GESTURE_OPTIONS.map(([v,label])=><option key={v} value={v}>{label}</option>)}<option value="repeat" disabled={!draft.rows.slice(0,i).some(row=>row.request_mode==='new')}>Ripeti richiesta precedente (test replay)</option></select></label>
      <label className="text-xs text-muted">Sguardo richiesto
       <select className={control} disabled={r.gaze_mode!=='sample'} value={r.gaze_x===0&&r.gaze_y===0?'center':r.gaze_y===0&&r.gaze_x===.4?'positive':r.gaze_y===0&&r.gaze_x===-.4?'negative':'custom'}
        onChange={e=>{if(e.target.value==='center')edit(i,{gaze_x:0,gaze_y:0});else if(e.target.value==='positive')edit(i,{gaze_x:.4,gaze_y:0});else if(e.target.value==='negative')edit(i,{gaze_x:-.4,gaze_y:0});else setAdvanced(true);}}>
        <option value="center">Centro</option><option value="negative">X −0,4</option><option value="positive">X +0,4</option><option value="custom">Personalizzato (avanzato)</option></select></label>
     </div>
     {i>0&&<div className="mt-3 flex flex-wrap gap-2">{[500,1000,2000].map(ms=><button key={ms} type="button" onClick={()=>edit(i,{delay_ms:ms})} className="rounded-md border border-line px-2 py-1 text-[11px] text-slate-300">{ms/1000} s</button>)}</div>}
     {!advanced&&advancedRow&&<p className="mt-3 text-[11px] text-amber-200">Questo passaggio usa opzioni avanzate (campioni ripetuti/assenti o impostazioni speciali). Apri i controlli avanzati per ispezionarle.</p>}
     {advanced&&<div className="mt-4 space-y-3 border-t border-line pt-4">
      <div className="grid gap-3 sm:grid-cols-3">
       <SampleSelect label="Voice" value={r.voice_mode} first={i===0} onChange={voice_mode=>edit(i,{voice_mode})}/>
       <SampleSelect label="Microfono" value={r.mic_mode} first={i===0} onChange={mic_mode=>edit(i,{mic_mode})}/>
       <SampleSelect label="Sguardo" value={r.gaze_mode} first={i===0} onChange={gaze_mode=>edit(i,{gaze_mode})}/>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
       <label className="text-xs text-muted">Stato microfono<select disabled={r.mic_mode!=='sample'} className={control} value={r.mic} onChange={e=>edit(i,{mic:e.target.value as Mic})}>{MIC_OPTIONS.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
       <label className="text-xs text-muted">Collegamento display<select className={control} value={r.link} onChange={e=>edit(i,{link:e.target.value as DraftRow['link']})}><option value="ready">Disponibile</option><option value="connecting">In connessione</option><option value="lost">Perso</option></select></label>
       <label className="text-xs text-muted">X <span className="font-mono">{r.gaze_x.toFixed(2)}</span><input disabled={r.gaze_mode!=='sample'} className="mt-2 block w-full accent-emerald-400" type="range" min="-.6" max=".6" step=".05" value={r.gaze_x} onChange={e=>edit(i,{gaze_x:Number(e.target.value)})}/></label>
       <label className="text-xs text-muted">Y <span className="font-mono">{r.gaze_y.toFixed(2)}</span><input disabled={r.gaze_mode!=='sample'} className="mt-2 block w-full accent-emerald-400" type="range" min="-.6" max=".6" step=".05" value={r.gaze_y} onChange={e=>edit(i,{gaze_y:Number(e.target.value)})}/></label>
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-slate-300">
       <label><input className="mr-2 accent-emerald-400" disabled={r.voice_mode!=='sample'} type="checkbox" checked={r.capture_confirmed} onChange={e=>edit(i,{capture_confirmed:e.target.checked})}/>Cattura confermata (simulata)</label>
       <label><input className="mr-2 accent-emerald-400" disabled={r.voice_mode!=='sample'} type="checkbox" checked={r.playback_confirmed} onChange={e=>edit(i,{playback_confirmed:e.target.checked})}/>Playback confermato (simulato)</label>
       <label><input className="mr-2 accent-emerald-400" type="checkbox" checked={r.eyes_enabled} onChange={e=>edit(i,{eyes_enabled:e.target.checked})}/>Occhi abilitati</label>
       <label><input className="mr-2 accent-emerald-400" type="checkbox" checked={r.reduced_motion} onChange={e=>edit(i,{reduced_motion:e.target.checked})}/>Movimento ridotto</label>
      </div>
      <p className="text-[11px] leading-5 text-muted">Ripetere mantiene il timestamp originale, anche se cambia il tempo della sequenza; assente non inventa un dato. Il motore stabilirà se la richiesta è ancora valida.</p>
     </div>}
    </article>;
   })}</div>
    <aside aria-label="Anteprima passaggio selezionato" className="min-w-0 space-y-3 rounded-xl border border-mint/25 bg-[#0b1722] p-4">
     <div><p className="eyebrow">Anteprima dal Director</p><h3 className="mt-1 text-sm font-semibold">Passaggio {selectedRow+1}</h3></div>
     <p className="text-[11px] leading-5 text-muted">Il motore elabora l’intera sequenza: il gesto può dipendere da un passaggio precedente. Seleziona un altro passaggio per vedere il suo risultato.</p>
     {currentPreview?<div className="space-y-3" aria-label="Risultato anteprima calcolato">
       <div className="flex flex-wrap gap-2 text-xs"><span className="rounded-md border border-line px-2 py-1">{phaseLabel(currentPreview.composition.functional_scene)}</span><span className="rounded-md border border-line px-2 py-1">{gestureLabel(currentPreview.composition.social_overlay?.scene??null)}</span></div>
       <div className="ve-director-snapshot"><CompositionOutputs data={currentPreview.composition} compact/></div>
       <p className="text-[11px] text-muted">Decisione: <code>{currentPreview.gesture_decision}</code> · campione originale della simulazione.</p>
     </div>:<div className="grid min-h-[120px] place-items-center rounded-lg border border-dashed border-line p-3 text-center text-xs text-muted">{running?'Calcolo in corso…':lab==='ready'?'Calcola l’anteprima per vedere gli occhi e l’anello di questo passaggio.':'Motore locale non disponibile. Esplora le ricette nella galleria.'}</div>}
     <button type="button" disabled={lab!=='ready'||!!validation||loading||running} onClick={()=>void runSimulation('preview')} className={primary+' w-full justify-center disabled:opacity-40'}>{running?'Calcolo…':'Calcola anteprima'}</button>
     <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={autoPreview} onChange={e=>setAutoPreview(e.target.checked)} disabled={lab!=='ready'} className="accent-emerald-400"/> Anteprima automatica</label>
     <p className="text-[10px] leading-5 text-muted">Automatica solo se attivata, dopo una modifica e nella vista Costruisci. Nessuna esecuzione sui dispositivi.</p>
    </aside>
   </div>
   </div>
   {validation&&<p role="alert" className="text-xs text-amber-200">{validation}</p>}
   <details className="rounded-xl border border-line p-4"><summary className="cursor-pointer text-sm font-semibold text-mint">Guida rapida · cosa posso sperimentare?</summary>
    <div className="mt-3 space-y-3 text-xs leading-6 text-slate-300">
     <p><strong>Stato e gesto.</strong> Lo stato è ciò che il robot sta facendo; il gesto è una richiesta grafica temporanea. Cambiare stato non elimina una richiesta di gesto. “Nessun nuovo gesto” non cancella automaticamente un gesto ancora in corso. Il Director decide cosa può convivere con lo stato.</p>
     <p><strong>Attese.</strong> I tempi sono distanze fra campioni, non una durata imposta al gesto. Per vedere una scadenza aggiungi un nuovo passaggio dopo un’attesa. La riproduzione non inventa campioni intermedi.</p>
     <p><strong>Interruzioni.</strong> Prova un errore mentre è richiesto un gesto, poi uno stato disponibile. Usa Ripeti richiesta per testare lo stesso identificativo.</p>
     <p><strong>Freschezza.</strong> Con i controlli avanzati, ripeti i campioni senza cambiarne il timestamp oppure rendili assenti. Confronta con l’invio di un nuovo campione.</p>
     <p><strong>File diversi.</strong> Salva bozza produce un progetto modificabile; Esporta input produce richieste per Python. Il risultato di Python è l’unico file da caricare nella timeline.</p>
    </div></details>
   <div className="rounded-xl border border-mint/30 bg-mint/5 p-4 sm:p-5">
    <h3 className="text-sm font-semibold">Pronto a scoprire il risultato?</h3>
    <p className="mt-2 text-xs leading-5 text-muted">La bozza è in memoria. Simula per elaborarla nel laboratorio locale e riprodurre il risultato; esporta per usare il Director offline separatamente. Nessuna operazione sul robot.</p>
    {validation&&<p role="alert" className="mt-3 text-xs text-amber-200">{validation}</p>}
    <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={lab!=='ready'||running||!!validation||loading} className={primary+' disabled:opacity-40'} onClick={()=>void runSimulation('play')}><Play size={16}/> {running?'Elaborazione…':'Simula e riproduci'}</button><button type="button" disabled={!!validation||loading} className={primary+' disabled:opacity-40'} onClick={exportInput}><Download size={15}/> Esporta input per il Director</button>
     <button type="button" onClick={onShowTimeline} className={button}>Vai alla riproduzione →</button></div>
    <details open={exported||undefined} className="mt-4 rounded-lg border border-line p-3">
     <summary className="cursor-pointer text-xs font-semibold">Alternativa offline · elaborazione manuale</summary>
     <p className="mt-2 text-xs leading-5 text-muted">Nella checkout di Visual Feedback con Director v0.1, posiziona il file {INPUT_NAME} nella cartella corrente (oppure indica il suo percorso reale). Esegui questo comando, poi importa {RESULT_NAME} nella sezione Expression Timeline Studio.</p>
     <pre className="mt-3 overflow-x-auto rounded-lg bg-[#09111c] p-3 text-[11px] text-slate-200">{COMMAND}</pre>
     <button type="button" className={button+' mt-2'} onClick={copyCommand}><Copy size={14}/> Copia comando</button>
    </details>
   </div>
   {loading&&<p role="status" className="text-xs text-muted">Lettura bozza…</p>}
   {message&&<p role="status" className="text-xs text-mint">{message}</p>}
   {error&&<p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-400/10 p-3 text-xs text-rose-200">{error}</p>}
  </div>
 </section>;
}
