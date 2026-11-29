# CONSOLE-027B — Visual Director stack reconciliation

**Source candidate only / 29 November 2026 / no deployment, no actuation.**
Tracker [#19](https://github.com/OpenRGD/rgd-console/issues/19); the combined review remains [#24](https://github.com/OpenRGD/rgd-console/pull/24).

## Exact reconciliation
- Previous RC: `6c9118427b8d86f25ccfdb941d88d476cde9ad1d`.
- Director #29: `2fd9f8ea6bbd13501218c1165a9e6bbcabb0d3c9`, contains #25–28. #29 was opened after the preceding audit, so it is included rather than discarded. Its six CI jobs passed; operator acceptance of its new E/F/G features is still separate.
- Common ancestor: `2046d0142ced9f7a5dd600764bdfd191a023d0c0`.
- Complete recursive Git trees (not truncated) compared by path, blob SHA, type and mode: 77 RC-only and 40 Director-only paths, no overlap. Two-parent exact union `f177e1301bddf894ce3447bc96d31724cef3ad1f`, tree `dc4386dd20db623977c9d1cb1c6379f4c7d9bb3e`, independently fetched and compared against the expected union (255 non-tree entries, zero mismatches). Preserve both histories without rewriting or deleting refs.
- Follow-up adds this document, a separate [source manifest](../release/console-027b.json), CI-only negative HTTP checks and one invocation in Foundation. Existing component manifest, owner pins and all runtime source blobs remain unchanged relative to the exact union.

## One source tree, deliberately separate execution boundaries
Normal standalone Console build (:8088 in synthetic standard-stack CI, :8188 integrated acceptance lab) includes Visual Studio authoring, gallery, imported/demo trace playback, and passive reports. The actual interactive Python Director remains in the explicitly built local synthetic lab at **127.0.0.1:3111**; it imports the exact Visual owner `1cd2d4ba5b86dba428a89e18b1e31317db82cc6b`. No second engine or live policy, no new normal API route, no proxy between labs, no new port, no device mounts, no runtime or permission changes. The lab is not a complete network egress firewall. The bundled gallery is the pinned owner pack, not an independent catalog; CI compares its exact bytes.

The normal build does not enable the simulation build flags or invoke the dedicated server. New CI-only negative HTTP check runs after both synthetic standard and RC stacks are ready: Visual page HTTP 200, simulation status and run routes return HTTP 404/405 on both ports (even with lab header). The dedicated lab workflow continues exercising actual pinned Python, HTTP guards, isolation and hydrated Chromium. Foundation re-runs all combined tests and the actual dual-stack smoke; dedicated CAL, PERIPH, RI and Core metadata checks remain in place. Prior CI is not evidence for this combined head.

## Acceptance and rollback
Keep #24 Draft; no independent merge or closure of #25–29 until exact-head CI and integrated browser/host acceptance. Do not publish v0.5 or change production :8088. No hardware or data migration. Preserve old RC checkout/image and existing lab volumes. After exact combined CI is green, an isolated :8188 web-only update and independent :3111 lab browser check can be proposed, retaining the previously tested source/image for rollback. No reseed or volume removal. Do not infer an operator test from CI. Use the exact source SHAs; no latest or auto-fallback.

CONSOLE-027C.1 is the next separate milestone: shared Robot Workspace context using the existing registry, rather than reimporting RGD. No shared robot context or live simulation integration is implemented in this reconciliation. Prior owner/authentication, CAL and physical gates remain open. The separation of source and runtime is intentional, not a second application roadmap.
