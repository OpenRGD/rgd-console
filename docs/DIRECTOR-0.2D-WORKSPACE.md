# DIRECTOR-0.2D — Visual Studio workspace navigation

Candidate above Console #27 at `0b17e368b7565af333d6ce3ba249ba278b7640b1`. Operator reports the 0.2C.1 fix works locally; prior isolated browser/HTTP CI succeeded. This change is a layout and interaction refactor, not a new rendering or simulation policy.

## Workspace

Five primary accessible tabs, with active styling, roving focus, arrow/Home/End navigation and responsive wrapping: **Laboratorio** (default), **Scene e regole**, **Editor occhi**, **Catalogo**, **Diagnostica**. Shared profile scope at the top, compact persistent navigation while scrolling. Same route /visual-effects; no new API or lab route, no URL-dependent reset.

- Laboratorio: Costruisci and Riproduci are separate views. A successful simulation opens the result tab automatically; if the user has moved elsewhere, the result is retained without jumping away or playing invisibly. Leaving playback pauses it; returning preserves the frame. Edits still invalidate all previous traces, including demos/imports.
- Compact author: scrollable step list (phase, requested gesture, relative time), one selected editable step. Add/duplicate/move/delete select a useful step. Advanced fields, uniform-state experiment, guidance, save/open/export and lessons retained. No edits merely from navigation.
- Scene/profile controls, expression editor, catalog snapshot reader, composition preview and status report reader retain their prior responsibilities. Diagnostics separates composition and device reports. No second device control path.
- Panels stay mounted while hidden to preserve in-memory profile, sequence, eye draft and imported snapshots. Scope changes retain the original explicit confirmation/reset boundary. Reload still requires exported drafts; no new persistence.
- Result trace table scrolls within a bounded panel; the lab no longer exposes an unusable link to the blocked Modules page.

## Acceptance

Run dedicated lab build, real HTTP and Chromium browser regression. Verify active and hidden panels, keyboard navigation, compact step selection and edits, draft preservation, automatic result transition, hidden playback pause, uniform-state and stale-demo corrections, mobile layout, and no new authority. Local Firefox acceptance remains separate. No change to owner pin, gateway, worker, production Console, Docker networks, catalog authority or hardware. Coordinate inclusion into integrated #24 after review.
