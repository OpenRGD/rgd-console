#!/usr/bin/env python3
"""Offline, source-pinned BHL visual reference qualification package.
Uses the actual Core URDF importer and a bounded static GLB consumer profile.
No downloads, hardware, runtime activation or modification of an existing RGD.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import re
import struct
import tempfile
import xml.etree.ElementTree as ET
import zipfile

import numpy as np
import fast_simplification
from openrgd.importers.urdf.parser import URDFImporter
from openrgd.core.utils import strip_jsonc

LOCK = Path(__file__).resolve().parents[1] / "release/bhl-v1-visual-source.json"
MAX_UPLOAD = 8 * 1024 * 1024
MAX_INFLATED = 16 * 1024 * 1024
MAX_GLB = 2 * 1024 * 1024
MAX_FACES = 10_000
MAX_VERTICES = 9_000

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def sha(raw):
    return "sha256:" + hashlib.sha256(raw).hexdigest()

def git_blob(raw):
    return hashlib.sha1(f"blob {len(raw)}\0".encode() + raw).hexdigest()

def encoded(value):
    return (json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n").encode()

def read_pinned(root, relative, blob, limit, size=None):
    parts = relative.split("/")
    require(all(p not in ("", ".", "..") and "\\" not in p for p in parts), "unsafe source path")
    path = root
    for part in parts:
        path = path / part
        require(not path.is_symlink(), "symlink in source path")
    require(path.is_file() and path.stat().st_size <= limit, "source missing or oversized: " + relative)
    raw = path.read_bytes()
    require(len(raw) <= limit and (size is None or size == len(raw)) and git_blob(raw) == blob, "source byte commitment mismatch: " + relative)
    return path, raw

def vector(node, key, default=None):
    value = node.get(key) if node is not None else None
    if value is None:
        require(default is not None, "missing source vector: " + key)
        return list(default)
    result = [float(x) for x in value.split()]
    require(len(result) == len(default if default is not None else [0,0,0]) and all(math.isfinite(x) for x in result), "invalid source vector: " + key)
    return result

def origin(node):
    return vector(node, "xyz", [0,0,0]), vector(node, "rpy", [0,0,0])

def matrix(xyz, rpy):
    r,p,y = rpy
    cx,sx,cy,sy,cz,sz = math.cos(r),math.sin(r),math.cos(p),math.sin(p),math.cos(y),math.sin(y)
    m=np.eye(4)
    m[:3,:3]=np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
    m[:3,3]=xyz
    return m

def source_frames(xml):
    # Independent reference for the consumer check, not an alternate RGD importer.
    links=[x.get("name") for x in xml.findall("link")]
    require(len(links)==27 and len(set(links))==27,"unexpected BHL links")
    joints=xml.findall("joint")
    require(len(joints)==26 and sum(j.get("type")=="revolute" for j in joints)==22,"unexpected BHL joints")
    children={j.find("child").get("link") for j in joints}
    require(len(children)==26 and len(set(links)-children)==1,"invalid source tree")
    frames={next(iter(set(links)-children)):np.eye(4)}
    pending=list(joints)
    while pending:
        before=len(pending)
        for j in pending[:]:
            parent=j.find("parent").get("link");child=j.find("child").get("link")
            if parent not in frames:continue
            require(child not in frames,"duplicate child")
            frames[child]=frames[parent]@matrix(*origin(j.find("origin")))
            pending.remove(j)
        require(len(pending)<before,"unresolved source tree")
    require(set(frames)==set(links),"incomplete source frames")
    return frames

def compact(points,faces):
    faces=np.asarray(faces,dtype=np.int64)
    require(faces.ndim==2 and faces.shape[1]==3 and len(faces)>0 and faces.min()>=0 and faces.max()<len(points),"invalid triangle indices")
    tri=points[faces]
    area=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)
    faces=faces[area>1e-16]
    require(len(faces)>0,"no nondegenerate triangles")
    # STL triangle soup can repeat identical faces, including reversed duplicates.
    # Preserve the first winding rather than counting a coincident surface twice.
    _,first=np.unique(np.sort(faces,axis=1),axis=0,return_index=True)
    faces=faces[np.sort(first)]
    used,inverse=np.unique(faces.reshape(-1),return_inverse=True)
    return np.ascontiguousarray(points[used],dtype=np.float64),np.ascontiguousarray(inverse.reshape(-1,3),dtype=np.int32)

def mesh_from_stl(raw):
    require(len(raw)>=84,"truncated binary STL")
    count=struct.unpack_from("<I",raw,80)[0]
    require(0<count<=100_000 and len(raw)==84+50*count,"invalid binary STL length")
    dtype=np.dtype([("normal","<f4",(3,)),("vertices","<f4",(3,3)),("attribute","<u2")])
    v=np.frombuffer(raw,dtype=dtype,offset=84,count=count)["vertices"].reshape(-1,3)
    require(np.isfinite(v).all() and np.abs(v).max()<=10.0,"nonfinite or oversized source geometry")
    points,indices=np.unique(v,axis=0,return_inverse=True)
    points,faces=compact(points,indices.reshape(-1,3))
    return points,faces,count

def lod(points,faces):
    src_points,src_faces=points,faces
    lo,hi=src_points.min(0),src_points.max(0)
    extent=float((hi-lo).max())
    require(extent>0,"empty source extent")
    tolerance=max(.005,.04*extent)
    def accept(p,f):
        if not (0<len(f)<=MAX_FACES and 3<=len(p)<=MAX_VERTICES and np.isfinite(p).all()):
            return None
        drift=max(float(np.abs(p.min(0)-lo).max()),float(np.abs(p.max(0)-hi).max()))
        return drift if drift<=tolerance else None
    direct=accept(points,faces)
    if direct is not None:
        return points,faces,direct,"exact_vertex_weld",None
    # Prefer actual QEM simplification. Some real CAD triangle soups have
    # disconnected/non-manifold sheets that do not converge to target count.
    target=min(MAX_FACES,len(faces)-1)
    for _ in range(10):
        if target<16:break
        try:
            p,f=fast_simplification.simplify(np.array(src_points,copy=True),np.array(src_faces,copy=True),target_count=target,agg=7.0)
            require(np.isfinite(p).all(),"simplifier produced nonfinite vertices")
            p,f=compact(p,f)
            drift=accept(p,f)
            if drift is not None:
                return p,f,drift,"qem",None
        except (ValueError,RuntimeError,IndexError):
            pass
        target=int(target*.75)
    # Deterministic spatial vertex clustering, using only original triangles
    # mapped to centroids; no invented primitive or shape. Reduce only until
    # the existing budgets are met. Record the cell width and bounding drift.
    for i in range(32):
        cell=extent/2048*(1.3**i)
        if cell>min(.03,extent*.20):break
        grid=np.floor((src_points-lo)/cell+.5).astype(np.int64)
        _,index=np.unique(grid,axis=0,return_inverse=True)
        index=index.reshape(-1)
        n=int(index.max())+1
        counts=np.bincount(index,minlength=n)
        p=np.stack([np.bincount(index,weights=src_points[:,j],minlength=n)/counts for j in range(3)],axis=1)
        try:
            p,f=compact(p,index[src_faces])
        except ValueError:
            continue
        drift=accept(p,f)
        if drift is not None:
            return p,f,drift,"vertex_cluster",cell
    raise ValueError(f"LOD could not fit consumer budgets: vertices={len(src_points)} triangles={len(src_faces)} extent={extent:.6f}m")

def glb(points,faces,rgba):
    # Inverse of the viewer's explicit +90 degree X rotation. STL source
    # link-local Z-up -> GLB Y-up, preserving handedness and triangle winding.
    p=np.ascontiguousarray(points[:,[0,2,1]]*np.array([1.,1.,-1.]),dtype="<f4")
    f=np.ascontiguousarray(faces,dtype="<u2")
    vertices=p.tobytes();indices=f.tobytes();binary=vertices+indices
    meta={"asset":{"version":"2.0","generator":"OpenRGD static reference profile","copyright":"Berkeley Humanoid Lite contributors; CC BY-SA 4.0"},
          "scene":0,"scenes":[{"nodes":[0]}],"nodes":[{"mesh":0}],"meshes":[{"primitives":[{"attributes":{"POSITION":0},"indices":1,"material":0}]}],
          "materials":[{"pbrMetallicRoughness":{"baseColorFactor":[*rgba[:3],1.0],"metallicFactor":0.0,"roughnessFactor":.85}}],
          "buffers":[{"byteLength":len(binary)}],
          "bufferViews":[{"buffer":0,"byteLength":len(vertices),"target":34962},{"buffer":0,"byteOffset":len(vertices),"byteLength":len(indices),"target":34963}],
          "accessors":[{"bufferView":0,"componentType":5126,"type":"VEC3","count":len(p),"min":p.min(0).tolist(),"max":p.max(0).tolist()},
                       {"bufferView":1,"componentType":5123,"type":"SCALAR","count":int(f.size)}]}
    j=json.dumps(meta,separators=(",",":"),sort_keys=True,allow_nan=False).encode()
    j+=b" "*((-len(j))%4);binary+=b"\0"*((-len(binary))%4)
    raw=struct.pack("<III",0x46546c67,2,28+len(j)+len(binary))+struct.pack("<II",len(j),0x4e4f534a)+j+struct.pack("<II",len(binary),0x004e4942)+binary
    require(len(raw)<=MAX_GLB,"GLB file exceeds limit")
    return raw

def build(source_root, output):
    source_root=source_root.resolve(strict=True)
    require(not output.exists() and not output.is_symlink(),"output already exists")
    lock=json.loads(LOCK.read_text())
    require(lock["mesh_count"]==26 and len(lock["meshes"])==26,"source lock invalid")
    u,urdf=read_pinned(source_root,lock["urdf"]["path"],lock["urdf"]["git_blob"],1024*1024)
    _,license_raw=read_pinned(source_root,lock["license"]["path"],lock["license"]["git_blob"],128*1024)
    require(b"Attribution-ShareAlike 4.0 International" in license_raw,"unexpected license")
    require(b"<!DOCTYPE" not in urdf.upper() and b"<!ENTITY" not in urdf.upper(),"XML entity declaration refused")
    xml=ET.fromstring(urdf)
    require(xml.tag=="robot" and xml.get("name")=="berkeley-humanoid-lite","wrong source URDF")
    frames=source_frames(xml)
    # Core, not the Console, produces the partial Foundation files.
    spec=URDFImporter(str(u)).parse()
    require(set(spec)=={"spec/01_foundation/description.jsonc","spec/01_foundation/actuation_dynamics.jsonc"},"unexpected Core import output")
    desc=json.loads(strip_jsonc(spec["spec/01_foundation/description.jsonc"]))
    require(desc["meta_group"]["source_artifact_map"]["source_sha256_str"]==sha(urdf),"Core source commitment mismatch")
    require(set(x["link_id_str"] for x in desc["kinematic_chain_list"])==set(frames),"Core/source links differ")
    require(len(desc["joint_topology_map"])==26,"Core/source joints differ")
    by_name={x["name"]:x for x in lock["meshes"]}
    require(len(by_name)==26,"duplicate pinned mesh")
    files={k:v.encode() for k,v in spec.items()}
    files["source/berkeley_humanoid_lite.urdf"]=urdf
    files["source/LICENCE"]=license_raw
    assets=[];checks=[];seen=set()
    for link in xml.findall("link"):
        for visual in link.findall("visual"):
            mesh=visual.find("geometry/mesh")
            require(mesh is not None,"unsupported URDF visual geometry")
            ref=mesh.get("filename","")
            match=re.fullmatch(r"package://\.\./meshes/([A-Za-z0-9_-]+\.stl)",ref)
            require(match is not None,"unsafe visual source reference")
            name=match.group(1)
            require(name in by_name and name not in seen,"unexpected or repeated source mesh")
            seen.add(name);pin=by_name[name]
            _,raw=read_pinned(source_root,lock["model_root"]+"/meshes/"+name,pin["git_blob"],3*1024*1024,pin["size_bytes"])
            xyz,rpy=origin(visual.find("origin"))
            scale=vector(mesh,"scale",[1,1,1])
            require(all(x>0 for x in scale),"invalid source mesh scale")
            rgba=vector(visual.find("material/color"),"rgba",[.65,.65,.65,1.0])
            require(all(0<=x<=1 for x in rgba),"invalid source RGBA")
            src_points,src_faces,count=mesh_from_stl(raw)
            print(f"Converting {name}: {len(src_points)} welded vertices / {len(src_faces)} distinct triangles",flush=True)
            points,faces,drift,method,cell=lod(src_points,src_faces)
            print(f"LOD {name}: {method}, {len(points)} vertices / {len(faces)} triangles, bounds drift {drift:.6f}m",flush=True)
            data=glb(points,faces,rgba)
            asset_id=name.removesuffix(".stl");link_id=link.get("name")
            path="assets/visual/"+asset_id+".glb"
            files[path]=data
            row={"asset_id":asset_id,"link_id":link_id,"role":"visual_runtime","path":path,"media_format":"glb",
                 "sha256":sha(data),"size_bytes":len(data),"origin_xyz_m":xyz,"origin_rpy_rad":rpy,"mesh_scale_xyz":scale,
                 "provenance":"CONVERTED_FROM_UPSTREAM","license_id":"CC-BY-SA-4.0","attribution_ref":"BHL_UPSTREAM","evidence_ref":"STL Git blob "+pin["git_blob"]}
            assets.append(row)
            # Direct independent URDF matrix reference for actual Three consumer.
            model_from_gltf=frames[link_id]@matrix(xyz,rpy)@np.diag([*scale,1])@matrix([0,0,0],[math.pi/2,0,0])
            checks.append({"asset_id":asset_id,"link_id":link_id,"source_git_blob":pin["git_blob"],"source_sha256":sha(raw),
                           "source_triangles":count,"source_non_degenerate_triangles":len(src_faces),"source_vertices":len(src_points),
                           "vertices":len(points),"triangles":len(faces),"glb_sha256":sha(data),"glb_bytes":len(data),
                           "bounds_drift_m":drift,"lod_method":method,"cluster_cell_m":cell,"source_rgba":rgba,"model_from_gltf_column_major":model_from_gltf.T.reshape(-1).tolist()})
    require(seen==set(by_name) and len(assets)==26 and len({a["link_id"] for a in assets})==26,"incomplete real asset set")
    manifest={"schema_version":"rgd.visual-assets.v0.1-candidate","evidence_class":"UPSTREAM_MODEL_REFERENCE_UNVERIFIED",
              "source_profile_ref":"berkeley_humanoid_lite_v1:"+lock["commit"],"coordinate_frame":{"up_axis":"Z_UP","forward_axis":"X_FORWARD","linear_unit":"m","angular_unit":"rad"},
              "assets":assets,"attribution":[{"id":"BHL_UPSTREAM","name":"Berkeley Humanoid Lite contributors","license":"CC-BY-SA-4.0",
                  "source":"https://github.com/"+lock["repository"]+"/tree/"+lock["commit"],
                  "modifications":"STL vertex/face deduplication, QEM or spatial clustering preview LOD, Y-up GLB, opaque source RGB; visual origins retained."}],
              "notes":"Source-only nominal reference, not Paky-01 as-built, physical pose or collision geometry. CC BY-SA 4.0; source/LICENCE contains license."}
    files["assets/visual/manifest.json"]=encoded(manifest)
    report={"schema_version":"console.bhl-reference-build.v0.1","source_repo":lock["repository"],"source_commit":lock["commit"],"urdf_sha256":sha(urdf),
            "core_importer":"afe1a831b950a4e6560f0285a0103fc4eaa343b7","license":"CC-BY-SA-4.0","source_stl_bytes":lock["source_bytes"],
            "asset_count":len(assets),"links":len(frames),"joints":26,"revolute_joints":22,"source_triangles":sum(x["source_triangles"] for x in checks),
            "vertices":sum(x["vertices"] for x in checks),"triangles":sum(x["triangles"] for x in checks),"glb_bytes":sum(x["glb_bytes"] for x in checks),
            "max_bounds_drift_m":max(x["bounds_drift_m"] for x in checks),"manifest_sha256":sha(files["assets/visual/manifest.json"]),
            "as_built_verified":False,"physical_pose_verified":False,"actuation_enabled":False,"assets":checks}
    require(report["vertices"]<=240_000 and report["triangles"]<=300_000 and report["glb_bytes"]<=MAX_UPLOAD,"aggregate viewer budget")
    files["source/visual-conversion.json"]=encoded(report)
    require(sum(len(x) for x in files.values())<=MAX_INFLATED and len(files)<=256,"archive inflated budget")
    output.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".bhl-visual-",dir=output.parent) as temp:
        stage=Path(temp)/"build";stage.mkdir()
        archive=stage/"bhl-v1-reference.rgd"
        with zipfile.ZipFile(archive,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
            for path,data in sorted(files.items()):
                i=zipfile.ZipInfo(path,(2026,1,1,0,0,0));i.external_attr=0o100644<<16;i.compress_type=zipfile.ZIP_DEFLATED
                z.writestr(i,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
        require(archive.stat().st_size<=MAX_UPLOAD,"compressed RGD budget")
        report["archive_bytes"]=archive.stat().st_size;report["archive_sha256"]=sha(archive.read_bytes())
        (stage/"report.json").write_bytes(encoded(report))
        (stage/"assets").mkdir()
        for a in assets:(stage/"assets"/(a["asset_id"]+".glb")).write_bytes(files[a["path"]])
        require(not output.exists(),"output appeared")
        stage.rename(output)
    print(json.dumps({k:v for k,v in report.items() if k!="assets"},sort_keys=True))

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source",type=Path,required=True,help="local exact BHL public source checkout")
    parser.add_argument("--out",type=Path,required=True,help="new output directory")
    args=parser.parse_args()
    build(args.source,args.out.absolute())

if __name__=="__main__":
    main()
