# Application container validation

19 November 2026. This records bounded implementation evidence, not a production isolation or source-ACL certification.

- The core-only image builds from reviewed public runtime inputs, with Node/Docker CLI base digests, root npm lockfile, Pi 1.4.0 and Playwright-selected Chromium. Optional private packages/configuration are mounted at runtime.
- 400 unit/regression tests pass; typecheck and web build pass.
- `tests/integration/app-container.test.mjs` passes against real Docker and a disposable PostgreSQL schema with the existing Redis/S3-compatible services. It verifies non-root/read-only operation, forbidden-host rejection, real isolated compilation, Pi RPC, session mount visibility, scoped credential-free relay routing, native PPTX generation, sandboxed browser rendering, immutable object bytes and durable records/state after application restart. It supplies invented content and makes no model calls or source reads.
- Default Docker seccomp rejected Chromium's namespace sandbox. The version-pinned Playwright profile, with scoped `chroot` allowance, passes with all outer capabilities dropped and no-new-privileges; neither privileged mode nor SYS_ADMIN nor sandbox disabling is used.
- Local native-host service was replaced by the Docker application after a staged readiness check and idle-work check. Backup: 678 metadata records and 305 immutable objects; comparison: 679 protected rows unchanged. Existing identity/admin/source configuration, underlying stores and Pi history are retained. The browser URL is unchanged. No model calls or real-user source queries were needed for cutover.

The image has no private package, credentials, client references or Git history. A deployed instance may load operator-installed private packages, as the local instance does. The [runbook](../app-container.md) explains host-level engine authority, exact mounts, private relay networking and historical runtime assets.

The same 400-test suite, build/typecheck and real container integration also pass on the separate Mac deployment. Both application profiles were cut over with private packages mounted separately: backup 1,149 metadata/328 objects; all 1,154 protected rows unchanged. Public HTTPS health/private-route checks and both configured OAuth redirect/cookie probes pass. This rollout is tracked in SPA-79, with private operational detail in the deployment runbook. The independent public-only export passes build/typecheck and 255 tests.

Remaining gates: real colleague sign-in/source permissions remain separate from synthetic/health evidence. Rootless Podman application-container parity is not inferred from Docker Desktop tests. Native-host Podman workers remain supported.
