#!/usr/bin/env python3
"""Read-only RC source/host screening. Never starts, stops or creates anything."""
import argparse
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
PROJECT = "openrgd-console-rc-lab"
BASE = "23cea43ddbac0686d1e207b762e8216fd92c4293"
TREE = "e4e6038251c84f929ec5bd7c3476532bf0c7d599"
GIB = 1024**3
ADDITIONS = {
    "release/console-rc-0.5a.json",
    "scripts/rc05_preflight.py",
    "scripts/test_rc05_preflight.py",
    "docs/CONSOLE-RC-0.5A.md",
    ".github/workflows/rc-05a-readiness.yml",
}
SERVICES = {"api", "web", "module-agent", "boot-manager", "gateway"}
VOLUMES = {"console_data", "module_data", "boot_data"}
NETWORKS = {"default", "boot-internal", "lab-agent"}

class Hold(Exception):
    pass

def require(ok, code):
    if not ok:
        raise Hold(code)

def run(args, code, env=None, timeout=30):
    try:
        p = subprocess.run(args, cwd=ROOT, env=env, text=True,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                           timeout=timeout, check=False)
    except (OSError, subprocess.SubprocessError):
        raise Hold(code) from None
    require(p.returncode == 0, code)
    # Never echo raw subprocess output (paths, credentials or host inventory).
    return p.stdout

def git(*args):
    return run(["git", "--no-optional-locks", *args], "GIT_READ_FAILED")

def verify_source(expected):
    require(bool(re.fullmatch(r"[a-f0-9]{40}", expected)), "EXPECTED_SHA_INVALID")
    require(git("rev-parse", "--show-toplevel").strip() == str(ROOT), "WRONG_ROOT")
    require(git("rev-parse", "HEAD").strip() == expected, "HEAD_MISMATCH")
    require(not git("status", "--porcelain", "--untracked-files=all", "--ignored=matching").strip(),
            "CHECKOUT_NOT_PRISTINE")
    require(all(line.startswith("H ") for line in git("ls-files", "-v").splitlines()),
            "INDEX_FLAGS_UNSUPPORTED")
    m = json.loads((ROOT / "release/console-rc-0.5a.json").read_text(encoding="utf-8"))
    require(m["source"]["commit"] == BASE and m["source"]["tree"] == TREE
            and set(m["source"]["approved_additions"]) == ADDITIONS, "MANIFEST_SCOPE")
    require(m["status"] == "source_candidate_not_a_release" and
            m["gates"] and all(v is False for v in m["gates"].values()), "ADMISSION_FLAGS")
    require(git("rev-parse", BASE + "^{tree}").strip() == TREE, "BASE_TREE_CHANGED")
    git("merge-base", "--is-ancestor", BASE, expected)
    changes = git("diff", "--no-ext-diff", "--no-renames", "--name-status", BASE, expected).splitlines()
    require(set(changes) == {"A\t" + p for p in ADDITIONS}, "CANDIDATE_DELTA")
    for path, blob in m["frozen_inputs"].items():
        require(git("rev-parse", expected + ":" + path).strip() == blob, "FROZEN_INPUT_CHANGED")
    return m

def expected_mounts(root):
    return {
        "api": {
            "/app/config/robots.json": ("bind", str(root / "deploy/rc-lab/robots.json"), True),
            "/app/config/modules.json": ("bind", str(root / ".github/fixtures/modules.json"), True),
            "/app/data": ("volume", "console_data", False),
        },
        "web": {},
        "module-agent": {"/app/data": ("volume", "module_data", False)},
        "boot-manager": {
            "/app/console-data": ("volume", "console_data", True),
            "/app/boot-data": ("volume", "boot_data", False),
        },
        "gateway": {"/etc/caddy/Caddyfile": ("bind", str(root / "deploy/rc-lab/Caddyfile"), True)},
    }

