/** Local editor scope only. Never a runtime binding, evidence or authority. */
import type {ImportedModel,RobotRecord} from './contracts.ts';
import {matchingModel} from './workspace-context.ts';
import {validPreviewRobot} from './visual-json.ts';

export type NativeVisualBinding =
 | {status:'no-selection'|'unsupported-id'|'waiting-model'|'unavailable-model'}
 | {status:'ready';robotId:string;scopeKey:string;storageScope:string;modelDigest:string|null};

export function nativeVisualBinding(robot:RobotRecord|null,model:ImportedModel|null,modelStatus:string,workspaceScope:string|null):NativeVisualBinding {
 if(!robot||!workspaceScope)return {status:'no-selection'};
 if(!validPreviewRobot(robot.id))return {status:'unsupported-id'};
 const expected=robot.rgd_model_id??null;
 if(expected&&modelStatus==='loading')return {status:'waiting-model'};
 if(expected&&(modelStatus!=='ready'||!model||!matchingModel(model,expected)))return {status:'unavailable-model'};
 if(!expected&&(model!==null||modelStatus!=='none'))return {status:'unavailable-model'};
 const modelDigest=expected&&model?model.source_sha256:null;
 // Epoch changes remount editor; only explicit recipe saves may be restored by exact local robot + archive digest.
 const storageScope=JSON.stringify([robot.id,modelDigest]);
 return {status:'ready',robotId:robot.id,scopeKey:JSON.stringify([workspaceScope,modelDigest]),storageScope,modelDigest};
}
