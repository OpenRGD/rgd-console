# VISUAL-0.3C.4C.4 — Expressive Studio UX polish & operator acceptance

Stacked on C.4C.3 `fb33a65b3806dede0a69957f4fd32ac31ac45524`, accepted six jobs incl. actual HTTP/custom worker and Chromium. Preserve both owner pins, worker, protocol, data validation and operational boundaries. Research only.

## Polish

Preview before Mixer, compact header with explicit synthetic badge, meaningful empty state, larger eye area with compact functional ring strip (same EyeScreen and ring, no extra CSS motion). Keyboard focus, mobile control targets and responsive columns. Per-sample numerical details and event timeline collapsed; digest/source pin in diagnostics. Prominent play and calculate; playback at the last frame restarts from zero, no new requests. Memoize common comparison payload and event markers, memoized shared output for stable static frames. No claimed FPS benchmark. Last successful end-to-end client calculation duration displayed (includes request, validation and comparison; not engine-only latency). Cancel an in-flight calculation explicitly, fence late responses and retain previous valid frame/draft. No autosave or network on slider moves. Browser reduced-motion guard preserved.

## Operator acceptance (manual, not yet performed)

Run only the existing isolated lab on loopback 3111 using the exact reviewed Console tree and both existing Visual pins. Keep production 8088 and RC 8188 unchanged. On the same browser visit /visual-effects -> Laboratorio -> 4 · Ritmo.
1. Load Natural. Confirm eyes visible before Mixer, ring legible and no overflow on desktop/mobile.
2. Select Minimal, Attentive, Expressive; compare at the same time. Play at 1x and 0.5x; seek, pause, restart from last frame. No new requests on playback.
3. Adjust Vivacità and Respiro, calculate custom, measure UI roundtrip and elapsed task time; old result remains until validated. Cancel/retry, reset, import/export. Check Natural unchanged and no live hardware.
4. Switch scenario, tab, and reduced-motion setting; ensure no stale or auto-play.
5. Record subjective readability and perceptual differences separately from CI. Target: create first custom profile in under one minute, not a measured achievement.

No release deployment, operator result or hardware claim. Source consolidation may merge this stacked visual-only candidate into the shared Console RC after CI. Promotion of entire #24 to main is a separate release decision because it includes unrelated CAL/Manager/Workspace changes and host/operator acceptance. Main of Visual can contain its review-only B/C source lanes independently.
