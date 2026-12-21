# CONSOLE-CONS-01A — Historical reconciliation and v0.5 development baseline

21 December 2026. Maintainer approval: consolidate source history and adopt main for development, separate from release/host acceptance. [Tracker audit](https://github.com/OpenRGD/rgd-console/issues/19#issuecomment-7895196199) and [readiness review](https://github.com/OpenRGD/rgd-console/issues/19#issuecomment-7896354299).

## Immutable inputs

- Previously reviewed integrated head `9a3563698ac37470ecd8d50ead7cf0c88857d528`: ten workflow families, fifteen jobs, 103 Node tests PASS. See linked readiness review for exact CI runs and boundaries.
- Previous main `b331dd32415eeda0d107676920a6dea91170cc4f`.
- Latest released tag v0.4.3 remains `a0ef857cf425c1bb14ad8f62acec21f8c1324866`.
- All 17 ancestor PR heads are retained; #3 is a divergent historical document reconciled in #20. Exact refs in the tracker audit. No branch deletion, independent merge or force-push.

## Disposition

- #1/#2/#7/#8/#9/#13/#16: superseded designs/prototypes; instance-specific data and old host relay/torso overlays intentionally absent from operational paths. See CONSOLE-023D and CONSOLE-023E.
- #10/#15/#18 and #25–29: retained in the integrated candidate, including original Director genealogy and separate simulation lab. No implication of live display output or physical pose validation.
- #20 and #23: retained source implementations, with remaining Voice and CAL operational commissioning recorded below. #3 remains a historical, non-mergeable-as-is handoff until separate disposition; no private host metadata restoration.
- #24: single source merge gate. User authorizes merging only after exact candidate CI, not a v0.5 release.

## Transition checks

The shared development label is v0.5-dev; the runtime/package compatibility version remains 0.4.3. The release tag, old installed stable software and RC host remain untouched. Six owner-specific workflows now run on main changes matching the existing PR filters, and the Manager consumer workflow supports main push as well as PR. It retains immutable historical delta, owner pin, locked client and protected runtime-path checks. The moving base must be an ancestor of the reviewed head, rather than equal to the old main SHA forever. Verify the source merge tree equals the tested candidate and all main-triggered workflows.

## Open acceptance and next development

- QA-027D-UX-01 and remaining manual operator acceptance on the exact new candidate; prior D.2B/C/D results refer to the older installed head 50c664d. D.2E–H and real rollback/restore remain not run. Latest standalone Director host acceptance is separate.
- Manager transport across operational services/containers and mutation/approval ABI are owner-coordinated, no new grants or installation authority. CAL and Voice specialist routes remain separate; no PERIPH cutover.
- CAD/GLB #14 follows reviewed Core asset contract; native physical observations and measured geometry remain independent.
- Version bump, stable release, hardware commissioning, production update and physical safety acceptance require explicit gates. Do not automatically deploy a moving main.

