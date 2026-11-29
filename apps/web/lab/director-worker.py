"""Lab-only stdin/stdout bridge to the exact Visual owner. No device or network."""
import json
from pathlib import Path
import re
import resource
import sys

ROOT = Path(__file__).resolve().parent / "owner"
sys.path.insert(0, str(ROOT / "src"))
from rgd_visual.expression_director import ExpressionDirector
from rgd_visual.expression_packs import load_pack

MAX_INPUT = 256 * 1024
MAX_OUTPUT = 2 * 1024 * 1024

def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result or key in ("__proto__", "constructor", "prototype"):
            raise ValueError("Ambiguous key")
        result[key] = value
    return result

def invalid_constant(_):
    raise ValueError("Non-finite number")

def run(raw):
    if not 0 < len(raw) <= MAX_INPUT:
        raise ValueError("Input size")
    frames = json.loads(raw.decode("utf-8"), object_pairs_hook=unique,
                        parse_constant=invalid_constant)
    if not isinstance(frames, list) or not 1 <= len(frames) <= 32:
        raise ValueError("Frame count")
    robot = frames[0]["composition"]["robot_id"]
    session = frames[0]["session_id"]
    if (not isinstance(robot, str) or not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,79}", robot)
            or robot in ("constructor", "prototype", "__proto__")
            or not isinstance(session, str) or not re.fullmatch(r"[a-f0-9]{32}", session)):
        raise ValueError("Scope or session")
    engine = ExpressionDirector(load_pack(ROOT / "packs/eyes/core-v0.1.json"),
                                robot_id=robot, session_id=session)
    results = []
    previous = 0
    for i, frame in enumerate(frames):
        now = frame["composition"]["now_monotonic_ms"]
        if (type(frame["sequence"]) is not int or frame["sequence"] != i
                or type(now) is not int or not 0 <= now <= 310000
                or (i == 0 and now != 0)
                or (i > 0 and not 1 <= now - previous <= 10000)):
            raise ValueError("Authoring clock or sequence")
        results.append(engine.step(frame))
        previous = now
    output = json.dumps(results, ensure_ascii=False, allow_nan=False).encode("utf-8")
    if len(output) > MAX_OUTPUT:
        raise ValueError("Output size")
    return output

if __name__ == "__main__":
    try:
        resource.setrlimit(resource.RLIMIT_CPU, (3, 3))
        output = run(sys.stdin.buffer.read(MAX_INPUT + 1))
    except (ValueError, TypeError, KeyError, AttributeError, IndexError,
            UnicodeError, RecursionError, OSError, OverflowError):
        raise SystemExit(2)
    sys.stdout.buffer.write(output)
