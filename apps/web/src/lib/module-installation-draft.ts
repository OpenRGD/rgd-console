/** Non-authorizing preparation of the Manager's existing local legacy request.
 * Never a plan, policy, approval, job, installer or remote mutation ABI.
 * Owner reference: rgd-module-manager ec27868, installation.request_from_bytes.
 */
import type {Inventory,ManagerEntry,Lifecycle,Job} from './manager-bridge-contract.ts';
import {MANAGER_BRIDGE,keyOf} from './manager-bridge-contract.ts';

export const LEGACY_INSTALL_REQUEST='openrgd.legacy-install-request.v0.1-candidate' as const;
export type InstallMode='source_only'|'build';
export type LegacyInstallRequest={schema_version:typeof LEGACY_INSTALL_REQUEST;module_id:string;module_version:string;mode:InstallMode;grants_authority:false};
export type DraftBlock='SOURCE'|'IDENTITY'|'CATALOG_CHANGED'|'LIFECYCLE'|'LOCAL_STATE'|'MODE';
export type DraftResult={kind:'blocked';reason:DraftBlock}|{kind:'draft';request:LegacyInstallRequest};
const blocked=(reason:DraftBlock):DraftResult=>({kind:'blocked',reason});
const exact=(v:unknown,re:RegExp,max:number):v is string=>typeof v==='string'&&v.length<=max&&!/[\r\n]/.test(v)&&re.test(v);
const digest=(v:unknown)=>exact(v,/^sha256:[a-f0-9]{64}$/,71);
const instance=(v:unknown)=>exact(v,/^[a-f0-9]{32}$/,32);
const key=(entry:ManagerEntry)=>exact(entry.module_id,/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9-]*)+$/,200)&&exact(entry.module_version,/^[0-9]+\.[0-9]+\.[0-9]+$/,64);
const trustedView=(v:Inventory|Lifecycle)=>v.contract===MANAGER_BRIDGE&&v.mode==='autonomous'&&v.state==='ok'&&v.grants_authority===false&&instance(v.instance);

export function installationDraft(data:Inventory,entry:ManagerEntry,life:Lifecycle|null,mode:unknown):DraftResult{
 if(!trustedView(data)||data.view!=='inventory'||data.source_kind!=='LEGACY_LOCAL'||!data.discovery_sources.includes('LEGACY_LOCAL'))return blocked('SOURCE');
 if(!key(entry)||!digest(entry.declaration_sha256)||!digest(data.source_sha256))return blocked('IDENTITY');
 const found=data.entries.filter(e=>keyOf(e)===keyOf(entry));
 if(found.length!==1||found[0].declaration_sha256!==entry.declaration_sha256)return blocked('CATALOG_CHANGED');
 const e=found[0];
 // installable:false is a property of the read profile, not an approval.
 if(e.catalog_state!=='LEGACY_CANDIDATE'||e.installable!==false||e.grants_authority!==false)return blocked('SOURCE');
 if(!life||!trustedView(life)||life.view!=='lifecycle'||life.instance!==data.instance||keyOf(life.status)!==keyOf(e))return blocked('LIFECYCLE');
 const st=life.status;
 if(e.local_status.installation!=='absent'||e.local_status.integrity!=='unknown'||e.local_status.binary_sha256!==null||
    st.installation!=='absent'||st.integrity!=='unknown'||st.binary_sha256!==null||
    st.activation!=='disabled'||st.execution!=='unknown'||st.recovery_required!==false||
    st.operational_status!=='NOT_ESTABLISHED'||st.physical_operation_verified!==false||st.actuation_enabled!==false)return blocked('LOCAL_STATE');
 if(mode!=='source_only'&&mode!=='build')return blocked('MODE');
 return {kind:'draft',request:{schema_version:LEGACY_INSTALL_REQUEST,module_id:e.module_id,module_version:e.module_version,mode,grants_authority:false}};
}

/** Recheck against the real read service before exporting. A different
 * instance or catalog snapshot invalidates the displayed selection.
 * The file has no prefix or authority; the owner still checks everything.
 */
export function refreshedInstallationDraft(original:Inventory,entry:ManagerEntry,fresh:Inventory,life:Lifecycle|null,mode:unknown):DraftResult{
 if(!trustedView(fresh)||fresh.instance!==original.instance)return blocked('LIFECYCLE');
 if(fresh.source_kind!==original.source_kind||fresh.source_sha256!==original.source_sha256)return blocked('CATALOG_CHANGED');
 return installationDraft(fresh,entry,life,mode);
}
export const draftBlockMessage:Record<DraftBlock,string>={
 SOURCE:'La fonte non ammette questa preparazione. Il catalogo di anteprima non è installabile.',
 IDENTITY:'Identità della release non verificabile.',
 CATALOG_CHANGED:'Il catalogo è cambiato. Aggiorna il Manager e seleziona nuovamente la release.',
 LIFECYCLE:'Stato della release non verificabile per questa istanza. Aggiorna il Manager.',
 LOCAL_STATE:'Questa preparazione richiede una release assente e senza ripristino in corso. Le modifiche a software esistente restano fuori ambito.',
 MODE:'Scegli una modalità di richiesta.'
};
export function encodeInstallationDraft(request:LegacyInstallRequest):string{
 // Deterministic sorted ASCII fields; the Manager hashes the original bytes.
 return JSON.stringify({grants_authority:false,mode:request.mode,module_id:request.module_id,module_version:request.module_version,schema_version:LEGACY_INSTALL_REQUEST})+'\n';
}
export function operationExplanation(job:Job):string{
 switch(job.state){
  case 'QUEUED':return 'Richiesta registrata; nessuna installazione eseguita.';
  case 'RUNNING':return 'Esecuzione registrata dal Manager; esito non ancora accertato.';
  case 'SUCCEEDED':return 'Ricevuta locale verificata dal Manager per questo job; non certifica l’integrità attuale.';
  case 'FAILED':return 'Operazione fallita. Nessun nuovo tentativo automatico.';
  case 'INTERRUPTED':return 'Operazione interrotta; nessuna evidenza di completamento. Serve una decisione del proprietario.';
  case 'RECOVERY_REQUIRED':return 'Stato ambiguo: verifica e ripristino a cura del Manager, senza retry automatico.';
  case 'CANCELLED':return 'Richiesta annullata prima dell’esecuzione.';
  default:return 'Stato non riconosciuto; nessuna conclusione operativa.';
 }
}
