#!/usr/bin/env python3
"""Build a finite local research dataset from exact Visual owner Git objects.

No actual robot, network or authority. Build-time presets and the isolated
finite custom worker use this same dataset generator and exact owner source.
"""
from copy import deepcopy
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
PIN_FILE = ROOT / "release/visual-rhythm-research-pin.json"
ROBOT = "demo-rhythm-research"
SAMPLE_MS = 20
MAX_FRAMES = 400
MAX_BYTES = 2 * 1024 * 1024


def need(ok, message):
    if not ok:
        raise ValueError(message)


def git(repo, *args):
    return subprocess.check_output(["git", "--no-replace-objects", "-C", str(repo), *args],
                                   stdin=subprocess.DEVNULL, timeout=15)


def materialize(owner, pin, dest):
    need(git(owner, "rev-parse", "HEAD").decode().strip() == pin["commit"], "Wrong research owner checkout")
    for path, oid in pin["artifact_blobs"].items():
        row = git(owner, "ls-tree", "-z", pin["commit"], "--", path)
        meta, name = row.rstrip(b"\0").split(b"\t", 1)
        need(name.decode() == path and meta.decode() == "100644 blob " + oid, "Owner object mismatch")
        raw = git(owner, "cat-file", "blob", oid)
        need(len(raw) <= 128*1024 and hashlib.sha1(f"blob {len(raw)}\0".encode()+raw).hexdigest() == oid,
             "Owner bytes mismatch")
        target = dest / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)


def densify(frames):
    """Insert synthetic no-event samples without refreshing source evidence."""
    dense = []
    for i, original in enumerate(frames):
        f = deepcopy(original)
        f["robot_id"] = ROBOT
        f["sequence"] = len(dense)
        dense.append(f)
        if i+1 == len(frames):
            break
        for now in range(f["now_monotonic_ms"]+SAMPLE_MS, frames[i+1]["now_monotonic_ms"], SAMPLE_MS):
            dense.append({**deepcopy(f), "sequence": len(dense), "now_monotonic_ms": now,
                          "event": None, "gesture_request": None})
    need(1 <= len(dense) <= MAX_FRAMES, "Research frame count")
    return dense


def idle_scenario(template):
    # Explicit fixture events only. Gaze timestamps remain unchanged when
    # carried; an explicit null withdraws them. No gaze/voice is measured.
    changes = {100: {"x": .5, "y": -.1, "observed_monotonic_ms": 100},
               420: {"x": -.5, "y": .1, "observed_monotonic_ms": 420},
               780: None, 3000: {"x": .3, "y": .2, "observed_monotonic_ms": 3000}}
    beats = list(range(0, 7000, 1000))
    times = sorted(set(beats) | set(changes) | {6800})
    result, gaze, voice_seq = [], None, 0
    for now in times:
        if now in changes:
            gaze = changes[now]
        evt = None
        if now in beats:
            evt = {"kind": "voice.ready" if now == 0 else "heartbeat", "sequence": voice_seq,
                   "observed_monotonic_ms": now, "turn_id": None, "stage": "ready",
                   "capture_confirmed": False, "playback_confirmed": False}
            voice_seq += 1
        result.append({**deepcopy(template), "now_monotonic_ms": now, "event": evt,
                       "gesture_request": None, "gaze": deepcopy(gaze)})
    return result


def ornaments(row, contextual):
    diag = row.get("rhythm", {})
    return {"eyes": row["sampled_eyes"], "blink": row["blink_fraction"],
            "blink_kind": diag.get("blink_kind", "spontaneous" if row["blink_active"] else "none"),
            "micro": diag.get("micro_fraction", 0), "breath": diag.get("breath_fraction", 0),
            "cue": diag.get("cue_decision", "not_requested"),
            "suppression": diag.get("suppression_reason"),
            "cut": row["hard_cut_reason"],
            "geometry_ms": row["geometry_remaining_ms"], "gaze_ms": row["gaze_remaining_ms"],
            "gaze_duration_ms": diag.get("gaze_track_duration_ms", 0) if contextual else 0}


def scenario(key, frames, pack, classes, profile):
    DirectorRuntime, ExpressiveContinuity, ProfiledRhythm = classes
    dense = densify(frames)
    args = {k: dense[0][k] for k in ("robot_id", "session_id", "producer_session_id")}
    static, periodic = (cls(pack, **args) for cls in (DirectorRuntime, ExpressiveContinuity))
    contextual = ProfiledRhythm(pack, profile=profile, **args)
    targets, by_bytes, rows = [], {}, []
    for f in dense:
        owner = static.tick(f)
        a, b = periodic.tick(f), contextual.tick(f)
        need(a["runtime"] == owner == b["runtime"], "Owner runtime parity failure")
        need(b["profile"] == profile.record() and b["profile_digest"] == profile.digest(),
             "Owner profile identity mismatch")
        for value in (owner, a, b):
            need(value["preview_only"] is True and value["non_actuating"] is True
                 and value["source_authenticated"] is False and value["hardware_commands_sent"] is False
                 and value["physical_output_observed"] is False and value["actuation_enabled"] is False,
                 "Non-actuating boundary changed")
        comp = owner["director"]["composition"]
        encoded = json.dumps(comp, sort_keys=True, separators=(",", ":"), allow_nan=False)
        if encoded not in by_bytes:
            by_bytes[encoded] = len(targets)
            targets.append(comp)
        row = {"t": f["now_monotonic_ms"], "target": by_bytes[encoded],
               "event": f["event"]["kind"] if f["event"] else None,
               "decision": owner["event_decision"], "resync": owner["resync_required"],
               "periodic": ornaments(a, False), "contextual": ornaments(b, True)}
        rows.append(row)
    need(len(targets) <= MAX_FRAMES, "Target count")
    return {"id": key, "targets": targets, "samples": rows}


