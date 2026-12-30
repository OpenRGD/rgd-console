# CORE-RGD-IMPORT-01A · Existing model review

[Core owner return](https://github.com/OpenRGD/openrgd/issues/94#issuecomment-8237181046) · [Console tracking](https://github.com/OpenRGD/rgd-console/issues/19) · [Core candidate](https://github.com/OpenRGD/openrgd/tree/6eab1ded1f336e7e4b881f933f30db6143df0f4b/contracts/foundation-consistency/nominal-view/v0.1.0)

**GO for isolated source review. CHANGE before promotion. HOLD for host rollout, migration, active revision, HAL and CAL.** This is a private, local comparison. Both Core and Console candidates need independent review. An installed instance remains on its original revision.

## Why preserve both views

The [RC #42 importer](https://github.com/OpenRGD/rgd-console/blob/9fddcfd5437645d09728981fbabc518bcce4c169/services/api/src/model_import.rs) projects topology from the description map. Earlier producers may split it between description and dynamics. Structural inspection may therefore coexist with zero stored links and joints. The [registry](../services/api/src/state.rs) returns the existing record for an identical archive. Repeating import cannot repair that record.

Keep the registry, archive, instance, bindings, selection and prior evidence intact. Run the pinned Core reader offline. Body can display a separate nominal preview for one selected unbound physical instance. No change to HTTP routes, Boot Manager, source import, `console.v1`, release locks, dependencies in installed images or robot state.

## Prepare a private report

Use an authorized, stable local snapshot and a trusted private working directory outside repositories and volumes. Keep the two original JSON response bodies byte-for-byte, after HTTP decompression. Save the single instance from `GET /api/v1/robots/{id}` and its model from `GET /api/v1/robots/{id}/model`. Confirm the instance association and the custody of the original ZIP independently. Never supply the workspace, a list of robots or a transformed ZIP.

Use a separate review environment with the existing canonical implementation from `OpenRGD/openrgd@afe1a831b950a4e6560f0285a0103fc4eaa343b7` and a trusted checkout of Core #98 at `6eab1ded1f336e7e4b881f933f30db6143df0f4b`. The [offline adapter](../scripts/review_registered_model.py) checks the three candidate files and asks Core to check its canonical implementation. No runtime download is involved.

```sh
python3 -B scripts/review_registered_model.py \
  --core "$CORE_REVIEW_CHECKOUT" \
  --robot "$PRIVATE_DIR/robot.json" \
  --stored-model "$PRIVATE_DIR/model.json" \
  --archive "$PRIVATE_DIR/original.zip" \
  --out "$PRIVATE_DIR/review.json"
```

The adapter uses Core's bounded regular-file reads, duplicate-key checks and stored-model comparison. It checks the derived short key, full SHA-256, format and instance reference, then rereads the inputs before creating a new private file (0600 on Linux). Keep inputs stable throughout. These checks do not provide a transactional snapshot or authentication. The report contains identifiers, source commitments and nominal geometry. Keep it private and remove it when review ends.

| Exit | Report | Consumer decision |
| --- | --- | --- |
| 0 | `INTERPRETED_NOMINAL` | Allow a local nominal preview after browser checks. |
| 2 | `PARTIAL` | Show declaration counts and missing evidence. Withhold the entire preview. |
| 2 | `WITHHELD` | Show the reason, including conflicts, unsupported layouts or absent description. No geometry. |
| 1 | Review failed | Stop. Check the original inputs, Core pins and output location. Never reuse an earlier report as a fallback. |

## Inspect in the candidate Console

Select the same instance and open **Body → Verifica archivio → Scegli rapporto JSON**. Use only a locally generated report under your custody. The browser accepts at most 256 KiB and repeats the two same-origin GETs with caching disabled. It compares both exact response hashes, the complete archive digest, model ID, stored counts, instance and Core revision. Even reformatting the JSON exports requires a fresh comparison. A change of instance invalidates the view. Closing the report drops the in-memory selection. There is no upload, registry write or local persistence of the report.

The report is unsigned. Hash equality binds inputs to a snapshot. It cannot attest who generated a report or protect against an edited report with matching input hashes. The browser validates the shape and units and reuses [nominalBody](../apps/web/src/lib/body-kinematics.ts) for the graph. Only Core interprets the source or assesses V1. Missing mass or bounds remain unknown. Revolute positions use radians, prismatic positions use metres and fixed joints have no position interval. Frame origins at mathematical zero grant no physical pose, capability or command. Visual assets, encoders, Evolution, calibration, Cognition and active-profile selection never receive the candidate view.

## Acceptance and outstanding evidence

The [model interop workflow](../.github/workflows/model-metadata-interop.yml) reuses the Core split fixture and actual Rust exports, including the minimal arm and incomplete transforms. The checks cover deterministic repeat, immutable inputs, exclusive output, mismatched digest suffixes, cross-instance selection, changed response bytes, unit conflicts and refusal to render partial or withheld reports.

For the reported private case, the isolated RC reconstruction yielded zero stored links and joints. The source review recovered eight links, seven joints, seven XYZ and seven RPY declarations. One fixed joint has no applicable position interval. V1 remains unverified. These results concern a separate reconstruction. Independent confirmation from the installed host is outstanding. Return only aggregate counts, equality and preservation results. Keep full digests, identifiers, private paths, responses, screenshots and ZIPs off the public trackers.

Source promotion still requires CI and owner review of legacy handling, provenance and loss. A migration or derived revision needs a separate decision and a recoverable prior state. [Core #96](https://github.com/OpenRGD/openrgd/pull/96) handles active-profile evidence independently. This view cannot establish activation.
