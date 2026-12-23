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