def generate(owner_root, pin, preset_name=None, *, profile_record=None):
    sys.path.insert(0, str(owner_root / "src"))
    from rgd_visual.director_runtime import DirectorRuntime
    from rgd_visual.expressive_continuity import ExpressiveContinuity
    from rgd_visual.contextual_rhythm import ProfiledRhythm
    from rgd_visual.rhythm_profiles import preset, parse_profile
    need((preset_name is None) != (profile_record is None), "Select exactly one profile source")
    profile = preset(preset_name) if profile_record is None else parse_profile(profile_record)
    if profile_record is not None:
        need(profile.profile_id == "custom", "Custom profile required")
    from rgd_visual.expression_packs import load_pack
    pack = load_pack(owner_root / "packs/eyes/core-v0.1.json")
    original = json.loads((owner_root / "examples/expressions/director-runtime.synthetic.json").read_bytes())
    # One owner trace with and without explicit social requests; a second
    # designed idle/gaze trace exposes a full periodic blink and breathing.
    clean = [{**deepcopy(f), "gesture_request": None} for f in original]
    classes = DirectorRuntime, ExpressiveContinuity, ProfiledRhythm
    scenarios = [scenario("turn", clean, pack, classes, profile),
                 scenario("social", original, pack, classes, profile),
                 scenario("idle-gaze", idle_scenario(original[0]), pack, classes, profile)]
    # Acceptance probes for named presets are not additional admission
    # rules for a valid experimental custom profile.
    p = profile.parameters
    if profile_record is None:
        need(any(r["contextual"]["blink_kind"] == "contextual" for r in scenarios[0]["samples"])
             == p.contextual_blink, "Contextual blink profile mismatch")
        need(any(r["contextual"]["micro"] > 0 for r in scenarios[0]["samples"]) ==
             (p.micro_intensity_pct > 0), "Micro pulse profile mismatch")
        need(any(r["contextual"]["breath"] > 0 for r in scenarios[2]["samples"]) ==
             (p.breath_intensity_pct > 0), "Visual breath profile mismatch")
    need(any(r["periodic"]["blink"] > 0 for r in scenarios[2]["samples"]), "No periodic blink")
    return {"schema_version": "console.visual.rhythm-research.v0.2-candidate",
            "owner_commit": pin["commit"], "robot_id": ROBOT, "nominal_sample_ms": SAMPLE_MS,
            "profile": profile.record(), "profile_digest": profile.digest(),
            "preview_only": True, "non_actuating": True, "source_authenticated": False,
            "hardware_commands_sent": False, "physical_output_observed": False,
            "actuation_enabled": False, "scenarios": scenarios}


def verify_materialized(root, pin):
    """Recheck the exact allowlisted source bytes in the read-only lab image."""
    need(pin["status"] == "offline_research_only" and pin["physical_authority"] is False
         and pin["live_ingress"] is False and pin["installable"] is False, "Research pin boundary")
    for path, oid in pin["artifact_blobs"].items():
        target = root / path
        need(target.is_file() and not target.is_symlink() and target.stat().st_size <= 128*1024,
             "Invalid materialized source")
        raw = target.read_bytes()
        need(hashlib.sha1(f"blob {len(raw)}\0".encode()+raw).hexdigest() == oid,
             "Materialized source mismatch")


def stage_verified_owner(source, pin, destination):
    destination.mkdir(parents=False, exist_ok=False)
    for path in pin["artifact_blobs"]:
        target = destination / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes((source / path).read_bytes())
    (destination / "PIN.json").write_text(json.dumps(pin, sort_keys=True), encoding="utf-8")
    verify_materialized(destination, pin)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--owner", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--stage-owner", type=Path, help="Build-only stage exact source for finite custom worker")
    parser.add_argument("--preset", choices=("minimal", "natural", "attentive", "expressive"), default="natural")
    args = parser.parse_args()
    pin = json.loads(PIN_FILE.read_bytes())
    need(pin["status"] == "offline_research_only" and pin["physical_authority"] is False
         and pin["live_ingress"] is False and pin["installable"] is False, "Research pin boundary")
    with TemporaryDirectory(prefix="visual-rhythm-source-") as tmp:
        materialize(args.owner.resolve(strict=True), pin, Path(tmp))
        value = generate(Path(tmp), pin, args.preset)
        if args.stage_owner is not None:
            need(args.preset == "natural", "Stage owner with reference dataset only")
            stage_verified_owner(Path(tmp), pin, args.stage_owner)
    raw = json.dumps(value, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()
    need(0 < len(raw) <= MAX_BYTES, "Research dataset too large")
    with args.out.open("xb") as file:
        file.write(raw)
    print(json.dumps({"owner": pin["commit"], "profile": args.preset, "profile_digest": value["profile_digest"],
                      "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
                      "scenarios": {s["id"]: len(s["samples"]) for s in value["scenarios"]},
                      "owner_runtime_parity": True, "physical_authority": False}))


if __name__ == "__main__":
    main()
