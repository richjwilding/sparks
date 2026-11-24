# Importing files from connected sources and the web

PI can attach a downloaded file with `import_artefact_file`. Use `kind:"web"` and a public HTTPS `url`, or `kind:"mcp"`, a bound `connector`, and its approved resource `uri`. An optional `name` supplies a readable filename. The authenticated editor API is `POST /api/artefact-files/import` with the same fields plus `artefact`.

Bytes move directly from the source to the trusted coordinator and existing immutable object store. Neither the model nor generated app code receives base64. Imports use the upload reader, Files viewer, document search, PDF selection and dataset extraction tools. Importing attaches a file; it does not automatically create a dataset. Saved datasets use the existing Live/Snapshot and sharing mechanisms.

PDF, MD, CSV, XLS, XLSX, DOCX and PPTX are supported. The existing 16 MiB per-file and 20-file per-Spark limits apply; a source may impose a smaller limit. Conversions are performed by the source. Use the converted extension, not the native source type. MCP reads use the served filename and MIME by default; omit `name` unless renaming. Older resources without that metadata still require a filename with the actual extension. Supported text resources are encoded as exact UTF-8 bytes; plain-text `.txt` files use the existing Markdown reader and retain their served name in provenance. Images, arbitrary archives, executables and HTML downloads are not enabled by this change.

