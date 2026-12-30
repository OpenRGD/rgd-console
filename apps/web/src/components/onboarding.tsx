'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Box as BoxIcon, CheckCircle2, CircleAlert, CircleDot,
  ClipboardList, Cpu, FileArchive, FileCheck2, HardDrive, Info, Layers3,
  Link2, LockKeyhole, Network, Plus, RadioTower, RefreshCw, ShieldCheck, UploadCloud,
} from 'lucide-react';
import type { BindingDraft, DiscoveryReport, HostInspection, HostInventory, InstallationDiagnostics, ImportedModel, ReadinessReport, RgdHalInspection, RobotRecord } from '@/lib/contracts';
import { apiGet, apiWrite } from '@/lib/api';
import { describeNominalRpy, nominalRpyCoverage } from '@/lib/model-metadata';
import {modelDisplayName,suggestedRobotName} from '@/lib/model-display';
import {matchingModel} from '@/lib/workspace-context';
import { EmptyState, Panel, Pill, SectionHeading, StateBlock } from './ui';

const STEPS = [
  { name: 'Installazione' },
  { name: 'Aggiungi robot' },
  { name: 'Modello' },
  { name: 'Inventario host' },
  { name: 'Associazioni' },
  { name: 'Stato' },
] as const;

function FieldRow({ title, value, caption }: { title: string; value: string; caption?: string }) {
  return <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line py-3 last:border-0">
    <div><div className="text-xs text-slate-300">{title}</div>{caption && <p className="mt-1 max-w-sm text-[11px] text-muted">{caption}</p>}</div>
    <div className="mono max-w-[390px] break-all text-right text-xs text-slate-100">{value}</div>
  </div>;
}

export function ModelSummary({ model, compact = false }: { model: ImportedModel; compact?: boolean }) {
  const orientation = nominalRpyCoverage(model.joints);
  return <div className="space-y-4" data-testid="onboarding-model-summary">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{modelDisplayName(model)}</h2><Pill tone="amber">Integrità canonica non verificata</Pill></div>
    {model.geometry_state==='no_joint_topology'&&<div role="status" className="rounded-lg border border-amber/25 p-3 text-xs text-amber">Nessuna articolazione riconosciuta. Il formato potrebbe non essere interpretato completamente.</div>}
    <div className="grid gap-3 sm:grid-cols-3">
      <StateBlock title="Link riconosciuti" value={String(model.links.length)} hint="Modello nominale" icon={<BoxIcon size={17} />} />
      <StateBlock title="Articolazioni riconosciute" value={String(model.joints.length)} hint="Non misurate" icon={<CircleDot size={17} />} />
      <StateBlock title="Sensori riconosciuti" value={String(model.sensors.length)} hint="Non verificati sul robot" icon={<RadioTower size={17} />} />
    </div>
    {!compact && <Panel title="Articolazioni descritte" subtitle="Geometria nominale: RPY in radianti (roll / pitch / yaw), non posa osservata">
      {model.joints.length ? <div className="max-h-[400px] overflow-auto"><table className="w-full min-w-[800px] text-left text-xs"><thead><tr className="border-b border-line text-muted"><th className="px-5 py-3">Joint</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Parent → Child</th><th className="px-4 py-3">RPY nominale (rad)</th><th className="px-5 py-3">Limiti angolari (rad)</th></tr></thead><tbody className="divide-y divide-line">{model.joints.map(j => <tr key={j.id}><td className="mono px-5 py-3 text-slate-100">{j.id}</td><td className="px-4 py-3 text-muted">{j.joint_type ?? '—'}</td><td className="mono px-4 py-3 text-muted">{j.parent_link ?? '?'} → {j.child_link ?? '?'}</td><td className="mono px-4 py-3 text-slate-300">{describeNominalRpy(j.origin_rpy_rad)}</td><td className="mono px-5 py-3 text-slate-300">{j.lower_limit == null ? '?' : j.lower_limit.toFixed(3)} … {j.upper_limit == null ? '?' : j.upper_limit.toFixed(3)}</td></tr>)}</tbody></table></div> : <EmptyState title="Nessuna articolazione riconosciuta" message="Controlla il formato del modello." icon={<Layers3 size={20} />} />}
    </Panel>}

    <details className="rounded-xl border border-line bg-panel p-4">
      <summary className="cursor-pointer text-sm font-medium">Dettagli e provenienza</summary>
      <div className="mt-4 space-y-3">
    <Panel title="Identità del profilo" subtitle="Estratta dai file RGD, non dall'hardware fisico">
      <div className="px-5 py-3 sm:px-6">
        <FieldRow title="Modello" value={model.name} />
        <FieldRow title="Standard dichiarato" value={model.standard_version ?? 'Non dichiarato'} />
        <FieldRow title="Identità kernel" value={model.kernel_identity ?? 'Non presente'} />
        <FieldRow title="Import" value={model.profile_state.replaceAll('_', ' ')} />
        <FieldRow title="ID importazione locale" value={model.model_id} caption="Derivato dall'archivio ZIP; non è un’identità fisica o Life." />
        <FieldRow title="RPY nominale disponibile" value={orientation.total?String(orientation.declared)+"/"+String(orientation.total):"Non valutabile"} caption={`${orientation.unknown} articolazioni senza terna RPY disponibile. Un valore 0 / 0 / 0 è distinto da un dato non noto.`} />
        <FieldRow title="SHA-256 dell'archivio" value={model.source_sha256} caption="Non equivale all'integrity root canonico OpenRGD" />
      </div>
    </Panel>
    {!compact && <Panel title="Revisioni e provenienza" subtitle="Dimensioni indipendenti · stato di questa anteprima">
      <div className="px-5 py-3 sm:px-6">
        <FieldRow title="Root canonico della sorgente" value="Non verificato" caption="Il digest ZIP non sostituisce il verificatore Core." />
        <FieldRow title="Revisione asset visuali" value="Non acquisita" caption="Manifest e mesh richiedono l’importatore VIS dedicato." />
        <FieldRow title="Revisione as-built" value="Non acquisita" caption="Nessuna installazione fisica attestata da questa vista." />
        <FieldRow title="Revisione di calibrazione" value="Non valutata in questa vista" caption="La fonte nominale non equivale a una misura CAL." />
        <FieldRow title="Life / History" value="Non valutati in questa vista" caption="Nessuna continuità o Chronon viene dedotta dal modello." />
      </div>
    </Panel>}

        {!!model.warnings.length && <ul className="list-disc space-y-1 pl-5 text-xs text-amber">{model.warnings.map((warning,i)=><li key={i}>{warning}</li>)}</ul>}
      </div>
    </details>
  </div>;
}

