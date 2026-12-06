/** Task navigation from the actual shared Workspace and legacy Registry.
 * A local model or ready binary is not physical readiness or execution authority.
 * This module is a display projection, not a second registry, resolver or installer.
 */
import type {ImportedModel,ModuleCatalog,RobotRecord} from './contracts.ts';
import {resolveConsumerModel} from './workspace-context.ts';
import {nativeCalibrationBinding,calibrationAvailability} from './native-calibration-workspace.ts';
import {nativeVisualBinding} from './native-visual-workspace.ts';

export type WorkbenchTask = {
 id:'model'|'calibration'|'visual'|'software';
 title:string;
 state:string;
 detail:string;
 tone:'mint'|'amber'|'neutral'|'red';
 action:{href:string;label:string};
 secondary?:{href:string;label:string};
};

export function operatorTasks(robot:RobotRecord,model:ImportedModel|null,modelStatus:string,scope:string|null,catalog:ModuleCatalog|null,catalogLoading:boolean):WorkbenchTask[] {
 const resolved=scope?resolveConsumerModel(robot,model,modelStatus,scope):{status:'unavailable' as const};
 const modelTask:WorkbenchTask=resolved.status==='ready'?{
  id:'model',title:'Modello e corpo',state:'Modello associato',tone:'mint',
  detail:resolved.model.name+' · '+resolved.model.joints.length+' giunti · '+resolved.model.sensors.length+' sensori dichiarati. '+(resolved.model.geometry_state==='no_joint_topology'?'Topologia non dichiarata.':'Geometria nominale, non posa misurata.')+(resolved.model.missing_modules.length?' '+resolved.model.missing_modules.length+' riferimenti mancanti nel profilo.':''),
  action:{href:'/body',label:'Esamina il modello'},secondary:{href:'/onboarding',label:'Dettagli RGD'}
 }:{
  id:'model',title:'Modello e corpo',state:resolved.status==='loading'?'Caricamento':resolved.status==='none'?'Da associare':'Modello non disponibile',
  tone:resolved.status==='loading'?'neutral':'amber',
  detail:resolved.status==='none'?'Associa un modello RGD a questa istanza.':resolved.status==='loading'?'Attendo il modello associato dal Workspace.':'Verifica il riferimento al modello nel registro; nessun modello sostitutivo.',
  action:{href:'/onboarding',label:'Gestisci modello'}
 };
 const binding=nativeCalibrationBinding(robot,model,modelStatus,scope);
 const versions=(['0.2.0','0.2.1'] as const).map(version=>({version,state:calibrationAvailability(catalog,version)}));
 const ready=versions.filter(v=>v.state==='ready');
 const calTask:WorkbenchTask=binding.status!=='ready'?{
  id:'calibration',title:'Calibrazione',tone:'neutral',state:binding.status==='not-physical'?'Istanza simulata':binding.status==='loading-model'?'Attendo modello':'Modello richiesto',
  detail:binding.status==='not-physical'?'Il percorso di ispezione CAL attuale è dedicato alle istanze fisiche registrate.':'Per ispezionare il profilo serve il modello esatto della selezione.',
  action:{href:binding.status==='not-physical'?'/body':'/onboarding',label:binding.status==='not-physical'?'Consulta corpo':'Verifica modello'}
 }:catalogLoading?{
  id:'calibration',title:'Calibrazione',tone:'neutral',state:'Verifica software',detail:'Controllo del catalogo locale in corso.',action:{href:'/calibration',label:'Apri report'}
 }:ready.length?{
  id:'calibration',title:'Calibrazione',tone:'mint',state:'Ispezione passiva disponibile',
  detail:'Software compatibile: '+ready.map(v=>'CAL '+v.version).join(', ')+'. Ispezione del modello, non calibrazione fisica.',
  action:{href:'/calibration',label:'Apri ispezione'}
 }:{
  id:'calibration',title:'Calibrazione',tone:'amber',state:'Software non pronto',
  detail:!catalog?'Catalogo non disponibile. Nessuna nuova ispezione abilitata.':versions.map(v=>'CAL '+v.version+': '+({not_installed:'da installare',source_only:'solo sorgente',tampered:'integrità non valida',not_listed:'non distribuito',incompatible:'incompatibile',unknown:'sconosciuto',ready:'pronto'}[v.state])).join(' · '),
  action:{href:'/modules',label:'Gestisci software'},secondary:{href:'/calibration',label:'Consulta report'}
 };
 const visual=nativeVisualBinding(robot,model,modelStatus,scope);
 const visualTask:WorkbenchTask=visual.status==='ready'?{
  id:'visual',title:'Espressioni',tone:'neutral',state:'Studio locale',
  detail:visual.modelDigest?'Editor, ricette e demo in anteprima. Nessun dispositivo connesso dallo Studio.':'Anteprima sintetica senza modello associato.',
  action:{href:'/visual-effects',label:'Progetta espressioni'}
 }:{
  id:'visual',title:'Espressioni',tone:'neutral',state:'Contesto non disponibile',
  detail:'Lo Studio richiede una selezione compatibile; non usa un robot sostitutivo.',
  action:{href:'/visual-effects',label:'Verifica contesto'}
 };
 const entries=catalog?.catalog??[];
 const counts={ready:0,not_installed:0,source_only:0,tampered:0,unknown:0};
 for(const entry of entries){
  const state=entry?.installation?.state;
  if(state==='ready'){
   if(/^sha256:[a-f0-9]{64}$/.test(entry.installation.binary_sha256??''))counts.ready++;else counts.unknown++;
  }else if(state==='not_installed'||state==='source_only'||state==='tampered')counts[state]++;
  else counts.unknown++;
 }
 const softwareTask:WorkbenchTask={
  id:'software',title:'Software del sistema',
  state:catalogLoading?'Verifica catalogo':catalog?'Catalogo locale':'Catalogo non disponibile',
  tone:catalogLoading?'neutral':!catalog?'amber':counts.tampered||counts.unknown?'amber':'neutral',
  detail:catalogLoading?'Caricamento dal Module Agent.':!catalog?'Lo stato software non può essere determinato.':counts.ready+' binari con digest · '+counts.not_installed+' da installare · '+counts.source_only+' solo sorgente'+(counts.tampered?' · '+counts.tampered+' con integrità non valida':'')+(counts.unknown?' · '+counts.unknown+' stati non verificabili':'')+'. Stato locale, non capacità fisica.',
  action:{href:'/modules',label:'Apri gestione moduli'}
 };
 return [modelTask,calTask,visualTask,softwareTask];
}
