#!/usr/bin/env bash
# CONSOLE-028A.2: disposable hosted CI, adapted from the pinned Manager
# check_console_transport.sh. No production service or prefix is touched.
set -euo pipefail
umask 077
[[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true ]]
root="$(cd "$(dirname "$0")/.." && pwd)"
upstream="$(cd "$1" && pwd)"
owner="$upstream/transport_manager"
core="$upstream/transport_core"
legacy="$upstream/transport_legacy"
preview="$upstream/transport_preview"
playwright="$(cd "$2" && pwd)"
test "$(git -C "$owner" rev-parse HEAD)" = ec27868ce1143d1398aa807586ba26e11cc67ec8
test "$(git -C "$core" rev-parse HEAD)" = b06d556291883006d530590a12663059c510184e
test "$(git -C "$legacy" rev-parse HEAD)" = 0268b3748042d04fd3561553616388368881e04a
test "$(git -C "$preview" rev-parse HEAD)" = 5cc9c83b5b496b570124407df4a16655348eb5c6
for src in "$owner" "$core" "$legacy" "$preview"; do git -C "$src" diff --exit-code HEAD --; done
git -C "$root" diff --exit-code 9a3563698ac37470ecd8d50ead7cf0c88857d528 HEAD -- \
    apps/web/src/lib/manager-bridge-server.ts apps/web/src/lib/manager-bridge-contract.ts \
    apps/web/app/manager-api services/manager-client
# Preserve the exact Core ABI already compiled by the Console client.
python - "$root/release/consumer-contracts.v0.1.json" "$core" <<'PY'
import json
from pathlib import Path
import subprocess
import sys
pins = json.loads(Path(sys.argv[1]).read_text())["owners"]["core_manager_abi"]["artifacts"]
for pin in pins:
    got = subprocess.check_output(["git", "-C", sys.argv[2], "hash-object", pin["path"]], text=True).strip()
    if got != pin["blob"]:
        raise SystemExit("Core ABI blob drift: " + pin["path"])
print("PASS integrated Core preserves six exact Manager ABI resources")
PY

# Use the same Python image digest as the owner qualification. Resolve the
# versioned Playwright image once; use its actual content ID for this run.
image=python@sha256:d348349087e79cfc52b4a3eda389c62ff9cee8f71f01cafb9e0f4e3e7eb70c14
browser_tag=mcr.microsoft.com/playwright:v1.56.1-noble
docker pull "$image"
docker pull "$browser_tag"
browser_image="$(docker image inspect --format '{{.Id}}' "$browser_tag")"
docker image inspect --format 'Browser image: {{.Id}} {{json .RepoDigests}}' "$browser_tag"
stage="$(mktemp -d)"
manager=''
console=''
browser=''
cleanup() {
    local rc=$?
    set +e
    if (( rc != 0 )); then
        for spec in "$browser:/tmp/browser.log" "$console:/tmp/web.log" "$console:/tmp/relay.log" "$manager:/tmp/owner.log"; do
            local cid="${spec%%:*}" file="${spec#*:}"
            if [[ -n "$cid" ]]; then docker exec "$cid" sh -c 'test ! -f "$1" || tail -n 60 "$1"' sh "$file" >&2; fi
        done
    fi
    if [[ -n "$browser" ]]; then docker rm -f "$browser" >/dev/null; fi
    if [[ -n "$console" ]]; then docker rm -f "$console" >/dev/null; fi
    if [[ -n "$manager" ]]; then docker rm -f "$manager" >/dev/null; fi
    rm -rf -- "$stage"
    exit "$rc"
}
trap cleanup EXIT
mkdir "$stage"/{common,manager-app,console-app,browser-app}
cp -R "$owner/src/rgd_module_manager" "$core/contracts" "$stage/common/"
history=docs/history/extension-architecture/somatic-alignment-review
mkdir -p "$stage/common/$history"
cp -R "$core/$history/contracts" "$stage/common/$history/"
cp -R "$legacy/"{registry,rgd_registry} "$stage/manager-app/"
cp "$owner/tests/test_installation.py" "$preview/tests/test_registry.py" "$stage/manager-app/"
cp "$root/services/manager-client/target/debug/openrgd-console-manager-client" "$stage/console-app/"
cp -L "$(command -v node)" "$stage/console-app/node"
cp -a "$root/apps/web/.next/standalone" "$stage/console-app/web"
mkdir -p "$stage/console-app/web/.next"
cp -a "$root/apps/web/.next/static" "$stage/console-app/web/.next/static"
cp "$root/scripts/check_manager_transport_browser.mjs" "$stage/browser-app/"
cp -a "$playwright/node_modules" "$stage/browser-app/"
python -m pip install --only-binary=:all: --target "$stage/common/deps" jsonschema==4.23.0
paths=/app:/common:/common/deps
host_paths="$owner/src"
for package in module-publication release-ledger release-admission module-planning manager-service; do
    paths="$paths:/common/contracts/$package/v0.1.0"
    host_paths="$host_paths:$core/contracts/$package/v0.1.0"
