# CORE-RGD-IMPORT-01A · Existing model review

[Core owner return](https://github.com/OpenRGD/openrgd/issues/94#issuecomment-8237181046) · [Console tracking](https://github.com/OpenRGD/rgd-console/issues/19) · [Core candidate](https://github.com/OpenRGD/openrgd/tree/6eab1ded1f336e7e4b881f933f30db6143df0f4b/contracts/foundation-consistency/nominal-view/v0.1.0)

**01B · GO for the isolated consumer. Candidate source integration requires green final checks and maintainer acceptance. HOLD for host rollout, migration, active revision, HAL and CAL.** The installed instance stays on its original revision. The dated evidence below distinguishes the original 01A reconstruction from the host comparison.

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

For the reported private case, the initial isolated RC reconstruction yielded zero stored links and joints. The source review recovered eight links, seven joints, seven XYZ and seven RPY declarations. One fixed joint has no applicable position interval. V1 remains unverified. Return only aggregate counts, equality and preservation results. Keep full digests, identifiers, private paths, responses, screenshots and ZIPs off the public trackers.

## 01B · Source and consumer decision · 2027-01-01

The [first Fedora comparison](https://github.com/OpenRGD/openrgd/issues/94#issuecomment-8238714741) matched the model response. A subsequent operator run on [RC #42](https://github.com/OpenRGD/rgd-console/tree/9fddcfd5437645d09728981fbabc518bcce4c169) also read the installed archive and workspace through the read-only volume. It reported one matching instance, full archive equality, unchanged inputs and the same nominal counts. This closes the host **comparison**. The browser checks below used an isolated registry. No candidate web build has been qualified on that installation.

The pinned [Core reader](https://github.com/OpenRGD/openrgd/tree/6eab1ded1f336e7e4b881f933f30db6143df0f4b/contracts/foundation-consistency/nominal-view/v0.1.0) remains the sole source interpreter. Continue using the same offline adapter and report version. A nominal report produced by [01A](https://github.com/OpenRGD/rgd-console/tree/1dfed95dfcd1912a103e4688625c22471fb5941f) gave identical bytes when regenerated on the same local inputs. An old report must still pass every current check.

- Body shows the stored name and the optional source label separately. A label never updates a model, instance or selection. The browser checks the existing model contract and the shape of the label and identifiers before rendering.
- The adapter previously discarded a whole diagnostic when Core qualified it with a vector field. Preserve the category alone. The Rust export regression now checks both `GEOMETRY_CONFLICT` and `INVALID_VECTOR` with no geometry, private paths or diagnostic payload. A conflict stays blocked.
- The local Chromium run covered the standalone change and the combined source with [#43](https://github.com/OpenRGD/rgd-console/tree/6d9c491ce97ac136a9ce09f6e560143800b46e07) and #42. At widths of 1440 and 390 pixels, legacy and modern complete inputs rendered. Missing frames, a conflicting legacy declaration, a partial V1 reference and a changed V1 copy had no preview. Wrong-instance and changed-response reports were refused. Selection changes discarded late responses. Close and reload cleared the preview. The review issued only GET requests and preserved workspace and archive bytes.

Before any host change, resolve the build's Next.js dependency warning separately and review the exact integrated artifact. A migration or derived revision needs a separate decision and a recoverable prior state. [Core #96](https://github.com/OpenRGD/openrgd/pull/96) handles active-profile evidence independently. This view cannot establish activation.

## 01C · Source integration and existing Fedora lab · 2027-01-01

Core [#98](https://github.com/OpenRGD/openrgd/pull/98) landed at [2537295a](https://github.com/OpenRGD/openrgd/commit/2537295a4e45c49cb8ba1a6d3b05f65ab861a5d5). Its tree matches the tested head. Keep the 01B reader and report format. The web build now uses Next.js 16.5.3, PostCSS 8.5.35 and Ajv 8.21.0. EVOL installs the same manifest as the browser. The PERIPH check verifies both installed validator versions against the manifest and the browser pin. The seven schema blobs, owner revisions, offline transport and inactive legacy domain are unchanged.

[Console #43](https://github.com/OpenRGD/rgd-console/pull/43) is a separate UX decision. Exercise its composition with the integrated web source before selecting it. Neither branch requires a new instance, a change to the API, a new archive or a Boot migration.

1. For the existing RC lab, confirm the local project, loopback gateway, container revisions and shared volume with its read-only Boot mount. Recheck the unique association, original archive, exact responses and unchanged workspace against the private operator evidence. Stop on drift or missing evidence. Fresh-install and reset procedures are inapplicable here.
2. Before any separately approved rollout, identify the exact web image and preserve the previous image by immutable ID. Confirm recovery of the existing data and capture the current service and volume identities privately. A source SHA alone cannot identify a built image. The build resolves transitive dependencies at installation, so verify the resolved versions and audit again on the selected build.
3. Limit a later rollout to the web service. Verify the gateway, unchanged API, Boot and volumes, then repeat the same-instance review and close it. Recheck the stored counts and input bytes. On mismatch, stop and restore only the prior web image. Preserve the data for investigation. Keep the report private. This comparison cannot attest physical state, integrity of a legacy source or active revision.
