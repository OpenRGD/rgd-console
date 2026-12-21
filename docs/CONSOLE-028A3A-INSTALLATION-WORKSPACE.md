# CONSOLE-028A.3A — Installation request & operation workspace

Stacked on Console #32 `854cfc76bfa34959191855379003b22c091dc280` (2/2 workflow families PASS), based on consolidated main `3bf52597667787c6eaca660c0df6b99c1b8a9ca8`. Manager #7 `ec27868ce1143d1398aa807586ba26e11cc67ec8` still exposes only an authenticated read profile. [Owner request for EXT-01C.6](https://github.com/OpenRGD/rgd-module-manager/pull/7#issuecomment-7928724551). No owner mutation ABI, operator principal or operational prefix is admitted.

## Implemented durable consumer UX

Reuse Modules and its actual inventory/lifecycle/job endpoints. Selected exact legacy release with absent software, unknown integrity and no reported recovery may prepare a non-authorizing request in source_only or build mode. The local view does not assert installation eligibility, compatibility or approval. Preview/withdrawn/revoked/ambiguous/installed state cannot enter this preparation path. Re-read the actual Manager inventory and exact lifecycle before export; refuse changed service instance, source commitment or release declaration. Abort asynchronous export on selection/route changes. No local persistence, job or new endpoint. Build mode has a distinct warning; no client policy or consent token is generated.

The downloaded bytes match the existing owner **local candidate** `openrgd.legacy-install-request.v0.1-candidate` consumed by `InstallationEngine.request_from_bytes` (module-level function in installation.py). They include only the exact release, mode and grants_authority:false. They are not a plan, approval, submission, host binding or remote protocol. The actual owner must provision trusted policy, derive a fresh plan, authenticate and authorize an operator before any mutation. A matching request does not reserve anything, bypass queued jobs or qualify a build. No apply/run or installer UI shortcut.

Job monitor consumes the real journal, retains explicit cursor paging, adds refresh within the selected page and readable independent job outcomes (queued vs running, verified historical receipt vs current integrity, interrupted/recovery-required). No fake percentage, optimistic state, automatic retry or second journal.

## Evidence

Unit tests exercise exact request shape, state/source/identity/digest rejection, refresh fencing and job semantics. Extend #32's actual Next/Chromium/mTLS test to export both request files, refresh a real job page and reject export with disconnected Manager. The test harness passes the downloaded bytes to the actual pinned Manager parser and read-only prepare using independent disposable owner policy. It checks request SHA, exact mode/build boundary and grants_authority:false, retains all 17 prior fixture jobs and final journal byte equality, and does not submit/run/apply. Existing legacy mode, bridge server, Rust client, owner runtime and deployment untouched.

## Owner-dependent 028A.3B

After exact owner handoff: discover allowed operations, consume owner-derived versioned exact plan and approval context, implement review and explicit confirmation with scope/expiry, authorized idempotent submission, job monitoring, explicit run/cancel/reconcile as admitted. No automatic fallback or installation of preview locks; independent activation/start permissions. Keep install source vs build policy distinct. Real end-to-end installation in a private prefix and failure/restart/recovery qualification precede operational cutover. No production credential, host build, new service or user authentication invented here.