done
PYTHONPATH="$host_paths" python "$owner/tests/console_identities.py" "$stage"
# Never chmod or bind the ephemeral private identity directories into another role.
chmod -R a+rX "$stage/common" "$stage/manager-app" "$stage/console-app" "$stage/browser-app"
launch() {
    local role="$1" uid="$2" network="$3"
    docker run -d --init --read-only --network "$network" --cap-drop ALL --security-opt no-new-privileges \
        --user "$uid:$uid" --tmpfs /tmp:rw,noexec,nosuid,nodev,size=64m,mode=1777 \
        --mount "type=bind,src=$stage/common,dst=/common,readonly" \
        --mount "type=bind,src=$stage/$role-app,dst=/app,readonly" \
        -e PYTHONDONTWRITEBYTECODE=1 -e PYTHONPATH="$paths" -e HOME=/tmp "$image" sleep 900
}
provision() {
    local id="$1" role="$2"
    tar -C "$stage" -cf - "$role" | docker exec -i "$id" tar -C /tmp -xf -
}
manager=$(launch manager 24001 none)
console=$(launch console 24002 "container:$manager")
browser=$(docker run -d --init --read-only --network "container:$manager" --cap-drop ALL \
    --security-opt no-new-privileges --user 24003:24003 --shm-size=256m \
    --tmpfs /tmp:rw,noexec,nosuid,nodev,size=512m,mode=1777 \
    --mount "type=bind,src=$stage/browser-app,dst=/app,readonly" \
    -e HOME=/tmp -e PLAYWRIGHT_BROWSERS_PATH=/ms-playwright "$browser_image" sleep 900)
provision "$manager" manager
provision "$console" console
docker exec "$console" mkdir -m 700 /tmp/local
docker exec "$browser" mkdir -m 700 /tmp/qualification
# No network publication or access to a second role's state/identity.
for id in "$manager" "$console" "$browser"; do
    case "$(docker inspect --format '{{json .HostConfig.PortBindings}}' "$id")" in
        '{}'|null) ;;
        *) echo "Unexpected port publication" >&2; exit 1 ;;
    esac
    test "$(docker inspect --format '{{.HostConfig.ReadonlyRootfs}}' "$id")" = true
