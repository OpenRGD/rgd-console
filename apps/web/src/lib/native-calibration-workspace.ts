/** UI projection only: no metrology, authority, installation or report production. */
import type {CalibrationInspection,VersionedCalibrationInspection,CalibrationVersion,ImportedModel,RobotRecord,ModuleCatalog} from './contracts.ts';
import {matchingModel} from './workspace-context.ts';

export const CAL_PINS = {'0.2.0':'81700401e2fa6d370a86b6c1f5a48802bc5f1fc7','0.2.1':'292d42aab5e04392b736693233811734bffb603e'} as const;
export type Preview = CalibrationInspection | VersionedCalibrationInspection;
export type CalibrationSelection = CalibrationVersion | 'legacy';
export const validEnvelope = (value: unknown, version: CalibrationSelection): value is Preview => {
  if (!value || typeof value !== 'object') return false;
  const result = value as Partial<Preview>;
  const inspected = result.inspection;
  const report = inspected?.report;
  const identity = version === 'legacy' ? result.schema_version === 'console.calibration-inspection.v0.4b' && inspected?.inspection_contract === 'console.passive-calibration.v0.4b' && inspected.module_version === '0.2.0' : result.schema_version === 'console.calibration-inspection.versioned.v0.1-candidate' && inspected?.inspection_contract === 'console.passive-calibration.versioned.v0.1-candidate' && inspected.module_version === version && inspected.source_commit === CAL_PINS[version];
  return identity && inspected?.module_id === 'org.openrgd.calibration' && typeof inspected.binary_sha256 === 'string' && /^sha256:[a-f0-9]{64}$(?![\s\S])/.test(inspected.binary_sha256)
    && result.evidence_class === 'declared_profile_only_not_physical_observation'
    && inspected.evidence_class === 'declared_profile_only_not_physical_observation'
    && typeof result.generated_at === 'string' && Number.isFinite(Date.parse(result.generated_at))
    && result.actuation_enabled === false
    && result.physical_calibration_certified === false
    && result.source_integrity === 'canonical_not_verified'
    && inspected?.actuation_enabled === false
    && inspected?.physical_calibration_certified === false
    && !!report && report.report_version === '0.2.0'
    && report.profile_id === null && report.profile_state === null
    && report.profile_binding === 'no_profile' && report.export_preview === null
    && typeof report.model_id === 'string'
    && !!report.coverage && report.coverage.saved_evidence_fields === 0
    && [report.coverage.candidate_fields,report.coverage.declared_fields,report.coverage.without_saved_measurements,report.coverage.without_declared_values].every(n=>Number.isSafeInteger(n)&&n>=0)
    && report.current_robot_position_observed === false
    && report.physical_drift_evaluated === false
    && report.claims_physical_calibration_certified === false
    && Array.isArray(report.parameters) && report.parameters.every(p => !!p && typeof p.parameter_ref==='string' && typeof p.component_id==='string' && (p.component_kind==='joint'||p.component_kind==='sensor') && Array.isArray(p.stored_measurements)
      && p.stored_measurements.length === 0 && (p.coverage === 'absent' || p.coverage === 'declared_only'))
    && Array.isArray(report.findings) && report.findings.every(f=>!!f && (f.severity==='warning'||f.severity==='information') && typeof f.code==='string' && typeof f.detail==='string' && typeof f.reference==='string')
    && Array.isArray(report.source_digests)
    && report.source_digests.length > 0;
};


export type CalibrationBinding =
 | {status:'no-selection'|'not-physical'|'no-model'|'loading-model'|'unavailable-model'}
 | {status:'ready';scopeKey:string;robotId:string;robotName:string;modelId:string;modelName:string;sourceDigest:string};

export function nativeCalibrationBinding(robot:RobotRecord|null,model:ImportedModel|null,modelStatus:string,scope:string|null):CalibrationBinding {
 if(!robot||!scope)return {status:'no-selection'};
 if(robot.kind!=='physical')return {status:'not-physical'};
 const expected=robot.rgd_model_id;
 if(!expected)return {status:'no-model'};
 if(modelStatus==='loading')return {status:'loading-model'};
 if(modelStatus!=='ready'||!model||!matchingModel(model,expected))return {status:'unavailable-model'};
 return {status:'ready',scopeKey:JSON.stringify([scope,model.source_sha256]),robotId:robot.id,robotName:robot.name,modelId:model.model_id,modelName:model.name,sourceDigest:model.source_sha256};
}

export type ReadyCalibrationBinding=Extract<CalibrationBinding,{status:'ready'}>;

export function matchesCalibrationScope(value:unknown,version:CalibrationSelection,binding:ReadyCalibrationBinding):value is Preview {
 return validEnvelope(value,version)&&value.robot_id===binding.robotId&&value.source_model_id===binding.modelId&&value.source_profile_sha256===binding.sourceDigest;
}
export function calibrationEndpoint(robotId:string,version:CalibrationSelection) {
 return '/robots/'+encodeURIComponent(robotId)+(version==='legacy'?'/calibration':'/calibration/versioned/'+version);
}
export function calibrationRequest(version:CalibrationSelection) {
 return version==='legacy'?{}:{module_id:'org.openrgd.calibration',module_version:version};
}
export type CalibrationAvailability = 'ready'|'not_installed'|'source_only'|'tampered'|'not_listed'|'incompatible'|'unknown';
export function calibrationAvailability(catalog:ModuleCatalog|null,version:CalibrationVersion):CalibrationAvailability {
 if(!catalog||catalog.manager_contract!=='console.module-manager.v0.4a'||catalog.registry_contract!=='0.1.0-candidate'||catalog.auto_install!==false||catalog.actuation_enabled!==false||!Array.isArray(catalog.catalog))return 'unknown';
 const entries=catalog.catalog.filter(e=>e?.descriptor?.id==='org.openrgd.calibration'&&e.descriptor.version===version);
 if(entries.length===0)return 'not_listed';
 if(entries.length!==1)return 'incompatible';
 const {descriptor:d,installation:i}=entries[0];
 if(d.source?.commit_sha!==CAL_PINS[version]||d.maturity!=='candidate'||d.safety?.non_actuating!==true||d.safety?.automatic_motion_on_load!==false||
   d.safety?.active_calibration_supported!==false||!Array.isArray(d.permissions_required)||d.permissions_required.length!==0||
   d.integration?.interface!=='command_line_json'||d.integration?.read_only_command!=='inspect'||!i)return 'incompatible';
 if(i.state==='ready')return typeof i.binary_sha256==='string'&&/^sha256:[a-f0-9]{64}$(?![\s\S])/.test(i.binary_sha256)?'ready':'incompatible';
 return i.state==='not_installed'||i.state==='source_only'||i.state==='tampered'?i.state:'unknown';
}
