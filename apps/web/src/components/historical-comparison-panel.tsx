'use client';
import dynamic from 'next/dynamic';
import {useEffect,useRef,useState} from 'react';
import type {ImportedModel,RobotRecord} from '@/lib/contracts';
import {admitComparison,comparisonScope,visibleComparison,MAX_EVOL_VIEW_BYTES,EVOL_COMPARISON_COMMIT,
 type ComparisonScope,type ComparisonEntry} from '@/lib/evol-comparison';
import {Panel,Pill} from './ui';

const BodyViewport=dynamic(()=>import('./body-viewport'),{ssr:false,loading:()=> <div className="h-[370px] animate-pulse rounded-xl bg-elevated"/>});
const button='rounded-md border border-line px-3 py-2 text-xs text-slate-100 hover:border-mint/50 disabled:opacity-40';
function Review({scope}:{scope:ComparisonScope}){
 const [entry,setEntry]=useState<ComparisonEntry|null>(null);
 const [file,setFile]=useState<File|null>(null);
 const [expected,setExpected]=useState('');
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const [side,setSide]=useState<'LEFT'|'RIGHT'>('LEFT');
 const [position,setPosition]=useState(0);
 const [joint,setJoint]=useState<string|null>(null);
 const generation=useRef(0);
 const fileInput=useRef<HTMLInputElement|null>(null);
 useEffect(()=>()=>{generation.current++;},[]);
 const clear=()=>{generation.current++;setEntry(null);setBusy(false);setStatus('');setSide('LEFT');setPosition(0);setJoint(null);};
 async function load(){
  clear();
  if(!file||file.size===0||file.size>MAX_EVOL_VIEW_BYTES){setStatus('Scegli un documento EVOL JSON di massimo 1 MiB.');return;}
  const token=generation.current;
  setBusy(true);
  try{
   const next=await admitComparison(await file.arrayBuffer(),expected.trim(),scope);
   if(token!==generation.current)return;
   setEntry(next);setStatus('Documento correlato al workspace locale. Identità e storia non verificate.');
  }catch(e){if(token===generation.current)setStatus(e instanceof Error?e.message:'Documento rifiutato.');}
  finally{if(token===generation.current)setBusy(false);}
 }
 const view=visibleComparison(scope,entry);
 const selected=view?(side==='LEFT'?view.left:view.right):null;
 const event=view?.cases[position];
 const choose=(s:'LEFT'|'RIGHT')=>{setSide(s);setJoint(null);};
 return <div data-testid="evol-review-scope" data-model-digest={scope.digest} className="space-y-4 p-4">
  <p className="text-xs leading-5 text-muted">Consulta un documento derivato EVOL già fornito dall'owner. Il file rimane in memoria nel browser; non importa un nuovo RGD e non modifica il modello attivo. Un archivio uguale non prova la stessa identità fisica. Usa il digest atteso ricevuto separatamente, soltanto per contenuti che sei autorizzato a consultare.</p>
  <div className="grid gap-3 md:grid-cols-2">
   <label className="space-y-2 text-xs text-muted">Documento EVOL JSON<input ref={fileInput} aria-label="Documento EVOL JSON" type="file" accept=".json,application/json" className="block w-full text-slate-200" onChange={e=>{clear();setFile(e.currentTarget.files?.[0]??null);}}/></label>
   <label className="space-y-2 text-xs text-muted">SHA-256 atteso del documento<input aria-label="SHA-256 atteso del documento" className="block w-full rounded border border-line bg-canvas p-2 font-mono text-xs text-slate-100" placeholder="sha256:…" maxLength={71} value={expected} onChange={e=>{clear();setExpected(e.target.value);}}/></label>
  </div>
  <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={!file||!expected||busy} onClick={()=>void load()}>{busy?'Verifica…':'Consulta confronto EVOL'}</button><button type="button" className={button} onClick={()=>{clear();setFile(null);setExpected('');if(fileInput.current)fileInput.current.value='';}}>Chiudi documento</button></div>
  <p role="status" className="text-xs text-amber">{status}</p>
  {view&&selected&&<div data-testid="evol-comparison-ready" className="space-y-4">
   <div className="flex flex-wrap gap-2"><Pill tone="amber">DICHIARAZIONI · NON STORIA CANONICA</Pill><Pill tone="neutral">{view.same_declared_source_root?'Stesso source root dichiarato':'Source root distinti'}</Pill>{view.partial_slice&&<Pill tone="amber">Sequenza parziale</Pill>}</div>
   <div className="grid gap-3 sm:grid-cols-2">{([['LEFT',view.left],['RIGHT',view.right]] as const).map(([which,row])=><button type="button" key={which} aria-pressed={side===which} onClick={()=>choose(which)} className={'min-w-0 rounded-xl border p-3 text-left '+(side===which?'border-mint bg-mint/5':'border-line')}><strong>{which==='LEFT'?'A':'B'} · {row.revision_ref.record_id}</strong><p className="mt-1 break-all font-mono text-[10px] text-muted">{row.revision_ref.record_digest}</p><p className="mt-1 break-all font-mono text-[10px] text-muted">Root: {row.source_root}</p><p className="mt-2 text-xs">{row.slot_count} slot · {row.nominal_preview_input?.joints.length??'—'} joint nominali</p><p className="mt-1 text-xs text-muted">{row.cal_review_count} review CAL · {row.association_claim_count} associazioni dichiarate{view.workspace_anchor_side===which?' · archivio di riferimento locale':''}</p></button>)}</div>
   <div data-testid="evol-historical-preview">
    <h3 className="mb-2 text-sm font-semibold">Anteprima nominale {side==='LEFT'?'A':'B'} · zero matematico, non posa osservata</h3>
    {selected.nominal_preview_input?<BodyViewport key={selected.revision_ref.record_digest} model={selected.nominal_preview_input} selectedJoint={joint} onSelectJoint={setJoint}/>:<p className="rounded border border-line p-4 text-xs text-amber">Sorgente storica non disponibile o trattenuta. Nessun fallback al modello attivo.</p>}
   </div>
   <div className="rounded-xl border border-line p-4 text-xs">
    <h3 className="mb-2 font-semibold">Confronto dichiarazioni</h3>
    <p>Inventario: {view.inventory_comparison_status}</p><p>Asset visuali: {view.visual_comparison_status}</p><p>Mapping: {view.mapping_coverage??'Non applicabile'} · {view.mapping_group_count} gruppi</p>
    {view.inventory_rows.length>0&&<ul className="mt-3 max-h-40 overflow-auto space-y-1">{view.inventory_rows.map(x=><li key={x.slot_id} className="break-all">{x.slot_id}: {x.left_state??'—'} → {x.right_state??'—'} · {x.status}</li>)}</ul>}
    {view.visual_rows.length>0&&<ul className="mt-3 max-h-40 overflow-auto space-y-1">{view.visual_rows.map((x,i)=><li key={i} className="break-all">{x.link_id} / {x.asset_id}: {x.status}{x.changed_fields.length?' · '+x.changed_fields.join(', '):''}</li>)}</ul>}
   </div>
   <div className="rounded-xl border border-line p-4 text-xs" data-testid="evol-declaration-sequence">
    <h3 className="font-semibold">Sequenza dichiarata · non cronologia</h3>
    <div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" className={button} disabled={position===0} onClick={()=>setPosition(p=>p-1)}>Precedente</button><span>Caso {position+1} / {view.cases.length}</span><button type="button" className={button} disabled={position>=view.cases.length-1} onClick={()=>setPosition(p=>p+1)}>Successivo</button></div>
    {event&&<div className="mt-3 space-y-1 break-all"><p>{event.event_ref.record_id} · {event.event_kind} · {event.reported_outcome??event.correction_kind}</p><p>Prima: {event.before_revision_ref.record_id}</p><p>Dopo: {event.after_revision_ref?.record_id??'Nessuna nuova revisione dichiarata'}</p></div>}
    <p className="mt-3 text-amber">AS_KNOWN_AT: in attesa di History e tempo qualificato. Consultazione locale, nessun replay operativo o nuova conoscenza canonica.</p>
   </div>
  </div>}
  <p className="break-all text-[10px] text-muted">Contratto EVOL candidato · {EVOL_COMPARISON_COMMIT}</p>
 </div>;
}
export function HistoricalComparisonPanel({robot,model,status,workspaceScope}:{robot:RobotRecord|null;model:ImportedModel|null;status:string;workspaceScope:string|null}){
 const scope=comparisonScope(robot,model,status,workspaceScope);
 return <Panel title="Evolution · confronto storico" subtitle="Consultazione locale di revisioni dichiarate, separata dalla telemetria" action={<Pill tone="amber">CANDIDATO</Pill>}>
  {scope?<Review key={scope.scopeKey} scope={scope}/>:<p className="p-4 text-xs text-muted">Seleziona un robot con modello RGD disponibile. Nessun riferimento sostitutivo.</p>}
 </Panel>;
}
