# Development and releases

This repository is the primary Sparks core checkout. Optional connector and organisation-content packages are maintained in separate repositories. Do not copy their implementation, client references or credentials into core. Each repository has its own commit history and licence.

## Core-only development

Run `npm ci`, `npm run build`, `npm run typecheck` and `npm test`. Set `SPARKS_EXTENSIONS_CONFIG=none` for explicit core-only startup. No optional package is required for Freeform or generic OIDC. A local model configuration is needed only for actual authoring calls.

Native file-backed development retains its connector encryption key in owner-only `STATE_DIR/connector-vault.key`. Preserve and protect that file with state backups; do not commit it. Explicit operator vault keys take precedence. Older sessions that saved credentials under a temporary process key require administrator re-entry after restart; unreadable credentials block that connector and appear as a configuration error without preventing workspace access. An administrator can replace the unreadable service key. Deployed/durable credential configuration still requires an operator-managed vault key.

## External packages

Keep an optional package in a sibling checkout, for example `../my-sparks-extensions`. Create an ignored owner-only `.local/extensions.json` in core:

```json
{
  "format": 1,
  "extensions": [{"id":"example-notes","entrypoint":"../../my-sparks-extensions/notes/index.mjs"}],
  "contentPacks": []
}
```

Paths are relative to this settings file, not the current directory. See [extensions](extensions.md) for the registration/content contract and [connecting a knowledge service](connect-a-knowledge-service.md) for native MCP integration. Follow the package's conformance tests as well as core tests. Packages with a retained-data verifier must preserve stored identifiers and historical codecs. Removing them blocks dependent reads; it must not bypass source permissions.

## Pinned releases

Build core/worker images from an exact clean core commit. Install approved extension/content packages at exact commits in separate immutable release directories. Store an operator-owned release manifest outside source control with the core commit, image digests, package commits and extension configuration path. Verify each checkout is clean and matches that manifest before starting it. Mount optional packages read-only into the trusted app only; workers receive no package source or credentials.

Use absolute package paths in protected extension settings. Content versions/digests remain pinned by saved plans; retain registered historical resources. Upgrade core and package compatibility contracts together. Test the core-only build and installed-package combination before deployment. See [the container runbook](app-container.md) for state mounts, backing up, health checks and rollback.

Stop idle services, back up PostgreSQL metadata, referenced immutable objects and persistent agent/runtime state, then replace the app and worker image references as a compatible pair. Keep the previous images, package checkout, settings and manifest for rollback. Preserve credentials, users, grants, schemas, snapshots and publication pointers. Changing source repositories is not a database migration. Verify protected records unchanged and both ingress profiles healthy. A successful health check does not establish an actual user's upstream data permissions.

Subsequent changes are committed directly to the relevant repository. Clean source exports are a release utility, not a bidirectional sync or the normal development process. Never publish the historical mixed repository to obtain its old history.

## Local agent guidance

Root `AGENTS.md` directs coding agents to read an optional ignored `.local/agent-instructions.md`. Operators can use that file to point to their private companion's agent instructions, tracker and deployment runbook. This makes the instructions discoverable while working in core without publishing internal hostnames, paths or operational policy. Keep the file owner-only and use absolute paths to trusted operator-maintained documents. A sibling checkout's `AGENTS.md` is not automatically inherited by core agents.

An agent may need the companion checkout included as an additional workspace folder or an approved writable root to edit it. Instruction discovery does not grant filesystem, network or deployment permissions.

## Spark file uploads

Tabular extraction preserves up to 256 columns per CSV/XLS/XLSX worksheet. Suggestions cover the full worksheet width rather than silently selecting the first fields. Raw text previews remain bounded to 30 cells per row and report `columnCount` and `cellsTruncated`; use the suggested recipe to inspect the complete schema. Saved queries remain paged at up to 100 rows. Managed Python receives fully paged input within its separate row and byte budgets; its 30-column output limit is unchanged.

The chat composer accepts HTML, JSON, PDF, Markdown, CSV, XLS, XLSX, PowerPoint and Word files up to 32 MiB each. The durable configuration uses the Spark object store for originals, extracted content and snapshots. The disposable file backend keeps those objects in its local state directory.