export function OnboardingWizard({ robots, selectedRobot, selectedModel:model, workspaceScope, onCreated, onSelectRobot }: { robots: RobotRecord[]; selectedRobot: RobotRecord | null; selectedModel: ImportedModel|null; workspaceScope:string|null; onCreated: (robotId?: string) => Promise<void>; onSelectRobot:(id:string)=>void }) {
  const [step, setStep] = useState(1);
  const [pendingFile,setPendingFile]=useState<File|null>(null);
  const [catalogTab,setCatalogTab]=useState<'robots'|'models'>('robots');
  const [uncertain,setUncertain]=useState(false);
  const submitting=useRef(false);
  const generation=useRef(0);
  const openAfterCreate=useRef<string|null>(null);
  const stepTop=useRef<HTMLDivElement>(null);
  useEffect(()=>{stepTop.current?.scrollIntoView({block:'start'});},[step]);
  const [models, setModels] = useState<ImportedModel[]>([]);
  const [modelId, setModelId] = useState('');
  const [robotName, setRobotName] = useState('');
  const [host, setHost] = useState<HostInspection | null>(null);
  const [installDiag, setInstallDiag] = useState<InstallationDiagnostics | null>(null);
  const [hostInventory, setHostInventory] = useState<HostInventory | null>(null);
  const [details,setDetails]=useState<{scope:string;readiness:ReadinessReport;discovery:DiscoveryReport;bindings:BindingDraft[];hal:RgdHalInspection|null;halError:string|null}|null>(null);
  const scopeRef=useRef<{scope:string|null;robotId:string|null}>({scope:null,robotId:null});
  const requestRef=useRef<AbortController|null>(null);
  const [componentId, setComponentId] = useState('');
  const [endpointHint, setEndpointHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const robotId = selectedRobot?.rgd_model_id ? selectedRobot.id : null;
  const currentDetails=workspaceScope!==null&&details?.scope===workspaceScope?details:null;
  const readiness=currentDetails?.readiness??null, discovery=currentDetails?.discovery??null, bindings=currentDetails?.bindings??[];
  const halInspection=model&&currentDetails?.hal?.model_id===model.model_id&&currentDetails.hal.source_profile_sha256===model.source_sha256?currentDetails.hal:null;
  const halError=currentDetails?.halError??(model&&currentDetails?.hal&&!halInspection?'Risposta HAL non associata al modello selezionato':null);

  useEffect(() => {
    void apiGet<HostInspection>('/host').then(setHost).catch(() => {});
    void apiGet<InstallationDiagnostics>('/installation/diagnostics').then(setInstallDiag).catch(() => {});
    void apiGet<HostInventory | null>('/host-reports/latest').then(setHostInventory).catch(() => {});
    void apiGet<ImportedModel[]>('/models').then(list=>{
      if(!Array.isArray(list)||!list.every(m=>matchingModel(m,m?.model_id)))throw new Error('Invalid model registry');
      setModels(current=>[...list,...current.filter(m=>!list.some(x=>x.model_id===m.model_id))]);
    }).catch(()=>setError('Elenco modelli non disponibile.'));
  }, []);
  const refreshRobotContext = useCallback(async (id: string) => {
    const {scope,robotId:currentId}=scopeRef.current;
    if(!scope||id!==currentId)return;
    requestRef.current?.abort();
    const abort=new AbortController();requestRef.current=abort;
    const current=()=>!abort.signal.aborted&&scopeRef.current.scope===scope&&requestRef.current===abort;
    const path='/robots/'+encodeURIComponent(id);
    try{
      const [checks,detected,existing,hal]=await Promise.all([
        apiGet<ReadinessReport>(path+'/readiness',abort.signal),
        apiGet<DiscoveryReport>(path+'/discovery',abort.signal),
        apiGet<BindingDraft[]>(path+'/bindings',abort.signal),
        apiGet<RgdHalInspection>(path+'/hal-declarations',abort.signal)
          .then(value=>({value,error:null as string|null}))
          .catch(()=>({value:null as RgdHalInspection|null,error:'HAL non disponibile'})),
      ]);
      if(!current())return;
      if(checks.robot_id!==id||detected.robot_id!==id||!Array.isArray(existing)||existing.some(b=>b.robot_id!==id))throw Error('Wrong scope');
      setDetails({scope,readiness:checks,discovery:detected,bindings:existing,hal:hal.value,halError:hal.error});
    }catch{if(current()){setDetails(null);setError('Dettagli robot non disponibili dal backend.');}}
  }, []);
  useLayoutEffect(()=>{
    generation.current+=1;
    scopeRef.current={scope:workspaceScope,robotId};
    setDetails(null);setComponentId('');setEndpointHint('');setError(null);setNotice(null);
    if(openAfterCreate.current&&robotId===openAfterCreate.current){
      openAfterCreate.current=null;setStep(2);
    }else if(!robotId)setStep(old=>old>=2?1:old);
    return ()=>{generation.current+=1;requestRef.current?.abort();scopeRef.current={scope:null,robotId:null};};
  },[workspaceScope,robotId,selectedRobot?.rgd_model_id]);
  useEffect(()=>{
    if(robotId)void refreshRobotContext(robotId);
  },[robotId,workspaceScope,refreshRobotContext]);

  const chosenModel = useMemo(() => models.find(m => m.model_id === modelId) ?? null, [models, modelId]);
  const effectiveModel = step>=2 ? model : chosenModel;
  const components = effectiveModel ? [
    ...effectiveModel.joints.map(j => ({ id: j.id, category: 'Joint' })),
    ...effectiveModel.sensors.map(s => ({ id: s.id, category: 'Sensor' })),
    ...effectiveModel.links.map(l => ({ id: l.id, category: 'Link' })),
  ] : [];

  const chooseFile=(file:File|undefined)=>{
    if(!file||busy)return;
    setError(null);setNotice(null);
    setPendingFile(null);setModelId('');setRobotName('');
    if(!/\.(zip|rgd)$/i.test(file.name)){setError('Seleziona un archivio RGD (.zip o .rgd).');return;}
    if(file.size===0||file.size>8*1024*1024){setError('Il file deve essere tra 1 byte e 8 MiB.');return;}
    setPendingFile(file);setModelId('');setRobotName(suggestedRobotName({name:'',source_file:file.name}));
  };
  const chooseModel=(id:string)=>{
    const found=models.find(m=>m.model_id===id);
    setPendingFile(null);setModelId(id);setRobotName(found?suggestedRobotName(found):'');setError(null);setNotice(null);
  };
  const openRobot=(robot:RobotRecord)=>{
    if(!robot.rgd_model_id||busy)return;
    setError(null);setNotice(null);onSelectRobot(robot.id);setStep(2);
  };

  const uploadHostInventory = async (file: File | undefined) => {
    if (!file) return;
    setError(null); setNotice(null);
    if (!file.name.toLowerCase().endsWith('.json') || file.size > 128 * 1024) {
      setError('Il report host deve essere un JSON di massimo 128 KiB.');
      return;
    }
    setBusy(true);
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error('Formato JSON non valido');
      const imported = await apiWrite<HostInventory>('/host-reports/import', parsed as object);
      setHostInventory(imported);
      setInstallDiag(await apiGet<InstallationDiagnostics>('/installation/diagnostics'));
      if (robotId) await refreshRobotContext(robotId);
      setNotice(`Snapshot host importato: ${imported.report.interfaces.length} endpoint descrittivi. Nessun dispositivo è stato interrogato dalla Console.`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Impossibile importare report host'); }
    finally { setBusy(false); }
  };

  // Import is content-idempotent, instance registration is not.
  // Never replay a registration automatically after an ambiguous response.
  const submitRobot=async(create:boolean)=>{
    if(submitting.current||busy||uncertain)return;
    const name=robotName.trim(),file=pendingFile;
    let selected=chosenModel;
    if((!file&&!selected)||(create&&!name)){setError('Scegli un modello e indica il nome del robot.');return;}
    const epoch=generation.current;
    const current=()=>epoch===generation.current;
    let creating=false,created:RobotRecord|null=null;
    submitting.current=true;setBusy(true);setError(null);setNotice(null);
    try{
      if(file){
        const data=new FormData();data.append('file',file,file.name);
        const imported=await apiWrite<ImportedModel>('/models/import',data);
        if(!matchingModel(imported,imported?.model_id))throw new Error('Risposta modello non valida.');
        setModels(existing=>[...existing.filter(m=>m.model_id!==imported.model_id),imported]);
        if(!current())return;
        selected=imported;setModelId(imported.model_id);setPendingFile(null);
      }
      if(!selected||!current())return;
      if(!create){setNotice('Modello importato.');setCatalogTab('models');return;}
      creating=true;
      created=await apiWrite<RobotRecord>('/instances',{model_id:selected.model_id,name});
      if(!created?.id||created.rgd_model_id!==selected.model_id)throw new Error('Risposta registrazione non coerente.');
      if(!current()){await onCreated();return;}
      openAfterCreate.current=created.id;
      setModelId('');setRobotName('');setPendingFile(null);
      setNotice('Robot aggiunto.');setCatalogTab('robots');
      await onCreated(created.id);
    }catch(e){
      if(creating){
        setUncertain(true);
        setError(created?'Controlla il robot nel registro.':'Esito della registrazione non confermato.');
      }else if(current())setError(e instanceof Error?e.message:'Importazione non riuscita.');
    }finally{submitting.current=false;setBusy(false);}
  };
  const verifyRegistration=async()=>{
    setBusy(true);
    try{await onCreated();setUncertain(false);setCatalogTab('robots');setNotice('Registro aggiornato. Controlla se il robot è già presente.');setError(null);}
    catch{setError('Registro non disponibile. Riprova la verifica, non la registrazione.');}
    finally{setBusy(false);}
  };
  // Deliberately only populates form fields. An operator must review and
  // explicitly save a PROPOSED_UNVERIFIED draft. Never open CAN or auto-bind.
  const prefillHalDraft = (jointId: string, bus: string, nodeId: number) => {
    setComponentId(jointId);
    setEndpointHint(`${bus} / node ${nodeId} (RGD HAL source only)`);
    setNotice('Campi compilati da una dichiarazione HAL: rivedi e salva manualmente soltanto come bozza NON VERIFICATA.');
    setError(null);
  };

  const saveBinding = async () => {
    if (!robotId || !model || !components.some(c=>c.id===componentId) || !endpointHint.trim()) { setError('Seleziona un componente e inserisci un riferimento descrittivo.'); return; }
    setBusy(true); setError(null); setNotice(null);
    try {
      await apiWrite(`/robots/${encodeURIComponent(robotId)}/bindings`, { component_id: componentId, endpoint_hint: endpointHint });
      await refreshRobotContext(robotId);
      if(scopeRef.current.scope!==workspaceScope)return;
      setEndpointHint('');
      setNotice('Associazione salvata come BOZZA NON VERIFICATA. Nessuna connessione hardware.');
    } catch (e) { if(scopeRef.current.scope===workspaceScope)setError(e instanceof Error ? e.message : 'Binding non salvato'); }
    finally { setBusy(false); }
  };

  const jump = (index: number) => {
    if(busy)return;
    if (index >= 2 && !robotId) { setError('Aggiungi prima un robot.'); setStep(1); return; }
    setError(null); setNotice(null); setStep(index);
  };

  return <>
    <div ref={stepTop} className="scroll-mt-24 mb-5"><h1 className="text-2xl font-semibold text-white">Configurazione robot</h1></div>
    <nav aria-label="Passaggi del wizard" className="mb-5 flex flex-wrap gap-2">{STEPS.slice(1).map((stage,index)=>{const i=index+1;return <button key={stage.name} type="button" disabled={busy||(i>=2&&!robotId)} onClick={()=>jump(i)} aria-current={step===i?'step':undefined} className={'rounded-lg border px-3 py-2 text-xs font-medium disabled:opacity-40 '+(step===i?'border-mint/40 bg-mint/10 text-mint':'border-line text-slate-300')}><span className="mr-2 text-muted">{i}</span>{stage.name}</button>;})}</nav>
    {error && <div role="alert" className="mb-5 rounded-xl border border-rose-400/30 bg-rose-500/10 p-4 text-xs text-rose-200">{error}</div>}
    {notice && <div role="status" className="mb-5 rounded-xl border border-mint/20 bg-mint/5 p-4 text-xs text-mint">{notice}</div>}


    {step === 1 && <div className="space-y-5">
      <Panel title="Aggiungi robot"><div className="space-y-4 p-5">
        <label className="block cursor-pointer rounded-xl border border-dashed border-mint/35 bg-mint/[.035] p-4 text-sm">
          <span className="flex items-center gap-3"><UploadCloud size={21} className="text-mint"/><span className="min-w-0 flex-1 truncate">{pendingFile?.name??(chosenModel?modelDisplayName(chosenModel):'Seleziona modello RGD')}</span><span className="text-xs text-mint">{pendingFile||chosenModel?'Cambia file':'Sfoglia'}</span></span>
          <input aria-label="Seleziona pacchetto RGD" disabled={busy||uncertain} type="file" accept=".zip,.rgd,application/zip" className="sr-only" onChange={e=>{chooseFile(e.currentTarget.files?.[0]);e.currentTarget.value='';}}/>
        </label>
        <p className="text-xs text-muted">Archivio .zip / .rgd con spec/ · max 8 MiB</p>
        {!!models.length&&<label className="block text-xs text-slate-300">Oppure usa un modello esistente<select id="model_id" disabled={busy||uncertain} value={pendingFile?'':modelId} onChange={e=>chooseModel(e.target.value)} className="mt-2 w-full rounded-lg border border-line bg-[#0a141d] px-3 py-3 text-sm text-white"><option value="">Seleziona modello</option>{models.map(m=><option key={m.model_id} value={m.model_id}>{modelDisplayName(m)}</option>)}</select></label>}
        {chosenModel&&!pendingFile&&<p className="text-xs text-amber">Integrità canonica non verificata{chosenModel.geometry_state==='no_joint_topology'?' · geometria non interpretata':''}</p>}
        <label className="block text-xs text-slate-300" htmlFor="robot_name">Nome del robot</label>
        <input id="robot_name" maxLength={80} disabled={busy||uncertain} value={robotName} onChange={e=>setRobotName(e.target.value)} placeholder="Es. Robot laboratorio 01" className="w-full rounded-lg border border-line bg-[#0a141d] px-3 py-3 text-sm text-white"/>
        {uncertain&&<p role="status" className="text-xs text-amber">Registrazione da verificare. Controlla l’elenco prima di riprovare.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button data-testid="add-robot-submit" type="button" onClick={()=>void submitRobot(true)} disabled={busy||uncertain||(!pendingFile&&!chosenModel)||!robotName.trim()} className="inline-flex items-center gap-2 rounded-lg bg-mint px-5 py-3 text-xs font-bold text-[#081817] disabled:opacity-40"><Plus size={16}/>{busy?'Operazione in corso…':'Aggiungi robot'}</button>
          {pendingFile&&<button type="button" disabled={busy||uncertain} onClick={()=>void submitRobot(false)} className="text-xs text-mint disabled:opacity-40">Importa solo modello</button>}
          {uncertain&&<button type="button" disabled={busy} onClick={()=>void verifyRegistration()} className="rounded-lg border border-line px-3 py-2 text-xs">Verifica elenco robot</button>}
        </div>
        <p className="text-xs text-muted">Nessun dispositivo viene collegato.</p>
      </div></Panel>
      <Panel title="Robot e modelli"><div className="p-5">
        <div role="group" aria-label="Vista catalogo" className="mb-4 flex gap-2">
          <button type="button" aria-pressed={catalogTab==='robots'} onClick={()=>setCatalogTab('robots')} className={'rounded-lg border px-3 py-2 text-xs '+(catalogTab==='robots'?'border-mint/40 text-mint':'border-line')}>Robot ({robots.length})</button>
          <button type="button" aria-pressed={catalogTab==='models'} onClick={()=>setCatalogTab('models')} className={'rounded-lg border px-3 py-2 text-xs '+(catalogTab==='models'?'border-mint/40 text-mint':'border-line')}>Modelli ({models.length})</button>
        </div>
        {catalogTab==='robots'?<div className="divide-y divide-line">{robots.length?robots.map(r=>{const m=models.find(x=>x.model_id===r.rgd_model_id);return <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="text-sm font-medium">{r.name}</p><p className="text-xs text-muted">{m?modelDisplayName(m):r.rgd_model_id?'Modello non disponibile':r.kind==='simulated'?'Simulatore':'Nessun modello associato'}</p></div>{r.rgd_model_id&&<button disabled={busy} type="button" onClick={()=>openRobot(r)} className="rounded-lg border border-line px-3 py-2 text-xs text-mint">Apri</button>}</div>}):<p className="text-sm text-muted">Nessun robot registrato.</p>}</div>:<div className="divide-y divide-line">{models.length?models.map(m=><div key={m.model_id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="text-sm font-medium">{modelDisplayName(m)}</p><p className="text-xs text-muted">{robots.filter(r=>r.rgd_model_id===m.model_id).map(r=>r.name).join(' · ')||'Nessun robot associato'}</p></div><button type="button" disabled={busy||uncertain} onClick={()=>chooseModel(m.model_id)} className="rounded-lg border border-line px-3 py-2 text-xs text-mint">Usa modello</button></div>):<p className="text-sm text-muted">Nessun modello importato.</p>}</div>}
      </div></Panel>
      <details className="rounded-xl border border-line bg-panel p-4"><summary className="cursor-pointer text-sm font-medium">Dettagli installazione</summary><div className="mt-3">
        <FieldRow title="API" value={installDiag?.console_version??'—'}/>
        <FieldRow title="Persistenza locale" value={!installDiag?'Non disponibile':installDiag.data_directory_present?'Directory presente':'Non rilevata'}/>
        <FieldRow title="Sistema del processo API" value={host?.operating_system??'Non disponibile'}/>
        <FieldRow title="Distribuzione del container" value={host?.environment_distribution??'—'}/>
        <FieldRow title="Architettura" value={host?.architecture??'—'}/>
        <FieldRow title="Scope" value={host?.inspection_scope??'—'}/>
        <FieldRow title="Host verificato" value="No"/>
        <FieldRow title="Controllo motorio" value="Disabilitato"/>
      </div></details>
    </div>}

    {step === 2 && (model ? <ModelSummary model={model} /> : <Panel><EmptyState title="Nessun modello associato" message="Importa un bundle RGD e registra un'istanza per ispezionarne la struttura." /></Panel>)}

    {step === 3 && <div className="grid gap-5 xl:grid-cols-2">
      <Panel title="Process environment" subtitle="Metadati del container che esegue l'API"><div className="px-6 py-3">
        <FieldRow title="Ambiente" value={host?.inspection_scope ?? 'Sconosciuto'} />
        <FieldRow title="Sistema" value={host?.operating_system ?? '—'} />
        <FieldRow title="Distribuzione" value={host?.environment_distribution ?? '—'} />
        <FieldRow title="Architettura" value={host?.architecture ?? '—'} />
        <FieldRow title="Interrogazione hardware" value="DISABILITATA" />
        <p className="mt-3 text-xs leading-5 text-amber">Questo è il container, non un inventario dei dispositivi fisici collegati al computer.</p>
      </div></Panel>
      <Panel title="Importa inventario passivo dell'host" subtitle="Raccolto esternamente, fornito dall'operatore e NON verificato"><div className="space-y-4 p-6">
        <div className="rounded-xl border border-amber/25 bg-amber/5 p-4 text-xs leading-6 text-slate-200">
          Sul computer Ubuntu/Fedora esegui <code className="mono text-mint">python3 scripts/host-snapshot.py</code>, poi carica qui il file <code>openrgd-host-report.json</code>. Lo script legge soltanto nomi e metadati: non apre CAN, seriali o controller.
        </div>
        <label className="flex cursor-pointer items-center justify-center gap-3 rounded-xl border border-dashed border-mint/30 px-4 py-5 text-sm text-mint hover:bg-mint/5">
          <UploadCloud size={19} /> {busy ? 'Importazione…' : 'Carica report host .json'}
          <input type="file" accept=".json,application/json" disabled={busy} className="sr-only" onChange={e => { void uploadHostInventory(e.target.files?.[0]); e.currentTarget.value = ''; }} />
        </label>
        <FieldRow title="Stato report" value={hostInventory?.verification_state ?? 'non caricato'} />
        <FieldRow title="OS dichiarato" value={hostInventory?.report.platform.pretty_name ?? '—'} />
        <FieldRow title="Interfacce elencate" value={hostInventory ? String(hostInventory.report.interfaces.length) : '—'} />
        <FieldRow title="Raccolto il" value={hostInventory?.report.collected_at ?? '—'} />
        <p className="text-xs leading-5 text-amber">Un endpoint osservato non prova l'identità del controller collegato e non costituisce una mappatura confermata.</p>
      </div></Panel>
      <div className="xl:col-span-2"><Panel title="Endpoint descrittivi" subtitle="Nessun handshake eseguito; niente letture fisiche o controllo">
        {hostInventory?.report.interfaces.length ? <div className="max-h-[360px] divide-y divide-line overflow-auto">{hostInventory.report.interfaces.map(item =>
          <div key={`${item.category}:${item.endpoint}`} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
            <div><p className="mono text-xs text-slate-100">{item.endpoint}</p><p className="mt-1 text-[11px] text-muted">{item.category.replaceAll('_', ' ')} · {item.evidence_source}</p></div>
            <Pill tone="amber">{item.state.replaceAll('_', ' ')}</Pill>
          </div>)}</div> : <EmptyState title="Nessuna interfaccia importata" message={discovery?.status === 'not_enabled' ? 'La Console non effettua scansioni. Importa uno snapshot passivo oppure prosegui con una bozza manuale.' : 'Nessun report disponibile.'} icon={<Network size={20} />} />}
      </Panel></div>
    </div>}

    {step === 4 && <div className="grid gap-5 xl:grid-cols-[.85fr_1.15fr]">
      <div className="xl:col-span-2">
        <Panel title="HAL dichiarato nel profilo RGD" subtitle="Lettura diretta dall'archivio già importato, senza discovery hardware né binding automatici">
          <div className="space-y-4 p-5 sm:p-6">
            <div className="rounded-lg border border-amber/30 bg-amber/5 p-4 text-xs leading-5 text-amber">
              <p className="font-semibold">DICHIARAZIONI DEL MODELLO ≠ MAPPATURA CAN VERIFICATA</p>
              <p className="mt-2">Le dichiarazioni HAL, inclusi esempi ereditati dal seed, richiedono verifica sul robot. Nessuna associazione automatica.</p>
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-slate-300">
              <span>Joint nel modello: <strong className="text-white">{effectiveModel?.joints.length ?? 0}</strong></span>
              <span>Driver HAL dichiarati: <strong className="text-white">{halInspection?.declared_actuator_count ?? '—'}</strong></span>
              <span>Riferimenti espliciti a joint: <strong className="text-white">{halInspection?.linked_joint_count ?? '—'}</strong></span>
              <Pill tone="amber">0 BINDING FISICI VERIFICATI</Pill>
            </div>
            {halInspection?.hal_mapping_id && <p className="mono break-all text-[11px] text-muted">HAL: {halInspection.source_path} · {halInspection.hal_mapping_id}</p>}
            {halError && <div role="alert" className="rounded-lg border border-rose-500/25 bg-rose-500/5 p-4 text-xs text-rose-200">Lettura HAL non riuscita: {halError}. Il modello RGD resta disponibile, ma i driver dichiarati non possono essere mostrati fino alla verifica dell'archivio.</div>}
            {!halError && halInspection?.hal_present && halInspection.declarations.length ? (
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead className="border-b border-line bg-[#0b1923] text-muted"><tr>
                    <th className="px-4 py-3">Attuatore RGD</th><th className="px-4 py-3">Protocollo</th>
                    <th className="px-4 py-3">Interfaccia</th><th className="px-4 py-3">Node ID</th>
                    <th className="px-4 py-3">Joint esplicito</th><th className="px-4 py-3">Esito / bozza</th>
                  </tr></thead>
                  <tbody className="divide-y divide-line">
                    {halInspection.declarations.map(item => {
                      const reportedHost = hostInventory?.report.interfaces.some(dev => dev.endpoint === item.bus_interface) ?? false;
                      const mayPrepare = item.joint_id && item.bus_interface && item.device_node_id !== null;
                      return <tr key={item.source_key}>
                        <td className="mono px-4 py-3 text-slate-100">{item.logical_actuator_ref ?? item.source_key}<div className="mt-1 text-[10px] text-muted">{item.source_key}</div></td>
                        <td className="mono px-4 py-3 text-muted">{item.communication_protocol ?? '—'}</td>
                        <td className="mono px-4 py-3">{item.bus_interface ?? '—'}<div className="mt-1 text-[10px] text-amber">{reportedHost ? 'Nome presente nello snapshot host (non verificato)' : 'Interfaccia non riscontrata nello snapshot host'}</div></td>
                        <td className="mono px-4 py-3 text-slate-100">{item.device_node_id ?? '—'}</td>
                        <td className="mono px-4 py-3">{item.joint_id ?? 'NON RISOLTO'}</td>
                        <td className="px-4 py-3">
                          {mayPrepare ? <button type="button" className="rounded-md border border-amber/40 px-3 py-2 text-[11px] text-amber hover:bg-amber/10" onClick={() => prefillHalDraft(item.joint_id!, item.bus_interface!, item.device_node_id!)}>Prepara bozza</button>
                            : <Pill tone="red">RIFERIMENTO NON COLLEGATO</Pill>}
                        </td>
                      </tr>;
                    })}
                  </tbody>
                </table>
              </div>
            ) : !halError && <EmptyState title={halInspection?.hal_present ? 'HAL senza driver motori' : 'Nessun HAL leggibile in questo archivio'} message="Per compilare il mapping CAN bisogna disporre di riferimenti HAL espliciti al joint e di evidenze fisiche. Il profilo può comunque essere validato staticamente." icon={<Network size={21} />} />}
            <p className="text-[11px] leading-5 text-muted">Lettura non attuante del modulo 01_foundation/hal_mapping.jsonc. Il percorso positivo del Boot Manager verifica l'integrità del profilo, non l'identità dei controller o la compatibilità HAL con il corpo.</p>
          </div>
        </Panel>
      </div>
      <Panel title="Proponi un'associazione" subtitle="Un binding salvato NON viene mai applicato all'hardware"><div className="space-y-4 p-6">
        <p className="rounded-lg border border-amber/20 bg-amber/5 p-4 text-xs leading-5 text-amber">Nessun device discovery verificato. Puoi soltanto annotare una proposta manuale associata a un componente effettivamente dichiarato nel modello.</p>
        <label className="block text-xs text-slate-300" htmlFor="component_id">Componente logico</label>
        <select id="component_id" value={componentId} onChange={e => setComponentId(e.target.value)} className="w-full rounded-lg border border-line bg-[#0a141d] px-3 py-3 text-xs text-slate-100"><option value="">— Scegli un componente —</option>{components.map(c => <option key={`${c.category}:${c.id}`} value={c.id}>{c.category}: {c.id}</option>)}</select>
        {Boolean(hostInventory?.report.interfaces.length) && <><label className="block text-xs text-slate-300" htmlFor="observed_endpoint">Scegli un endpoint dallo snapshot (facoltativo)</label>
          <select id="observed_endpoint" value={hostInventory?.report.interfaces.find(item => item.endpoint === endpointHint)?.endpoint ?? ''} onChange={e => setEndpointHint(e.target.value)} className="w-full rounded-lg border border-line bg-[#0a141d] px-3 py-3 text-xs text-slate-100">
            <option value="">— Solo suggerimenti non verificati —</option>
            {hostInventory?.report.interfaces.map(item => <option key={`${item.category}:${item.endpoint}`} value={item.endpoint}>{item.category}: {item.endpoint} ({item.state})</option>)}
          </select></>}
        <label className="block text-xs text-slate-300" htmlFor="endpoint_hint">Endpoint ipotizzato</label>
        <input id="endpoint_hint" value={endpointHint} maxLength={180} onChange={e => setEndpointHint(e.target.value)} placeholder="Es. bus0 / controller XY / address ?" className="w-full rounded-lg border border-line bg-[#0a141d] px-3 py-3 text-xs text-slate-100 placeholder:text-slate-600" />
        <button disabled={!componentId || !endpointHint.trim() || busy} type="button" className="inline-flex items-center gap-2 rounded-lg border border-mint/40 bg-mint/10 px-4 py-3 text-xs font-semibold text-mint disabled:opacity-40" onClick={() => void saveBinding()}><Link2 size={15} /> Salva bozza non verificata</button>
      </div></Panel>
      <Panel title="Proposte locali" subtitle="Stato unico: proposed_unverified"><div className="divide-y divide-line">{bindings.length ? bindings.map(binding => <div key={binding.id} className="flex flex-wrap justify-between gap-4 px-6 py-4"><div><p className="mono text-xs text-slate-100">{binding.component_id}</p><p className="mono mt-1 text-xs text-muted">→ {binding.endpoint_hint}</p><p className="mt-1 text-[10px] text-muted">Registrato: {new Date(binding.created_at).toLocaleString('it-IT')}</p></div><Pill tone="amber">NON VERIFICATO</Pill></div>) : <EmptyState title="Nessuna associazione" message="Il modello resta leggibile anche senza binding fisici. Puoi proseguire direttamente allo stato di readiness." icon={<Link2 size={21} />} />}</div></Panel>
    </div>}

    {step === 5 && <div className="grid gap-5 xl:grid-cols-[1.15fr_.85fr]">
      <Panel title="Readiness del robot" subtitle="Ogni stato deve essere fondato su una fonte verificabile"><div className="divide-y divide-line">{readiness?.checks.map(check => <div key={check.key} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4"><div className="min-w-0 flex-1"><h3 className="mono text-xs text-slate-100">{check.key.replaceAll('_', ' ')}</h3><p className="mt-1 text-xs leading-5 text-muted">{check.detail}</p></div><Pill tone={check.state === 'structurally_inspected' ? 'mint' : check.state === 'blocked' ? 'red' : 'amber'}>{check.state.replaceAll('_', ' ')}</Pill></div>)}{!readiness && <EmptyState title="Readiness non ancora disponibile" message="Seleziona un'istanza RGD." />}</div></Panel>
      <Panel title="Esito dell'onboarding" subtitle="Non rappresenta una certificazione di sicurezza"><div className="space-y-4 p-6"><div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-5"><LockKeyhole className="text-rose-300" size={24} /><p className="mt-3 text-base font-semibold">Movimento non autorizzato</p><p className="mt-2 text-xs leading-5 text-muted">L'integrità canonica, la connessione al runtime, la calibrazione e la mappatura dei dispositivi non sono state verificate.</p></div><FieldRow title="Proposte mapping" value={String(bindings.length)} /><FieldRow title="Binding confermati" value="0" /><FieldRow title="Attuazione" value="DISABILITATA" /><button type="button" className="inline-flex items-center gap-2 rounded-lg border border-line px-4 py-3 text-xs hover:border-mint/40" onClick={() => robotId && void refreshRobotContext(robotId)}><RefreshCw size={14} /> Aggiorna report</button></div></Panel>
    </div>}

    {step>1&&<div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
      <button type="button" disabled={busy} onClick={() => jump(step - 1)} className="inline-flex items-center gap-2 rounded-lg border border-line px-4 py-2.5 text-xs"> <ArrowLeft size={15} /> Indietro</button>
      {step < 5 && <button type="button" disabled={busy||!robotId} onClick={() => jump(step + 1)} className="inline-flex items-center gap-2 rounded-lg border border-mint/30 bg-mint/10 px-4 py-2.5 text-xs font-semibold text-mint disabled:opacity-30">Avanti <ArrowRight size={15} /></button>}
    </div>}
  </>;
}
