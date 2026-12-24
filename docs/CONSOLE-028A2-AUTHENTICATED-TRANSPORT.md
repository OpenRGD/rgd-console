# CONSOLE-028A.2 — Authenticated Transport & Full Native Browser Acceptance

Candidate qualification against consolidated Console main `3bf52597667787c6eaca660c0df6b99c1b8a9ca8` (10/10 post-merge workflows), Manager [#7](https://github.com/OpenRGD/rgd-module-manager/pull/7) `ec27868ce1143d1398aa807586ba26e11cc67ec8` and its [owner runbook](https://github.com/OpenRGD/rgd-module-manager/blob/ec27868ce1143d1398aa807586ba26e11cc67ec8/docs/EXT-01C5B2B.md). Owner CI [50685608318](https://github.com/OpenRGD/rgd-module-manager/actions/runs/50685608318) passed. This is a new Console acceptance gate, not permission to deploy or mutate.

## One protocol, one owner

Keep the existing native Modules component, /manager-api, strict Rust consumer, owner transport and Core ABI. No parallel HTTP service, registry, installer, policy or credential in browser code. The owner-side relay runs under the Console service UID and exposes the same private Unix socket. It authenticates to the Manager across TLS 1.3 with exact leaf and instance binding. The owner permits only description, inventory, paged job summaries and passive lifecycle. Only the owner can provision a preview source; the standalone CLI exposes legacy discovery, explicitly non-installable in this read profile.

## Actual qualification topology

Three disposable containers on one private loopback-only network namespace: Manager 24001, Console 24002 (native standalone Next.js, original Rust CLI and owner relay), Chromium 24003. No published ports, host networking, device or Docker socket mounts, shared writable state or production credential. Owner and relay receive different ephemeral identities from the existing owner fixture. Manager owns a new private prefix and journal; the Console/browser cannot see it. All staged code mounts are read-only. Same-UID local Unix trust and exact peer mTLS are service identities, not individual operator authentication. The owner runbook defines the remaining limitations.

Use exact owner source `ec27868ce1143d1398aa807586ba26e11cc67ec8`, integrated Core `b06d556291883006d530590a12663059c510184e`, reviewed Registry preview `5cc9c83b5b496b570124407df4a16655348eb5c6`, and deployed-code Registry legacy `0268b3748042d04fd3561553616388368881e04a` only for this qualification. Check all six Core schema blobs against the retained Console pin manifest. Do not silently repin installed software or historical 028A.1 workflows. Python image digest matches the owner fixture; Playwright package and browser image version are 1.56.1 (image content ID/digest recorded per run, not a hermetic supply-chain claim).

## Required evidence

- Actual built native HTTP route and rendered Modules browser, exact Calibration 0.2.0, passive independent lifecycle, no install controls.
- Seventeen real disposable journal entries submitted through owner APIs, 16 cancelled and one queued. Browser pages both directions; verify exact projected fields and no raw policy/plan/path/credentials. No run/apply.
- Unavailable preview, injected/duplicate parameters, foreign Host/Origin/fetch-site, prohibited POST/HEAD. Existing owner negative credential/role tests remain authoritative; this browser test does not reimplement TLS.
- Same browser session: owner stop, replacement while relay remains fenced, explicit rebind to trusted launch instance, reject old instance and cursor, fresh view. After stopping both processes, show unavailable, not legacy. Only explicit Next opt-out and restart selects existing legacy UI; no simulated operational legacy backend or prefix migration.
- Byte-identical owner journal, queued job still queued, both cooperative writer locks released, no installed module directory. Cleanup only the three disposable containers and temporary inputs.

Run by the new dedicated CI against the exact candidate. Existing Docker/host deployment configuration, current RC/production and runtime code remain unchanged. Actual operational prefix inventory, service credential provisioning, full operational deployment/cutover/rollback and separate mutation/operator approval ABI remain HOLD. No test on Paky-01 requested. The isolated test's backend opt-out is not a real robot rollback.