The durable service uses Python 3, Poppler, xlrd and openpyxl inside the isolated native worker. In Text table mode, drag a rectangle around complete PDF table rows to preview the selected text and find a matching header. When the rectangle settles, Sparks reads the selected cells into an editable table and batches series-name suggestions with Jev. Saved rows keep the original headings and labels. Explicit currency and thousand/million/billion suffixes are stored as measurement metadata. The reviewer shows the reported amounts and lets you change the unit and scale by series. The Spark query returns the scaled amount and retains the original reporting measurement and value. Include footnote definitions in the rectangle to keep associated markers and note text as snapshot provenance. Adjust the selection box when the table is incomplete. Use Split dataset to move rows into separately named snapshots with shared period headers and relevant footnotes. Rebuild and pin the updated native worker before enabling uploads on a durable service. For the disposable file backend, configure `DOCUMENT_WORKER_IMAGE` to use the same isolated reader. If no worker image is configured, install those readers locally and set `UPLOAD_PYTHON` to the absolute path of a Python interpreter that can import xlrd and openpyxl. Poppler's `pdftotext` is required for PDFs. Scanned PDFs need a text layer, and workbooks use stored cell values without executing formulas or macros.

The Files tab lets Spark editors add, view and remove uploads. You can also drop files into chat without starting an extraction. The Dataset tab groups saved datasets by source file and opens the same editor to create or edit a chart dataset. Remove dependent datasets before removing a file. Removing a dataset leaves its upload available for re-extraction. Previously published snapshots retain their pinned data and source references.

PI discovery and source context include uploaded files and worksheet/page metadata before any extraction is saved. A source-free Spark with visible uploads is reported as having data. Pi can list uploads, page source rows, search within a file and read context around hits. For CSV/XLS/XLSX, `suggest_file_dataset` uses the manual reviewer’s detector and returns a typed preview; `configure_file_dataset` saves the adjusted recipe. Ask Pi to extract a named measure from an uploaded file. It searches and previews candidate data, saves a dataset for an unambiguous request, and asks which measure or table to use when the choice affects the result. Open Review source for a PDF snapshot saved by Pi, or Review draft for an extraction that still needs a decision. To use structured rows in a Spark, save a named extraction recipe with the source section, inclusive one-based row range, column positions and types. Optional header assertions catch mismatches. Preview shows conversion warnings and each row's original location. Live mode applies the recipe to the immutable upload. Snapshot mode retains its extracted rows as an immutable object. Both modes use `query({dataset:'uploaded-file', name, offset, limit})` and return `nextOffset` and source provenance.

Saving an extraction or review decision while Snapshot is active advances the draft Snapshot and rebuilds dependent combined data atomically. Incompatible edits preserve the previous accepted revisions. Published snapshots retain their pinned data until republished. File-derived data still requires access to the underlying Spark.

## Uploaded-file regression checks

`tests/uploaded-data.test.mjs` covers accepted edits in Snapshot mode, dependent combined datasets, publication pinning and file access. Set `UPLOADED_DATA_TEST_EXCEL=1`, `CONTAINER_ENGINE=docker` and `DOCUMENT_WORKER_IMAGE` to a locally built approved document worker to include real XLS/XLSX parsing. These two checks are skipped without that flag. Build the document worker with `npm run build:office`. Set `DOCUMENT_WORKER_IMAGE` on the native app to use that reader with local file storage too. Without a configured image, local development uses `UPLOAD_PYTHON` (default `/usr/bin/python3`) and requires the appropriate reader libraries in that interpreter.

For isolated durable-store coverage, also set `UPLOADED_DATA_TEST_STORAGE_CONFIG` to a protected storage configuration file. An optional `UPLOADED_DATA_TEST_HOST` override supports services exposed on localhost. The test creates and drops its own metadata schema.

## Source handoff and export receipts

Use the [team handoff checks](team-handoff.md) for standalone installation and an independent knowledge provider. The tracked source tree contains no `PUBLIC_EXPORT.json`: `scripts/export-public.mjs` creates a new hash receipt for each allowlisted export. Never reuse an old export receipt to validate a newer Git checkout.

The ExcelJS subtree pins `uuid` 11.1.1 through a scoped override to address GHSA-w5hq-g745-h8pq while preserving its CommonJS `v4` API. Workbook import/export, charts and conditional-formatting regressions verify the supported behavior; rerun those checks before changing the override.

## Managed Python analysis

Build the isolated runtime with `CONTAINER_ENGINE=docker npm run build:analysis` and set `ANALYSIS_WORKER_IMAGE` on the application. PI and Datasets can configure versioned scripts over saved data; completed outputs use the normal dataset/Snapshot/sharing lifecycle. See [Python analysis](python-analysis.md) for the script contract, limits, permissions and regression commands.

