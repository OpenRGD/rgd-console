# CONSOLE-028A.1 — Autonomous Module Manager / local consumer bridge

Candidate based on integrated #24 `f33d5f195487ee1e9fcf3c9460b364bd4e72ea1d` (10/10 workflow families PASS). Core #36 `9c313230fd16ab660f5d191d2379494cd1f706fc`, Manager #5 `acd89eb774e0223ce82df487902918bf9f06294b`, existing locked Rust client and Registry pins unchanged.

## Functional slice

The existing Modules route selects a backend explicitly via a server-only setting. With no setting, it keeps the original Module Agent UI; with `CONSOLE_MANAGER_BRIDGE=local-readonly-v1`, it shows the autonomous inventory, exact release details and independent lifecycle states, and a cursor-paged durable job journal. The bridge invokes the existing Rust consumer with fixed read-only requests; no browser-supplied executable, socket, UID, arbitrary ABI request, path, command, plan, grant or mutation. Only a fixed projection is returned. A missing or invalid autonomous service is unavailable, never a fallback to legacy. The Manager owns installation/lifecycle and the Registry owns distribution. Legacy CAL-specific endpoints and Overview are not silently reinterpreted or repinned.

Preview, if explicitly supplied by the actual owner service, is a separate authenticated as-of source; not installable. Catalog state, local integrity, activation, execution and health remain distinct. The projection is not a new registry/ABI, identity, physical status or authority.

## Local qualification topology only

Linux non-root single trusted UID; actual owner service and native Next server share the UID, private 0700 directory and 0600 socket. Rust verifies peer credentials and exact Core schemas. Build and launch the existing pinned Rust client and owner service following their reviewed runbooks; use a **new disposable prefix/journal** in tests. No operational prefix, device, host mount, Docker socket or existing services. Bind the native Next server to **127.0.0.1 only** (not the existing Docker gateway), with server-only variables:
- `CONSOLE_MANAGER_BRIDGE=local-readonly-v1`
- `CONSOLE_MANAGER_CLIENT=/absolute/path/to/openrgd-console-manager-client`
- `CONSOLE_MANAGER_SOCKET=/absolute/private/manager.sock`
- `CONSOLE_MANAGER_ORIGIN=http://127.0.0.1:<port>`
- `HOSTNAME=127.0.0.1` and matching `PORT` when launching standalone server.

No new public port or configuration in Compose; operator must explicitly provision the environment and local bind. The bridge checks exact Host/Origin/fetch-site, no CORS, GET only, fixed bounded queries, bounded subprocess stdout and timeout, one in-flight request per web process. This is a trusted same-UID local test, **not human authentication or a cross-UID/container security boundary**. Do not reverse-proxy the enabled endpoint or expose the native server on a non-loopback interface. Child environment is restricted; no stderr/raw errors or owner paths sent to browser. Service-instance correlation rejects restarted-service job/lifecycle reads; the owner journal's pagination is not an immutable snapshot. Local process resource limits are not a service-wide DoS proof.

## Acceptance and next gates

Real pinned owner service + existing compiled Rust client + actual Next HTTP and browser qualification in CI with disposable synthetic prefix and signed preview fixture. Compare journal bytes, no install/execute; owner errors, restart fencing, explicit-source refusal, malformed/foreign requests and disabled legacy mode. Existing standard/RC Docker paths unchanged; full CI required. Browser/manual operator acceptance batched after functional increment; no deployment. 

028A.2: jointly review an authenticated cross-container/host service identity and transport, explicitly chosen backend, actual prefix custody and no two installers. 028A.3: owner mutation/approval ABI and durable execution/recovery with no implicit retry; actual CAL and independent second-module admission. 028A.4: common discovery, dependency plan preview and workflows for exact approved release; module-specific Studio capabilities remain owner-declared, never arbitrary executable frontend plugins. Keep historical manual QA and rollback open; no merge to main or hardware activation.
