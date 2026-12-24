# CONSOLE-028A.3B.3 — Native Build Consent, Compiled Installation & Recovery Acceptance

Candidate stacked on Console #38 exact `4f8d7c0a70025859d56fbdb2c9a7ceab51307efc`. Owner remains Manager #8 `6c36aa8b197bf74ae7a19a0de6faedff571a120b`. This is lab-only, with separate independently enrolled test identities, no real hardware, activation, operational IAM or deployment.

## Scope

- One fixed server-provisioned mode per fresh prefix and intent directory: source_only or build. No browser mode/prefix/job override. No new browser write actions, operator key, generic RPC or second installer.
- The owner plan exposes build_scripts_may_execute. Independent operator must reject mismatched consent and approve exact plan/review with matching build consent. Explicit submit and run remain distinct.
- Verified owner receipt binds the actual compiled binary digest, installed metadata, source and plan. Local ready does not mean activation, runtime health, build provenance, publisher verification or safety certification.
- Browser observes independent revocation, queued cancellation and uncertain recovery; never grants, cancels, revokes, reconciles or retries an operation. Unconfirmed/missing review holds writes; historical job and receipt are read from owner, not inferred from a local attempt marker.
- Recovery profile reuses the owner acceptance fault (exit after publication) in a disposable process; after restart the old instance must be rejected, then the trusted fixture explicitly provisions the new instance without changing intent, grant, source, prefix or plan. The independent operator reconciles the original job. No adoption on discovery, new ID or run replay.

## Acceptance matrix

| Profile | Required evidence |
|---|---|
| consumer | unchanged independent source-only path |
| workspace | unchanged browser source-only path |
| workspace-build | wrong consent rejected, true consent approved, QUEUED before explicit run, actual binary receipt and owner integrity |
| workspace-revoke | revocation after QUEUED, run blocked, no publication |
| workspace-cancel | CANCELLED observed after independent cancellation, no publication |
| workspace-recovery | post-publication exit, old instance rejected, out-of-band new instance, original RUNNING observed without receipt, independent reconciliation, same verified receipt after reload |

Each scenario owns a fresh prefix; no production state. Actual tests are pending until exact-head CI completes. Existing concurrent read/write, operational identity, real prefix commissioning, restart of queued jobs with fresh review, rollback and physical runtime remain out of scope.

## .3B.3.1 — historical read correction (Manager return)
[Manager return](https://github.com/OpenRGD/rgd-console/issues/19#issuecomment-8005047932): CONDITIONAL GO for the next isolated design only after this gate. The LEGACY_LOCAL catalog digest includes installed state and legitimately changes after publication. Strict capability validation for prepare/approval/write continues comparing the original catalog digest. Dedicated historicalJob/historicalReceipt validate the retained initial PENDING review and original request/plan, verify current authenticated owner capabilities (same role, methods, modes, module, descriptor, prefix, actor scope, grant and expiry; current source digest well-formed), and then read only the original job and exact receipt. The transport still fences instance/target and TLS identity. Only review NOT_FOUND permits this path; no remote scope error is swallowed, no original source/intent is overwritten and no approval or execution follows. Missing job and receipt failures are typed separately.
Recovery CI now tests the real changed catalog, incompatible pins/digests/peer, original RUNNING without receipt, independent reconciliation, then a second actual restart with stale-instance fencing and exact same job/event sequence/receipt. Owner postflight checks one durable job and equal submit/run proofs. All six profiles and applicable workflow families must be green at the same head. Real human IAM, concurrent listeners, deployment and activation remain HOLD.