PI can also attach supported files from approved MCP resources or public HTTPS downloads. See [file imports](file-imports.md) for provenance, retained-source checks and untrusted-file boundaries.

Optional standalone malware scanning, including installation, signature freshness, engine updates and failure handling, is documented in [file scanning](file-scanner.md). Scanner configuration is loaded by the trusted app and covers manual uploads, downloads and retained source reads.

For local fixture-only administration, an operator can explicitly bootstrap `full` with `DEVELOPMENT_ADMIN_USER=full` on first startup. This requires file storage, no connected identity and a loopback bind; it is not a production admin shortcut. Existing role policy is preserved. See [file scanning](file-scanner.md) for Files badges and Admin → File security policy controls.

Before PI authoring, the coordinator checks that the worker image contains the same tool extension as the app. Stale images fail with an explicit rebuild/pin error rather than silently omitting capabilities. Immutable image IDs are cached; mutable tags are rechecked. Rebuild the PI/compiler worker after changing its tool extension, in addition to updating the app.

On installations without managed task routes, the default PI model is OpenRouter’s `anthropic/claude-haiku-5.5`. Set `PI_MODEL` to override the host default. Explicit per-Spark build model choices take precedence.

## Build timeouts

The chat activity disclosure shows the latest update. Earlier updates stay in chronological order and can be browsed five at a time. Each expandable entry contains up to eight recorded steps.

A Pi authoring request that times out after saving verified data, binding coverage, or passing a build check can resume automatically once from its checkpoint. Each attempt keeps its normal time and model-request limits. Chat shows “Continuing from saved work”. A repeated failed edit check during that continuation pauses for review. User decisions, cancellations and timeouts without progress remain manual.

If OpenRouter reports a temporary in-flight credit limit during acquisition, Sparks checkpoints the build. Chat shows when the provider suggests retrying. **Resume build** continues with the saved extractions and coverage plan.

### Server model settings

Open **Platform administration → Models → Providers and models**. Enter a provider key and load its model list. Filter the available column by vendor or model ID. Expand a model family and move models into the selected column. Removing a model also removes its task assignments on save. You can save credentials and the model library before assigning tasks. The provider catalog supplies capabilities where available. OpenAI's list returns IDs, so Sparks matches exact IDs against the installed Pi registry for image support and token limits. Unknown capabilities use conservative runtime defaults. Private model IDs can be added manually.

In **Task assignments**, choose the permitted models and default for build/edit chats and discussion chats. The corresponding chat picker offers those choices. The available-model picker starts with **Reasoning models only** enabled. Build and discussion chat, explanations and checks, preview review, and model-based document extraction require confirmed reasoning support. The provider catalog supplies this capability, with exact provider/model matches from the offline Pi registry when metadata is missing. Refresh an older catalog before replacing assignments with unknown capabilities. General analysis can use other models when the review and extraction tasks are unlinked. Each task has a disclosure. Build and discussion chats offer Pick all and Unpick all. Set General analysis once for the single-model tasks. Explanations and document extraction follow that choice until you clear Use general analysis model and choose an override. Existing distinct assignments stay independent. Changes apply to new requests. If a previously selected build model is removed, the user can select a replacement in chat.

Provider setup displays whether credentials come from the Sparks vault, the host environment, or Pi. When both a saved and server credential exist, choose the credential source and load the catalog to test it before saving. Changing sources preserves the encrypted saved key. The catalog reports which credential the provider rejected. A saved key indicates storage only. Search the catalog or use vendor quick picks to select models and to add allow or block rules. Blocking a vendor removes matching models and assignments from the draft immediately. Saving applies the change. The next permitted choice becomes the default. An already-managed task with no choices stays unavailable until reassigned. Model and vendor policies apply to all five classes. Entries are case-insensitive exact matches. A vendor can match the API provider or model publisher. Blocking either takes precedence. These rules govern model selection. They do not select the underlying inference host inside a provider's network.

Saving task assignments activates the routes across the server. Existing installations keep the operator's model configuration until an administrator saves routes. Provider keys are write-only in the UI and encrypted with the connector vault key. Back up that key with the deployment's protected configuration. A blank credential field keeps the saved key. Configuration persists in the platform store, including across server restarts. Local file parsing and Python execution continue using their respective workers.

Direct OpenAI GPT-6.2 authoring uses the Responses API through the host relay. Requests set `store: false`, carry their own conversation input and expose Sparks function tools. Optional tool arguments can be omitted. The coordinator validates each call and enforces source permissions and acquisition rules regardless of provider. Older saved model selections can recover known token limits from the model catalog.
