"""Synthetic static-geometry fixture derived from retained Core E.5 RGD.
Never an actual robot mesh, physical calibration or canonical asset anchor.
"""
import hashlib,json,struct,sys,zipfile
from pathlib import Path
src=Path(sys.argv[1]);out=Path(sys.argv[2])
out.mkdir(parents=True,exist_ok=False)
def encode(x):return json.dumps(x,separators=(",",":"),sort_keys=True).encode()
def sha(b):return "sha256:"+hashlib.sha256(b).hexdigest()
def glb(external=False):
    # Three actual vertices, one triangle, packed float32 positions and u16 indices.
    positions=struct.pack("<9f",0,0,0, .3,0,0, 0,.4,0)
    indices=struct.pack("<3H",0,1,2)
    raw=positions+indices
    meta={"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0]}],
          "nodes":[{"mesh":0}],"meshes":[{"primitives":[{"attributes":{"POSITION":0},"indices":1}]}],
          "buffers":[{"byteLength":len(raw)}],
          "bufferViews":[{"buffer":0,"byteOffset":0,"byteLength":len(positions),"target":34962},
                         {"buffer":0,"byteOffset":len(positions),"byteLength":len(indices),"target":34963}],
          "accessors":[{"bufferView":0,"componentType":5126,"count":3,"type":"VEC3","min":[0,0,0],"max":[.30000001192092896,.4000000059604645,0]},
                       {"bufferView":1,"componentType":5123,"count":3,"type":"SCALAR"}]}
    if external:meta["buffers"][0]["uri"]="https://example.invalid/never-fetch.bin"
    j=encode(meta);j+=b" "*((-len(j))%4);raw+=b"\0"*((-len(raw))%4)
    return struct.pack("<III",0x46546c67,2,12+8+len(j)+8+len(raw))+struct.pack("<II",len(j),0x4e4f534a)+j+struct.pack("<II",len(raw),0x004e4942)+raw
with zipfile.ZipFile(src) as z:
    source={i.filename:z.read(i) for i in z.infolist()}
    manifest=json.loads(source["assets/visual/manifest.json"])
def bundle(name,external=False,badhash=False):
    files=dict(source);m=json.loads(json.dumps(manifest))
    first=m["assets"][0];first["asset_id"]="tool_mesh";first["path"]="assets/visual/tool_mesh.glb";first["origin_rpy_rad"]=[0,0,.2]
    root=dict(first,asset_id="base_mesh",link_id="support",path="assets/visual/base_mesh.glb",origin_xyz_m=[0,0,0],origin_rpy_rad=[0,0,0])
    del files["assets/visual/link_mesh.glb"]
    m["assets"]=[root,first]
    for a in m["assets"]:
        raw=glb(external and a is first)
        a.update(sha256=sha(raw),size_bytes=len(raw))
        if badhash and a is first:a["sha256"]="sha256:"+"0"*64
        files[a["path"]]=raw
    files["assets/visual/manifest.json"]=encode(m)
    with zipfile.ZipFile(out/name,"w",compression=zipfile.ZIP_STORED) as target:
        for path,raw in files.items():
            i=zipfile.ZipInfo(path,(2026,1,1,0,0,0));i.external_attr=0o100644<<16
            target.writestr(i,raw)
bundle("static.rgd")
bundle("external.rgd",external=True)
bundle("bad-hash.rgd",badhash=True)
print("PASS generated two bounded GLBs with real triangle geometry and two negative archives")
