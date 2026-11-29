# DIRECTOR-0.2C — Interactive Simulation

**Candidate, synthetic-only, local preview.** Stacked on Console #26, base `dca171b1aa32aa87e0ab9fbeb188d74e6692dec1`. The only composition/arbitration engine is the exact Visual Feedback #12 owner at `1cd2d4ba5b86dba428a89e18b1e31317db82cc6b` with its core pack. No change to Visual runtime, RI, Core, Voice, PERIPH or Console #24.

## Learn by doing

Choose a mission or edit the cards. **Simula la sequenza** sends the already supported synthetic Director-step input to the dedicated local lab. The actual Python Director computes all frames in a new session; the existing Timeline Studio receives the validated result, auto-plays it and explains the selected decision in plain language. Return to the editor and repeat. Cancel or edit a draft to discard an in-flight response and invalidate the prior generated trace. Imported results and fixed tutorial demos stay independent. Draft/input export and result import remain usable without the lab. No browser reimplementation of policy, rendering engine or timestamps. Playback is still a sample trace, not continuous real-time rendering.

## Explicit launch on the mini-PC

From a separate detached, reviewed Console checkout (no production worktree), with Visual #12 review checkout at the exact pinned head:

```bash
bash scripts/visual-simulation-lab.sh ~/openrgd/repos/rgd-expression-director-v01-review
```

The launcher refuses a different owner HEAD or an existing lab container/network. It archives committed app files and exact owner Python sources/pack into a temporary Docker build context. No host config, token, installed package, private robot profile or user file is copied. The lab image has Node and Python, uses a separate non-root process, read-only root, bounded tmpfs, CPU/memory/PID limits, dropped caps, dedicated Docker bridge (separate from production networks), no bind/volume/device or Docker socket mounts, no restart policy. Open **http://127.0.0.1:3111/visual-effects**; use this exact origin, not localhost/remote IP. The normal web build remains standalone; only the dedicated lab server exposes the two simulation routes and only the Visual Effects page and static assets. It is not intended for sharing or remote deployment. The initial internal-network attempt did not publish a reachable host port in CI; the dedicated bridge therefore allows loopback publication. It is not a complete outbound network firewall. The lab has no network clients for robot services or credentials, and is not attached to their Docker networks.

```bash
sudo docker logs --tail 30 rgd-visual-simulation-lab
```

Rollback (only this lab):

```bash
sudo docker stop rgd-visual-simulation-lab
sudo docker rm rgd-visual-simulation-lab
sudo docker network rm rgd-visual-simulation-lab-net
```

No changes to production 8088, RC 8188, previous previews, systemd, BLE, USB or CAN. The build downloads normal Node/Python dependencies; base/dependency hashes are not a signed release. The owner source pin is obtained by Git archive, not a new source-attestation claim.

## Boundary and failure handling

- Build opt-in + exact loopback origin in browser; lab-only server restricts Host, Origin for POST, same-origin fetch metadata when present, explicit custom header, method and content type. No CORS grant, no credentials, no proxy headers or arbitrary routes. Operator starts the lab explicitly. This is not authentication against other local OS processes and must not be published through a reverse proxy.
- POST carries only the exact candidate step array. Bounded body (256 KiB), 1–32 steps, monotonic authoring timing (0 first, 1–10000 ms intervals), one in-flight worker, strict decoded keys, reserved-key rejection and actual owner validation. No path/executable/argv from input, no arbitrary shell, fixed Python `-I -B`, in-memory stdin/stdout, capped output (2 MiB), CPU and wall timeout, kill on disconnect. Busy/invalid/error results contain no raw input or host paths.
- UI requires the pinned owner, exact result flags and matching robot, session, frame count, sequence and simulated time. Owner result is still synthetic, not source authentication, physical proof or a delivery grant. Editing cancels and clears generated result, not the draft. No actual state sampling or record persistence.
- Lab unavailable: offer retry, fixed lessons, and manual file workflow. No fallback to production, internet, another engine or simulated success.

## Tests and acceptance

Existing Console and Visual interop checks remain. Dedicated client tests check explicit origin/build gate, scope/session/time matching, authority and disabled production configuration. Dedicated CI builds/starts the actual isolated lab with exact owner checkout and exercises HTTP requests from all three author lessons, static assets, malformed/oversized/replay-scope/authority requests, cross-origin/route denial, concurrent slot and recovery. Docker inspection checks runtime boundaries, dedicated bridge membership and exact host-loopback port binding. Browser acceptance remains separate: play from the editor without terminal, change a card and re-simulate, pause/seek, cancel/edit during processing, check scope switching, and verify offline fallback in the normal Console. No physical commissioning or merge/deployment.

## 0.2C.1 — uniform-state and stale trace correction

Changing only functional phases intentionally retains social requests and gaze. A lesson with all phases set to idle may still show several poses, but its functional ring must stay white. The author now explicitly explains this separation, offers removal of all gesture requests or a uniform base-state experiment (preserve title/timing; reset synthetic sample modes, gestures, gaze and display settings), and labels modified runs. Any draft edit or new simulation request remounts the trace viewer and stops prior playback/imports, including fixed tutorial demos; the draft is not discarded. Fixed demos are separately labeled and collapsed by default. Real HTTP regression covers uniform idle with preserved gestures, cleared gestures and six uniform base-state timelines with identical poses and expected functional colors; the Python owner remains unchanged. Browser acceptance is distinct.

The dedicated lab workflow also includes a hydrated Chromium test (pinned test-only Playwright tooling): simulate the original lesson, manually set all phases to idle and retain gesture requests, apply base-only thinking, open a fixed demo, edit again and verify the stale demo disappears, then simulate the edited draft. This exercises actual UI state and HTTP, not merely direct requests. Firefox and operator usability remain separate acceptance checks.