done
test "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$manager")" = none
test "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$console")" = "container:$manager"
test "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$browser")" = "container:$manager"
docker exec "$console" sh -ec 'test "$(id -u)" = 24002; test ! -e /tmp/state; test ! -e /tmp/manager; test ! -e /var/run/docker.sock'
docker exec "$browser" sh -ec 'test "$(id -u)" = 24003; test ! -e /tmp/state; test ! -e /tmp/manager; test ! -e /tmp/console; test ! -e /tmp/local; test ! -e /var/run/docker.sock'
docker exec -i "$manager" python - <<'PY'
from pathlib import Path
import os
from rgd_module_manager.installation import InstallationEngine, approval_phrase
from rgd_module_manager.jobs import JobJournal
from rgd_registry import core
from test_installation import inputs
assert os.geteuid() == 24001 and not Path("/tmp/console").exists()
assert not Path("/var/run/docker.sock").exists()
root = Path("/tmp/state")
root.mkdir(mode=0o700)
engine = InstallationEngine(root)
journal = JobJournal.initialize(engine)
# Real owner journal API, not an inserted/fabricated row. 16 cancelled
# historical jobs and one queued, no apply/run or installed module.
for i in range(17):
    args = inputs(root, core.entry("org.openrgd.calibration", "0.2.0"))
    args["policy_raw"] += b" " * i
    plan = engine.prepare(**args)
    job = journal.submit(job_id=f"{i+1:032x}", plan_raw=plan, confirmation=approval_phrase(plan), **args)
    if i < 16:
        journal.cancel(job["job_id"])
assert len(journal.list()) == 17
Path("/tmp/before").write_bytes(journal.path.read_bytes())
PY

start_service() {
    local id="$1" role="$2" name="$3"
    shift 3
    docker exec -d "$id" sh -ec '
        role="$1"; name="$2"; shift 2
        echo $$ > "/tmp/$name.pid"
        exec python -m rgd_module_manager.console_transport --identity "/tmp/$role" --port 24680 "$@" > "/tmp/$name.ready" 2> "/tmp/$name.log"
    ' sh "$role" "$name" "$@"
    docker exec "$id" sh -ec '
        name="$1"
        for n in $(seq 1 100); do
            if test -s "/tmp/$name.ready"; then head -n1 "/tmp/$name.ready"; exit 0; fi
            sleep 0.1
        done
        exit 1
    ' sh "$name"
}
stop_process() {
    local id="$1" name="$2" sig="$3"
    docker exec "$id" sh -ec '
        name="$1"; sig="$2"
        pid=$(cat "/tmp/$name.pid")
        kill -"$sig" "$pid"
        for n in $(seq 1 120); do
            if ! kill -0 "$pid" 2>/dev/null; then rm -f "/tmp/$name.ready" "/tmp/$name.pid"; exit 0; fi
            sleep 0.1
        done
        exit 1
    ' sh "$name" "$sig"
}
start_web() {
    local mode="$1"
    docker exec -d -e HOSTNAME=127.0.0.1 -e PORT=8080 \
        -e NODE_ENV=production -e NEXT_TELEMETRY_DISABLED=1 \
        -e "CONSOLE_MANAGER_BRIDGE=$mode" -e CONSOLE_MANAGER_ORIGIN=http://127.0.0.1:8080 \
        -e CONSOLE_MANAGER_SOCKET=/tmp/local/relay.sock \
        -e CONSOLE_MANAGER_CLIENT=/app/openrgd-console-manager-client \
        "$console" sh -ec 'echo $$ > /tmp/web.pid; cd /app/web; exec /app/node server.js > /tmp/web.log 2>&1'
    docker exec -i "$console" python - <<'PY'
import time
from urllib.request import urlopen
deadline = time.monotonic() + 40
while time.monotonic() < deadline:
    try:
        with urlopen("http://127.0.0.1:8080/modules", timeout=2) as res:
            if res.status == 200:
                break
    except OSError:
        time.sleep(.2)
else:
    raise SystemExit("Native Next server did not become ready")
PY
}
wait_browser() {
    docker exec "$browser" sh -ec '
        for n in $(seq 1 400); do
            if test -f /tmp/qualification/failure; then cat /tmp/qualification/failure >&2; exit 1; fi
            if test -f "/tmp/qualification/$1"; then exit 0; fi
            sleep .25
        done
        exit 1
    ' sh "$1"
}
signal_browser() { docker exec "$browser" touch "/tmp/qualification/$1"; }

