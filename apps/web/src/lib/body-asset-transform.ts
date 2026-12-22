/** Shared asset placement. Source coordinates in metres, no observed pose. */
import {Euler,Matrix4,Quaternion,Vector3} from 'three';
import type {NominalBody,Vec3} from './body-kinematics.ts';
export function visualPlacement(frame:NominalBody['links'][number],row:{origin_rpy_rad:Vec3;origin_xyz_m:Vec3;mesh_scale_xyz:Vec3}){
 const q=new Quaternion().setFromEuler(new Euler(...row.origin_rpy_rad,'ZYX'));
 return new Matrix4().compose(new Vector3(...frame.position),new Quaternion(...frame.rotation),new Vector3(1,1,1))
  .multiply(new Matrix4().compose(new Vector3(...row.origin_xyz_m),q,new Vector3(...row.mesh_scale_xyz)))
  .multiply(new Matrix4().makeRotationX(Math.PI/2));
}
