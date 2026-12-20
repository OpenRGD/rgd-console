/** Console presentation contract, not a new Manager ABI or source of authority. */
export const MANAGER_BRIDGE='console.manager-bridge.v0.1-candidate' as const;
export type DiscoverySource='LEGACY_LOCAL'|'CATALOG_PREVIEW';
export type ReleaseKey={module_id:string;module_version:string};
export type LocalState={compatibility:string;installation:string;integrity:string;activation:string;execution:string;health:string;binary_sha256:string|null};
export type ManagerEntry=ReleaseKey&{display_name:string;catalog_state:string;declaration_sha256:string;dependencies:ReleaseKey[]|null;functional_roles:unknown;local_status:LocalState;installable:false;grants_authority:false};
type Ok={contract:typeof MANAGER_BRIDGE;mode:'autonomous';state:'ok';instance:string;grants_authority:false};
export type Inventory=Ok&{view:'inventory';source_kind:DiscoverySource;source_sha256:string;discovery_sources:DiscoverySource[];entries:ManagerEntry[]};
export type Lifecycle=Ok&{view:'lifecycle';status:ReleaseKey&LocalState&{recovery_required:boolean;operational_status:'NOT_ESTABLISHED';physical_operation_verified:false;actuation_enabled:false}};
export type Job=ReleaseKey&{job_id:string;state:string;reason:string;mode:string;receipt_sha256:string|null;event_sequence:number};
export type Jobs=Ok&{view:'jobs';jobs:Job[];next_after_job_id:string|null};
export type BridgeReply=Inventory|Lifecycle|Jobs|{contract:typeof MANAGER_BRIDGE;mode:'legacy';grants_authority:false}|{contract:typeof MANAGER_BRIDGE;mode:'autonomous';state:'unavailable';code:string;grants_authority:false};
export const keyOf=(e:ReleaseKey)=>JSON.stringify([e.module_id,e.module_version]);
export const SOURCE_LABEL:Record<DiscoverySource,string>={LEGACY_LOCAL:'Catalogo locale',CATALOG_PREVIEW:'Catalogo autenticato (anteprima)'};
export const LABEL:Record<string,string>={
 unknown:'Sconosciuto',absent:'Non installato',source_only:'Solo sorgente',present:'Installato',verified_local:'Integrità locale verificata',mismatch:'Integrità non valida',disabled:'Disabilitato',enabled:'Abilitato',not_applicable:'Non applicabile',stopped:'Fermo',starting:'Avvio',running:'In esecuzione',stopping:'Arresto',failed:'Errore',LEGACY_CANDIDATE:'Candidato legacy',RESERVED_CANDIDATE:'Candidato riservato',WITHDRAWN:'Ritirato',REVOKED:'Revocato',QUEUED:'In coda',RUNNING:'In esecuzione',SUCCEEDED:'Completato',FAILED:'Fallito',INTERRUPTED:'Interrotto',RECOVERY_REQUIRED:'Ripristino richiesto',CANCELLED:'Annullato',NOT_ESTABLISHED:'Non accertato'
};
export const label=(value:string)=>Object.prototype.hasOwnProperty.call(LABEL,value)?LABEL[value]:value;
const MESSAGES:Record<string,string>={
 SOURCE_UNAVAILABLE:'La fonte richiesta non è disponibile. Nessun cambio automatico di catalogo.',
 SERVICE_CHANGED:'Il servizio è stato riavviato. Aggiorna il catalogo prima di continuare.',
 BUSY:'Manager occupato. Riprova tra poco.',
 INVALID_QUERY:'Richiesta non valida.',
 NOT_FOUND:'Risorsa non presente nel Manager.',
 CONFIGURATION:'Bridge locale non configurato correttamente.',
 ORIGIN_REJECTED:'Accesso al bridge consentito solo nel laboratorio locale.',
 BACKEND_UNAVAILABLE:'Manager non raggiungibile o risposta non verificabile.'
};
export const bridgeMessage=(code:string)=>Object.prototype.hasOwnProperty.call(MESSAGES,code)?MESSAGES[code]:'Manager non disponibile. Nessun passaggio automatico al backend legacy.';
