#!/usr/bin/env bash
# Disposable GitHub-hosted CI only. Independent local Linux process identities;
# no production host or existing prefix. Optional browser workspace uses a
# separate disposable process and independently enrolled operator.
set -euo pipefail
umask 077
[[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
root="$(cd "$(dirname "$0")/.." && pwd)"
upstream="$(cd "$1" && pwd)"
owner="$upstream/operations_owner"
core="$upstream/operations_core"
oldcore="$upstream/operations_core_read"
legacy="$upstream/operations_legacy"
test "$(git -C "$owner" rev-parse HEAD)" = 6c36aa8b197bf74ae7a19a0de6faedff571a120b
test "$(git -C "$core" rev-parse HEAD)" = f658019b4c2a31b56303629ac1ae46762e68553c
test "$(git -C "$oldcore" rev-parse HEAD)" = b06d556291883006d530590a12663059c510184e
test "$(git -C "$legacy" rev-parse HEAD)" = 0268b3748042d04fd3561553616388368881e04a
for src in "$owner" "$core" "$oldcore" "$legacy"; do git -C "$src" diff --exit-code HEAD --; done
schema="$owner/contracts/manager-install/v0.1.0/manager-install.schema.json"
echo "fd0529859aee9ec32fcc94b68db5398d3ab48d9c3eb1846df61aa33980cb17de  $schema" | sha256sum --check
test "$(git hash-object "$schema")" = b0bb2b07c8c6132a1348a3d4a8dfbf014a99535f
history=docs/history/extension-architecture/somatic-alignment-review/contracts
diff -qr "$core/$history" "$oldcore/$history"
for component in module-publication module-vocabulary release-ledger release-admission module-planning manager-service; do diff -qr "$core/contracts/$component" "$oldcore/contracts/$component"; done
# CI setup installs the actual owner dependencies into the pinned interpreter's
# normal site-packages; the owner's staging subprocess uses this interpreter.
python="$(command -v python)"
node="$(command -v node)"
stage="$(mktemp -d)"
chmod 0755 "$stage"
owner_pid=''
web_pid=''
browser_pid=''
browser_mode=false
if [[ "${2:-}" == workspace ]]; then browser_mode=true; fi
cleanup(){
 local rc=$?
 set +e
 if [[ -n "$browser_pid" ]]; then kill "$browser_pid" 2>/dev/null || true; wait "$browser_pid" || true; fi
 if [[ -n "$web_pid" ]]; then
   if sudo test -s "$stage/web-private/pid"; then sudo kill -TERM "$(sudo cat "$stage/web-private/pid")" 2>/dev/null || true; fi
   wait "$web_pid" || true
 fi
 if (( rc != 0 )); then test ! -f "$stage/web.log" || tail -n 40 "$stage/web.log" >&2; test ! -f "$stage/browser.log" || tail -n 40 "$stage/browser.log" >&2; fi
 if [[ -n "$owner_pid" ]]; then
   if sudo test -s "$stage/lab/owner.pid"; then sudo kill -INT "$(sudo cat "$stage/lab/owner.pid")" 2>/dev/null || true; fi
   wait "$owner_pid" || true
 fi
 if (( rc != 0 )); then test ! -f "$stage/owner.log" || tail -n 40 "$stage/owner.log" >&2; fi
 sudo rm -rf -- "$stage"
 exit "$rc"
}
trap cleanup EXIT
roles=('24001 rgd-manager-ci' '24002 rgd-console-ci' '24003 rgd-operator-ci')
if $browser_mode; then roles+=('24004 rgd-browser-ci'); fi
for spec in "${roles[@]}"; do
 read -r uid account <<< "$spec"
 # Never take over an existing user.
 if getent passwd "$uid" >/dev/null || getent passwd "$account" >/dev/null || getent group "$uid" >/dev/null || getent group "$account" >/dev/null; then
   echo 'Unexpected existing lab identity' >&2; exit 1
 fi
 sudo groupadd -g "$uid" "$account"
 sudo useradd -M -u "$uid" -g "$account" -s /usr/sbin/nologin "$account"
done
mkdir -p "$stage/code/"{owner,core,legacy,console/apps/web/src/lib,console/services/manager-operations-client,console/scripts}
cp -R "$owner/src" "$owner/tests" "$stage/code/owner/"
cp -R "$core/contracts" "$stage/code/core/"
mkdir -p "$stage/code/core/$(dirname "$history")"
cp -R "$core/$history" "$stage/code/core/$(dirname "$history")/"
cp -R "$legacy/"{registry,rgd_registry} "$stage/code/legacy/"
cp "$root/apps/web/src/lib/"{visual-json.ts,module-installation-draft.ts,manager-bridge-contract.ts} "$stage/code/console/apps/web/src/lib/"
cp "$root/services/manager-operations-client/consumer.mjs" "$stage/code/console/services/manager-operations-client/"
cp "$root/scripts/check_manager_operations_native.mjs" "$stage/code/console/scripts/"
chmod -R a+rX "$stage/code"
# Give no role another role's private directory. The trusted provisioning
# phase is deliberately separate from the consumer's session.
sudo install -d -m 0711 -o 24001 -g 24001 "$stage/lab"
paths="$stage/code/owner/src:$stage/code/owner/tests:$stage/code/legacy"
for component in module-publication module-vocabulary release-ledger release-admission module-planning manager-service; do paths="$paths:$stage/code/core/contracts/$component/v0.1.0"; done
role(){
 local account="$1"; shift
 sudo -u "$account" env -i HOME=/tmp LANG=C.UTF-8 PATH=/usr/local/bin:/usr/bin:/bin PYTHONDONTWRITEBYTECODE=1 PYTHONPATH="$paths" CI=true "$@"
}
# Owner provisions ephemeral direct peer identities and independent source-only
# policy, using the existing fixture; no build scripts admitted by this grant.
role rgd-manager-ci "$python" - "$stage/lab" <<'PY' > "$stage/context.json"
from pathlib import Path
import json,sys,os
from operation_lab import provision
from proposal import digest,encode_proposal
from rgd_module_manager.discovery import discover_legacy
from rgd_module_manager.legacy import LegacyReader
assert os.geteuid()==24001
root=Path(sys.argv[1])
journal=provision(root,modes=("source_only",))
g=json.loads((root/"manager/grant.json").read_bytes())
scope=digest(encode_proposal({key:g[key] for key in ("target_id","prefix_sha256","operator","console")}))
source=discover_legacy(LegacyReader(journal.root))["source_sha256"]
print(json.dumps(dict(target=g["target_id"],prefix=g["prefix_sha256"],source=source,scope=scope,grant=digest((root/"manager/grant.json").read_bytes()),modes=g["modes"])))
PY
sudo chown -R 24002:24002 "$stage/lab/console"
sudo chown -R 24003:24003 "$stage/lab/operator"
sudo rm -rf "$stage/lab/other"
role rgd-console-ci test ! -r "$stage/lab/operator/key.pem"
role rgd-console-ci test ! -r "$stage/lab/manager/key.pem"
role rgd-console-ci test ! -x "$stage/lab/state"
role rgd-operator-ci test ! -r "$stage/lab/console/key.pem"
role rgd-operator-ci test ! -x "$stage/lab/state"
# Out-of-band owner instance comes from startup stdout, not discovery/trust
# on first use. Unique private loopback port on the disposable runner.
port="$("$python" -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')"
role rgd-manager-ci "$python" -B -c 'import os,sys,signal;from pathlib import Path;from rgd_module_manager.operation_transport import main;signal.signal(signal.SIGINT,signal.default_int_handler);Path(sys.argv[1]).write_text(str(os.getpid()));raise SystemExit(main(sys.argv[2:]))' "$stage/lab/owner.pid" --identity "$stage/lab/manager" --port "$port" serve --prefix "$stage/lab/state" > "$stage/owner.ready" 2> "$stage/owner.log" &
owner_pid=$!
# sudo starts the unprivileged process; terminate by its exact PID only.
for n in $(seq 1 120); do
 if [[ -s "$stage/owner.ready" ]]; then break; fi
 kill -0 "$owner_pid"
 sleep .1
done
instance="$(head -n1 "$stage/owner.ready")"
[[ "$instance" =~ ^[a-f0-9]{32}$ ]]
# Exact PID written by this unprivileged process, not a process-name search.
test "$(ps -o uid= -p "$(sudo cat "$stage/lab/owner.pid")" | tr -d ' ')" = 24001
"$python" - "$stage" "$python" "$port" "$instance" "$paths" <<'PY'
import json,sys
from pathlib import Path
p=Path(sys.argv[1]);expected=json.loads((p/"context.json").read_text())
expected["instance"]=sys.argv[4]
(p/"console-config.json").write_text(json.dumps(dict(profile="isolated-lab-v1",python=sys.argv[2],identity=str(p/"lab/console"),modulePaths=sys.argv[5].split(":"),port=int(sys.argv[3]),expected=expected)))
PY
sudo chown 24002:24002 "$stage/console-config.json"
run_consumer(){
 role rgd-console-ci "$node" --experimental-strip-types "$stage/code/console/scripts/check_manager_operations_native.mjs" "$1" "$stage/console-config.json" "$stage/intent.json"
}
if $browser_mode; then
    # Copy built native Next application and exact existing consumer. No
    # operator key or Manager prefix is mounted/readable by this role.
    cp "$root/services/manager-operations-client/"{workspace.mjs,workspace-cli.mjs} "$stage/code/console/services/manager-operations-client/"
    cp "$root/scripts/check_manager_operations_workspace.mjs" "$stage/code/console/scripts/"
    cp -a "$root/apps/web/.next/standalone" "$stage/web"
    mkdir -p "$stage/web/.next"
    cp -a "$root/apps/web/.next/static" "$stage/web/.next/static"
    cp -a "$3/node_modules" "$stage/code/console/"
    cp -a "$4" "$stage/playwright-browsers"
    chmod -R a+rX "$stage/web" "$stage/code" "$stage/playwright-browsers"
    sudo install -d -m 0700 -o 24002 -g 24002 "$stage/web-private" "$stage/intent-state"
    sudo install -d -m 0700 -o 24004 -g 24004 "$stage/browser-private"
    "$python" -c 'import secrets;print(secrets.token_hex(32))' > "$stage/session-token"
    sudo install -m 0600 -o 24002 -g 24002 "$stage/session-token" "$stage/web-private/token"
    sudo install -m 0600 -o 24004 -g 24004 "$stage/session-token" "$stage/browser-private/token"
    rm "$stage/session-token"
    role rgd-browser-ci test ! -x "$stage/lab/state"
    role rgd-browser-ci test ! -r "$stage/lab/manager/key.pem"
    role rgd-browser-ci test ! -r "$stage/lab/console/key.pem"
    role rgd-browser-ci test ! -r "$stage/lab/operator/key.pem"
    role rgd-browser-ci test ! -x "$stage/intent-state"
    web_port="$("$python" -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')"
    sudo -u rgd-console-ci env -i HOME=/tmp LANG=C.UTF-8 PATH=/usr/local/bin:/usr/bin:/bin \
        CI=true GITHUB_ACTIONS=true RUNNER_ENVIRONMENT=github-hosted NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 \
        HOSTNAME=127.0.0.1 PORT="$web_port" CONSOLE_MANAGER_ORIGIN="http://127.0.0.1:$web_port" \
        CONSOLE_MANAGER_BRIDGE=operation-lab-v1 CONSOLE_INSTALL_WORKSPACE=ci-isolated-v1 \
        CONSOLE_INSTALL_CLI="$stage/code/console/services/manager-operations-client/workspace-cli.mjs" \
        CONSOLE_INSTALL_CONFIG="$stage/console-config.json" CONSOLE_INSTALL_STATE="$stage/intent-state" \
        bash -ec 'export CONSOLE_INSTALL_LAB_TOKEN="$(cat "$1/token")"; echo $$ > "$1/pid"; cd "$2"; exec "$3" server.js' sh "$stage/web-private" "$stage/web" "$node" > "$stage/web.log" 2>&1 &
    web_pid=$!
    for n in $(seq 1 150); do
      if curl -fsS --max-time 2 "http://127.0.0.1:$web_port/modules" >/dev/null 2>&1; then break; fi
      kill -0 "$web_pid";sleep .2
    done
    curl -fsS --max-time 5 "http://127.0.0.1:$web_port/modules" >/dev/null
    sudo -u rgd-browser-ci env -i HOME="$stage/browser-private" LANG=C.UTF-8 PATH=/usr/local/bin:/usr/bin:/bin CI=true \
        PLAYWRIGHT_BROWSERS_PATH="$stage/playwright-browsers" \
        "$node" "$stage/code/console/scripts/check_manager_operations_workspace.mjs" "http://127.0.0.1:$web_port" "$stage/browser-private" > "$stage/browser.log" 2>&1 &
    browser_pid=$!
    wait_browser(){
      for n in $(seq 1 600); do
        if sudo test -f "$stage/browser-private/failure"; then sudo cat "$stage/browser-private/failure" >&2; exit 1; fi
        if sudo test -f "$stage/browser-private/$1"; then return; fi
        kill -0 "$browser_pid";sleep .2
      done
      echo "Browser phase did not complete: $1" >&2;exit 1
    }
    wait_browser pending
    cp "$root/scripts/check_manager_operations_operator.py" "$stage/code/check_manager_operations_operator.py"
    chmod 0644 "$stage/code/check_manager_operations_operator.py"
    sudo cat "$stage/browser-private/review.json" > "$stage/operator-review.json"
    role rgd-operator-ci "$python" -B -s -P "$stage/code/check_manager_operations_operator.py" "$stage/lab" "$port" "$instance" < "$stage/operator-review.json"
    sudo -u rgd-browser-ci touch "$stage/browser-private/approved"
    wait_browser queued
    role rgd-manager-ci test ! -e "$stage/lab/state/modules"
    sudo -u rgd-browser-ci touch "$stage/browser-private/execute"
    wait "$browser_pid"
    browser_pid=''
    cat "$stage/browser.log"
    sudo kill -TERM "$(sudo cat "$stage/web-private/pid")"
    wait "$web_pid" || test "$?" = 143
    web_pid=''
    sudo cat "$stage/browser-private/result.json" > "$stage/result.json"
else
run_consumer prepare > "$stage/intent.json"
# The file is review data only (no credential, path, approval token). Operator
# receives exact intent through stdin; independently reads actual owner review.
cp "$root/scripts/check_manager_operations_operator.py" "$stage/code/check_manager_operations_operator.py"
chmod 0644 "$stage/code/check_manager_operations_operator.py"
role rgd-operator-ci "$python" -B -s -P "$stage/code/check_manager_operations_operator.py" "$stage/lab" "$port" "$instance" < "$stage/intent.json"
sudo chown 24002:24002 "$stage/intent.json"
run_consumer submit > "$stage/queued.json"
role rgd-manager-ci test ! -e "$stage/lab/state/modules"
run_consumer run > "$stage/result.json"
fi
# Stop the owner before reviewing custody and persisted journal evidence.
sudo kill -INT "$(sudo cat "$stage/lab/owner.pid")"
wait "$owner_pid" || test "$?" = 130
owner_pid=''
role rgd-manager-ci "$python" - "$stage/lab/state" < /dev/null <<'PY'
from pathlib import Path
import os,sys
from rgd_module_manager.installation import InstallationEngine,writer_lock
from rgd_module_manager.jobs import JobJournal
from rgd_module_manager.lifecycle import Lifecycle
root=Path(sys.argv[1])
assert os.geteuid()==24001
j=JobJournal(InstallationEngine(root))
with j._coordinator(),writer_lock(root):
    rows=j.list()
    assert len(rows)==1 and rows[0]["state"]=="SUCCEEDED"
    job,receipt,submit,execution=j.operation(rows[0]["job_id"])
    assert receipt is not None and submit is not None and submit==execution
    life=Lifecycle(j).status("org.openrgd.calibration","0.2.0",probe=False)
    assert life["installation"]=="source_only" and life["integrity"]=="verified_local"
    assert life["activation"]=="disabled" and life["execution"]=="unknown" and life["health"]=="unknown"
    assert not life["actuation_enabled"]
print("PASS one real durable source-only install, verified owner receipt and locks, no runtime launch")
PY
cat "$stage/result.json"
if $browser_mode; then
 echo 'CONSOLE_028A3B2_NATIVE_WORKSPACE_PASS'
else
 echo 'CONSOLE_028A3B1_AUTHORIZED_CONSUMER_PASS'
fi
