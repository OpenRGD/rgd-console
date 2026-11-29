# DIRECTOR-0.2B — Sequence Authoring / guided expression laboratory

**Candidate, offline, synthetic only.** Layer above Console #25 (92d4781221d65735d95a603aa10108943a499f43) and the owner Director #12 (1cd2d4ba5b86dba428a89e18b1e31317db82cc6b). The lesson builder never implements the Director's arbitration, TTLs, gesture compatibility matrix, or renderer. No change to owner, API, devices, RI, Core, Voice or production Console. Reconcile into #24 only after review.

## Learn by doing

Start with **Inizia a giocare · Sequenze** from the Visual Studio navigation. Choose the declared robot scope before editing.

- **Il primo saluto:** change a gesture, observe the functional states and compare the resulting trace.
- **Un imprevisto!:** interrupt a friendly gesture, repeat the same request, then ask a new one.
- **Il tempo conta:** advance the clock without refreshing source samples; compare expiry and recovery.

The cards are inputs, not computed scenes. Each step has a delay from the previous sample in seconds (stored as integer ms), a phase, a gesture request and gaze preset. Add, duplicate, reorder, delete, or start empty. When reordered, delays stay with slots; a new first step must be time zero and cannot repeat a previous sample. A replay request needs a previous new request. Invalid edits remain editable but cannot be exported as input. The advanced controls expose sample/new/repeat/missing modes for Voice, microphone and gaze, explicit fictional capture/playback flags, independent display/link and gaze coordinates. Repeating preserves original timestamp or absence. New phase selection suggests explicit synthetic capture/playback/microphone defaults, not measured data. No guessed session/turn identity or sensor evidence.

## Three file roles

- **.draft.json:** Console-local candidate authoring project; explicit save/open, no autosave; same robot scope, 1–32 steps, title and bounded parameters; no runtime authority. Switching scopes discards in-memory edits after the existing confirmation.
- **.input.json:** exact existing Director-step array, new random synthetic session ID per export, sequence and monotonic timestamps, null direct gesture, explicit requests. New gesture IDs are deterministic and unique within that session; replay copies previous request. No extra keys. Delay limits (0 first, 1–10000 ms others) deliberately narrower than the owner contract; input <=256 KiB.
- **.result.json:** only the actual owner Python CLI output, viewed in Expression Timeline Studio. Importer explains a valid other-scope result, input-versus-result mix-up, or draft-versus-result mix-up without weakening scope guards. Never pass result back as live input.

## Run a custom sequence

Save or download the input. In the pinned Visual owner checkout, specify its actual file path. Example when the file is in that checkout:

```bash
python3 scripts/expression_director_preview.py --input director-sequence.input.json > director-sequence.result.json
```

Import the result in Timeline Studio and play/pause/seek as in 0.2A. This release does not execute Python in the browser or provide an execution endpoint. The manual processing step is explicit; a separately reviewed local simulation bridge is a possible later improvement.

## Validation / QA

- Node regression tests for draft shape, scope, bounds, explicit sample semantics, request identity, invalid drafts, file-role diagnostics.
- Existing pinned consumer interop plus new roundtrip: export all three lesson inputs with the same TS library used by UI, invoke actual owner Python CLI, parse the actual full result, assert key transitions; an additional customized case exercises missing capture, disabled display and link loss. No hardware. A generic reference demo generator uses the same owner pin; its output must be checked against regenerated traces before bundling.
- Browser QA remains separate: open each lesson, edit/reorder/save/reopen, validate intentionally invalid rows, export/process/import, play and scope mismatch. Review navigation and beginner usability.
- No merge, deployment or contract promotion. No edits to the integrated RC branch or physical robot.