def validate_compose(c, root, expected):
    require(c.get("name") == PROJECT and set(c.get("services", {})) == SERVICES, "COMPOSE_PROJECT")
    require(set(c.get("volumes", {})) == VOLUMES and
            set(c.get("networks", {})) == NETWORKS, "COMPOSE_RESOURCES")
    for name, v in c["volumes"].items():
        require(v.get("name") == PROJECT + "_" + name and not v.get("external")
                and not v.get("driver_opts") and v.get("driver", "local") == "local",
                "EXTERNAL_VOLUME")
    for name, n in c["networks"].items():
        require(n.get("name") == PROJECT + "_" + name and not n.get("external")
                and not n.get("driver_opts") and n.get("driver", "bridge") == "bridge"
                and bool(n.get("internal")) == (name != "default"), "NETWORK_SCOPE")
    require(not c.get("secrets") and not c.get("configs"), "SHARED_SECRETS")
    mounts = expected_mounts(root)
    expected_networks = {
        "api": NETWORKS, "web": {"default"}, "module-agent": {"lab-agent"},
        "boot-manager": {"boot-internal"}, "gateway": {"default"},
    }
    blocked = {"devices", "device_cgroup_rules", "privileged", "network_mode", "pid", "ipc",
               "uts", "userns_mode", "volumes_from", "secrets", "configs", "env_file",
               "extra_hosts", "extends", "post_start", "pre_stop", "deploy", "develop"}
    for name, s in c["services"].items():
        require(not any(s.get(k) for k in blocked), "UNSAFE_SERVICE_OPTION")
        require(set(s.get("cap_drop", [])) == {"ALL"} and
                set(s.get("cap_add", [])) == ({"NET_BIND_SERVICE"} if name == "gateway" else set()),
                "CAPABILITIES")
        require(set(s.get("security_opt", [])) == {"no-new-privileges:true"}
                and s.get("restart", "no") == "no", "SECURITY_PROFILE")
        require(set(s.get("networks", {})) == expected_networks[name], "SERVICE_NETWORK")
        ports = s.get("ports", [])
        if name == "gateway":
            require(len(ports) == 1, "GATEWAY_PORT")
            p = ports[0]
            require(p.get("host_ip") == "127.0.0.1" and str(p.get("published")) == "8188"
                    and str(p.get("target")) == "8080" and p.get("protocol", "tcp") == "tcp",
                    "GATEWAY_PORT")
            require(s.get("image") == "caddy:2.10-alpine" and not s.get("build"), "GATEWAY_IMAGE")
        else:
            require(not ports and s.get("read_only") is True, "SERVICE_EXPOSURE")
            b = s.get("build", {})
            require(b.get("context") == str(root) and b.get("dockerfile") == "deploy/Dockerfile." + name
                    and b.get("labels", {}).get("org.opencontainers.image.revision") == expected,
                    "BUILD_IDENTITY")
        env = s.get("environment", {}) or {}
        require(not any(k.startswith(("CONSOLE_INSTALL_", "CONSOLE_OPERATOR_"))
                        or k in {"CONSOLE_MANAGER_BRIDGE", "CI", "GITHUB_ACTIONS", "RUNNER_ENVIRONMENT"}
                        for k in env), "CI_PROFILE_FORBIDDEN")
        if name == "api":
            require(env.get("CONSOLE_IMU_INGEST_TOKEN") == ""
                    and env.get("CONSOLE_IMU_ALLOWED_ROBOT_IDS") == ""
                    and env.get("CONSOLE_ALLOWED_ORIGINS") == "", "LIVE_INGRESS")
        entries = s.get("volumes", [])
        actual = {v["target"]: (v["type"], v["source"], bool(v.get("read_only"))) for v in entries}
        require(len(entries) == len(actual) and actual == mounts[name], "MOUNT_SCOPE")
        if name == "boot-manager":
            v = next(x for x in entries if x["target"] == "/app/console-data")
            require(v.get("volume", {}).get("nocopy") is True, "BOOT_MOUNT_COPY")
    return True

def check_environment(env):
    require(not any(v for k, v in env.items() if k.startswith("COMPOSE_") or k in {
        "DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_TLS", "DOCKER_TLS_VERIFY", "DOCKER_CERT_PATH",
        "CONSOLE_MANAGER_BRIDGE", "CONSOLE_OPERATOR_EVIDENCE",
    } or k.startswith("CONSOLE_INSTALL_")), "AMBIENT_OVERRIDE")

def compose_config(expected, env):
    config_env = dict(env)
    config_env["CONSOLE_RC_SHA"] = expected
    raw = run(["docker", "compose", "--env-file", "/dev/null", "-f",
               str(ROOT / "compose.rc-lab.yml"), "-p", PROJECT, "--project-directory",
               str(ROOT), "config", "--format", "json"], "COMPOSE_CONFIG_FAILED", config_env)
    require(validate_compose(json.loads(raw), ROOT, expected), "COMPOSE_INVALID")

