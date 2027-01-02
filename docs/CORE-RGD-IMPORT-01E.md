# 01E · Persistent nominal review for Body

Candidate for [Core #94](https://github.com/OpenRGD/openrgd/issues/94), building on
[Console #44](https://github.com/OpenRGD/rgd-console/commit/4c8b8b1e2332bb15afce02882ed95a29f7bd30c9)
and the [Core #104 offline check](https://github.com/OpenRGD/openrgd/blob/8b910fc8affa3b7a532d9d865047128504257d3f/tools/check_nominal_import.py).
Opt-in, local, read-only and off by default. No host rollout, registry conversion or new authority.
The [manual comparison](CORE-RGD-IMPORT-01A.md) remains available.

## User path

Select the existing unbound physical instance. **Body → Verifica archivio** opens the host's
review if one has been provisioned and passes the checks below. Each opening performs fresh
reads. The selector and viewport are scoped to this comparison. Closing clears the in-memory
view. Reloading and returning to the tab rechecks the host attachment. Manual comparisons stay
in browser memory and cannot overwrite the host file.

The normal model summary shows the original counts. For an older split source these may
both be zero. A declaration on this tab does not become an encoder, measured frame, mesh,
calibration, activation or Boot selection. The original source SHA, stored model key, associated
instance, names, drafts and history are untouched. Reimport would return the existing projection.

## Offline preparation

Use a trusted workstation and stable local copies as described for 01A. Verify custody of
the original ZIP, exact GET response bodies, unique association and stable backup first.
Use a new private directory outside the Console volume and all repositories. Keep the
existing manual report private. This candidate regenerates a separately selected copy from
the source, never accepting a submitted report as evidence of its own provenance.

With the above Core checkout and its Python dependencies in a review environment, run from
the Console repository. The command keeps stdout private. It contains the file digest.

```sh
umask 077
mkdir -m 700 "$PRIVATE/attachment"
PYTHONPATH="$CORE/src" python3 -B scripts/stage_nominal_review.py \
  --core "$CORE" --robot "$PRIVATE/robot.json" --stored-model "$PRIVATE/model.json" \
  --archive "$PRIVATE/original.zip" --out "$PRIVATE/attachment/review.json"
```

- **Historical recovery** requires the old empty stored projection, matching full archive, complete
  Core interpretation and successful readback of all supported declarations under current keys.
  No fabricated producer. The display label stays separate. Record the original integrity state.
- **Current producer** also requires `--original "$PRIVATE/source.urdf"` or the original USDA.
  Preserve the name used at import. Require a byte match against both freshly generated documents,
  without enrichment. Reject disagreeing existing links, joints, masses, axes, transforms or limits.
  The v1 registry has angular slots. The detached view carries metres for prismatic positions and
  radians for revolute positions. Fixed and continuous intervals stay inapplicable. The minimal
  USDA example has missing frame evidence and cannot be staged.
- **Both** require the same pinned #98 reader, existing canonical implementation and separate
  pinned offline check. The output reuses the bounded 01A representation. It is unsigned.
  Missing or partial inputs stop preparation. Publication links a fully written file without
  replacement and syncs the private directory. Identical retries verify the existing bytes.
  Resolve drift with a separate review in a new directory. No repair or in-place rewrite.

## Optional API provision and removal

For a separately authorized **isolated loopback** deployment, mount only the approved file
read-only for the API process, outside the data volume. Give its UID read access to that file
only. Keep the staging directory and backup private. Never expose a home directory, backup,
source tree, container socket or writable mount. Supply the following two settings together
through trusted host configuration. A browser cannot choose them.

| API environment | Selection |
|---|---|
| CONSOLE_NOMINAL_REVIEW_FILE | Absolute API-local path of the dedicated read-only file |
| CONSOLE_NOMINAL_REVIEW_SHA256 | Independently retained sha256-prefixed digest from the approved offline result |

The API checks the pin on every open. The deployment owner is responsible for a stable
read-only mount and the trustworthiness of the pin. An attacker controlling both can replace
both. One attachment and one matching registered instance are supported per deployment.
The API returns only the reduced review, which includes private identifiers, commitments
and geometry. Any reader with access to the local API can potentially read it. Same-origin
and custom-header checks constrain browser requests and provide no operator authentication.
Keep this feature off for shared or network-exposed services. No attachment appears in the
default Compose services, build context or public examples.

GET `/api/v1/robots/{id}/nominal-review` requires the Console header with value
`nominal-review.v1` under `X-OpenRGD-Console`. Responses are private and non-cacheable.
The server checks the selected file, format, declared scope, current archive bytes and the
unique instance and model in both the registry and on-disk workspace against the exact
response hashes. The client rechecks both GETs, the typed projection and the nominal graph.
This is a snapshot on open. It cannot provide continuous attestation.

| Outcome | UI behaviour |
|---|---|
| 200 | Display only after the client comparisons succeed. |
| 204 or old API 404 | Offer manual comparison. |
| Disabled by access rules, incomplete settings, mismatch, changed bytes, duplicate association, timeout, malformed report | Clear previous geometry. Show a suspended preview. Never substitute stale evidence. |

To withdraw the attachment, remove both settings and the mount and restart the isolated
API with its original configuration. Reopen Body, confirm the manual path and compare the
prior workspace and ZIP bytes. A host update also needs a separate image rollback plan for
the API and frontend. The earlier web-only backup does not cover an API change. No such
change is part of this source review.

## Reproduction

The model metadata workflow keeps the existing consumer pins, and checks out #104 separately
for [offline staging and real loopback tests](../scripts/check_persistent_review.py). Use
a local test checkout with Python, pytest, Cargo and Node. The tests create their own temporary
workspaces and exercise real HTTP routes. No Docker or robot is needed for this subset.

```sh
cargo build --manifest-path services/api/Cargo.toml
PYTHONPATH="$CORE/tests:$CORE/src" python3 -m pytest -q scripts/check_persistent_review.py
```

Local acceptance also exercised a production frontend against the loopback API using Chromium
at 1440 and 390 pixels. The private legacy archive and current minimal URDF were reviewed
in separate disposable registries. Both reopened after reload, displayed the selectable frame
tree with WebGL and rejected stale response commitments. The legacy case reproduced stored
0/0 and recovered 8/7. No private inputs, digests or identifiers are included here.
