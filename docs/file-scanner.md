# Optional file malware scanning

Sparks can use a separately installed ClamAV daemon over its streaming protocol. No GPL library is linked into Sparks and no scanner binary/image is bundled with the application or reader images. Independently installing this service does not change the Sparks licence. Operators distributing a ClamAV binary/image themselves must meet the obligations for that distribution; this integration does not provide a redistribution licence review.

## Install for native development

Choose a reviewed official release from [ClamAV's image documentation](https://docs.clamav.net/manual/Installing/Docker.html). The following explicitly downloads upstream software and starts a separate service, not an application build dependency:

```sh
CONTAINER_ENGINE=docker CLAMAV_IMAGE=clamav/clamav:1.5.5-debian npm run scanner:up
npm run scanner:status
```

On ARM Macs, use the official `-debian` variant, which publishes native `linux/arm64` images. The plain Alpine `1.5.5`/`stable` tags currently publish only AMD64; that does not mean ClamAV lacks ARM64 support. Check the selected tag’s manifest before installation using `docker buildx imagetools inspect`, or consult the [official tag list](https://hub.docker.com/r/clamav/clamav/tags). The installer verifies an explicitly requested architecture and records the installed architecture in its receipt. Set `CLAMAV_PLATFORM=linux/arm64` to require the native variant rather than silently accepting emulation. Allow 4 GiB for the scanner, including database reloads. Startup/downloads can take several minutes. `up` records the actual immutable image ID/digest in owner-only `.local/file-scanner.json`, preserves the `sparks-clamav-signatures` volume, and starts the same pinned service on subsequent runs. It refuses to adopt an unrelated container or mismatched receipt. It does not replace an existing container. Configuration and this volume must be protected from untrusted writers.

Restart the trusted app after installation. It automatically loads `.local/file-scanner.json` when present. Production should set an explicit `FILE_SCANNER_CONFIG=/protected/file-scanner.json` and mount that file read-only; a missing explicit file or malformed configuration fails startup. `FILE_SCANNER_ENDPOINT=tcp://private-scanner:3310` is an alternative with the default freshness policy. Only trusted operator configuration controls endpoints. `FILE_SCANNER_CONFIG=none` explicitly disables the optional integration; never set it on an installation requiring scans. With no config and no endpoint, scanning remains disabled and new file receipts say `not-performed`.

For a separately managed scanner, the JSON contract is:

```json
{"provider":"clamd","endpoint":"unix:///run/clamav/clamd.sock","maxAgeHours":72,"timeoutMs":30000}
```

TCP endpoints are also supported. Clamd does not authenticate/encrypt this protocol: use a protected Unix socket or a private network accessible only to the trusted coordinator. The local installer publishes **127.0.0.1:53310** only. Local host processes can reach it; this is not a boundary against an untrusted local user. Do not expose it to the Internet, browser, PI workers or document workers. For a containerized app, use a dedicated private coordinator/scanner network and an explicit endpoint/config. Native loopback configuration does not automatically work inside an app container. Pilot profiles accept both scanner environment keys. Only the separately installed updater requires Internet access; the document reader remains offline. The convenience installation runs FreshClam and clamd in the same separate container, so that scanner container has outbound network access.

The scanner receives file bytes, not app/source credentials or host file paths. It has no app/state/source-folder/engine-socket mount, has bounded CPU/memory/processes and temporary space, and uses dropped capabilities apart from the upstream service's privilege setup. Its signature volume and service filesystem remain writable for the updater. This boundary is separate from the stricter read-only, non-root, networkless document reader.

## What is enforced

- Every supported file from drag/drop, picker, MCP or web must pass scanning before any original-file parsing, storage or attachment when configured. An error, timeout, encrypted-content alert, scan-limit alert or positive detection rejects the new upload; retry by submitting it again. Rejected bytes are not persisted. There is no persistent quarantine/retry UI.
- Retained originals are scanned before actual file/dataset source reads, including originals uploaded before scanning was enabled, publication-pinned files and removed originals still referenced by receipts. Existing objects/snapshots are preserved. A failed scan blocks dependent reads rather than silently returning stored data. Metadata-only version polling does not release content and does not scan; health checks still report scanner availability.
- Authorization runs before scanning retained source content; MCP current-caller revalidation remains required. Scan receipts cannot grant source permission. Client/source-supplied verdicts are never accepted.
- A receipt records SHA-256, engine, loaded database version/date and scan time. The daemon's loaded version/freshness is checked on every scan request. Up to 256 successful verdicts are cached in memory for one hour, keyed by exact bytes and loaded engine/database version. A new database, new bytes, process restart or expiry requires a scan again. Stored upload receipts are historical evidence, not an exemption from revalidation.
- Two physical scans at once, with up to eight distinct jobs waiting for at most ten seconds. Simultaneous requests for the same bytes and loaded version share work; valid cache hits do not occupy scan slots. Every caller still checks scanner health and must pass its own source-access checks. Signatures are checked again after queue waiting and after streaming; a database change during scanning requires a fresh scan before caching. True overload or queue expiry returns a retryable busy error.
- Input is limited to 32 MiB, commands to 30 seconds and responses to 4 KiB. Existing installations must set both `StreamMaxLength` and `MaxFileSize` to at least `32M` and restart clamd to scan larger originals. The installer configures 64 MiB expanded scan content, 3,000 archive members, recursion 16 and alerts on encrypted documents/archives or exceeded scan limits. Limit/encryption alerts report incomplete inspection separately from a positive malware rejection; all block processing. If using your own daemon, configure these alerts/limits: otherwise clamd may report OK after skipping oversized content. Restart both the service and trusted app after scanner policy changes so cached verdicts cannot outlive policy changes.
- `/health` includes scanner engine/database/freshness policy and fails when a configured scanner is unavailable or its signatures cannot be verified. `npm run scanner:status` independently checks the same loaded version using the operator configuration baseline. The app health endpoint and UI show the effective policy, including administrator changes stored in the database.

An antivirus pass means no configured detection fired. It does not prove factual correctness, eliminate parser vulnerabilities, sanitize files or prevent prompt injection. Reader isolation, existing access controls and constrained extraction remain necessary. See [file import safeguards](file-imports.md).

## Updates, monitoring and rollback

**Signatures update automatically.** The convenience service runs FreshClam with `Checks 24` (hourly checks), retains downloaded databases across restarts and notifies clamd to reload. Clamd also self-checks every 60 seconds. The installer sets `FRESHCLAM_CHECKS=24` explicitly because the upstream entrypoint overrides the config-file value, and requests a startup reload to cover an initial download racing engine startup. Its health probe checks both clamd and FreshClam. The app checks the **loaded** database date, not just downloaded files, and accepts signatures within the configured age window (72 hours by default). Beyond that window the coordinator checks the official ClamAV update TXT record at `current.cvd.clamav.net` through its configured DNS resolver. If the publisher record is less than three hours old and the advertised daily version matches the one loaded by clamd, scanning continues. Successful lookups are reused for up to five minutes within that three-hour window. An unavailable or outdated record, a different version, or an unverifiable loaded timestamp blocks processing. This check compares the daily database version exposed by clamd. FreshClam still manages all signature downloads. This tolerates short CDN outages without treating an indefinite updater failure as healthy. Check `/health`, `npm run scanner:status` and `docker logs --tail 100 sparks-clamav`; schedule operator monitoring for failures. There is no external alert delivery configured by this installer. [FreshClam documentation](https://docs.clamav.net/manual/Usage/SignatureManagement.html) describes updates.

**Engine and OS image updates are separate and are not automatic.** Review upstream security releases and update the independently pinned service image promptly. During an idle maintenance window: record the current protected receipt/config and image ID; stop/remove only the `sparks-clamav` container, retaining its signature volume; rerun `scanner:up` with the reviewed new release/digest. Verify loaded signatures, a clean fixture and the harmless EICAR test before reopening ingestion. Never remove app objects, metadata, grants or snapshots. Roll back to the retained previous image/config if verification fails; updated signature formats must remain compatible. Don't disable scanning to make health checks pass.

`CONTAINER_ENGINE=docker npm run scanner:stop` preserves configuration/signatures and intentionally causes configured file operations to fail closed. `scanner:up` starts it again. Docker's `unless-stopped` policy restarts it after crashes/engine restarts, provided Docker itself is running. It does not install a host boot service for Docker.

## Verification

```sh
node --test tests/file-scanner.test.mjs tests/file-imports.test.mjs
FILE_SCANNER_LIVE_TEST=1 node --test tests/file-scanner.test.mjs
```

The first command uses disposable protocol fixtures for exact-byte streaming, cached verdicts, positive/limit/error replies, timeout/unavailable/stale handling, invalid configuration and scan-before-parser/retained-read gates. The optional second command additionally uses the installed service for a clean CSV and the standard harmless EICAR antivirus test string; it never downloads real malware. This is detection verification, not a comprehensive antivirus efficacy test.

## File status and administration UI

The Files tab shows the scanner's current availability and a **Scan passed** badge for checked files. Hover over a badge for engine version, signature database and scan time. Existing files are checked on access, so their displayed current receipt can be newer than the historical receipt stored at upload. A disabled/unconfigured scanner shows **Not scanned**; successful parsing is never substituted for a scan verdict.

**Admin → File security** shows live scanner health and its loaded signature date. Administrators can change maximum signature age (1–168 hours) and scan timeout (1–60 seconds). Changes require the current policy version, are audited, invalidate cached verdicts and persist across app restarts. Non-admin callers cannot read the admin endpoint or change policy. The public authenticated status endpoint omits the administrator identity. Settings are available even if the scanner is blocked, so administrators can diagnose stale/unavailable service conditions. Installation, endpoint selection and update scheduling remain operator configuration; this UI cannot redirect original file bytes to a new endpoint or disable scanning.

Native development does not automatically turn editors into administrators. For an isolated local fixture deployment with file storage and a loopback bind, the operator can set `DEVELOPMENT_ADMIN_USER=full` for the first startup. This explicitly bootstraps only the `full` test principal and records an audit event. It is rejected for OIDC identity, PostgreSQL, externally bound or deployed apps. Existing administrator policy is preserved and previously revoked roles are not reinstated on restart. Remove the bootstrap variable after initial setup. Real deployments must continue using the verified-account `ADMIN_CONFIG` bootstrap.

### Failure delivery checks

`tests/file-scanner.test.mjs` also compiles and invokes the actual PI import-tool extension against an authenticated disposable tool endpoint and the production import/upload service. Deterministic web/MCP upstream fixtures return the harmless EICAR string. Both origins reject before storage/attachment, and the PI tool throws the server's rejection message. A scanner-unavailable response also reaches the tool. The default test uses a scanner protocol fixture; `FILE_SCANNER_LIVE_TEST=1` uses the installed real scanner. No model conversation or model-generated response is asserted.

For the actual drag/drop and file-picker UI, use an existing caller-owned test Spark in a local fixture app with scanning enabled:

```sh
FILE_SCANNER_TEST_ORIGIN=http://127.0.0.1:4366 FILE_SCANNER_TEST_ARTEFACT=your-test-spark-id node tests/file-scanner-browser.mjs
```

This checks both visible rejection messages and that the attachment count remains unchanged. It refuses a remote origin or non-fixture identity deployment. It uses only the harmless antivirus test string and saves screenshots/results under ignored `.phase0/file-scanning`. Scanner-error/timeout/staleness/limit failures and no-write handling are separately covered by protocol/service tests; the local outage test additionally verified health, upload and retained-file reads fail closed and recover without data loss.
