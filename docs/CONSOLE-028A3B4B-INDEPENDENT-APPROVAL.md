# CONSOLE-028A.3B.4B — Independent Approval Surface & Admission Contract Review

**24 December 2026 · design candidate / owner review requested / operational HOLD.**

This is a documentary successor to Console #40, not an implementation, wire schema, new login service, permission grant, or normative change. No source, runtime, credentials, provider, keys, deployment, actual person, host or robot changes. Preserve all earlier branches, exact acceptance evidence and the existing owner boundaries. The Console master tracker #19 remains the single Console register.

## 1. Baseline and owner dispositions

| Reviewed source | Exact revision / evidence | Admissible use |
|---|---|---|
| [Console #39](https://github.com/OpenRGD/rgd-console/pull/39) | `77193ec352d6f0b9e5c5ec71b8095ea9da65d5ad`, 6/6 dedicated and 7/7 workflow families | Historical job/receipt recovery, no replay, original intent and explicit instance binding. |
| [Console #40](https://github.com/OpenRGD/rgd-console/pull/40) | `754872b9d40e1d0196b2a5a689ada2ebbb4ec394`, [6/6 dedicated](https://github.com/OpenRGD/rgd-console/actions/runs/51460371046), 7/7 workflows, 15/15 jobs; [acceptance](https://github.com/OpenRGD/rgd-console/issues/19#issuecomment-8012785160) | Existing isolated projection and exact non-authorizing review reference; no actual human admission. |
| [Manager #7](https://github.com/OpenRGD/rgd-module-manager/pull/7) / [#8](https://github.com/OpenRGD/rgd-module-manager/pull/8) | #7 `ec27868ce1143d1398aa807586ba26e11cc67ec8`, #8 `6c36aa8b197bf74ae7a19a0de6faedff571a120b`, merged main `81839a48a9943288db1c515ff9301867b09fda79`; identical #8 tree `d4e4273edd0b53a1b1970cb2d81e598be745574f`, [main CI](https://github.com/OpenRGD/rgd-module-manager/actions/runs/51461367495) SUCCESS | Keep both original pins and closed ABIs. Source merge is not a human/operational admission. |
| [Core #86 return](https://github.com/OpenRGD/openrgd/issues/86) | Core main `f658019b4c2a31b56303629ac1ae46762e68553c` | C.2B principal comparison and identity/trust semantics; no current human authority. |
| [Core #87 — Independent Holder Proof](https://github.com/OpenRGD/openrgd/pull/87) | `77b433617e662402c4b16c1734f73ee9223f69f3`, [holder CI](https://github.com/OpenRGD/openrgd/actions/runs/51458647746), 5/5 workflow families, 11/11 jobs; 71 new methods | **Research input only.** New private TLS/challenge lab returns HOLDER_KEY_POSSESSION_ONLY; no current holder/person, appointment, authority or reusable proof. No repin, private helper import or operational adapter. |
| [PERIPH UOA-01–08 / A01–10](https://github.com/OpenRGD/rgd-periph/issues/2#issuecomment-8011837353) | main `a36c2d7c42b0bb3f4b2e4c78b42b999be0fac6cd`, #12 `bc898bf45f85ba5d77b0e0d9c34dff777a6f48e3` | Common semantic and negative review only. Preserve offline consumer, no live resource admission or new PERIPH milestone. |
| [OpenRGD Database IAM #19](https://github.com/OpenRGD/database/pull/19) | `a327f9bba7449e5f9ca17aab7605181546e0161a`, [RC3 review](https://github.com/OpenRGD/database/blob/a327f9bba7449e5f9ca17aab7605181546e0161a/candidates/IAM-001G.3/README.md), hosted 0/17, production HOLD | Catalog/configuration visibility and owner authority are not Manager installation rights. Request bounded owner review, not adoption or change. |

Prior [Manager return](https://github.com/OpenRGD/rgd-console/issues/19#issuecomment-8005047932), Core #86 and PERIPH return permit candidate design and isolated negative work. They do not approve a new operational admission profile. No new GO is inferred from the green #40 or #87. Manager is the software owner, Core coordinates identity/trust semantics and independently governed authorities, PERIPH remains the hardware owner, IAM provides only the identity/session facts within its separately admitted scope. Registry provenance and physical safety remain independent.

## 2. Decision IAS-01 — one experience, independent trust surface

Prefer a small independently provisioned operator client (first a local, human-paced terminal surface in a disposable lab, subject to owner review). It may later become an owner-approved dedicated UI or application with its own authenticated trust boundary. Do not select a provider, public origin, protocol, platform, executable location or production deployment in this document. The existing scripted CI operator is evidence of role separation, not a human confirmation interface.

The Console Modules workspace is the requester and observer. Its existing three-field reference is the only handoff, shown for a current PENDING review with the admitted fixture context. The operator opens the independently trusted client separately; it never learns its endpoint, instance, CA, trust root or credentials from the Console reference. No approval button in Console, embedded iframe, same-session proxy, raw bearer forwarding, new auth callback, deep link selecting a destination, or shared key. No new installer, generic RPC, permission database, cached ALLOW or journal.

```text
  Console requester             Independent operator             Manager owner
  workload channel              separately enrolled channel      policy / journal
        |                                |                              |
        |--- prepare exact request ------------------------------------>|
        |<-- PENDING review --------------------------------------------|
        |                                |                              |
        |-- display non-authorizing ref->|                              |
        |                                |-- describe + review -------->|
        |                                |<-- exact owner review -------|
        |                                |                              |
        |                          present exact intent                 |
        |                          independent confirmation             |
        |                                |-- approve exact reference -->|
        |                                |<-- owner decision ------------|
        |--- refresh review ------------------------------------------->|
        |<-- APPROVED or typed state -----------------------------------|
        |--- explicit submit ----------------------------------------->|
        |<-- QUEUED ----------------------------------------------------|
        |--- separate explicit run ----------------------------------->|
        |<-- RUNNING; later verified job/receipt -----------------------|
```

All human/holder/appointment/current-authority fields remain unverified in a disposable lab. Human pace or a typed confirmation is not proof of personal presence. Only the owner can admit an effect. The reference is not an approval, token, credential, policy or authority.

## 3. Decision IAS-02 — presentation and confirmation

### Console side (existing #40, unchanged)

- Read the verified review and display owner, target, scope, release, mode, digests, expiry, explicit build-script risk and pending/approved/consumed/expired/revoked/unknown status.
- Pass only the exact existing reference: job_id (32 lowercase hex), plan_sha256 and review_sha256 (sha256: followed by 64 lowercase hex). No URL, path, arbitrary method, human label or token. It is not secret authentication material but is correlatable; handle privately and do not put it in analytics or public URLs. Display/copy only, not a callback. Clipboard alteration is untrusted input.
- Keep owner approval, explicit submit, explicit run, actual job and historical receipt separate. The independent surface cannot operate the Console workload channel. Console polls/refreshes the existing owner interface and cannot manufacture a decision.
- When the review becomes unavailable, changed, expired or no longer PENDING, withhold the pending reference. Unknown is not revoked. Preserve read-only historical evidence only through #39's verified historical path. Do not repin on discovery.

### Proposed independent approval view (wireframe, not an implementation)

```text
INDEPENDENT APPROVAL                  ISOLATED LAB / NO REAL HUMAN ADMISSION

Trusted owner and channel            provisioned independently
Human identity / appointment         NOT VERIFIED
Holder / current authority           NOT VERIFIED
Requested operation                  Installation (not activation)
Release                              org.openrgd.calibration @ 0.2.0
Installation mode                    source_only | build (read-only)
Target / instance / prefix           exact values from owner
Scope / grant / catalog / policy     exact commitments
Source commit / descriptor           exact commitments
Original request / plan / review     exact digests
Job / review ID / deadline           exact owner values

Risk: build may execute source-controlled build scripts.
      Local installation does not establish provenance, safety or health.

[ ] I confirm the displayed exact plan.              initially unchecked
[ ] I consent to the build scripts.                  build only, unchecked
[ Leave without approval ]              [ Confirm this exact review ]
```

This is the desired lab interaction; the current branch adds no buttons. Show the full digests with accessible wrapping, explicit expiry in absolute time and a conservative remaining window; do not make truncation the only comparison. Show original owner labels, sanitized for presentation; do not silently substitute a friendly robot name for target identity. Prefer keyboard-accessible explicit confirmation, no default affirmative answer and no consent preselection. Dismissal means no approval, not a fabricated owner DENIED or CANCELLED. If an enrolled operator explicitly invokes existing install.revoke, label the resulting owner state REVOKED, not deletion or stopping a job.

For source_only, confirm_build_scripts is false; for build it must be explicitly true under both grant and owner policy. No mode or release selection by the approval client. The independent client must fetch its own operations.describe and install.review from the provisioned owner, verify exact role, scope, grant, mode, source/descriptor/target/instance/prefix, reply bindings, deadline and canonical digests, and match the supplied three-field reference. Keep the requested plan immutable. Reject mismatch before sending approval. Verify owner response; re-read state on uncertainty, never automatically retry. A reference does not extend the owner review lifetime (at most 300 seconds from preparation, bounded by grant expiry). Only the operator's independently enrolled direct role may use install.approve/revoke and permitted cancel/reconcile; no submit/run permission.

### Revoke, cancel, expiry and recovery UX

| Observation | Presentation and next step |
|---|---|
| PENDING | Independent review/confirmation may be requested within the existing lab scope; no submission before approval. |
| APPROVED | Owner decision recorded; Console may separately request submit then run where admitted. Not installation or proof of human identity. |
| REVOKED / EXPIRED before run | No effect; queued job stays queued on revoke. Cancel is distinct and only owner-permitted QUEUED cancellation. |
| Lost response / unavailable / conflict | Outcome unconfirmed; query original review/job with admitted read context. Never assume failure or success, never retry a write automatically. |
| New instance | Stop; independently reprovision. QUEUED requires identical plan/same job ID, fresh independent review and approval on new selected instance before run; no second submission. Existing Console queued-restart UX still unqualified. |
| RUNNING / RECOVERY_REQUIRED | No duplicate run or implied undo. Verify worker quiescence through owner procedure; independently permitted reconcile only. |
| SUCCEEDED / FAILED / INTERRUPTED / CANCELLED | Historical result; receipt only when verified by owner, not current integrity/health or physical permission. |

## 4. Decision IAS-03 — operational admission contract review (not a wire schema)

This is a list of propositions and ownership requirements. There is deliberately no proposed JSON schema, token format, policy evaluator, new owner method or route. An operational bridge must be versioned separately by the relevant owners. Retain Manager v0.1.0 closed messages and the read-only v0.1.0 service unchanged.

| Proposition | Responsible source / verifier | Current gap |
|---|---|---|
| Direct HUMAN, exact issuer and subject, configured authentication profile/client/audience, current session and assurance | Independently admitted identity provider and verifier; Core semantic compatibility, IAM owner review | No selected provider or actual human session in Console. |
| HUMAN_APPOINTMENT: independent binding issuer, exact original claim bytes and appointment record, role/resource/purpose/validity and withdrawal | Independent enrollment and appointment governance; Core comparison is declaration-only | Appointment owner and current verified mapping unresolved. |
| Current holder binding to exact session, presenting key, verifier, channel and intent; fresh step-up if required | Independently admitted holder verifier, Core comparison and owner current checks | #87 demonstrates key possession only in a private synthetic lab, no actual human or production consumption. |
| WORKLOAD_SERVICE for Console with separate identity, key, audience and session | Independently provisioned workload owner, Manager peer admission | Lab service certificate is not a human credential. No impersonation or first-observation enrollment. |
| Exact human-to-Manager operator peer mapping; certificate pins and current credential epoch | Manager and independent binding/appointment owner with Core semantics | NOT_REPRESENTABLE for a valid opaque URL issuer; even matching strings are not enrollment. |
| Scope, owner and resource, action, purpose, exact intent, mode, policy/binding revisions, validity and current denial evidence | Resource owner, independently qualified sources, trusted clock | Operational currentness/withdrawal propagation, custody and rotation unqualified. |
| One-shot explicit decision and separate effect admission | Manager owns plan/review/decision and policy checks; operator owns confirmation | Current owner ABI has direct peer lab grants only. No human admission or positive holder bridge. |
| Durable job/proofs/result and authorized historical access | Manager original JobJournal, installation engine and receipt | Keep #39 historical path; cross-credential/history transfer and retention need review. |
| Hardware resource lifecycle, capability and permission | PERIPH | Offline consumer only. No Manager grant implies hardware permission; PERIPH status/read grants cannot approve install. |

### Mapping alternatives for joint owner decision

Core principal-binding v0.1.0 permits opaque ASCII issuer and subject labels up to 512 characters. Manager v0.1.0 Principal restricts each to 1–96 characters matching its NAME pattern and additionally pins the certificate digest. The qualified #40 fixture reproduces the incompatibility. Do not normalize URLs/case, truncate or hash the identity into a local alias; do not copy email, role, robot ID or Life into the principal. Neither an exact string match nor possession of a service key proves a human appointment.

**Alternative A (preferred for review, not approved):** independently governed exact binding from original Core principal/appointment/current holder evidence to an owner-provisioned existing Manager operator identity, with unambiguous resolution, independent pin, explicit scope, validity and withdrawal. Manager selects and verifies the mapping, not the Console. Preserve the source identity and all evidence; no locally derived alias, TOFU, ambiguity or fallback. Reuse an existing admitted mapping system if the owners identify one.

**Alternative B:** separately version a Manager human-admission profile/extension that can carry the full owner-required typed principal/context bindings. Requires compatible transition, downgrade refusal, explicit negotiation, migration/rollback, schema and independent tests. Do not append fields to v0.1.0 or reinterpret existing Principal/Grant/Proof.

If neither is qualified, HOLD. No operational credential provisioning, positive authority adapter or new mapping record is implemented here.

### Current authority and holder limits

Core #87's independently pinned holder policy binds a credential epoch, session, peer certificate, verifier and owner-selected intent. Its separate key answers fresh nonces on a private connection and compares independent sources before/after. Only HOLDER_KEY_POSSESSION_ONLY is returned; all identity/holder/authority/grant flags remain false. No detached proof, replay, subsequent action validity or evidence of exclusive custody/human presence. It is not a substitute for Manager's independent operation review. Do not import its private test code as a runtime dependency.

Future owner acceptance must establish a current appointment and mapping, current status and exact holder/session/context, explicit user confirmation and separate owner effect admission. Verify at prepare/approve/submit and immediately at the durable RUNNING boundary (or equivalent owner boundary), with bounded qualified time, earliest applicable expiry and retained denial. The actual owner must serialize relevant local status/decision changes with effect admission, document the limits of remote revocation delay and fail closed on missing/conflicting/stale evidence. No claim that current Manager v0.1.0 already implements these operational checks. Rotation, loss and changed actor/credential pins require independent admission; no auto-transfer of historical jobs.

## 5. Decision IAS-04 — privacy and evidence

Persist no operator key, bearer, raw identity claim, provider subject/session, holder challenge, appointment body or policy secret in Console. Existing private non-authorizing intent and attempt markers only. Operational decision evidence and refusals belong to a protected owner audit with minimal exact references and required retention/disclosure rules reviewed by owners. No second grant store, generic audit service or public History authority. Digests correlate and are not anonymization. Keep UI errors redacted. Explicitly distinguish unavailable, disputed, denied, revoked and expired; old receipt is not a live health statement. No physical safety claim, implicit activation or raw hardware access.

## 6. Proposed acceptance matrix — IAS-B01–B16

These are future test obligations and design review checks, not new test results. A01–A10 and UOA-01–08 remain authoritative references. The only completed software evidence at this stage is the previously qualified exact #40/owner lab.

| ID | Test / acceptance criterion | Disposition |
|---|---|---|
| B01 | Exact #40 baseline, pinned Core/Manager/PERIPH and original closed ABI; no source or deployment change from design | Baseline PASS; design review only (A01/A08) |
| B02 | Independently trusted operator client, separate process/key and peer role; no Console or browser operator credential, no embedded authorization | Existing role lab PASS; human-paced surface not built |
| B03 | Accept only three-field reference, reject malformed/duplicate/extra fields, endpoint/path/command/credential injection; independently fetch exact owner review | Existing reference shape lab PASS; independent surface negative tests pending |
| B04 | Wrong owner/peer/role/target/instance/prefix/source/scope/grant/release/plan/review or substituted clipboard reference | Existing owner and Console negatives PASS in lab; dedicated surface parity pending |
| B05 | All review fields inspectable; explicit confirmation, no default yes, source_only false / build explicit true, decline sends no approval | Manager scripted consent lab PASS; actual gesture/accessibility pending |
| B06 | Review expiry at exclusive boundary, late approval and stale view/clock, changed scope/mode/plan mid-confirmation | Existing expiry/replay owner tests; new surface race/clock tests pending |
| B07 | Separate exact owner approval, submit, run; reject cross-role calls, never trigger run from approval | #40 and Manager lab PASS; repeat on future exact surface |
| B08 | Lost ACK/unavailable owner: same review/job queried, no automatic approval/submit/run replay | Existing #39 history and owner negatives; approval-surface lost response pending |
| B09 | Revocation before run, queued cancel vs revoke, no claimed stop or rollback of admitted RUNNING | #40 lab PASS; operational revocation race HOLD |
| B10 | Two restart historical read; withheld stale identity projection; queued restart fresh review same job/no second submit | #39/#40 historical recovery PASS; queued-restart workspace pending |
| B11 | Direct human/workload distinction, exact mapping, holder/session/appointment mismatch, spoofed/delegated/replayed or expired proof | Offline #40/Core #87 partial research evidence; real human admission HOLD |
| B12 | Status/holder/appointment withdrawal during approval, key rotation, conflicts, audit failure, qualified time, no implicit positive grant | Operational owner contract and atomic effect evidence HOLD |
| B13 | No cross-session or cross-owner permission; foreign robot/host/peripheral/release/mode/purpose; catalog access never install | Fixed-target lab partial; joint cross-domain admission HOLD |
| B14 | Redacted minimal UI/projection, no keys/raw claims/tokens/proofs in logs, independent audit/retention/dispute and history access | #40 synthetic projection PASS; operational privacy/retention HOLD |
| B15 | Preserve PERIPH offline consumer and seven schema blobs, no hardware action or concurrent same-prefix listener | Existing source guard PASS; live PERIPH/concurrency HOLD |
| B16 | Independent owner acceptance on versioned operational profile, actual browser/host custody, negative integration, rollback and separately approved release | HOLD |

## 7. Owner decisions requested (single Console register #19)

- **Manager (MOD):** review IAS-01–04, independent operator surface placement/custody and refetch/consent behavior against existing v0.1.0. Choose or reject mapping alternatives jointly with Core/appointment owner; name required independent inputs and future versioned admission profile, transaction boundaries, revocation/history/rotation/audit, queued restart and approval ACK ambiguity. Return exact files/revisions, permitted lab implementation scope and GO/CHANGE/HOLD. No source or ABI change requested by this document.
- **Core:** review #87 possession-only evidence against the exact operator intent and mapping; identify semantics, trusted independent binding/appointment/holder/currentness and time inputs, non-transferability, denial and recovery, admissible comparison version vs future operational contract. Confirm no Console alias, private proof consumption or provider selection. Return exact revisions and separate design/lab/operational dispositions.
- **PERIPH:** verify shared semantic/UI limits and non-transfer of permission; preserve UOA decisions and offline pin. No HW-01/E.3D/E.4 implementation or roadmap resumption. A written scope disposition is sufficient.
- **OpenRGD Database IAM:** clarify what a separately admitted existing identity provider/session can attest, what remains appointment/resource owner responsibility, and which hosted/production prerequisites remain HOLD. RC3 catalog/configuration scope is not installation permission. No new login, Supabase write, account, migration, key or integration requested.

## 8. Proposed sequence and disposition

Design-only review GO under previous returns. **Owner review remains open.** No new joint approval, actual human admission or operational endpoint is claimed. Preserve exact #40 code and all branches in draft. A separate disposable interactive operator prototype may be considered after owner review, reusing the existing role-separated ABI, with B01–B10/B14–B15 and applicable owner tests, no human identity claim. Positive real admission requires the versioned owner contract and B11–B16; no authorization by this document.

In parallel, CONSOLE-CONS-03 can prepare a source reconciliation audit of #32/#33/#37/#38/#39/#40 and obsolete Voice #3 while preserving all historical commits. Keep source consolidation separate from operational admission: the already qualified fixed-target lab and existing read-only Console may be candidates for isolated host QA only after separate maintainer approval, integrated regression, safe prefix separation and rollback evidence. Do not make completion of the full Core/PERIPH/IAM roadmap a prerequisite for a non-actuating isolated Console test. No merge, tag, rollout, physical test or Paky-01 action is authorized here.
