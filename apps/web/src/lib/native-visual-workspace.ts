/** Local editor scope only. Never a runtime binding, evidence or authority. */
import type {ImportedModel,RobotRecord} from './contracts.ts';
import {resolveConsumerModel} from './workspace-context.ts';
import {validPreviewRobot} from './visual-json.ts';

export type NativeVisualBinding =
 | {status:'no-selection'|'unsupported-id'|'waiting-model'|'unavailable-model'}
 | {status:'ready';robotId:string;scopeKey:string;storageScope:string;modelDigest:string|null};

export function nativeVisualBinding(robot:RobotRecord|null,model:ImportedModel|null,modelStatus:string,workspaceScope:string|null):NativeVisualBinding {
 if(!robot||!workspaceScope)return {status:'no-selection'};
 if(!validPreviewRobot(robot.id))return {status:'unsupported-id'};
 const resolved=resolveConsumerModel(robot,model,modelStatus,workspaceScope);
 if(resolved.status==='loading')return {status:'waiting-model'};
 if(resolved.status!=='ready'&&resolved.status!=='none')return {status:'unavailable-model'};
 const modelDigest=resolved.digest;
 // Epoch changes remount editor; only explicit recipe saves may be restored by exact local robot + archive digest.
 const storageScope=JSON.stringify([robot.id,modelDigest]);
 return {status:'ready',robotId:robot.id,scopeKey:resolved.scopeKey,storageScope,modelDigest};
}
