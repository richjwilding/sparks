# Application container

The trusted Node application, Studio/preview HTTP servers, configured Pi CLI and explicit browser reviewer run in one application container. PostgreSQL, Redis, object storage, compiler, native-file and Pi workers remain separate containers/services. There is no nested Docker daemon, Kubernetes dependency or second VM. The same arrangement works with optional private extensions supplied at deployment time; the application image contains only the public core.

## Build and launch

```sh
CONTAINER_ENGINE=docker npm run build:app
APP_CONTAINER_CONFIG=/absolute/private/app-container.json npm run app:up
APP_CONTAINER_CONFIG=/absolute/private/app-container.json npm run app:status
```

Docker is the verified application-container target on Macs. Native-host development and its direct rootless Podman worker path remain available. A Linux rootless Podman deployment can expose its Docker-compatible API, but mapping UID namespaces, sockets and sibling bind mounts must be validated for that deployment; Mac Podman application-container parity is not claimed by the Docker tests.

The builder stages an explicit subset of the reviewed public distribution inventory, not the repository directory. It excludes Git history, private packages, organisation/client material, tests, operator configuration and state. Node and the Docker CLI base images are pinned by digest; root npm packages use the lockfile, Pi is pinned at 1.4.0 and Chromium is selected by the pinned Playwright package. Private packages are never image build arguments or build secrets.

Copy and adapt [container configuration](../infra/app/container.example.json) and [service profile](../infra/app/profile.example.json) outside version control. Protect both with mode 0600. `app:up` validates them, creates the private application network if needed, attaches existing storage networks before startup, and refuses to replace an existing named container. Configuration carries file paths and deployment settings; provider keys remain in protected mounted files. The container restarts through the engine, uses an init process for child reaping, and has a health check and 60-second graceful stop window.

The service profile is loaded by `scripts/start-pilot.mjs`. Use real OIDC identity and PostgreSQL; a network-bound fixture identity is rejected. The image contains the Pi CLI, so no separately installed host Pi or host Node service is required at runtime. A host Node installation is currently needed only for the small build/launch scripts.

## Files and persistent state

Mount protected identity/admin/storage/extension profiles read-only. Mount the protected Pi CLI configuration directory read-write if its auth/settings lifecycle needs writes. Mount optional extension/content packages read-only from a separate checkout or pinned release. Package paths in extension configuration remain relative to that file; they must resolve inside the container. Do not mount the entire core checkout, home directory or Git history. Installed extensions receive the injected host contract; the registration example needs no relative imports from a sibling core checkout.

**Mount `STATE_DIR` at the identical absolute host and application-container path.** The engine resolves sibling Pi worker bind paths on the host, not inside the coordinator. Pi receives only its individual `STATE_DIR/pi/<user>/<spark>/...` session directory. Changing one side of that mount silently points workers at the wrong files and is rejected by the launcher. Native workers use temporary named volumes plus `docker cp`, so they do not need any host temporary-directory mount. The compiler uses stdin/stdout and no bind mount.

Set `RUNTIME_ARCHIVE_DIR=STATE_DIR/runtimes`. Startup verifies and copies the image's immutable hashed web runtimes there, refusing conflicting bytes. Runtime requests prefer the current image and fall back to the archive for historical hashes. Before migrating an existing service, seed this archive from its retained `dist/runtime` using `archiveRuntimes`; do not only copy the current manifest. Database records, revisions, snapshots and native files remain in their existing PostgreSQL/object stores. Replacing/removing the application container must never remove their volumes or the state directory.

## Networking

Publish the two browser ingress ports to **127.0.0.1 only**. A tunnel/reverse proxy can keep its existing upstream ports. With a tunnel profile, publish the tunnel ingress pair (for example 8430/8431); keep raw control/preview listeners (for example 4430/4431) unpublished. `TUNNEL_BIND_HOST=0.0.0.0` makes ingress reachable at the container interface; this does not change its Host validation, private-route rejection or preview credential stripping. Exact public Studio/preview origins and OAuth callbacks remain unchanged. Localhost access may use a separate profile/container with separate state and the existing shared durable store.

Pi's credential-free relay joins its private session network and `WORKER_EGRESS_NETWORK`. It reaches `PI_RELAY_ORIGIN=http://<application-container-name>:<control-port>` directly; neither browser ingress nor a publicly routed hostname is used. Pi itself remains exclusively on its internal network. Compiler, native and Python analysis workers remain networkless. Only the application joins additional storage networks; do not attach untrusted workers to them.

