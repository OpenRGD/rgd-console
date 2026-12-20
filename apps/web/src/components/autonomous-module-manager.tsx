'use client';
import Link from 'next/link';
import {useEffect,useState,type ReactNode} from 'react';
import {ArrowRight,Blocks,RefreshCw,Search,ShieldCheck} from 'lucide-react';
import {MANAGER_BRIDGE,SOURCE_LABEL,bridgeMessage,keyOf,label,type BridgeReply,type Inventory,type Lifecycle,type Jobs,type DiscoverySource,type ManagerEntry} from '@/lib/manager-bridge-contract';
import {Panel,Pill,SectionHeading} from './ui';

async function read(params:Record<string,string>,signal:AbortSignal):Promise<BridgeReply>{
 const res=await fetch('/manager-api?'+new URLSearchParams(params),{signal,cache:'no-store'});
 const value=await res.json() as BridgeReply;
 if(value.contract!==MANAGER_BRIDGE||value.grants_authority!==false||!['legacy','autonomous'].includes(value.mode))throw Error('BACKEND_UNAVAILABLE');
 if(value.mode==='legacy'&&!res.ok)throw Error('BACKEND_UNAVAILABLE');
 if(value.mode==='autonomous'&&value.state==='ok'&&!res.ok)throw Error('BACKEND_UNAVAILABLE');
 return value;
}
const button='inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line px-3 py-2 text-xs font-medium text-slate-200 hover:border-mint/40 disabled:opacity-40';
function Notice({code}:{code:string}){return <p role="alert" className="rounded-lg border border-amber/25 bg-amber/5 p-4 text-xs leading-6 text-amber">{bridgeMessage(code)}</p>;}

