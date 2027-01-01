# CONSOLE-RC-0.5A — Integrated Release Candidate & Host Readiness

**25 December 2026 · candidate preparation, not a published release or host acceptance.**

[Exact accepted software](https://github.com/OpenRGD/rgd-console/commit/23cea43ddbac0686d1e207b762e8216fd92c4293), tree `e4e6038251c84f929ec5bd7c3476532bf0c7d599`: CONS-03B.1 postflight 8/8 workflows and 16/16 jobs SUCCESS, [acceptance](https://github.com/OpenRGD/rgd-console/issues/19#issuecomment-8062773479). #32/#33/#37/#38/#39/#40 source included, #3 superseded by #20/#24. The [manifest](../release/console-rc-0.5a.json) preserves the exact source, CI references, original owner pins, stable tag and the existing lab boundary. This candidate adds only readiness tooling, tests, manifest, documentation and dedicated CI. No application, ABI, runtime, Compose, gateway, owner pin or stable package/API version changes. #41 independent approval design is excluded.

## Scope of the candidate

- Ordinary model-first Console UI, workspace, nominal Body/GLB/CAD, passive Voice/CAL and Visual studio, offline PERIPH projection and existing read-only diagnostics in the isolated synthetic lab.
- Manager authenticated/read and authorized operation workspace evidence is hosted isolated CI only at the exact pinned revisions. **Do not enable the authorized installation profile on N150 by imitating CI variables.** No new service, real user IAM, independent approval surface or concurrent same-prefix listener. No live hardware, device mounts, host report import, IMU publishing, module installation or activation.
- Preserve API/package 0.4.3 and UI v0.5-dev for compatibility; the RC identity is the independently reviewed exact Git SHA plus existing lab image revision labels and gateway marker. `console-025a` is the retained gateway marker, not a new version label. No stable tag/release. Owner lockfiles unchanged; source consolidation is not operational adoption. CAD remains reference only, not as-built.
- The current N150 host state has not been inspected in this milestone. Historical 8088/8188 observations are not current measurements.

## Candidate preflight — read-only

Use a fresh clean **detached** checkout of the exact reviewed RC head. Do not copy production config/data/.env, share volumes or use a checkout containing ignored/untracked build context files. Independently confirm the expected SHA from the reviewed PR, not dynamically from the local checkout. The manifest pins the underlying accepted software; the reviewed RC head is selected out of band to avoid a self-referential digest. All original files must be unchanged and only the five declared readiness additions may differ.

```sh
# On the intended local Linux x86_64 host, after separate host QA authorization:
python3 -B scripts/rc05_preflight.py --expected-head <reviewed-RC-SHA> --host
```

Replace the placeholder with the actual reviewed commit. No service is started. The command checks exact source, pristine worktree, local Unix Docker context (no SSH/TCP override), Linux x86_64 daemon, absence of existing lab containers/volumes/networks or conflicting names, port 8188 availability (listener and Docker published ports), available memory and disk and the **effective** Compose model. It rejects unsafe mounts, public/production port, external volume/network, device options, altered build identity and lab/CI overrides. Host checks are conservative point-in-time screening, not a security sandbox, a benchmark or authorization. Disk threshold 12 GiB free on both checkout and Docker root, available RAM threshold 4 GiB: provisional screening floors selected for this lab, not measured N150 requirements or guarantee that build will complete. Inaccessible Docker root or missing tools/evidence gives HOLD, not automatic sudo or cleanup. No raw paths, credentials, host inventory or private identifiers in result. The source-only mode used in CI validates Git and effective Compose without querying Docker daemon.

An old lab volume/container/network or listener is a HOLD; inspect its custody separately. Do not delete, prune, overwrite or stop any existing stack to pass preflight. Existing stable listener 8088 is only observed, never a proof of health. Verify stable stack identity, health and data/backup posture independently before any later start. Recheck context, environment, disk/port and isolation immediately before start; no TOCTOU guarantee. Use the same reviewed checkout and local context. No remote Docker or copied production configuration. Host resource evidence remains private.

## Later operator-approved lab sequence (NOT executed by RC-0.5A)

1. Record read-only preflight and independent stable 8088 baseline (image/revision, health, volumes, resource use). If any HOLD, stop. Do not stop or restart stable services. Ensure sufficient resources and approved backup/recovery strategy for any affected host; no production volume mounted.
2. On the exact approved checkout, reuse `bash scripts/rc-lab.sh plan`; inspect effective configuration and project. Only after explicit separate start approval, use the existing `bash scripts/rc-lab.sh start START-RC-LAB`. That script refuses existing lab containers/volumes (preflight additionally checks networks/port). Do not combine Compose files. No fake CI flags. Lab on 127.0.0.1:8188, project `openrgd-console-rc-lab`, distinct volumes/networks, synthetic registry.
3. Before any synthetic writes, run `python3 scripts/rc_lab_smoke.py` against its fixed marked loopback endpoint. Verify stable 8088 unaffected. Only if the operator explicitly approves seeding an empty lab, run `python3 scripts/rc_lab_smoke.py --seed-synthetic`; no actual robot import or installed module.
4. Execute the matrix below with actual results and resource observations (peak RAM, CPU, build disk, page/asset latency, browser responsiveness, errors), no extrapolation from CI timings. No permissions from UI/receipt.
5. On fault or after completed test, with separate operator stop approval use `bash scripts/rc-lab.sh stop STOP-RC-LAB` from the exact checkout; inspect project ownership first. Stops only lab, retains volumes/images. Verify 8088 identity/health/resources unchanged, retained lab data and released 8188. Never use `down -v`, prune, production restart or volume deletion. Reuse/restore of retained lab data is a separate reviewed procedure; existing start deliberately refuses retained volumes. No claim of production restore qualification.

## Acceptance matrix

| Gate | RC-0.5A preparation | Later actual QA |
|---|---|---|
| R01 exact source/tree/pins | baseline postflight PASS; exact RC delta/source checks | checked-out SHA and image labels |
| R02 isolation | retained Compose/gateway, effective model and negative tests | actual local context/project, no collision, separate volumes/networks and stable 8088 |
| R03 normal navigation | prior main hosted browser PASS | actual 10 pages plus Modules, select two synthetic instances; reload/back/forward, no stale scope |
| R04 Body/CAD/EVOL | 26/26 source meshes prior main hosted PASS | import approved source reference, camera/render latency, zero vs missing RPY, distinct model scope; no as-built claim |
| R05 Voice/CAL | prior passive/absent-CAL and schema tests PASS | unavailable/mismatched/stale/malformed, no capture, native joint claim or automatic calibration/install |
| R06 Visual/Director | prior isolated hosted CI PASS | native preview only; simulation/authority unavailable in normal profile; no playback/physical output |
| R07 PERIPH | exact offline pin and source guard | offline import/unknown/stale, controls disabled, no broker/device/live authorization |
| R08 Manager | prior authenticated/read + 6/6 operations lab PASS | ordinary read-only diagnostics, no host write profile or bypass; actual operational admission HOLD |
| R09 resources/persistence | provisional read-only screen and procedure | actual N150 resources, lab state and safe separate restart/retention procedure; no auto-resume |
| R10 rollback | existing stop path and documented custody | operator-controlled lab stop, retained volumes, stable service independently verified |
| R11 authorization | human/physical/operational gates false | no grant/actuation; real native operation profile and #41 remain separate |
| R12 release | stable tag and version unchanged | explicit scoped host acceptance and separate release decision |

All actual host gates remain NOT RUN/HOLD. Dedicated readiness workflow tests positive source/config shape and negative cases, not the N150 or actual human/physical acceptance. Existing Foundation smoke requalifies the unchanged software. No deployment, stable tag, actual lab start/stop or production action in this PR.
