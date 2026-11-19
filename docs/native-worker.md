# Native PowerPoint worker

Sparks creates and edits native PPTX files in an isolated Python container, then renders them in the browser using `@aiden0z/pptx-renderer`. The native worker does not convert slides through PDF or produce raster previews. Explicit visual review captures the browser renderer; ordinary builds do not launch a browser.

## Build and execution

```sh
CONTAINER_ENGINE=docker npm run build:office
```

The default image is `localhost/sparks-native-worker:1`. `CONTAINER_ENGINE=podman` uses the same build script with Podman. An operator may set `DOCUMENT_WORKER_IMAGE` to a reviewed image. Builds stage only hash-checked helper files and fonts, install the pinned Python dependencies and make no upstream source downloads.

Runtime dependencies are python-pptx 1.0.2 and Pillow 11.3.0, with their required transitive dependencies. The image has no LibreOffice, Poppler, python-docx, openpyxl or pytest. `npm run build:office:test` builds a separate `:test` target with pytest 8.4.2 for Python regression checks; it is not the production image.

Jobs run as UID/GID 1000 without network, capabilities, host bind mounts, credentials or a container-engine socket. A bounded temporary volume holds staged input/output. The host verifies native packages, inventories, fingerprints and worker output before committing a new revision. Fitting diagnostics return to the controlled repair flow; native edits do not invoke a converter.

## Required upstream helpers

`vendor/hermes-pptx` contains exactly three MIT-licensed, hash-pinned helper modules from Nous Research's Hermes repository: native slide creation, targeted editing and template token filling. Their source commit/hashes and both applicable MIT notices are retained in `source.json`, `LICENSE` and `LICENSE-repository`. The full Hermes agent, Office skill, Word/Excel helpers, renderer and experiment harness are not included.

Native style/layout recipes, fitting, semantic frameworks and object editing are Sparks code. The upstream helpers remain runtime dependencies rather than being described as an experiment or hidden from attribution.

## Native style guidance

The registered document-design skill provides progressive guidance; native templates and canvas composition code provide layout primitives. Pinned fonts and notices live in `src/worker/office/resources/fonts`, and the active template catalogue lives beside them. These remaining resources are used by the application; they are not standalone experiment packages.

## Browser rendering and charts

The PowerPoint viewer uses aiden0z to render native slide content. Its native chart support uses ECharts; Sparks also uses the same ECharts core instance to redraw chart canvases at the settled zoom resolution. ECharts is confined to the PowerPoint viewer bundle. Web and workbook charts use the shared TanStack renderer; Recharts remains for historical web-source compatibility.

The build collects the renderer, ECharts/NOTICE, zrender and geometry/decompressor notices into `presentation-renderer-notices.txt`. Do not remove them while those components ship. Stored historical PNG previews/files remain readable; removing the old conversion implementation does not rewrite saved revisions or require deleting old outputs.

## Verification and rollout

Use the native integration tests under `tests/integration/presentation-*.test.mjs` with the approved worker image and built browser assets. They cover native create/edit/preservation and explicit browser rendering. Template Python regressions remain in `src/worker/office/resources/test_presentation_templates.py`; run them only with the test target and staged synthetic inputs.

An existing deployment may still pin an older worker image. Build and select the trimmed runtime image as part of its next supervised rollout, retaining the old image for rollback. Do not purge image caches or user files as part of source cleanup. The normal worker path explicitly executes the staged `presentation.py`, avoiding dependency on an experiment entry-point filename.


## Cleanup verification — 19 November 2026

The trimmed runtime built successfully and reports approximately 61 MB versus 248 MB for the previous local Office image. An isolated runtime probe confirmed that converter executables and the unused Word/Excel/test Python packages are absent, while all three required PPTX helper modules import successfully. The separate test target passed 10 native template/font/chart cases. Three native create/edit/browser-render integration cases and the durable presentation storage/restore case passed; the relocated-resource render case was checked again. Full checkout typecheck/build and 397 unit tests passed. Independent public-export installation, typecheck/build and 252 tests passed. No model calls or user-data migration were needed. Historical preview assets retain their existing permission checks and remain readable.
