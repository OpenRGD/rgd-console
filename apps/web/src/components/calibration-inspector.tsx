'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSearch, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { apiGet, apiWrite } from '@/lib/api';
import type { CalibrationParameter } from '@/lib/contracts';
import { useModuleCatalog } from '@/hooks/use-module-catalog';
import { calibrationAvailability, calibrationEndpoint, calibrationRequest, matchesCalibrationScope, type CalibrationAvailability, type CalibrationBinding, type CalibrationSelection, type Preview, type ReadyCalibrationBinding } from '@/lib/native-calibration-workspace';
import { EmptyState, Panel, Pill, SectionHeading } from './ui';

function stringifyValue(value: unknown): string {
  if (value === null || value === undefined) return 'Non dichiarato';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

function CoverageCard({ name, count, hint }: { name: string; count: number; hint: string }) {
  return <div className="rounded-xl border border-line bg-[#101d28] p-4">
    <div className="eyebrow">{name}</div>
    <div className="mono mt-3 text-2xl font-semibold text-slate-50">{count}</div>
    <p className="mt-1 text-[11px] leading-5 text-muted">{hint}</p>
  </div>;
}

function ParameterRow({ parameter }: { parameter: CalibrationParameter }) {
  return <tr className="border-t border-line align-top text-xs">
    <td className="px-4 py-3"><p className="mono break-all text-slate-200">{parameter.component_id}</p><p className="mt-1 text-[10px] text-muted">{parameter.component_kind}</p></td>
    <td className="max-w-[240px] break-all px-4 py-3 font-mono text-[11px] text-muted">{parameter.parameter_ref}</td>
    <td className="max-w-[170px] break-all px-4 py-3 font-mono text-[11px] text-slate-300">{stringifyValue(parameter.nominal_value)}</td>
    <td className="max-w-[170px] break-all px-4 py-3 font-mono text-[11px] text-slate-200">{stringifyValue(parameter.declared_value)}</td>
    <td className="px-4 py-3"><Pill tone={parameter.coverage === 'saved_evidence' ? 'mint' : 'amber'}>{parameter.coverage.replaceAll('_', ' ')}</Pill></td>
  </tr>;
}

const availabilityLabel:Record<CalibrationAvailability,string>={
 ready:'Software pronto (Registry)',not_installed:'Non installato',source_only:'Solo sorgente',
 tampered:'Integrità non valida',not_listed:'Versione non presente nel catalogo',incompatible:'Descriptor non compatibile',unknown:'Stato sconosciuto'
};

export function NativeCalibrationStudio({binding}:{binding:CalibrationBinding}){
 const {catalog,error,loading,loadCatalog}=useModuleCatalog();
 const versions={
  '0.2.0':calibrationAvailability(catalog,'0.2.0'),
  '0.2.1':calibrationAvailability(catalog,'0.2.1'),
 };
 return <section aria-label="Calibration Studio">
   <SectionHeading overline="STUDIO / METROLOGY" title="Calibration Studio" description="Ispeziona il modello RGD già associato alla selezione globale. I report restano dichiarativi, non misure fisiche." extra={<Pill tone="amber"><ShieldCheck size={13}/> PASSIVE ONLY</Pill>}/>
   <div className="panel mb-5 space-y-3 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
     <div><h2 className="text-sm font-semibold">Software Calibration · stato del Registry</h2><p className="mt-1 text-xs text-muted">Le installazioni rimangono in Modules. La disponibilità software non autorizza alcun movimento.</p></div>
     <div className="flex flex-wrap gap-2"><Link href="/modules" className="rounded-lg border border-mint/30 px-3 py-2 text-xs text-mint">Gestisci installazioni in Modules</Link><button type="button" disabled={loading} onClick={()=>void loadCatalog()} className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs disabled:opacity-40"><RefreshCw size={14}/> Aggiorna disponibilità software</button></div>
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      {(['0.2.0','0.2.1'] as const).map(v=><div key={v} className="rounded-lg border border-line p-3 text-xs" data-testid={'cal-version-'+v} data-availability={versions[v]}><span className="font-mono">CAL {v}</span><div className="mt-2"><Pill tone={versions[v]==='ready'?'mint':versions[v]==='tampered'?'red':'amber'}>{loading?'Verifica in corso':availabilityLabel[versions[v]]}</Pill></div></div>)}
    </div>
    {error&&<p role="alert" className="text-xs text-amber">{error} Le ispezioni nuove sono disabilitate; eventuali report storici rimangono consultabili.</p>}
   </div>
   {binding.status==='ready'?<CalibrationInspector key={binding.scopeKey} binding={binding} availability={versions}/>:<Panel title="Ispezione non disponibile"><div className="p-5 text-xs leading-6 text-muted" data-testid="calibration-unavailable" data-reason={binding.status}>
     {({'no-selection':'Seleziona una istanza registrata dal Workspace. Nessun robot sostitutivo viene scelto.','not-physical':'Il percorso CAL attuale richiede una istanza fisica registrata. Non esegue misure fisiche.','no-model':'Nessun modello RGD associato alla selezione. Apri Onboarding per associare un modello già importato.','loading-model':'Attendo il modello RGD del Workspace.','unavailable-model':'Il modello associato non è disponibile o non corrisponde al registro.'})[binding.status]}
     <Link href="/onboarding" className="ml-2 font-semibold text-mint">Onboarding</Link>
    </div></Panel>}
 </section>;
}

export function CalibrationInspector({binding,availability}:{binding:ReadyCalibrationBinding;availability:Record<'0.2.0'|'0.2.1',CalibrationAvailability>}) {
  const [version,setVersion] = useState<CalibrationSelection>('legacy');
  const [loaded, setInspection] = useState<Preview | null>(null);
  const revision = useRef(0);
  const inFlight=useRef(false);
  const robotId=binding.robotId;
  const readySelected=availability[version==='legacy'?'0.2.0':version]==='ready';
  const endpoint=calibrationEndpoint(robotId,version);
  const [running, setRunning] = useState(false);
  const [loadingLast, setLoadingLast] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'joint' | 'sensor'>('all');
  const [lastRevision,setLastRevision]=useState(0);

  // Scope-key remount invalidates requests before passive cleanup; POST may still finish server-side.
  useLayoutEffect(()=>()=>{revision.current+=1;},[]);
  useEffect(() => {
    const abort=new AbortController();
    const request=++revision.current;
    const current=()=>!abort.signal.aborted&&request===revision.current;
    setInspection(null);setLoadingLast(true);setMessage(null);
    void apiGet<unknown>(endpoint+'/last',abort.signal)
      .then(value=>{
        if(!current())return;
        if(value===null)return;
        if(matchesCalibrationScope(value,version,binding))setInspection(value);
        else setMessage('Report storico non compatibile con robot, archivio o versione selezionata. Nessun dato salvato viene cancellato.');
      }).catch(()=>{if(current())setMessage('Report precedente non disponibile.');})
      .finally(()=>{if(current())setLoadingLast(false);});
    return()=>{abort.abort();revision.current+=1;};
  },[endpoint,version,binding,lastRevision]);

  const inspection=useMemo(()=>matchesCalibrationScope(loaded,version,binding)?loaded:null,[loaded,version,binding]);
  const inspectedReport=inspection?.inspection.report;
  const filteredParameters=useMemo(()=>inspectedReport?.parameters.filter(p=>filter==='all'||p.component_kind===filter)??[],[inspectedReport,filter]);

  const run=async()=>{
    if(!readySelected||inFlight.current||running||loadingLast)return;
    inFlight.current=true;
    const request=++revision.current;
    setRunning(true);setMessage(null);setInspection(null);
    try{
      // The existing server route re-resolves the registered archive, hashes and validates it.
      const payload=await apiWrite<Preview>(endpoint+'/inspect',calibrationRequest(version));
      if(request!==revision.current)return;
      if(!matchesCalibrationScope(payload,version,binding))throw Error('Risposta Calibration non associata a robot, archivio o versione selezionata');
      setInspection(payload);
    }catch(e){if(request===revision.current)setMessage(e instanceof Error?e.message:'Ispezione non disponibile');}
    finally{inFlight.current=false;if(request===revision.current)setRunning(false);}
  };

  const download = () => {
    if (!inspection) return;
    const blob = new Blob([JSON.stringify(inspection, null, 2)], {type: 'application/json'});
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = href; anchor.download = `openrgd-calibration-passive-${inspection.robot_id}-${inspection.inspection.module_version}.json`;
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  return <section id="calibration-passive-inspector" data-testid="native-calibration-scope" data-robot-id={robotId} data-model-id={binding.modelId} data-source-sha256={binding.sourceDigest} className="mt-7 scroll-mt-28">
    <Panel title="Calibration · Passive Inspection" subtitle="CAL-0.2 · il report analizza il profilo RGD, non misura il robot fisico">
      <div className="space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-mint/20 bg-mint/[.04] px-4 py-4">
          <div><p className="flex items-center gap-2 text-sm font-medium text-slate-100"><ShieldCheck size={17} className="text-mint" /> Calibration software selezionato: {readySelected ? 'ready (Registry)' : 'not ready'}</p>
            <p className="mt-1 text-xs leading-5 text-muted">L'esecuzione è manuale e read-only. Non legge CAN, encoder o controller. Non genera correzioni applicate.</p>
          </div>
          <Pill tone="amber">NO PHYSICAL CALIBRATION CLAIMS</Pill>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-0 flex-1 rounded-lg border border-line p-3 text-xs">
            <p className="text-muted">Istanza e modello dal Workspace</p>
            <p className="mt-1 font-semibold">{binding.robotName} · {binding.modelName}</p>
            <p className="mono mt-1 break-all text-[10px] text-muted">{binding.robotId} · {binding.modelId}</p>
          </div>
          <label className="min-w-[210px] text-xs text-slate-300">Versione esplicita
            <select aria-label="Versione Calibration" value={version} disabled={running} onChange={e=>{const next=e.target.value;if((next!=='legacy'&&next!=='0.2.0'&&next!=='0.2.1')||next===version||inFlight.current)return;revision.current+=1;setInspection(null);setLoadingLast(true);setVersion(next);}} className="mt-2 block rounded-lg border border-line bg-[#0a141d] p-3 text-sm">
              <option value="legacy">0.2.0 · percorso legacy</option>
              <option value="0.2.0">0.2.0 · versionato {availability['0.2.0']==='ready'?'':'(non disponibile)'}</option>
              <option value="0.2.1">0.2.1 · candidato {availability['0.2.1']==='ready'?'':'(non disponibile)'}</option>
            </select>
          </label>
          <button type="button" onClick={()=>{if(!inFlight.current){revision.current+=1;setLoadingLast(true);setLastRevision(n=>n+1);}}} disabled={running||loadingLast} className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-3 text-xs text-slate-200 hover:border-mint/40"><RefreshCw size={15} /> Ricarica ultimo report</button>
          <button type="button" onClick={() => void run()} disabled={!readySelected || running || loadingLast} className="inline-flex items-center gap-2 rounded-lg bg-mint px-5 py-3 text-xs font-bold text-[#071c19] disabled:cursor-not-allowed disabled:opacity-30"><FileSearch size={16} /> {running ? 'Analisi in corso…' : 'Ispeziona profilo RGD'}</button>
        </div>
        {!readySelected&&<p className="rounded-lg border border-amber/25 p-3 text-xs text-amber">Nuova ispezione non disponibile per la versione scelta. Nessun fallback automatico.</p>}
        {running&&<p className="text-xs text-muted">Ispezione passiva esplicitamente richiesta. Cambiare robot o pagina non annulla necessariamente l'operazione già inviata: la risposta non verrà mostrata in un altro contesto.</p>}
        {message && <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/5 p-4 text-xs text-rose-200">{message}</p>}
        {loadingLast && <p className="text-xs text-muted">Ricerca ultimo report salvato…</p>}
        {!loadingLast&&!running&&!inspection&&!message&&<p role="status" className="text-xs text-muted">Nessun report salvato per questa istanza, archivio e versione.</p>}
        {inspectedReport && inspection && <div data-testid="calibration-report" data-robot-id={inspection.robot_id} data-model-id={inspection.source_model_id} data-source-sha256={inspection.source_profile_sha256} data-version={version} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <div><h3 className="text-sm font-semibold text-slate-100">Report passivo — {inspectedReport.model_id}</h3>
              <p className="mt-1 text-[11px] text-muted">Istanza {binding.robotName} · {new Date(inspection.generated_at).toLocaleString('it-IT')}</p></div>
            <button type="button" onClick={download} className="inline-flex items-center gap-2 rounded-lg border border-line px-4 py-2.5 text-xs text-slate-100 hover:border-mint/40"><Download size={15} /> Esporta JSON</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <CoverageCard name="CANDIDATI" count={inspectedReport.coverage.candidate_fields} hint="Parametri esaminati" />
            <CoverageCard name="DICHIARATI" count={inspectedReport.coverage.declared_fields} hint="Valori nel profilo" />
            <CoverageCard name="STORICI" count={inspectedReport.coverage.saved_evidence_fields} hint="Route senza profilo CAL: nessuna misura storica importata" />
            <CoverageCard name="SENZA MISURE" count={inspectedReport.coverage.without_saved_measurements} hint="Nessuna osservazione storica" />
            <CoverageCard name="ANOMALIE" count={inspectedReport.findings.filter(x => x.severity === 'warning').length} hint="Coerenza dichiarativa" />
          </div>
          <div className="rounded-xl border border-amber/25 bg-amber/5 p-4 text-xs leading-5 text-amber">
            <p className="flex items-center gap-2 font-semibold"><AlertTriangle size={16} /> Esito non certificato</p>
            <p className="mt-2">Sorgente RGD: integrità canonica non verificata. Report dichiarativo salvato; per rivalidare i byte della sorgente rieseguire l’ispezione. Nessuna posizione reale osservata, nessuna deriva misurata, nessuna calibrazione approvata. <strong>Movimenti disabilitati.</strong></p>
            <p className="mono mt-2 break-all text-[10px] text-muted">Archivio SHA-256: {inspection.source_profile_sha256}</p>
            <p className="mono break-all text-[10px] text-muted">CAL package {inspection.inspection.module_version} · report {inspectedReport.report_version} · binario {inspection.inspection.binary_sha256}</p>
            {'source_commit' in inspection.inspection && <p className="mono break-all text-[10px] text-muted">Source commit: {inspection.inspection.source_commit}</p>}
            <p className="mt-1 text-xs">Rollback: selezionare esplicitamente la versione precedente e rieseguire l'ispezione. Nessun fallback automatico; un report salvato non verifica lo stato corrente del binario.</p>
          </div>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-sm font-semibold">Parameter inventory</h3><label className="text-xs text-muted">Visualizza <select value={filter} onChange={e => setFilter(e.target.value as typeof filter)} className="ml-2 rounded-lg border border-line bg-[#09151f] px-2 py-2 text-slate-200"><option value="all">Tutti</option><option value="joint">Joint</option><option value="sensor">Sensor</option></select></label></div>
            {filteredParameters.length ? <div className="overflow-x-auto rounded-xl border border-line"><table className="w-full min-w-[750px] text-left"><thead><tr className="bg-[#101b25] text-[11px] uppercase tracking-wide text-muted"><th className="px-4 py-3">Componente</th><th className="px-4 py-3">Parametro</th><th className="px-4 py-3">Nominale</th><th className="px-4 py-3">Dichiarato</th><th className="px-4 py-3">Copertura</th></tr></thead><tbody>{filteredParameters.map(p => <ParameterRow key={p.parameter_ref} parameter={p} />)}</tbody></table></div> : <EmptyState title="Nessun parametro per questo filtro" message="La struttura RGD potrebbe essere parziale. Nessuna misura viene inventata." />}
          </div>
          <div><h3 className="mb-3 text-sm font-semibold">Findings ({inspectedReport.findings.length})</h3>
            {inspectedReport.findings.length ? <div className="space-y-2">{inspectedReport.findings.map((finding, index) => <div key={`${finding.code}-${index}`} className="rounded-lg border border-line bg-[#0c1621] p-4 text-xs"><div className="flex flex-wrap items-center gap-2"><Pill tone={finding.severity === 'warning' ? 'amber' : 'neutral'}>{finding.severity}</Pill><code className="text-slate-100">{finding.code}</code></div><p className="mt-2 leading-5 text-slate-300">{finding.detail}</p><p className="mono mt-1 break-all text-[10px] text-muted">{finding.reference}</p></div>)}</div> : <div className="rounded-xl border border-line p-4 text-xs text-muted">Nessun finding prodotto dai dati dichiarati. Questo non dimostra una calibrazione fisica valida.</div>}</div>
        </div>}
      </div>
    </Panel>
  </section>;
}
