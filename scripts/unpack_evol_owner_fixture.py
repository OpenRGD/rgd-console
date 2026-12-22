"""Verify retained synthetic Core artifact; extract three exact bounded files only."""
import base64, hashlib, io, sys, zipfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
OUT=Path(sys.argv[1])
raw=base64.b64decode((ROOT/"scripts/fixtures/evol-e5-owner-artifact.zip.b64").read_text().strip(),validate=True)
def require(ok,msg):
    if not ok: raise SystemExit(msg)
def sha(b):return hashlib.sha256(b).hexdigest()
require(len(raw)==3402 and sha(raw)=="4918dcbdeb667c9b7f9c410d7fc25534d5caca2be3fadceb6bf8a1ede7d18951","Owner artifact digest mismatch")
expected={"comparison.json":(3445,"df61c8dd2c0f062571f5fc63abd6d3b9d6985c4c5a7b7a37190bd33322240f80"),
          "comparison.sha256":(72,"6cabc458743225c0d30425f6be0153197cfce4afe23b23794bde497d96b508ab"),
          "reference.rgd":(4054,"404cea9f162ab9c4f27faa2d7edf0c6c15650487fa81b8d8d8a064e7bb36a96c")}
OUT.mkdir(parents=True,exist_ok=False)
with zipfile.ZipFile(io.BytesIO(raw)) as archive:
    require(len(archive.infolist())==3 and set(archive.namelist())==set(expected),"Unexpected owner archive contents")
    for item in archive.infolist():
        size,digest=expected[item.filename]
        require(item.file_size==size,"Unexpected fixture size")
        data=archive.read(item)
        require(len(data)==size and sha(data)==digest,"Fixture mismatch")
        (OUT/item.filename).write_bytes(data)
print("PASS exact Core E.5 synthetic artifact 17476784829, three file commitments")
