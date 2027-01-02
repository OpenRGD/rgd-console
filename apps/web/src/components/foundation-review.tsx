'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import type { ImportedModel } from '@/lib/contracts';
import { compareFile, compareHost, positionLabel, type readReview } from '@/lib/foundation-review';
import { describeNominalRpy } from '@/lib/model-metadata';
import { Panel, Pill } from './ui';

const BodyViewport = dynamic(() => import('./body-viewport'), {ssr:false});
const integrityLabel = {
  V1_MATCH:'Il rapporto indica una corrispondenza V1',
  UNSEALED_OR_LEGACY:'Archivio legacy o privo di sigillo V1',
  NO_MANIFEST:'Manifest assente',
};

export function FoundationReview({instance, model}:{instance:string; model:ImportedModel}) {
  const [report,setReport]=useState<ReturnType<typeof readReview>|undefined>();
  const [busy,setBusy]=useState(false);
  const [selected,setSelected]=useState<string|null>(null);
  const request=useRef<AbortController|null>(null);
  const [host,setHost]=useState(false);
  useEffect(()=>{
    // This component is keyed by selection, registry revision and archive SHA.
    void load();
    return ()=>request.current?.abort();
  },[instance,model]);

  function clear(){
    request.current?.abort();
    setBusy(false);
    setReport(undefined);
    setSelected(null);
  }
  async function load(file?:File) {
    clear();
    const controller=new AbortController();
    request.current=controller;
    setBusy(true);
    setHost(!file);
    const timeout=setTimeout(()=>{
      controller.abort();
      setBusy(false);
      setReport(null);
    },15000);
    controller.signal.addEventListener('abort',()=>clearTimeout(timeout),{once:true});
    try {
      const result=file ? await compareFile(file,instance,model,controller.signal)
                        : await compareHost(instance,model,controller.signal);
      if(!controller.signal.aborted)setReport(result);
    } catch {
      if(!controller.signal.aborted)setReport(null);
    } finally {
      clearTimeout(timeout);
      if(!controller.signal.aborted)setBusy(false);
    }
  }
  const picker=<label className="relative flex min-h-11 cursor-pointer items-center rounded-lg border border-line px-4 text-sm text-mint focus-within:ring-2">
    Scegli rapporto JSON
    <input type="file" accept=".json,application/json" className="absolute inset-0 w-full cursor-pointer opacity-0"
      onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void load(file);}}/>
  </label>;
  if(!report)return <Panel title="Confronta il modello registrato" subtitle="Revisione locale · solo lettura" action={picker}>
    <div className="space-y-3 p-5 text-sm text-muted">
      <p>Per un confronto temporaneo scegli il rapporto Core di questa istanza (massimo 256 KiB).
        Il file resta nel browser e non sostituisce la copia sul computer.</p>
      {!busy && <button type="button" className="min-h-11 text-mint" onClick={()=>void load()}>Ricontrolla copia locale</button>}
      {busy && <p role="status">Confronto con il registro…</p>}
      {report===null && <p role="alert" className="text-amber">Anteprima sospesa. {host?'Controlla la copia locale, lo ZIP e il registro.':'Controlla il rapporto e la selezione.'}</p>}
    </div>
  </Panel>;
  const {view,coverage:c}=report;
  const joint=view?.joints.find(j=>j.id===selected);
  const status=view?'Geometria nominale':report.status==='PARTIAL'?'Dati parziali':'Interpretazione sospesa';
  const reason=report.diagnostics.includes('GEOMETRY_CONFLICT')
    ? 'Le dichiarazioni geometriche del profilo sono in conflitto.'
    : report.diagnostics.includes('INVALID_VECTOR')
    ? 'Un vettore geometrico del profilo non è valido.'
    : 'Servono dati coerenti e una catena cinematica completa.';
  return <div className="space-y-5" data-testid="foundation-review">
    <Panel title="Confronto con lo ZIP registrato" subtitle={host?"Copia locale persistente · confronto in sola lettura":"File temporaneo · confronto in sola lettura"} action={<button type="button" className="min-h-11 rounded-lg border border-line px-4 text-sm text-mint" onClick={clear}>Chiudi rapporto</button>}>
      <div className="grid gap-5 p-5 text-sm md:grid-cols-3">
        <div><p className="eyebrow">REGISTRO CONSOLE</p>
          <p className="my-2 text-base">{model.links.length} link · {model.joints.length} giunti</p>
          <p className="mb-1 break-words text-xs text-muted">Nome registrato · <bdi>{model.name}</bdi></p>
          <span className="text-xs text-muted">{model.profile_state==='structurally_inspected'?'Ispezione strutturale':'Foundation parziale'}</span>
        </div>
        <div><p className="eyebrow">LETTURA CORE</p>
          <p className="my-2 text-base">{c?c.links+' link · '+c.joints+' giunti':'Geometria non disponibile'}</p>
          {view && <p className="mb-1 break-words text-xs text-muted">Nome dichiarato · <bdi>{view.display_label??'Non dichiarato'}</bdi></p>}
          <Pill tone={view?'mint':'amber'}>{status}</Pill>
        </div>
        <div><p className="eyebrow">INTEGRITÀ</p>
          <p className="my-2 text-mint">SHA-256 nel rapporto e nel registro coincidenti</p>
          <span className="text-xs text-muted">{report.integrity?integrityLabel[report.integrity]:'Integrità V1 non verificata'}</span>
        </div>
      </div>
      <div className="soft-divider space-y-2 px-5 py-4 text-xs leading-relaxed">
        <p className="text-amber">Rapporto senza firma. Profilo attivo, calibrazione e posa fisica non verificati.</p>
        {report.layout==='LEGACY_SPLIT' && <p>Profilo storico · Core ha letto la geometria distribuita tra descrizione e dinamica.</p>}
        {c && <p>Origini XYZ {c.origin_xyz_m}/{c.joints} · RPY {c.origin_rpy_rad}/{c.joints} · Masse {c.mass}/{c.links} · Giunti con limiti dichiarati {c.position}</p>}
        {!view && <p role="status">Anteprima sospesa. {reason}</p>}
        {report.diagnostics.includes('LEGACY_LIMITS_WITHHELD') && <p>Esclusi gli intervalli storici senza evidenza applicabile.</p>}
        {!!report.diagnostics.length && <details className="text-muted"><summary className="cursor-pointer">Diagnostica Core</summary>
          <p className="mono mt-1 break-all">{report.diagnostics.join(' · ')}</p></details>}
      </div>
    </Panel>
    {view && <Panel title="Anteprima nominale" subtitle="Origini dei frame nello zero matematico · nessun comando al robot">
      <div className="space-y-3 p-4">
        <BodyViewport model={view} selectedJoint={selected} onSelectJoint={setSelected}/>
        {joint && <div aria-live="polite" className="grid gap-3 break-words rounded-lg bg-elevated p-4 text-xs sm:grid-cols-3">
          <div><div className="eyebrow">{joint.joint_type}</div>{joint.parent_link} → {joint.child_link}</div>
          <div><div className="eyebrow">LIMITI NOMINALI</div>{positionLabel(joint)}</div>
          <div><div className="eyebrow">RPY (rad)</div>{describeNominalRpy(joint.origin_rpy_rad)}</div>
        </div>}
      </div>
    </Panel>}
  </div>;
}
