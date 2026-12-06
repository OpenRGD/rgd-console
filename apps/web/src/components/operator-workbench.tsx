'use client';
import Link from 'next/link';
import {ArrowRight,Box,Blocks,Gauge,Palette,Monitor,Mic2,RadioTower} from 'lucide-react';
import {useConsole} from '@/hooks/use-console';
import {useModuleCatalog} from '@/hooks/use-module-catalog';
import {operatorTasks} from '@/lib/operator-workbench';
import {Pill} from './ui';

const icons={model:Box,calibration:Gauge,visual:Palette,software:Blocks};

export function OperatorWorkbench(){
 const {selectedRobot,selectedModel,modelStatus,workspaceScope}=useConsole();
 const {catalog,loading}=useModuleCatalog();
 if(!selectedRobot)return null;
 const tasks=operatorTasks(selectedRobot,selectedModel,modelStatus,workspaceScope,catalog,loading);
 return <section aria-label="Attività del robot" data-testid="operator-workbench" className="mb-6">
  <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
   <h2 className="text-base font-semibold text-slate-100">Da dove vuoi partire?</h2>
   <span className="text-xs text-muted">Attività per {selectedRobot.name} · software e modello locali</span>
  </div>
  <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
   {tasks.map(task=>{const Icon=icons[task.id];return <article key={task.id} data-testid={'workbench-'+task.id} data-state={task.state} className="panel flex min-w-0 flex-col gap-3 p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-2"><div className="flex items-center gap-2 text-sm font-semibold text-slate-100"><Icon size={18} className="shrink-0 text-mint"/>{task.title}</div><Pill tone={task.tone}>{task.state}</Pill></div>
    <p className="min-w-0 flex-1 break-words text-xs leading-5 text-muted">{task.detail}</p>
    <Link href={task.action.href} className="flex min-h-11 items-center justify-between gap-2 rounded-lg border border-mint/25 bg-mint/5 px-3 py-2 text-xs font-semibold text-mint hover:border-mint/50 hover:bg-mint/10">{task.action.label}<ArrowRight size={15}/></Link>
    {task.secondary&&<Link href={task.secondary.href} className="min-h-8 py-1 text-xs text-slate-300 hover:text-mint">{task.secondary.label}</Link>}
   </article>})}
  </div>
  <div className="mt-3 flex flex-wrap gap-2 text-xs">
   <Link href="/live" className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-slate-200 hover:text-mint"><Monitor size={15}/> Osserva il robot</Link>
   <Link href="/peripherals" className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-slate-200 hover:text-mint"><RadioTower size={15}/> Diagnostica periferiche</Link>
   <Link href="/voice" className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-slate-200 hover:text-mint"><Mic2 size={15}/> Diagnostica voce</Link>
  </div>
 </section>;
}
