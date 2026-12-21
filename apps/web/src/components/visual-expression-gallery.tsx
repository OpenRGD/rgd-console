'use client';
import {useState} from 'react';
import type {CSSProperties} from 'react';
import {BookOpen,Eye,Plus,Search} from 'lucide-react';
import pack from '@/fixtures/visual-core-eye-pack.v01.json';
import {parseGalleryPack,GALLERY_OWNER,LEARNING_GUIDES,type GalleryEntry,type GalleryAction} from '@/lib/visual-learning';
import {LESSONS} from '@/lib/visual-sequence-author';
import {EyeScreen} from './expressive-eyes';

const entries=parseGalleryPack(pack);
const FILTERS=[['all','Tutte'],['phase','Stati funzionali'],['gesture','Gesti sociali'],['reference','Solo repertorio']] as const;
type Filter=typeof FILTERS[number][0];
function kindLabel(e:GalleryEntry){return e.kind==='phase'?'Stato funzionale':e.kind==='gesture'?'Gesto sociale':'Ricetta di riferimento';}
function GalleryEyes({entry,thumbnail=false}:{entry:GalleryEntry;thumbnail?:boolean}){
 const expr=entry.expression;
 return entry.scene==='off'?<div className={'grid place-items-center rounded-lg border border-line bg-black text-[10px] text-muted '+(thumbnail?'h-[72px]':'min-h-[160px]')}>Pixel neri</div>:
  <div className={'ve-director-snapshot '+(thumbnail?'ve-gallery-thumb':'')}>
   <div className="ve-expressive-pair" style={{'--ve-ring-accent':expr.palette.accent} as CSSProperties}>
    <EyeScreen side="left" eye={expr.eyes.left} expression={expr} blink={false}/>
    <EyeScreen side="right" eye={expr.eyes.right} expression={expr} blink={false}/>
   </div>
  </div>;
}
export function VisualExpressionGallery({onAction}:{onAction:(action:GalleryAction)=>void}){
 const [filter,setFilter]=useState<Filter>('all');
 const [query,setQuery]=useState('');
 const [scene,setScene]=useState('idle');
 const visible=entries.filter(e=>(filter==='all'||e.kind===filter)&&
  (e.expression.label+' '+e.scene).toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it')));
 const selected=visible.find(e=>e.scene===scene)??visible[0];
 return <section aria-label="Esplora le espressioni" className="panel overflow-hidden">
  <header className="border-b border-line p-5 sm:p-6">
   <p className="eyebrow flex items-center gap-2"><Eye size={16}/> Repertorio originale · Visual Feedback</p>
   <h2 className="mt-2 text-xl font-semibold">Esplora e impara</h2>
   <p className="mt-2 max-w-3xl text-xs leading-6 text-muted">Scopri le {entries.length} ricette degli occhi. Confronta le pose, aggiungi un passaggio alla tua sequenza o segui una missione guidata. Nessun dispositivo collegato.</p>
  </header>
  <div className="space-y-5 p-5 sm:p-6">
   <details className="rounded-xl border border-mint/30 bg-mint/5 p-4" open>
    <summary className="cursor-pointer text-sm font-semibold text-mint"><BookOpen size={15} className="mr-2 inline"/> Tutorial guidati · tre missioni</summary>
    <div className="mt-4 grid gap-3 lg:grid-cols-3">{LESSONS.map(l=><article key={l.id} className="rounded-xl border border-line bg-[#0b1722] p-4">
     <p className="text-[10px] font-semibold tracking-widest text-mint">{l.tag}</p>
     <h3 className="mt-2 text-sm font-semibold">{LEARNING_GUIDES[l.id].title}</h3>
     <p className="mt-2 text-xs leading-5 text-muted">{LEARNING_GUIDES[l.id].question}</p>
     <button type="button" onClick={()=>onAction({kind:'lesson',lesson:l.id})} className="mt-3 rounded-lg border border-mint/30 px-3 py-2 text-xs font-semibold text-mint">Inizia: {l.title}</button>
    </article>)}</div>
    <p className="mt-3 text-[11px] leading-5 text-muted">Aprire una missione richiede conferma prima di sostituire la bozza. I suggerimenti e il riscontro sui risultati si trovano accanto all’editor.</p>
   </details>
   <div className="flex flex-wrap items-center justify-between gap-3">
    <h3 className="text-sm font-semibold">Galleria · {visible.length}/{entries.length}</h3>
    <label className="flex min-w-0 items-center gap-2 rounded-lg border border-line bg-[#0b1722] px-3 py-2 text-xs text-muted"><Search size={14}/><input aria-label="Cerca espressione" value={query} maxLength={80} onChange={e=>setQuery(e.target.value)} placeholder="Cerca espressione…" className="min-w-0 bg-transparent text-slate-100 outline-none"/></label>
   </div>
   <div className="flex flex-wrap gap-2" aria-label="Filtri repertorio">{FILTERS.map(([id,label])=><button key={id} type="button" aria-pressed={filter===id} onClick={()=>setFilter(id)}
    className={'rounded-lg border px-3 py-2 text-xs '+(filter===id?'border-mint/40 bg-mint/10 text-mint':'border-line text-slate-300')}>{label}</button>)}</div>
   <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(300px,1fr)]">
    <div className="grid max-h-[590px] grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-3" aria-label="Ricette originali">
     {visible.map(e=><button key={e.scene} type="button" aria-label={'Ricetta '+e.expression.label} aria-pressed={selected?.scene===e.scene}
      onClick={()=>setScene(e.scene)} className={'min-w-0 rounded-xl border p-2 text-left '+(selected?.scene===e.scene?'border-mint bg-mint/10':'border-line bg-[#0b1722] hover:border-mint/40')}>
      <GalleryEyes entry={e} thumbnail/><span className="mt-2 block text-xs font-semibold">{e.expression.label}</span><span className="mt-1 block text-[10px] text-muted">{kindLabel(e)}</span></button>)}
     {!visible.length&&<p className="col-span-full p-6 text-center text-xs text-muted">Nessuna ricetta corrispondente.</p>}
    </div>
    {selected&&<aside aria-label="Ricetta selezionata" className="min-w-0 space-y-4 rounded-xl border border-line bg-[#0b1722] p-4">
     <div><p className="eyebrow">{kindLabel(selected)}</p><h3 className="mt-2 text-lg font-semibold">{selected.expression.label}</h3><code className="text-xs text-mint">{selected.scene}</code></div>
     <GalleryEyes entry={selected}/>
     <div className="grid grid-cols-2 gap-2 text-xs"><div className="rounded-lg border border-line p-3"><p className="text-muted">Durata ricetta</p><p className="mt-1 font-mono">{selected.expression.duration_ms/1000} s</p></div>
      <div className="rounded-lg border border-line p-3"><p className="text-muted">Movimento previsto</p><p className="mt-1 font-mono">{selected.expression.animation.mode}</p></div></div>
     <p className="text-xs leading-5 text-muted">Posa di riferimento del repertorio, non una decisione del Director. Il ring funzionale, la durata effettiva e l’ammissione dei gesti dipendono dalla sequenza simulata.</p>
     {selected.kind==='reference'?<p className="rounded-lg border border-amber-400/20 p-3 text-xs text-amber-200">Questa ricetta è consultabile ma non è uno stato selezionabile nel Director v0.1.</p>:
      <button type="button" onClick={()=>onAction({kind:'append',scene:selected.scene})} className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-mint/40 bg-mint/10 px-4 py-3 text-xs font-semibold text-mint"><Plus size={15}/> Aggiungi alla sequenza</button>}
     {selected.kind==='gesture'&&<p className="text-[11px] leading-5 text-muted">Aggiunge una nuova richiesta di gesto in un passaggio inizialmente Disponibile; puoi cambiare lo stato e verificare la decisione del motore.</p>}
     <p className="break-all text-[10px] text-muted">Owner {pack.pack_id} · rev. {pack.revision} · {GALLERY_OWNER.slice(0,12)}</p>
    </aside>}
   </div>
  </div>
 </section>;
}
