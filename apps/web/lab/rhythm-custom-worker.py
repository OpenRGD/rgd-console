"""Lab-only finite custom profile worker. Fixed source, fixture and output.

No arbitrary files, event payloads, imports, code, runtime transport or
device commands accepted from the request. Reuse build-time generator.
"""
import json
from pathlib import Path
import resource
import sys

HERE = Path(__file__).resolve().parent
OWNER = HERE / "research-owner"
OWNER_COMMIT = "5bc4e991c407fa248e6d3ec23900118d9b46f897"
MAX_INPUT = 8192
MAX_OUTPUT = 2 * 1024 * 1024


def unique(pairs):
    out = {}
    for key, value in pairs:
        if key in out or key in ("__proto__", "constructor", "prototype"):
            raise ValueError("Ambiguous key")
        out[key] = value
    return out


def bad_constant(_):
    raise ValueError("Non-finite number")


def run(raw):
    if not 0 < len(raw) <= MAX_INPUT:
        raise ValueError("Input size")
    record = json.loads(raw.decode("utf-8"), object_pairs_hook=unique, parse_constant=bad_constant)
    if type(record) is not dict or record.get("profile_id") != "custom":
        raise ValueError("Custom profile required")
    # -I excludes the script directory; add only the fixed image directory.
    sys.path.insert(0, str(HERE))
    from rhythm_generator import generate, verify_materialized
    pin = json.loads((OWNER / "PIN.json").read_bytes(), object_pairs_hook=unique)
    if pin["commit"] != OWNER_COMMIT or pin["repository"] != "OpenRGD/rgd-visual-feedback":
        raise ValueError("Wrong research owner source")
    verify_materialized(OWNER, pin)
    result = generate(OWNER, pin, profile_record=record)
    if result["profile"] != record:
        raise ValueError("Profile mismatch")
    output = json.dumps(result, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
    if not 0 < len(output) <= MAX_OUTPUT:
        raise ValueError("Output size")
    return output


if __name__ == "__main__":
    try:
        resource.setrlimit(resource.RLIMIT_CPU, (12, 12))
        resource.setrlimit(resource.RLIMIT_AS, (384*1024*1024, 384*1024*1024))
        output = run(sys.stdin.buffer.read(MAX_INPUT + 1))
    except (ValueError, TypeError, KeyError, AttributeError, IndexError, UnicodeError,
            RecursionError, OSError, OverflowError, ImportError, MemoryError):
        raise SystemExit(2)
    sys.stdout.buffer.write(output)
