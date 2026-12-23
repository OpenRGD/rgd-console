'use client';
import {useEffect,useRef,useState} from 'react';
import {RefreshCw,ShieldCheck} from 'lucide-react';
import {Panel,Pill,SectionHeading,useNow} from './ui';
import type {OperatorEvidence} from '../lib/operator-evidence';

type Plan={module_id:string;module_version:string;mode:string;source_commit:string;descriptor_sha256:string;prefix_sha256:string;request_sha256:string;policy_sha256:string;host_profile:string;build_scripts_may_execute:boolean};
type Review={job_id:string;plan_sha256:string;target_id:string;service_instance_id:string;scope_sha256:string;grant_sha256:string;source_sha256:string;expires_at:number;plan:Plan};
type Decision={review:Review;review_sha256:string;state:string};
type Job={job_id:string;state:string;reason:string;receipt_sha256:string|null;event_sequence:number};
type Receipt={receipt_sha256:string;receipt:{local_installation_state:string;source_tree_sha256:string;binary_sha256:string|null;runtime_evaluated:false;actuation_enabled:false}};
type State={operator_evidence?:OperatorEvidence;contract:string;grants_authority:false;mode:'isolated-lab'|'unavailable';install_mode?:'source_only'|'build';target?:string;instance?:string;job_id?:string|null;decision?:Decision|null;review_unavailable?:boolean;job?:Job|null;receipt?:Receipt|null;error?:string|null;can_prepare?:boolean;can_submit?:boolean;can_run?:boolean;submit_attempted?:boolean;run_attempted?:boolean};
const CONTRACT='console.install-workspace.v0.1-candidate';
const text:Record<string,string>={PENDING:'In attesa di approvazione',APPROVED:'Approvato dall’operatore',REVOKED:'Revocato',EXPIRED:'Scaduto',CONSUMED:'Approvazione consumata',QUEUED:'In coda',RUNNING:'In esecuzione',SUCCEEDED:'Completato',FAILED:'Fallito',INTERRUPTED:'Interrotto',RECOVERY_REQUIRED:'Ripristino richiesto',CANCELLED:'Annullato'};
const label=(s:string)=>Object.prototype.hasOwnProperty.call(text,s)?text[s]:s;
const button='inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line px-4 py-2 text-sm font-medium text-slate-200 hover:border-mint/50 disabled:opacity-40';
function Field({name,value}:{name:string;value:string}){return <div className="min-w-0"><dt className="mb-1 text-[11px] uppercase tracking-wide text-muted">{name}</dt><dd className="break-all font-mono text-xs text-slate-200">{value}</dd></div>;}
function OperatorIdentityEvidence({e,decision,now,busy,problem}:{e:OperatorEvidence;decision:Decision|null|undefined;now:number;busy:boolean;problem:boolean}){
 const matched=!busy&&!problem&&e.schema==='console.operator-evidence.v0.1-lab'&&e.classification==='synthetic_offline_comparison'&&e.status==='MATCHED_DECLARATIONS_ONLY'&&e.expires_at!==null&&e.expires_at>now/1000;
 const ref=matched&&decision?.state==='PENDING'&&decision.review.expires_at>now/1000?{job_id:decision.review.job_id,plan_sha256:decision.review.plan_sha256,review_sha256:decision.review_sha256}:null;
 const status=matched?'Dichiarazioni sintetiche corrispondenti':busy?'Aggiornamento in corso':!problem&&e.status==='CONTEXT_MISMATCH'?'Contesto non corrispondente':e.status==='STALE'||(e.expires_at!==null&&e.expires_at<=now/1000)?'Evidenza scaduta':'Evidenza non disponibile';
 return <section data-testid="operator-identity-evidence" className="space-y-4">
  <Panel title="Identità e autorità" subtitle="Core · proiezione sintetica offline, non autenticazione">
   <div className="space-y-4 p-5">
    <div className="flex flex-wrap gap-2"><Pill tone="amber">Ammissione umana HOLD</Pill><Pill>{status}</Pill></div>
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
     <Field name="HUMAN" value={matched?'Dichiarazione confrontata':'Non disponibile'}/>
     <Field name="HUMAN_APPOINTMENT" value="Non verificato"/>
     <Field name="Holder / sessione umana" value="Non verificati"/>
     <Field name="WORKLOAD_SERVICE" value={matched?'Dichiarazione separata confrontata':'Non disponibile'}/>
     <Field name="Autorità corrente" value="Non verificata"/>
     <Field name="Mapping umano → Manager" value={matched?'Non rappresentabile senza contratto owner':'Non disponibile'}/>
     <Field name="Origine / data fixture" value={matched&&e.as_of!==null?'Core C.2B · '+new Date(e.as_of*1000).toISOString():'Non disponibile'}/>
    </dl>
    <p className="text-xs leading-5 text-muted">Una corrispondenza tra dichiarazioni non è un’identità verificata, un ruolo, un’autorizzazione o una prova di presenza. I controlli di installazione sottostanti appartengono esclusivamente al profilo Manager con peer sintetici indipendenti.</p>
   </div>
  </Panel>
  <Panel title="Confini operativi" subtitle="Stessa esperienza, autorità distinte">
   <div className="grid gap-4 p-5 sm:grid-cols-2">
    <div className="space-y-2"><Pill>Module Manager · laboratorio</Pill><p className="text-xs text-muted">Piano e decisione dell’owner; submit e run distinti. Un’approvazione non abilita l’hardware.</p></div>
    <div className="space-y-2"><Pill>PERIPH · offline</Pill><p className="text-xs text-muted">Capability dichiarata, disponibilità e autorizzazione sono separate. Nessuna risorsa o stato live verificato; nessun controllo hardware.</p></div>
   </div>
  </Panel>
  <Panel title="Richiesta di approvazione indipendente" subtitle="Riferimento non autorizzante · nessun endpoint o credenziale">
   <div className="space-y-3 p-5">
    {ref?<><p className="text-xs text-muted">Trasferisci questi tre riferimenti al client indipendente già predisposto dall’owner. Quel client deve leggere di nuovo il piano e confermare la decisione e il consenso build, se richiesto. Non contiene un permesso né un indirizzo di destinazione.</p><pre data-testid="independent-review-reference" className="whitespace-pre-wrap break-all rounded-lg bg-[#0a141d] p-3 text-xs">{JSON.stringify(ref,null,2)}</pre></>:<p className="text-xs text-muted">Nessun riferimento corrente da presentare. Consulta la decisione dell’owner; nessuna nuova approvazione da questa pagina.</p>}
   </div>
  </Panel>
 </section>;
}
export function AuthorizedInstallWorkspace(){
 const [state,setState]=useState<State|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 const active=useRef(false),locked=useRef(false);
 const now=useNow();
 async function request(action?:'prepare'|'submit'|'run'){
  if(locked.current)return;locked.current=true;setBusy(true);setError(null);
  try{
   const res=await fetch('/manager-install-api',{cache:'no-store',...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})}:{})});
   const v=await res.json() as State;
   if(v.contract!==CONTRACT||v.grants_authority!==false||!['isolated-lab','unavailable'].includes(v.mode)||v.mode==='isolated-lab'&&!['source_only','build'].includes(v.install_mode??''))throw Error();
   if(active.current){setState(v);if(!res.ok)setError(v.error??'UNCONFIRMED');}
  }catch{if(active.current){setError('UNCONFIRMED');setState(null);}}
  finally{locked.current=false;if(active.current)setBusy(false);}
 }
 useEffect(()=>{active.current=true;void request();return()=>{active.current=false;};},[]);
 const valid=state?.mode==='isolated-lab'&&!error;
 const d=state?.decision,r=d?.review,j=state?.job,q=state?.receipt;
 const fresh=!!r&&r.expires_at>now/1000;
 const canSubmit=valid&&state?.can_submit&&fresh&&!busy;
 const canRun=valid&&state?.can_run&&fresh&&!busy;
 const problem=error??state?.error;
 const build=state?.install_mode==='build';
 const recovery=j?.state==='RECOVERY_REQUIRED'||j?.state==='RUNNING'&&(!!problem||state?.review_unavailable);
 return <section data-testid="authorized-install-workspace">
  <SectionHeading overline="MODULES / OPENRGD" title="Installazione autorizzata" description="Piano del Manager, approvazione indipendente, invio esplicito e ricevuta. Nessun avvio del modulo o del robot." extra={<Pill tone="amber"><ShieldCheck size={14}/> Laboratorio isolato</Pill>}/>
  <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber/25 p-4 text-xs leading-5 text-amber"><p>Sessione CI a profilo singolo, predisposta dal server. Identità e prefisso di laboratorio. La Console non possiede le credenziali dell’operatore e non può approvare.</p><button className={button} disabled={busy} onClick={()=>void request()}><RefreshCw size={14}/> Aggiorna stato</button></div>
  {problem&&<div role="alert" className="mb-5 rounded-xl border border-amber/25 p-4 text-xs text-amber">Stato non confermato o operazione non ammessa: {problem}. Aggiorna lo stesso intento; nessun tentativo automatico.</div>}
  {busy&&<p role="status" className="mb-4 text-xs text-muted">Verifico con il Manager…</p>}
  {state?.mode==='unavailable'&&<Panel title="Workspace non disponibile"><p className="p-5 text-sm text-muted">Nessun fallback all’installer legacy. È necessaria una sessione di laboratorio esplicitamente predisposta.</p></Panel>}
  {state?.mode==='isolated-lab'&&<div className="space-y-5">
   {state.operator_evidence&&<OperatorIdentityEvidence e={state.operator_evidence} decision={d} now={now} busy={busy} problem={!!problem}/>}
   <Panel title="1 · Richiesta" subtitle="Release ammessa dalla policy owner">
    <div className="space-y-4 p-5"><div className="flex items-center justify-between gap-3"><strong>Calibration · 0.2.0</strong><Pill tone={build?'amber':'neutral'}>{build?'Compilazione richiesta':'Solo sorgenti'}</Pill></div>
     <dl className="grid gap-3 sm:grid-cols-2"><Field name="Target" value={state.target??'—'}/><Field name="Istanza servizio" value={state.instance??'—'}/>{state.job_id&&<Field name="ID intento / job" value={state.job_id}/>}</dl>
     <p className="text-xs text-muted">{build?'La policy owner ammette la compilazione. Gli script di build possono essere eseguiti soltanto dopo consenso esplicito dell’operatore indipendente.':'La sessione non ammette la compilazione.'} Un solo intento per sessione, senza nuovo ID in caso di esito incerto.</p>
     <button className={button} disabled={!valid||!state.can_prepare||busy} onClick={()=>void request('prepare')}>Prepara piano</button>
    </div>
   </Panel>
   <Panel title="2 · Piano e approvazione" subtitle="Decisione effettiva del Manager, non conferma locale">
    <div className="space-y-4 p-5">{r&&d?<><div className="flex flex-wrap gap-2"><Pill tone={d.state==='APPROVED'&&fresh?'mint':'amber'}>{label(d.state)}</Pill><Pill>{fresh?'Scade tra '+Math.max(0,Math.ceil(r.expires_at-now/1000))+' s':'Validità temporale terminata'}</Pill></div>
     <dl className="grid gap-4 sm:grid-cols-2">
      <Field name="Piano SHA-256" value={r.plan_sha256}/><Field name="Review SHA-256" value={d.review_sha256}/><Field name="Sorgente Git" value={r.plan.source_commit}/><Field name="Descriptor" value={r.plan.descriptor_sha256}/><Field name="Target / profilo" value={r.target_id+' · '+r.plan.host_profile}/><Field name="Prefisso" value={r.plan.prefix_sha256}/><Field name="Scope" value={r.scope_sha256}/><Field name="Grant" value={r.grant_sha256}/><Field name="Catalogo" value={r.source_sha256}/><Field name="Richiesta" value={r.plan.request_sha256}/><Field name="Policy" value={r.plan.policy_sha256}/><Field name="Script di build" value={r.plan.build_scripts_may_execute?'Previsti':'Non previsti'}/>
     </dl>
     <details><summary className="cursor-pointer text-xs text-mint">Piano e review completi</summary><pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-[#0a141d] p-3 text-xs">{JSON.stringify(d,null,2)}</pre></details>
     <p className="text-xs leading-5 text-muted">L’operatore deve leggere lo stesso ID e gli stessi digest attraverso il proprio client indipendente. Poi aggiorna questa vista. Nessuna approvazione dal browser. {build?'Per il piano build, l’operatore deve confermare espressamente gli script di compilazione nel suo client.':''}</p>
    </>:<p className="text-sm text-muted">{state.review_unavailable?'Review non più disponibile presso l’owner: il job storico è consultabile, ma nessuna nuova operazione è autorizzata.':'Nessun piano corrente verificato.'}</p>}</div>
   </Panel>
   <Panel title="3 · Operazione" subtitle="Invio ed esecuzione sono due azioni separate">
    <div className="space-y-4 p-5"><div className="flex flex-wrap items-center gap-2"><button className={button} disabled={!canSubmit} onClick={()=>void request('submit')}>Invia job</button><button className={button} disabled={!canRun} onClick={()=>void request('run')}>Esegui installazione</button>{j&&<Pill tone={j.state==='SUCCEEDED'?'mint':'neutral'}>{label(j.state)}</Pill>}</div>
     {j&&<dl className="grid gap-3 sm:grid-cols-2"><Field name="Job ID" value={j.job_id}/><Field name="Esito owner" value={j.reason}/><Field name="Sequenza evento" value={String(j.event_sequence)}/></dl>}
     {recovery&&<div role="status" className="rounded-lg border border-amber/25 p-3 text-xs text-amber">Ripristino indipendente richiesto: verifica che il worker sia terminato e riconcilia lo stesso job tramite l’operatore. Nessun nuovo invio, avvio o cambio automatico di istanza.</div>}
     {(state.submit_attempted||state.run_attempted)&&<p className="text-xs text-muted">Le richieste già tentate non vengono reinviate. In caso di esito incerto consulta il job; revoca, annullamento e ripristino spettano all’operatore indipendente.</p>}
    </div>
   </Panel>
   <Panel title="4 · Ricevuta" subtitle="Evidenza storica, non stato operativo attuale">
    <div className="p-5">{q?<div className="space-y-3"><Pill tone="mint">Ricevuta verificata</Pill><dl className="grid gap-3 sm:grid-cols-2"><Field name="Ricevuta SHA-256" value={q.receipt_sha256}/><Field name="Albero sorgenti" value={q.receipt.source_tree_sha256}/><Field name="Installazione" value={q.receipt.local_installation_state}/><Field name="Binario" value={q.receipt.binary_sha256??'Non compilato'}/></dl><p className="text-xs text-muted">{q.receipt.binary_sha256?'Digest del binario installato; non attesta la provenienza verificata della build. ':''}Nessuna attivazione, esecuzione o verifica di salute del modulo.</p></div>:<p className="text-xs text-muted">Nessuna ricevuta verificata disponibile.</p>}</div>
   </Panel>
  </div>}
 </section>;
}