first=$(start_service "$manager" manager owner serve --prefix /tmp/state)
[[ "$first" =~ ^[0-9a-f]{32}$ ]]
test "$(start_service "$console" console relay relay --instance "$first" --socket /tmp/local/relay.sock)" = READY
start_web local-readonly-v1
docker exec -d "$browser" sh -ec 'cd /app; exec node check_manager_transport_browser.mjs "$1" > /tmp/browser.log 2>&1' sh "$first"
wait_browser active-ok
stop_process "$manager" owner INT
signal_browser offline
wait_browser offline-ok
second=$(start_service "$manager" manager owner serve --prefix /tmp/state)
[[ "$second" =~ ^[0-9a-f]{32}$ && "$first" != "$second" ]]
signal_browser stale
wait_browser stale-ok
# The new instance is obtained from the owner launch output, not from an
# unauthenticated browser or failed reply. Rebind the relay deliberately.
stop_process "$console" relay INT
test "$(start_service "$console" console relay relay --instance "$second" --socket /tmp/local/relay.sock)" = READY
printf '%s\n' "$second" | docker exec -i "$browser" sh -ec 'cat > /tmp/qualification/rebound-instance'
signal_browser rebound
wait_browser rebound-ok
stop_process "$console" relay INT
stop_process "$manager" owner INT
signal_browser stopped
wait_browser stopped-ok
# Explicit opt-out is a restart of this disposable Next process only.
stop_process "$console" web TERM
start_web ""
signal_browser legacy
wait_browser complete
docker exec "$browser" cat /tmp/browser.log
stop_process "$console" web TERM
# CI harness transfers only the two actual browser request files for owner
# parser/prepare qualification. No browser access to the owner prefix.
for mode in source_only build; do
    docker exec "$browser" cat "/tmp/qualification/request-$mode.json" | docker exec -i "$manager" sh -ec 'umask 077; cat > "/tmp/request-$1.json"' sh "$mode"
done
docker exec -i "$manager" python - <<'PY'
from pathlib import Path
from proposal import parse, digest
from rgd_module_manager.installation import InstallationEngine, writer_lock, request_from_bytes
from rgd_module_manager.jobs import JobJournal
from rgd_registry import core
from test_installation import inputs
root = Path("/tmp/state")
engine = InstallationEngine(root)
journal = JobJournal(engine)
with journal._coordinator(), writer_lock(root):
    for mode in ("source_only", "build"):
        raw = Path("/tmp/request-"+mode+".json").read_bytes()
        request = request_from_bytes(raw)
        assert request == {"schema_version":"openrgd.legacy-install-request.v0.1-candidate",
                           "module_id":"org.openrgd.calibration","module_version":"0.2.0",
                           "mode":mode,"grants_authority":False}
        # Only the actual owner prepares the plan with independent fixture policy.
        policy = inputs(root, core.entry(request["module_id"], request["module_version"]), mode)["policy_raw"]
        plan = parse(engine.prepare(policy_raw=policy, request_raw=raw))
        assert plan["request_sha256"] == digest(raw)
        assert plan["mode"] == mode and plan["requires_explicit_approval"] is True
        assert plan["grants_authority"] is False
        assert plan["build_scripts_may_execute"] == (mode == "build")
    print("PASS actual Manager parser and owner-only prepare on browser request bytes; no submit/run")
    assert not (root / "modules").exists()
    assert journal.path.read_bytes() == Path("/tmp/before").read_bytes()
    rows = journal.list()
    assert len(rows) == 17
    assert sum(r["state"] == "CANCELLED" for r in rows) == 16
    assert sum(r["state"] == "QUEUED" for r in rows) == 1
print("PASS owner journal byte-identical; locks released; no installed module")
PY
echo 'CONSOLE_028A2_NATIVE_BROWSER_PASS: distinct UIDs, private loopback mTLS, native HTTP, real Chromium, explicit rebind and opt-out'
