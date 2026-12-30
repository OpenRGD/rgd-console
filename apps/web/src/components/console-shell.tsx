'use client';

import Link from 'next/link';
import { CONSOLE_DEVELOPMENT_VERSION } from '@/lib/console-version';
import { useCallback, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { nativeVisualBinding } from '@/lib/native-visual-workspace';
import { nativeCalibrationBinding } from '@/lib/native-calibration-workspace';
import {
  Activity, Box as BodyIcon, BrainCircuit, ChevronDown, CircleDot, Cpu,
  Database, Gauge, Layers3, LayoutDashboard, Menu, PanelLeftClose, RadioTower,
  Settings2, ShieldCheck, FileUp, Monitor, Power, X, Mic2, Palette,
} from 'lucide-react';
import { SECTIONS, type SectionId } from '@/lib/navigation';
import { useConsole } from '@/hooks/use-console';
import { SourceBadge, Pill, EmptyState } from './ui';
import { Body, Electronics, Memory, Mind, Modules, Overview, Settings, type ConsoleData } from './sections';
import { OnboardingWizard } from './onboarding';
import { VoiceReadinessPanel } from './voice-readiness';
import { PeripheralsPanel } from './peripherals-panel';

const NativeVisualStudio=dynamic(()=>import('./visual-effects-studio').then(m=>m.NativeVisualStudio));
const NativeCalibrationStudio=dynamic(()=>import('./calibration-inspector').then(m=>m.NativeCalibrationStudio));

const ICONS = {
  overview: LayoutDashboard,
  onboarding: FileUp,
  body: BodyIcon,
  electronics: Cpu,
  peripherals: RadioTower,
  mind: BrainCircuit,
  memory: Database,
  modules: Layers3,
  voice: Mic2,
  'visual-effects': Palette,
  calibration: Gauge,
  settings: Settings2,
};

function Brand() {
  return <div className="flex items-center gap-3"><div className="relative grid h-10 w-10 place-items-center rounded-xl border border-mint/25 bg-mint/10 text-mint"><CircleDot size={25} strokeWidth={1.6} /><div className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-mint" /></div><div><div className="text-[15px] font-bold leading-4 tracking-wide text-white">Open<span className="text-mint">RGD</span></div><div className="mt-1.5 text-[10px] font-semibold uppercase tracking-[.26em] text-muted">Console / {CONSOLE_DEVELOPMENT_VERSION}</div></div></div>;
}

function Navigation({ section, close, canLeave }: { section: SectionId; close: () => void; canLeave: () => boolean }) {
  return <div className="flex h-full min-h-0 flex-col overflow-y-auto"><div className="border-b border-line px-6 pb-7 pt-7"><Brand /></div>
    <div className="px-4 pt-7"><div className="eyebrow mb-3 px-3">WORKSPACE</div><nav aria-label="Navigazione Console" className="space-y-1">{SECTIONS.map(item => {
      const Icon = ICONS[item.id];
      return <Link key={item.id} href={`/${item.id}`} onClick={close} onNavigate={event=>{if(item.id!==section&&!canLeave())event.preventDefault();}} aria-current={item.id === section ? 'page' : undefined} className={`group flex items-center gap-3 rounded-xl px-3 py-3 text-[13px] font-medium transition-colors ${section === item.id ? 'border border-mint/15 bg-mint/10 text-mint' : 'border border-transparent text-slate-400 hover:bg-white/[.04] hover:text-slate-100'}`}><Icon size={18} strokeWidth={section === item.id ? 2.1 : 1.7} /><span className="flex-1">{item.label}</span>{section === item.id && <span className="h-1.5 w-1.5 rounded-full bg-mint" />}</Link>;
    })}</nav></div>
    <div className="mt-auto space-y-4 p-4"><Link href="/boot" onNavigate={event=>{if(!canLeave())event.preventDefault();}} className="flex items-center gap-3 rounded-xl border border-mint/25 bg-mint/5 px-4 py-3 text-xs text-mint hover:bg-mint/10"><Power size={17} /> Boot &amp; Recovery</Link><div className="rounded-xl border border-line bg-[#0d1721] p-4"><div className="flex items-center gap-2 text-xs font-semibold text-mint"><ShieldCheck size={16} /> SAFETY BOUNDARY</div><p className="mt-2 text-[11px] leading-5 text-muted">Nessun endpoint di attuazione. Il controllo real-time resta fuori dalla Console.</p></div><div className="flex items-center justify-between px-3 pb-3 text-[10px] text-slate-500"><span>Development</span><span className="font-mono">OFFLINE FIRST</span></div></div>
  </div>;
}

function RenderSection({ section, data }: { section: SectionId; data: ConsoleData }) {
  switch (section) {
    case 'overview': return <Overview {...data} />;
    case 'onboarding': return null; // rendered separately, may have no selected robot
    case 'electronics': return <Electronics {...data} />;
    case 'peripherals': return <PeripheralsPanel key={data.robot.id} robotId={data.robot.id}/>;
    case 'body': return <Body {...data} />;
    case 'mind': return <Mind {...data} />;
    case 'memory': return <Memory {...data} />;
    case 'modules': return <Modules {...data} />;
    case 'voice': return <VoiceReadinessPanel key={data.robot.id} robotId={data.robot.id} />;
    case 'visual-effects': return null; // receives resolved workspace binding below
    case 'calibration': return null; // receives resolved workspace binding below
    case 'settings': return <Settings {...data} />;
  }
}

export function ConsoleShell({ section }: { section: SectionId }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { robots, selectedRobot, selectRobot, refreshRobots, snapshot, history, events, modules, status, streamStatus, apiError, selectionError, selectedModel, modelStatus, workspaceScope } = useConsole();
  const visualBinding=useMemo(()=>nativeVisualBinding(selectedRobot,selectedModel,modelStatus,workspaceScope),[selectedRobot,selectedModel,modelStatus,workspaceScope]);
  const calibrationBinding=useMemo(()=>nativeCalibrationBinding(selectedRobot,selectedModel,modelStatus,workspaceScope),[selectedRobot,selectedModel,modelStatus,workspaceScope]);
  const dirtyScopes=useRef(new Set<string>());
  const reportVisualDirty=useCallback((key:string,dirty:boolean)=>{
    if(dirty)dirtyScopes.current.add(key);else dirtyScopes.current.delete(key);
  },[]);
  const canLeave=()=>section!=='visual-effects'||visualBinding.status!=='ready'||!dirtyScopes.current.has(visualBinding.scopeKey)||window.confirm('Hai modifiche non salvate in Visual Studio. Vuoi uscire?');
  const data: ConsoleData | null = selectedRobot ? { robots, robot: selectedRobot, snapshot, history, events, modules, status, streamStatus } : null;
  return <div className="min-h-screen bg-canvas">
    <a className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-mint focus:p-2 focus:text-black" href="#main-content">Vai al contenuto</a>
    {menuOpen && <button onClick={() => setMenuOpen(false)} aria-label="Chiudi navigazione" className="fixed inset-0 z-40 bg-black/65 lg:hidden" type="button" />}
    <aside className={`fixed inset-y-0 left-0 z-50 w-[248px] border-r border-line bg-[#0c141e] transition-transform lg:translate-x-0 ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
      <button type="button" onClick={() => setMenuOpen(false)} aria-label="Chiudi menu" className="absolute right-4 top-7 text-slate-300 lg:hidden"><X size={21} /></button>
      <Navigation section={section} close={() => setMenuOpen(false)} canLeave={canLeave} />
    </aside>
    <div className="min-w-0 lg:pl-[248px]">
      <header className="sticky top-0 z-30 flex min-h-[82px] items-center justify-between gap-4 border-b border-line bg-[#0a111aeF] px-4 backdrop-blur-xl sm:px-8 xl:px-10">
        <div className="flex items-center gap-3"><button type="button" onClick={() => setMenuOpen(true)} aria-label="Apri navigazione" className="rounded-lg border border-line p-2 text-slate-200 lg:hidden"><Menu size={20} /></button><div><div className="text-[11px] text-muted">OpenRGD <span className="mx-2 text-slate-600">/</span> Workspace</div><div className="mt-1 text-[15px] font-semibold text-white">{SECTIONS.find(s => s.id === section)?.label}</div></div></div>
        <div className="flex min-w-0 items-center gap-3 sm:gap-5"><div className="hidden items-center gap-2 md:flex"><span className={`h-2 w-2 rounded-full ${streamStatus === 'live' ? 'bg-mint' : streamStatus === 'connecting' ? 'bg-amber animate-pulse' : 'bg-rose-400'}`} /><span className="text-[11px] text-muted">WS {streamStatus === 'live' ? 'connected' : streamStatus}</span></div>
          <div className="relative flex min-w-0 items-center gap-2 rounded-xl border border-line bg-[#111d28] py-2 pl-3 pr-8"><RadioTower size={17} className="hidden shrink-0 text-mint sm:block" /><label className="sr-only" htmlFor="robot-selector">Seleziona robot</label><select id="robot-selector" value={selectedRobot?.id ?? ''} onChange={event => {const id=event.currentTarget.value;if(id===selectedRobot?.id)return;if(!canLeave()){event.currentTarget.value=selectedRobot?.id??'';return;}selectRobot(id);}} disabled={!robots.length} className="max-w-[136px] appearance-none truncate bg-transparent text-xs font-medium text-slate-100 outline-none disabled:opacity-50 sm:max-w-[210px] sm:text-[13px]">{!selectedRobot && <option value="" disabled>{robots.length ? 'Seleziona un robot…' : 'Registro non disponibile'}</option>}{robots.map(robot => <option key={robot.id} value={robot.id}>{robot.name}</option>)}</select><ChevronDown size={15} aria-hidden="true" className="pointer-events-none absolute right-2.5 text-muted" /></div>
          <Link href="/live" onNavigate={event=>{if(!canLeave())event.preventDefault();}} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-mint/30 bg-mint/10 px-3 text-xs font-semibold text-mint hover:bg-mint/20" aria-label="Apri Robot Live"><Monitor size={17}/><span className="hidden xl:inline">Robot Live</span></Link>
        </div>
      </header>
      <main id="main-content" className="mx-auto max-w-[1600px] px-4 pb-16 pt-8 sm:px-8 xl:px-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-2"><span className="eyebrow">OPENRGD / WORKSPACE</span>{selectedRobot && <SourceBadge kind={selectedRobot.kind} />}</div><Pill tone="mint"><ShieldCheck size={13} /> MOTOR CONTROL DISABLED</Pill></div>
        {apiError && <div role="alert" className="mb-6 rounded-xl border border-rose-400/25 bg-rose-500/5 px-5 py-4 text-sm text-rose-200">{apiError}</div>}
        {selectionError && <div role="alert" className="mb-4 rounded-xl border border-amber/25 p-4 text-xs text-amber">{selectionError}</div>}
        {apiError && <button type="button" className="mb-4 rounded-lg border border-line px-3 py-2 text-xs" onClick={()=>void refreshRobots().catch(()=>{})}>Ricarica registro robot</button>}
        <div data-testid="workspace-context" data-robot-id={selectedRobot?.id??''} data-model-id={selectedModel?.model_id??''} data-source-sha256={selectedModel?.source_sha256??''} data-model-status={modelStatus} className="mb-5 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-4 py-2 text-xs text-muted"><span className="eyebrow">Robot Workspace</span><span className="text-slate-200">{selectedRobot?.name??'Nessuna istanza selezionata'}</span><span>· {selectedModel?selectedModel.name:modelStatus==='loading'?'Caricamento modello…':modelStatus==='unavailable'?'Modello non disponibile':'Nessun RGD associato'}</span>{selectedModel&&<span title={selectedModel.source_sha256} className="mono">{selectedModel.model_id}</span>}<span>· contesto locale, non identità verificata</span></div>
        {section === 'onboarding'
          ? <OnboardingWizard selectedRobot={selectedRobot} selectedModel={selectedModel} workspaceScope={workspaceScope} onCreated={async id => { await refreshRobots(id); }} />
          : section === 'modules' ? <Modules modules={modules} /> : section === 'visual-effects' ? <NativeVisualStudio binding={visualBinding} onDirtyChange={reportVisualDirty}/> : section === 'calibration' ? <NativeCalibrationStudio binding={calibrationBinding}/> : data ? <RenderSection key={workspaceScope??'none'} section={section} data={data} /> : <div className="panel"><EmptyState title={robots.length?'Nessun robot selezionato':'Registro dei robot non disponibile'} message={robots.length?'Seleziona un robot dal registro. Nessun dato viene associato automaticamente.':'La Console non sostituisce i dati mancanti con un robot fittizio. Avvia il backend Rust e verifica la configurazione del gateway.'} icon={<RadioTower size={21} />} /></div>}
        <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-[11px] text-muted"><span>OpenRGD Console · Diagnostics are not canonical Chronons</span><span className="font-mono">API {status?.api_version ?? 'not connected'} / CONTROL DISABLED</span></footer>
      </main>
    </div>
  </div>;
}
