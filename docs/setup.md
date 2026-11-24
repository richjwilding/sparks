# Setup and configuration

## Container deployment

The main service can run in a core-only application container, with private packages/configuration mounted separately and existing PostgreSQL/Redis/object storage retained. See the [application container runbook](app-container.md) for build, launch, sibling-worker paths, networking, persistence and rollback. Docker Desktop on Mac is the verified target; direct native-host development remains supported below.

## Local development

Follow the root [README](../README.md). Node 22+, npm, Chromium for browser checks and Docker or rootless Podman are required. Pi 1.4.0 is installed separately and must be on the host PATH. Use an eligible model configured with Pi; `PI_MODEL` is passed to Pi's `--model` selector. A trusted-service-only `OPENROUTER_API_KEY` overrides its configured provider key.

The default server listens on loopback, with Studio at `http://127.0.0.1:4310` and isolated Spark frames at `http://<spark-id>.localhost:4311`. Set `STUDIO_ORIGIN=http://localhost:4310` if you want that hostname to be canonical. Origin configuration is explicit; arbitrary hostnames/proxy headers are rejected. Synthetic development identities and the file store are not production authentication/storage.

`npm run build` creates ignored `dist/` bundles, pinned runtimes and component notices. `npm run build:worker` builds the isolated compiler/Pi image. `npm run build:office` builds the native document image; ordinary slide viewing uses the browser renderer. Keep workers and trusted storage/network configuration separate even when they share a machine.

## Durable storage

For a disposable local durable stack:

```sh
CONTAINER_ENGINE=docker npm run storage:up
STORAGE_BACKEND=postgres STORAGE_CONFIG=.local/storage.json npm run dev
```

The helper creates owner-only credentials under ignored `.local/`, loopback-bound PostgreSQL/Redis/S3-compatible services and persistent volumes. Review `infra/storage/README.md` before using it with an existing stack. Stopping containers preserves volumes. Do not overwrite an existing configuration to create a second stack; use distinct ports/names/credentials.

For managed services, supply an owner-protected JSON file with `postgres:{url,schema}`, `redis:{url}`, `s3:{endpoint,bucket,region,accessKeyId,secretAccessKey}` and an optional cache namespace. Keep it outside source control. PostgreSQL is authoritative; Redis is transient. Immutable objects remain in the configured S3-compatible bucket.

## Shared sign-in and administration

Use `IDENTITY_MODE=oidc`, `IDENTITY_CONFIG=/absolute/private/identity.json`, `STORAGE_BACKEND=postgres` and `STORAGE_CONFIG=/absolute/private/storage.json`. [The generic OIDC example](../infra/identity/oidc.example.json) shows the accepted provider fields. Configure the provider's exact callback URLs, approved endpoint origins and member claims/mappings. Email labels do not grant membership or merge accounts.

`ADMIN_CONFIG` points to trusted administration/bootstrap configuration, including an independently managed vault key and initial administrator mapping. Protect it and identity secrets owner-only. Application/connection credentials saved through administration are encrypted server-side. Sign-in credentials and source connections have distinct lifecycles; signing into the platform does not authorise arbitrary source data.

For non-loopback deployment set HTTPS `STUDIO_ORIGIN`, a separate HTTPS `PREVIEW_ORIGIN` (whose wildcard subdomains reach the preview service), `PORT`, `FRAME_PORT` and `BIND_HOST`. Terminate TLS at a configured reverse proxy/tunnel, supervise the server and allow the exact callback origins at the identity provider. Do not run fixture identity on a public/shared interface. Secure ingress authentication separately if it should be private-network-only.

## Main environment settings

| Setting | Purpose |
|---|---|
| `CONTAINER_ENGINE` | `docker` or `podman`; default `podman` |
| `WORKER_IMAGE` / `DOCUMENT_WORKER_IMAGE` / `ANALYSIS_WORKER_IMAGE` | Approved pinned authoring, document/native and Python analysis worker images |
| `FILE_SCANNER_CONFIG` / `FILE_SCANNER_ENDPOINT` | Protected optional scanner connection; local installer writes `.local/file-scanner.json`. See [scanner operations](file-scanner.md). Use a private endpoint; never expose clamd publicly. |
| `CLAMAV_IMAGE` / `CLAMAV_PLATFORM` | Installer-only upstream image and explicit architecture; ARM Macs can use the official Debian ARM64 variant. Not passed to PI or document workers. |
| `DEVELOPMENT_ADMIN_USER` | Explicit first-start `full` fixture admin bootstrap, allowed only with file storage, no connected identity and loopback binding. Existing role policy is preserved; real deployments use verified-account `ADMIN_CONFIG` bootstrap. |
| `PI_MODEL` / `PI_CODING_AGENT_DIR` | Host Pi model selection and protected configuration location |
| `OPENROUTER_API_KEY` | Host model secret; never a browser or worker-mounted key |
| `STATE_DIR` | File-state/Pi-history directory; ignored by Git |
| `STORAGE_BACKEND` / `STORAGE_CONFIG` | `file` for local development or configured `postgres` |
| `IDENTITY_MODE` / `IDENTITY_CONFIG` | Development fixtures or a configured real OIDC provider |
| `ADMIN_CONFIG` | Protected administration/bootstrap/vault configuration |
| `SPARKS_EXTENSIONS_CONFIG` | Owner-only installed extension/content config; `none` disables it |
| `EXA_ENV_FILE` / `EXA_API_KEY` | Optional web-search service secret; the default private file is `.local/exa.env` |

Do not paste keys into Spark prompts or add them to source. A `.env` file is not automatically sourced by the server; use the documented specific files or your process manager's environment. `scripts/start-pilot.mjs` supports validated private service profiles; `infra/pilot/pilot.example.json` is a generic starting point. Preserve private settings and keys independently during upgrades.

Files shows scan status and per-file receipts. **Admin → File security** shows scanner health and manages maximum signature age and timeout with persistent audited policy. Installation, endpoint selection and signature-update scheduling remain operator-managed; see the [architecture boundary matrix](architecture.md#service-and-network-boundaries) and [scanner runbook](file-scanner.md).

## Verification

`npm test` runs unit/regression tests without intentionally calling a paid model. Some tests create loopback listeners. `npm run typecheck` and `npm run build` verify the client/build surface. In the full development checkout, Playwright configs and `tests/browser/` use isolated fixture state; these suites are not all part of the public export. Inspect their prerequisites before invoking them. Native worker tests require the document image; PostgreSQL/S3 integration tests require configured services and create disposable schemas.

The full private development checkout has additional connector/content regression tests. The public export runs only source-free public tests and contains no private package. Do not treat fixture ACLs as proof of a real user's upstream rights. Check actual sign-in, connector grants, snapshot sharing, revocation and exported file compatibility against your own deployment.

Scripts named `benchmark`, `verify-*-pi`, or live model checks may incur provider charges. Read their help/source and use invented or explicitly authorised input. A successful compile does not establish browser or data-source correctness.

## Backup and upgrades

Wait for active work to finish, stop supervised services gracefully and keep the prior release/configuration for rollback. Back up PostgreSQL metadata, immutable object references/content, encryption keys, private config and Pi history. `scripts/storage-backup.mjs` implements a metadata/object backup with intentionally excluded transient/session/token records; protected settings need separate backup. Restore only into an empty namespace/store, verify ownership/history/objects, then switch traffic. Redis can be rebuilt.

An upgrade must preserve immutable runtime hashes referenced by old revisions, existing source grants and version-pinned content resources. Keep private packages installed while saved plans/data require them. Never substitute an owner's source credentials for a reader's missing rights.