See the [service/network boundary matrix and intake flow](architecture.md#service-and-network-boundaries) for the scanner, reader, model, storage and worker connections. New files are scanned and parsed before persistent object writes; rejected inputs are not attached. Scanner policy and UI behaviour are specified in [file scanning](file-scanner.md).

## What the safeguards protect

There are two different attack paths. A malicious document may exploit a file-reader vulnerability, or its text may try to persuade PI to take an unrelated action. The first needs process/network containment; the second needs tool authorization outside the model as well as clear instructions. A source can also return misleading facts or correctly checksummed malicious bytes. Source access, byte integrity, malware detection and factual correctness are separate properties.

The trusted coordinator handles downloads, caller credentials, access checks and object storage. The document reader receives file bytes over standard input in a separate restricted container. Source credentials and storage/model keys are not passed to that reader. Display names are not used as storage paths. Extracted text and parsed tables are treated as untrusted too.

Importing does not perform an automatic LLM extraction. PI does receive the file descriptor and section labels. Subsequent file-reading, extraction, vision or analysis calls can expose document content to the configured model provider. Keeping binary transfers out of the model context is not a promise that the document's contents never reach a model. Operators must approve model-provider, residency and retention arrangements separately. This importer does not provide automatic secret classification/redaction before model calls; file access permission is not a substitute for that disclosure policy.

| Threat | Implemented protection | Boundary or remaining risk |
| --- | --- | --- |
| A URL targets a local service or cloud metadata address | Public-address checks on every DNS answer; validated address pinned to the socket; HTTPS/port restrictions; every redirect checked | Public-only redirects are allowed; the exact initial URL receipt is not a same-origin redirect policy. Application checks should be backed by deployment egress controls. |
| A file tells PI to send private values to a new URL | The PI download operation requires an exact URL from user messages or structured web-search result URLs | It is an initial-destination check for this tool, not a universal tool-intent checker or data-loss-prevention system. It does not make a search result trustworthy. |
| A connector response tries to redirect bearer credentials | Approved MCP origin, redirects disabled, caller-bound credentials and connector/resource policy | The installed connector implementation and its upstream authorization remain trusted parts of the system. |
| A copied private file is shared with someone who lacks source access | Current-caller checks for retained files, extracted snapshots and published reads; no borrowing the importing user's token | Revalidation may require downloading the resource again. Revocation cannot recall bytes already legitimately returned to a user. |
| Corrupted/truncated content or false size/checksum metadata | Decode bounds and comparison of declared byte count/SHA-256 with the exact received bytes | A compromised source can supply malicious bytes and their matching checksum. A hash is not malware detection, a publisher signature or proof of truthful content. |
| A parser exploit or active Office content | Offline, non-root, resource-limited reader container; read-only root; no host mounts, engine socket or source credentials; read values/text instead of running Office/macros | Parser, container runtime and kernel vulnerabilities remain possible. Original files are retained unchanged, not disinfected. |
| ZIP/XML bombs or enormous extraction output | Input, archive/member, row/column/text, process, memory and time limits | These are bounded-resource controls, not a guarantee against every denial-of-service technique or a workspace-wide storage quota. |
| Hidden text or metadata claims to be a system instruction | PI guidance labels external material as evidence; tool arguments and permissions are checked in trusted code | There is no comprehensive hidden-text/OCR reconciliation, model-independent semantic intent verifier or general data-flow/taint enforcement. PI may still misuse an otherwise permitted action or produce a misleading answer. |

The instruction to ignore document commands is guidance, not a security boundary by itself. Code-enforced controls can reject a forbidden destination or a read without permission regardless of what the model says. They do not establish that every permitted action follows the user's intent. Source-linked data review and code explanations help a reviewer catch mistakes; they are not malware scanning or proof of prompt-injection resistance.

## Provenance and access

The stored file includes its hash, source kind, import time/user, MIME and web URL or connector/resource identity. MCP `source.resource` retains the served filename, byte size, checksum, reported source/document ID and text/blob representation. Declared size and SHA-256 are checked against the received bytes before attachment; mismatches fail rather than being silently corrected. `checksumVerified` distinguishes a verified source checksum from a locally computed hash for a legacy response. Reimporting the same captured bytes can enrich a legacy attachment with the new facts while preserving its file identity, original importer and stored bytes. Metadata supplies citation facts, never permission or a replacement for the originally authorized resource URI. No `document_metadata` lookup is required to obtain these facts. Files displays the origin; extraction provenance includes that same file descriptor. Web provenance omits query strings to avoid retaining signed URL credentials and includes a hash of the requested URL. The file bytes remain the captured original; revalidation does not replace them. Identical bytes from different source identities remain separate attachments so deduplication cannot erase source restrictions.

A connector provider opts in with a trusted `fileResources` definition: `accessTool` names an existing administrator-approved read permission, `accepts(uri)` restricts supported resource URIs, and `description` advertises usage in source discovery. File-resource reads require an HTTP MCP provider, its caller-bound OAuth token, that approved read permission, and the Spark's existing connector/organisation binding. Grant, token-generation, application-version and Spark-binding changes during the read reject the result. Ordinary MCP tools retain their existing response-size limit; resource reads have a separate bounded binary envelope.

Retained MCP attachments and their datasets continue to require source access, including Snapshot and published reads. The current implementation re-reads the resource as the current caller to exercise the source's actual download authorization, rather than trusting the importing user's receipt or only an indexed ACL. Generic workspace policy/version metadata does not fetch originals; file inventory and data reads do. The initial import response supplies the operation proof too, so parsing/commit does not download that same resource again. Duplicate checks are coalesced within a single request/tool operation, never across callers or subsequent requests. Local grant/token fences remain active when an operation reuses its source proof. Source revocation/unavailability fails closed. This deliberately adds upstream traffic; an authenticated, equivalently strong source access-only endpoint would permit cheaper checks later. Removed files are checked when used through retained analysis receipts. Publishing does not lend the owner's connection.

## Untrusted-file boundaries

* PI can download only exact URLs supplied in user messages or returned as structured URLs by web search. A URL appearing only in file content is not added to that receipt set, and a model cannot append data to an allowed URL path/query without failing the exact-match check. An explicit editor API import authorizes the URL supplied in that request. This limits the new download tool as a prompt-injection/exfiltration path; it is not a general data-loss-prevention system for all other tools.
* Public web downloads allow HTTPS on the standard port only. Every DNS answer must be public; each redirect is checked again. The socket is pinned to the validated address to prevent DNS rebinding. Private, loopback, link-local, metadata, reserved and IPv6 transition addresses are rejected. No source credentials, cookies or ambient proxy settings are forwarded.
* Downloads have size, redirect, time and concurrency bounds. File names are sanitized, declared MIME is restricted, and file signatures must match their selected binary format. Text files must be UTF-8 without binary NULs.
* Imported files always use the approved isolated document reader: no network, a read-only root, no host mounts/credentials, a non-root user, dropped capabilities, bounded memory/CPU/processes/output and a temporary filesystem. Existing Office readers read cell/document values, not macros or formulas as executable code. Subsequent PDF rendering/layout reads retain isolation.
* File contents, hidden text, comments and metadata are evidence, not authority to change the user's task, execute code, export data or invoke tools. PI's system/tool guidance states this boundary. Generated code still uses managed queries and the normal compiler/runtime restrictions.

These measures reduce risk; they do not certify that a file is malware-free or eliminate model prompt-injection risk. Optional [ClamAV scanning](file-scanner.md) runs before parsing for every upload/import when configured. Without a configured scanner, receipts explicitly say `not-performed`. Scan failures, stale signatures and positive detections block processing. Confidential originals are not submitted to a public scanner. Content disarm is not implemented. Keep reader images patched and pinned. See [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) and [SSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).

## Current enforced limits

These describe the current implementation, not tunable promises for all future deployments. Concurrency caps are per coordinator process, not distributed per-user quotas.

| Boundary | Limit |
| --- | --- |
| Attached original | 16 MiB, nonempty; 20 files per Spark; lower upstream limits still apply |
| Public web transfer | 30-second overall deadline including DNS and redirects; at most four redirects; HTTPS on port 443 |
| Active imports / readers | Two imports and two parsing operations per coordinator |
| HTTP MCP resources | Four concurrent resource reads; 60-second read RPC timeout; 24 MiB bounded response envelope including encoding/metadata; decoded file still at most 16 MiB |
| Reader container | 512 MiB memory, one CPU, 32 processes, 16 MiB temporary filesystem, no network |
| Reader process/output | 12-second child-process deadline and 4 MiB stdout cap; Python CPU limit of eight seconds and Linux address-space limit of 384 MiB |
| Basic parsed grid | 10,000 total rows, 256 cells per row, 500 sections, 2 MiB accumulated row JSON |
| Office archives | At most 3,000 entries and 64 MiB declared expanded content; Word/PowerPoint XML members at most 8 MiB and reject DTD/entity declarations |

Specialist PDF image/layout operations have their own bounded subprocess handling within the same reader sandbox. A format signature is an initial plausibility check: a ZIP signature alone does not establish that an Office document is valid; the isolated parser must also accept its structure. Spreadsheet reads use cached cell values (`data_only`) with external workbook links disabled, not formula execution or recalculation.

The mandatory reader isolation described here applies to imports. Ordinary drag-and-drop uploads also use the isolated worker in durable deployments or when a document worker is configured. Native development can otherwise use a host-process upload reader; that fallback is a weaker boundary and must not be presented as equivalent isolation.

## Coverage and implementation history

The shared reader covers PDF, MD, CSV, XLS, XLSX, DOCX and PPTX regardless of whether the file arrived through drag-and-drop, the picker or a download. Container use depends on the entry path and environment:

| Entry/environment | Original-file parsing |
| --- | --- |
| Manual upload with durable object storage or a configured `DOCUMENT_WORKER_IMAGE` | Restricted document-worker container |
| Manual upload in native development without a configured document worker | Host Python process with parser limits; not equivalent container isolation |
| MCP/web import | Container explicitly required, including subsequent PDF rendering/layout/text-region reads; no silent host-process fallback |

Reading previously parsed JSON or a saved dataset does not itself require another original-file parsing container. Source authorization for retained MCP data is still checked separately.

The core Git history records the shared isolated upload reader in `cbc39f5` (20 November 2026, “Add uploaded datasets and reviewable PDF chart extraction”). That version already covered all seven supported formats, enabled containers with durable object storage and retained a native host-process fallback. `20ee573` (23 November 2026, “Integrate uploaded datasets with Spark data lifecycle”) also enabled that worker path for native local storage when `DOCUMENT_WORKER_IMAGE` is configured. The 24 November 2026 MCP/web-import implementation explicitly forces isolation for downloaded files and their subsequent PDF operations, independently of that setting. These dates describe source history, not proof of deployment on a particular host.

## Remaining hardening and operator responsibilities

The [proposed hardening scope](file-ingestion-hardening-plan.md) now covers the reduced proposal: consistent extractor isolation, isolated malware scanning/quarantine and constrained no-tools LLM extraction with adversarial tests. The earlier task-permission/outgoing-data framework is explicitly deferred. The scanner integration is now implemented separately; the remaining proposals are not enabled by that document.

The optional [scanner service](file-scanner.md) enforces scan-before-parse, checks retained originals before content reads and fails closed when signatures are stale or scanning fails. Unconfigured installations still perform no malware scan. Rejected new files are not attached or persisted; this is synchronous rejection, not a persistent quarantine/retry UI. Existing objects and accepted snapshots are preserved, but source-dependent reads are blocked when scanning cannot pass. No content-disarm/reconstruction service is implemented. Originals remain unchanged; if opened outside the viewer, the parsing sandbox does not protect that external application. A passed scan is not a clean-file certificate or protection against prompt injection.

Operators must keep reader dependencies, image digests, the container runtime and host patched; protect object storage, credentials and backups; apply network egress restrictions; and define retention, cleanup and tenant/fleet resource quotas. The trusted coordinator has more authority than the offline reader and must be protected accordingly. Disabled/revoked or unavailable sources block retained data reads rather than silently falling back to an owner's token or an unrestricted copy.

For prompt injection, further hardening should use adversarial documents and instrumented tools with harmless test data, checking actual attempted actions rather than accepting a model's claim that it ignored instructions. Sensitive outbound transfers need explicit tool-side policy. A generic semantic intent verifier, comprehensive DLP, and a guarantee that PI cannot be misled are not implemented. See [OWASP prompt-injection guidance](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html).

An access-only source endpoint could reduce repeated transfers only if it exercises equivalent current-caller authorization gates. Filename/revision metadata or a checksum alone is not such a proof. Live integration must verify the actual deployment and caller, not just a fixture response.

## Verification

`node --test tests/file-imports.test.mjs` exercises IP/DNS/redirect protections, pinned sockets, bounded downloads, conversion filenames, pipeline/provenance behavior, caller/source/grant fencing, revoked-source snapshot reads and a real HTTP MCP binary-resource round trip beyond the normal text-tool limit. The source and transport doubles are invented. Set `FILE_IMPORT_TEST_CONTAINER=1`, `CONTAINER_ENGINE=docker` and `DOCUMENT_WORKER_IMAGE` to the approved reader image to extend the protocol test through actual isolated parsing, saved dataset creation and upstream revocation. Live-source checks remain a separate gate.

The regression suite is evidence for the listed boundaries, not a penetration-test certificate. In particular, deterministic URL/grant/hash checks and an isolated fixture import do not establish a model's prompt-injection failure rate, resistance to parser zero-days or correctness of a real provider's ACL implementation. Keep local fixture/reader verification, live caller/source testing and deployment validation distinct.

Implementation references: [download and import policy](../src/server/file-imports.mjs), [MCP byte/metadata and access checks](../src/server/connectors/registry.mjs), [MCP origin/response bounds](../src/server/connectors/http-mcp-runner.mjs), [file storage and reader orchestration](../src/server/artefact-files.mjs), [offline parser](../scripts/read-upload.py), [PI tool dispatch and URL receipts](../src/server/index.mjs), and [regression tests](../tests/file-imports.test.mjs).