def local_endpoint(value):
    return (isinstance(value, str) and value.startswith("unix:///")
            and not any(x in value for x in ("\r", "\n", "\0", "?", "#"))
            and Path(value[len("unix://"):]).is_socket())

def published_conflict(output):
    for lo, hi in re.findall(r":(\d+)(?:-(\d+))?->", output):
        if int(lo) <= 8188 <= int(hi or lo):
            return True
    return False

def verify_host(m, env):
    require(platform.system() == "Linux" and platform.machine() in {"x86_64", "amd64"},
            "HOST_PROFILE_UNQUALIFIED")
    ep = json.loads(run(["docker", "context", "inspect", "--format",
                         "{{json .Endpoints.docker.Host}}"], "DOCKER_CONTEXT_UNKNOWN", env))
    require(local_endpoint(ep), "DOCKER_NOT_LOCAL_UNIX")
    d = ["docker", "--host", ep]
    info = run(d + ["info", "--format", "{{.OSType}}|{{.Architecture}}|{{.DockerRootDir}}"],
               "DOCKER_INFO_UNAVAILABLE", env).strip().split("|")
    require(len(info) == 3 and info[0] == "linux" and info[1] in {"x86_64", "amd64"}
            and Path(info[2]).is_absolute(), "DOCKER_SERVER_PROFILE")
    label = "label=com.docker.compose.project=" + PROJECT
    for cmd in (["ps", "-aq", "--filter", label], ["volume", "ls", "-q", "--filter", label],
                ["network", "ls", "-q", "--filter", label]):
        require(not run(d + cmd, "DOCKER_INVENTORY_UNAVAILABLE", env).strip(), "LAB_OBJECTS_EXIST")
    for cmd, fmt in ((["ps", "-a"], "{{.Names}}"), (["volume", "ls"], "{{.Name}}"),
                     (["network", "ls"], "{{.Name}}")):
        require(not any(x == PROJECT or x.startswith((PROJECT + "_", PROJECT + "-"))
                        for x in run(d + cmd + ["--format", fmt],
                                     "DOCKER_INVENTORY_UNAVAILABLE", env).splitlines()),
                "LAB_NAME_COLLISION")
    require(not published_conflict(run(d + ["ps", "--format", "{{.Ports}}"],
                                     "DOCKER_PORTS_UNAVAILABLE", env)), "LAB_PORT_OCCUPIED")
    require(not run(["ss", "-H", "-ltn", "sport = :8188"], "LISTENERS_UNKNOWN", env).strip(),
            "LAB_PORT_OCCUPIED")
    mem = Path("/proc/meminfo").read_text(encoding="ascii")
    available = re.search(r"^MemAvailable:\s+(\d+)\s+kB$", mem, re.M)
    require(available is not None, "MEMORY_UNKNOWN")
    min_mem = m["lab"]["min_available_memory_gib"] * GIB
    min_disk = m["lab"]["min_free_disk_gib"] * GIB
    require(int(available.group(1))*1024 >= min_mem, "MEMORY_SCREEN_HOLD")
    require(all(shutil.disk_usage(p).free >= min_disk for p in (ROOT, Path(info[2]))),
            "DISK_SCREEN_HOLD")
    stable_present = bool(run(["ss", "-H", "-ltn", "sport = :8088"], "LISTENERS_UNKNOWN", env).strip())
    return {"stable_listener_observed": stable_present, "host_profile": "local_linux_x86_64",
            "screening": "PASS_POINT_IN_TIME", "host_acceptance": False}

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--expected-head", required=True, help="Independently reviewed exact commit")
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--source-only", action="store_true", help="Git and effective Compose; no daemon query")
    mode.add_argument("--host", action="store_true", help="Add local read-only host screening")
    args = p.parse_args()
    try:
        m = verify_source(args.expected_head)
        env = dict(os.environ)
        check_environment(env)
        host = verify_host(m, env) if args.host else None
        compose_config(args.expected_head, env)
        print(json.dumps({"candidate": m["candidate"], "commit": args.expected_head,
                          "source": "PASS", "compose": "PASS", "host_screen": host,
                          "host_acceptance": False, "start_authorized": False,
                          "actuation_enabled": False}, sort_keys=True))
        return 0
    except Hold as exc:
        print(json.dumps({"status": "HOLD", "reason": str(exc), "start_authorized": False}))
        return 1
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        print(json.dumps({"status": "HOLD", "reason": "EVIDENCE_UNAVAILABLE", "start_authorized": False}))
        return 1

if __name__ == "__main__":
    sys.exit(main())