For containerised storage, configure PostgreSQL/Redis/S3 endpoints with service DNS names and container ports, on a network the application joins. A host configuration's `127.0.0.1` refers to the application container after migration. On Docker Desktop, `host.docker.internal` can reach services already forwarded to host loopback, including an existing separate Podman storage VM; this is tested locally. On Linux, prefer direct storage-network DNS: the host-gateway address does not automatically expose services bound only to host loopback. Preserve credentials, database/schema, bucket and namespace when creating a container-specific routing copy of the storage profile.

## Authority and browser sandbox

The trusted coordinator needs a Docker-compatible engine socket to start sibling workers. The launcher mounts it only into this container, grants its explicit socket group to a non-root application UID, drops all capabilities, uses a read-only root, limits resources and enables no-new-privileges. **Engine access remains host-level orchestration authority:** containerising the controller does not sandbox it away from that engine. Pi/compiler/native workers receive neither that socket nor model/storage/source credentials. A narrower worker-dispatch service is a possible later hardening step, not an implied property of this change.

Both browser review paths explicitly enable Chromium's sandbox and pass a restricted browser environment. The launcher uses [the included seccomp profile](../infra/app/chromium-seccomp.json), derived from [Playwright v1.56.1](https://github.com/microsoft/playwright/blob/v1.56.1/utils/docker/seccomp_profile.json). It permits user-namespace creation, as [Playwright documents](https://playwright.dev/docs/docker), and additionally permits `chroot` inside Chromium's namespace after outer-container capabilities are dropped. It does not grant SYS_ADMIN, use privileged mode or disable seccomp. The upstream Apache-2.0 licence is preserved in [LICENSE.playwright](../infra/app/LICENSE.playwright). Full default seccomp fails Chromium sandbox startup; do not work around that with `--no-sandbox`.

## Upgrade and rollback

Build and verify a release-specific image first. Check for queued/running work, stop the old supervised service, back up durable metadata/objects plus private configuration, encryption keys, Pi history and runtime archive, then start the replacement. Do not run a host process and container against the same state/profile simultaneously. Check health, exact-host rejection, UI/assets, historical runtime assets, identity/connector configuration and sibling workers before switching traffic. Retain the previous image, launch configuration and supervisor definition for rollback; disable its automatic restart before removing the old process. `app:stop` stops only the app and preserves all storage.

`node --test tests/integration/app-container.test.mjs` runs an invented-data Docker/PG/S3 case in a disposable schema: real compiler/Pi/native siblings, a scoped test relay, sandboxed PPTX review, forbidden-host rejection, persistent records/objects and app restart. It makes no model calls, source reads or real-user sign-in claims. Set `APP_ENGINE_SOCKET`, `APP_IMAGE`, `WORKER_IMAGE`, `DOCUMENT_WORKER_IMAGE` and `APP_TEST_PORT` if needed. Real source ACL, colleague login and remote rollout gates remain separate.

## PDF indexing

PDF text extraction uses independently bounded page ranges and persists the index in separate objects. Build and pin document-reader protocol 8 or later with an app that uses this index. During rollback, a pre-range app can serve its earlier uploads. PDFs indexed by the new app require the newer app to open their text index. Preserve the original PDF and all index objects in the backup.

## Python analysis worker

Build the separate [analysis image](python-analysis.md) with `CONTAINER_ENGINE=docker npm run build:analysis`. Add its immutable image reference as `ANALYSIS_WORKER_IMAGE` to the protected service profile and release manifest. It runs as a sibling container using stdin/stdout, without mounts or credentials. Retain old image IDs while saved Live analysis recipes/publications depend on them. Changing the application image does not install or replace this worker automatically.

## Optional file scanner

[ClamAV scanning](file-scanner.md) is a separate operator-installed service. Set `FILE_SCANNER_ENDPOINT` to its private coordinator-only TCP endpoint, or mount a protected `FILE_SCANNER_CONFIG` file read-only. Both keys are accepted in pilot profiles. Do not attach PI/document workers to that network, publish clamd publicly, or bake its binary/database into the app/reader image. Native loopback defaults are not container routing configuration. Engine images are pinned separately; FreshClam updates signatures. A configured but unavailable scanner blocks file processing and makes app health fail. For over-age signatures, the coordinator needs DNS access to the ClamAV publisher record to confirm that the loaded daily database is still current.