export function ManagerSurface({legacy}:{legacy:ReactNode}){
 const [source,setSource]=useState<DiscoverySource>('LEGACY_LOCAL');
 const [revision,reload]=useState(0);
 const [result,setResult]=useState<BridgeReply|null>(null);
 const [error,setError]=useState<string|null>(null);
 const [loading,setLoading]=useState(true);
 const [knownSources,setKnownSources]=useState<DiscoverySource[]>(['LEGACY_LOCAL']);
 useEffect(()=>{
  const controller=new AbortController();setLoading(true);setResult(null);setError(null);
  void read({view:'inventory',source},controller.signal).then(reply=>{
   if(controller.signal.aborted)return;
   setResult(reply);
   if(reply.mode==='autonomous'&&reply.state==='ok'&&reply.view==='inventory')setKnownSources(reply.discovery_sources);
  }).catch(()=>{if(!controller.signal.aborted)setError('BACKEND_UNAVAILABLE');}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[source,revision]);
 if(result?.mode==='legacy'&&!loading)return <>{legacy}</>;
 const inventory=result?.mode==='autonomous'&&result.state==='ok'&&result.view==='inventory'?result:null;
 const unavailable=result?.mode==='autonomous'&&result.state==='unavailable'?result.code:error;
 return <section aria-label="Autonomous Module Manager" data-testid="autonomous-manager">
  <SectionHeading overline="MODULES / OPENRGD" title="Module Manager" description="Consulta le release, lo stato locale e le operazioni registrate dal Manager autonomo." extra={<Pill tone="neutral"><ShieldCheck size={13}/> Sola lettura</Pill>}/>
  <div className="panel mb-5 flex flex-wrap items-center justify-between gap-3 p-4">
   <div><p className="text-sm font-semibold">Manager autonomo</p><p className="mt-1 text-xs text-muted">Software del sistema · non stato operativo del robot</p></div>
   <div className="flex flex-wrap items-center gap-2">
    <label className="text-xs text-muted" htmlFor="manager-source">Fonte</label><select id="manager-source" value={source} disabled={loading} onChange={e=>{setResult(null);setSource(e.target.value as DiscoverySource);}} className="rounded-lg border border-line bg-[#111d28] px-3 py-2 text-xs">
     {[...new Set([...knownSources,source])].map(s=><option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
    </select>
    <button className={button} disabled={loading} onClick={()=>{setResult(null);reload(n=>n+1);}} type="button"><RefreshCw size={14}/> Aggiorna</button>
   </div>
  </div>
  {loading?<p role="status" className="p-5 text-xs text-muted">Interrogo il Manager…</p>:unavailable?<Notice code={unavailable}/>:inventory?<InventoryView key={inventory.instance+':'+source+':'+revision} data={inventory}/>:<Notice code="BACKEND_UNAVAILABLE"/>}
  <div className="mt-5 space-y-2 text-xs leading-5 text-muted">
   <p>Le operazioni di installazione, attivazione e avvio non sono esposte dall'ABI attuale. Nessun passaggio automatico al Module Agent legacy.</p>
   <p>Calibration Studio mantiene il suo percorso specialistico esistente, separato da questa vista. <Link className="text-mint hover:underline" href="/calibration">Apri Calibration Studio</Link></p>
  </div>
 </section>;
}
function InventoryView({data}:{data:Inventory}){
 const [tab,setTab]=useState<'catalog'|'jobs'>('catalog');
 const [search,setSearch]=useState('');
 const [selection,setSelection]=useState<string|null>(null);
 const selected=data.entries.find(e=>keyOf(e)===selection);
 const rows=data.entries.filter(e=>(e.display_name+' '+e.module_id+' '+e.module_version).toLowerCase().includes(search.toLowerCase()));
 return <>
  <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Vista Manager">
   <button type="button" aria-pressed={tab==='catalog'} className={button+(tab==='catalog'?' bg-mint/10 text-mint':'')} onClick={()=>setTab('catalog')}>Catalogo · {data.entries.length}</button>
   <button type="button" aria-pressed={tab==='jobs'} className={button+(tab==='jobs'?' bg-mint/10 text-mint':'')} onClick={()=>setTab('jobs')}>Operazioni</button>
  </div>
  {tab==='catalog'?<div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
    <Panel title={SOURCE_LABEL[data.source_kind]} subtitle={data.source_kind==='CATALOG_PREVIEW'?'Vista autenticata as-of · non installabile':'Release e stato locale riportati dal Manager'}>
     <div className="p-4"><label className="flex items-center gap-2 rounded-lg border border-line px-3 py-2"><Search size={16}/><input aria-label="Cerca modulo o versione" value={search} onChange={e=>setSearch(e.target.value)} className="w-full min-w-0 bg-transparent text-sm outline-none" placeholder="Cerca modulo o versione"/></label></div>
     <div className="divide-y divide-line">{rows.map(e=><button type="button" key={keyOf(e)} onClick={()=>setSelection(keyOf(e))} aria-pressed={selection===keyOf(e)} className={'flex w-full items-start justify-between gap-3 px-4 py-4 text-left hover:bg-white/5 '+(selection===keyOf(e)?'bg-mint/5':'')}>
       <div className="min-w-0"><span className="block text-sm font-medium">{e.display_name}</span><span className="mono mt-1 block break-all text-[11px] text-muted">{e.module_id} · {e.module_version}</span></div>
       <div className="flex shrink-0 flex-col items-end gap-2"><Pill tone={e.local_status.integrity==='mismatch'||e.catalog_state==='REVOKED'?'red':'neutral'}>{label(data.source_kind==='LEGACY_LOCAL'?e.local_status.installation:e.catalog_state)}</Pill><ArrowRight size={14}/></div>
      </button>)}</div>
     {!rows.length&&<p className="p-5 text-xs text-muted">{search?'Nessun risultato.':'Nessuna release in questa fonte.'}</p>}
     <details className="border-t border-line p-4 text-xs text-muted"><summary>Provenienza della vista</summary><p className="mt-2 break-all mono">{data.source_sha256}</p><p className="mt-2">Istanza del servizio: {data.instance}</p></details>
    </Panel>
    {selected?<EntryDetails key={keyOf(selected)} entry={selected} data={data}/>:<Panel title="Dettagli modulo"><p className="p-5 text-sm text-muted">Seleziona una release per consultarne i dettagli.</p></Panel>}
   </div>:<JobList data={data}/>}
 </>;
}
function EntryDetails({entry,data}:{entry:ManagerEntry;data:Inventory}){
 const [life,setLife]=useState<Lifecycle|null>(null);
 const [error,setError]=useState<string|null>(null);
 const [loading,setLoading]=useState(data.source_kind==='LEGACY_LOCAL');
 useEffect(()=>{
  if(data.source_kind!=='LEGACY_LOCAL')return;
  const controller=new AbortController();setLoading(true);setLife(null);setError(null);
  void read({view:'lifecycle',instance:data.instance,module_id:entry.module_id,module_version:entry.module_version},controller.signal).then(r=>{
   if(controller.signal.aborted)return;
   if(r.mode==='autonomous'&&r.state==='ok'&&r.view==='lifecycle'&&r.instance===data.instance&&keyOf(r.status)===keyOf(entry))setLife(r);
   else setError(r.mode==='autonomous'&&r.state==='unavailable'?r.code:'BACKEND_UNAVAILABLE');
  }).catch(()=>{if(!controller.signal.aborted)setError('BACKEND_UNAVAILABLE');}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[data.instance,data.source_kind,entry.module_id,entry.module_version]);
 const state=life?.status??entry.local_status;
 return <Panel title={entry.display_name} subtitle={entry.module_id+' · '+entry.module_version}>
  <div className="space-y-4 p-4 sm:p-5">
   <Pill tone={entry.catalog_state==='REVOKED'?'red':'neutral'}>{label(entry.catalog_state)}</Pill>
   {loading?<p role="status" className="text-xs text-muted">Verifica lifecycle…</p>:error?<Notice code={error}/>:null}
   <div className="grid gap-2 sm:grid-cols-2" data-testid="manager-lifecycle">{([['Installazione','installation'],['Integrità','integrity'],['Compatibilità','compatibility'],['Attivazione','activation'],['Esecuzione','execution'],['Salute','health']] as const).map(([name,k])=><div key={k} className="rounded-lg border border-line p-3"><p className="text-[11px] text-muted">{name}</p><p className="mt-1 text-sm font-medium">{label(state[k])}</p></div>)}</div>
   {life?.status.recovery_required&&<p className="text-xs text-amber">Ripristino richiesto dal Manager.</p>}
   <p className="text-xs leading-5 text-muted">{life?'Stato operativo: non accertato.':data.source_kind==='CATALOG_PREVIEW'?'Stato locale non valutato nella fonte di anteprima.':'Ultima lettura del catalogo; lifecycle corrente non verificato.'}</p>
   {entry.dependencies!==null&&<div><h3 className="mb-2 text-xs font-semibold">Dipendenze dichiarate</h3>{entry.dependencies.length?entry.dependencies.map(d=><p key={keyOf(d)} className="mono break-all text-xs text-muted">{d.module_id} · {d.module_version}</p>):<p className="text-xs text-muted">Nessuna dipendenza dichiarata.</p>}</div>}
   <details className="text-xs text-muted"><summary>Identità e integrità</summary><p className="mt-2 mono break-all">Dichiarazione: {entry.declaration_sha256}</p>{state.binary_sha256&&<p className="mt-2 mono break-all">Binario: {state.binary_sha256}</p>}</details>
  </div>
 </Panel>;
}
function JobList({data}:{data:Inventory}){
 const [cursors,setCursors]=useState<(string|null)[]>([null]);
 const cursor=cursors.at(-1)??null;
 const [jobs,setJobs]=useState<Jobs|null>(null);
 const [error,setError]=useState<string|null>(null);
 useEffect(()=>{
  const controller=new AbortController();setJobs(null);setError(null);
  const params:Record<string,string>={view:'jobs',instance:data.instance,limit:'16'};if(cursor)params.after=cursor;
  void read(params,controller.signal).then(r=>{
   if(controller.signal.aborted)return;
   if(r.mode==='autonomous'&&r.state==='ok'&&r.view==='jobs'&&r.instance===data.instance)setJobs(r);
   else setError(r.mode==='autonomous'&&r.state==='unavailable'?r.code:'BACKEND_UNAVAILABLE');
  }).catch(()=>{if(!controller.signal.aborted)setError('BACKEND_UNAVAILABLE');});
  return()=>controller.abort();
 },[data.instance,cursor]);
 return <Panel title="Operazioni registrate" subtitle="Journal persistente del Manager · nessun retry automatico">
  <div className="p-4">{error?<Notice code={error}/>:!jobs?<p role="status" className="text-xs text-muted">Carico le operazioni…</p>:<>
   <div className="divide-y divide-line">{jobs.jobs.map(j=><div key={j.job_id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="break-all text-sm font-medium">{j.module_id} · {j.module_version}</p><p className="mt-1 mono break-all text-[11px] text-muted">{j.job_id} · {j.mode} · evento {j.event_sequence}</p><p className="mt-1 text-xs text-muted">{j.reason}</p>{j.receipt_sha256&&<details className="mt-1 text-xs text-muted"><summary>Ricevuta</summary><p className="break-all mono">{j.receipt_sha256}</p></details>}</div><Pill tone={j.state==='SUCCEEDED'?'mint':j.state==='RECOVERY_REQUIRED'||j.state==='FAILED'?'red':'neutral'}>{label(j.state)}</Pill></div>)}</div>
   {!jobs.jobs.length&&<p className="py-4 text-xs text-muted">Nessuna operazione registrata in questa pagina.</p>}
   <div className="mt-3 flex items-center justify-between gap-2"><button type="button" className={button} disabled={cursors.length===1} onClick={()=>{setJobs(null);setCursors(c=>c.slice(0,-1));}}>Precedente</button><span className="text-xs text-muted">Pagina {cursors.length}</span><button type="button" className={button} disabled={!jobs.next_after_job_id} onClick={()=>{if(jobs.next_after_job_id){setJobs(null);setCursors(c=>[...c,jobs.next_after_job_id]);}}}>Successiva</button></div>
   <p className="mt-3 text-xs text-muted">Paginazione del journal corrente, non uno snapshot immutabile.</p>
  </>}</div>
 </Panel>;
}
