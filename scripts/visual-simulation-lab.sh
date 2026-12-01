#!/usr/bin/env bash
set -euo pipefail
root="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
pin=1cd2d4ba5b86dba428a89e18b1e31317db82cc6b
owner="${1:?Usage: bash scripts/visual-simulation-lab.sh /path/to/pinned-visual-checkout [research-owner-checkout]}"
research_owner="${2:-}"
test "$(git -C "$owner" rev-parse HEAD)" = "$pin"
revision="$(git -C "$root" rev-parse HEAD)"
name=rgd-visual-simulation-lab
image="rgd-visual-simulation-lab:${revision:0:12}"
if sudo docker container inspect "$name" >/dev/null 2>&1; then
  echo "Lab container already exists; stop/remove it explicitly before rebuilding." >&2; exit 1
fi
stage="$(mktemp -d)"
trap 'rm -rf -- "$stage"' EXIT
git -C "$root" archive "$revision" apps/web labs/visual-simulation/Dockerfile | tar -x -C "$stage"
mkdir "$stage/visual-owner"
git -C "$owner" archive "$pin" src/rgd_visual packs/eyes/core-v0.1.json | tar -x -C "$stage/visual-owner"
printf '%s\n' "$pin" > "$stage/visual-owner/COMMIT"
# Optional, exact research checkout is consumed only during source preparation.
# The resulting immutable JSON, not the new owner Python package, enters image.
if [ -n "$research_owner" ]; then
  for preset in natural minimal attentive expressive; do
    python3 -I -B "$root/scripts/prepare_visual_rhythm_research.py" --owner "$research_owner" --preset "$preset" --out "$stage/apps/web/lab/rhythm-research-$preset.json"
  done
fi
sudo docker build -f "$stage/labs/visual-simulation/Dockerfile" --label "org.opencontainers.image.revision=$revision" --label "org.openrgd.visual.owner.revision=$pin" -t "$image" "$stage"
network=rgd-visual-simulation-lab-net
if sudo docker network inspect "$network" >/dev/null 2>&1; then
  echo "Lab network already exists. Remove it explicitly before rebuilding." >&2; exit 1
fi
sudo docker network create --driver bridge --opt com.docker.network.bridge.host_binding_ipv4=127.0.0.1 "$network" >/dev/null
if ! sudo docker run -d --network "$network" --name "$name" --cpus=2 --memory=2g --pids-limit=128 --read-only --tmpfs /tmp:rw,noexec,nosuid,nodev,size=64m --cap-drop=ALL --security-opt=no-new-privileges -p 127.0.0.1:3111:3000 "$image"; then
  sudo docker network rm "$network" >/dev/null 2>&1 || true
  exit 1
fi
echo 'Open http://127.0.0.1:3111/visual-effects (local lab, no hardware).'
