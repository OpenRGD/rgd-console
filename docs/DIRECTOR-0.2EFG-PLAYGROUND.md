# DIRECTOR-0.2E/F/G — Timeline, interactive preview and learning gallery

Draft candidate stacked on #28 at `0d46ff5935701347a64e5b2ca3e40fdf8cc1c93f`. Operator accepted the more compact workspace layout. All changes are confined to the Visual Studio UI and test/documentation files.

## 0.2E — Graphical sampled timeline

Two proportional lanes: functional state using the actual ring intent color, and admitted social gesture using a distinct graphical color. Width is the interval between returned sample timestamps, not an inferred gesture duration or proof of continuous output. Selection seeks the existing trace and pauses playback. Explicit sample chips preserve access to equal-time and final samples. Original table, slider, explanations, export and capped playback remain.

## 0.2F — Interactive adjacent preview

Compute the **whole** draft using the existing explicitly enabled local synthetic lab (no operational authentication claim), existing bounded request, pinned Python Director and strict response correlation. Display the selected returned frame with the shared eye/ring renderer in compact mode; selecting another already calculated step is instantaneous without additional Python execution. Manual calculation stays in the author tab. Optional automatic preview debounces draft changes by 500 ms only when the editor is visible and the lab is ready. There is no polling or auto retry. Edits/import/scope changes invalidate prior preview results, and abort/revision guards discard late results. Explicit Simulate still opens playback. Cancel stops the request and disables automatic preview. No changes to the lab gateway, worker or owner policy.

## 0.2G — Explore and learn

Third lab subtab, **Esplora**. The bundled file `apps/web/src/fixtures/visual-core-eye-pack.v01.json` is byte-for-byte the exact owner pack `packs/eyes/core-v0.1.json` at Visual #12 `1cd2d4ba5b86dba428a89e18b1e31317db82cc6b`, blob `fa803d7f79e5d20f5f2f7206add7c329405b0cfc`. CI verifies bytes and pin. 21 reference poses, 13 supported phases, seven social gestures, one reference-only recipe (input_accepted). Filter/search, compare actual recipes via the existing EyeScreen renderer, inspect label/duration/movement. Reference pose is not a composed state or measured output; off represents black pixels only. Supported entries append one explicit draft input, preserve previous steps and respect capacity. Social entries begin in an explicit idle sample, not a guarantee of admission; unsupported reference-only entry cannot be added. No automatic profile import, catalog mutation or deployment.

Three guided missions use existing lesson inputs. Starting one requires explicit replacement confirmation. Instructions explain how to inspect individual samples and compare results. Feedback checks only returned Director decisions/states (not a second rule engine), and is cleared when the draft is edited. No score, persistence or claims of emotion. Gallery remains usable when the lab is unavailable.

## Verification and limits

New unit tests cover trace geometry including final/equal-time samples, canonical gallery classification/reference-only boundary, invalid recipes and actual owner tutorial feedback. Existing CI plus hydrated Chromium regression checks trace seeking, cached/manual/automatic preview, gallery append, lesson replacement, feedback, mobile layout, previous draft/navigation and uniform-state regressions. Browser acceptance on the mini-PC remains separate. No new packages, API, owner pin, hardware, production networking or privileges. Integrate after review with #24; no independent merge or deployment.
