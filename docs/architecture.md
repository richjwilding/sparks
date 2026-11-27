# Architecture

Sparks runs a trusted Node application container alongside isolated authoring/build workers and browser previews. Native-host startup remains available for development. React Studio manages conversations and files; it does not hold provider keys. The backend owns identity, memberships, connector/tool policy, queries, analytics, authoring coordination and persistence.

The [README service diagram](../README.md#architecture) shows the deployed service/network topology. The coordinator may run natively for development or in the trusted app container. On Docker Desktop the worker containers share its Linux VM/kernel; each worker is not a separate VM. Native-host development does not mean native, unsandboxed PI execution.

## Service and network boundaries

| Surface/service | Allowed communication | Credentials, mounts and authority |
| --- | --- | --- |
| Studio browser | Configured Studio origin, authentication and authenticated APIs | Platform session; no model/source/storage keys |
| Generated Spark preview | Separate preview origin and mediated runtime broker | Viewer/Spark-scoped queries and managed records; cannot select another credential owner or call storage directly. Deliberately displayed/exported data is still disclosed content. |
| Trusted Node coordinator | Approved identity/model/source services, validated public file URLs, scanner, storage and worker control | Holds configuration, token vault and storage authority. Optional packages execute trusted server code here. Engine socket/CLI access is host-level authority, not a sandbox protecting the host from the coordinator. |
| PI worker | Its per-session internal network, with a scoped relay as its only application/model route | Only its session workspace and scoped relay tokens; no provider/source/storage credentials, engine socket or general host directory |
| Model/tool relay | Dual-homed between the session network and configured coordinator route | Mediates that session's model/tool requests; does not grant the PI worker general storage/source network access |
| Compiler container | No network | Fixed compilation inputs over stdin/stdout, resource limits, read-only root, no source/model/storage credentials |
| Document reader container | No network | Bounded original bytes over stdin; fixed parser arguments; non-root, read-only root, limited tmpfs, CPU/memory/process/time/output bounds; no app/state/source-folder or engine mounts |
| Native-file generation worker | No network | Bounded project inputs and transient work volumes; no provider/source/storage credentials or engine socket. It creates native artefacts; this is separate from the uploaded-file intake gate. |
| Python analysis container | No network | Explicit managed input/parameter data and bounded outputs; non-root/read-only/resource limits, no host/source credentials. Input dependencies and outputs remain managed by the coordinator. |
| Optional ClamAV service | Coordinator-only Unix socket/private TCP; signature updater needs outbound DNS/HTTPS | Receives bounded byte streams without app credentials or file paths. Separate persistent signature volume and service configuration, no app/state/source/engine mount. Convenience installation runs clamd and FreshClam together; its service filesystem/database are writable and it has outbound network access. |
| Approved stdio MCP connector worker | Its approved source network, unlike offline workers | Only the connector credentials needed for that operation. Native HTTP MCP clients run in the coordinator and use current-caller source credentials. |
| PostgreSQL / S3-compatible storage / Redis | Trusted coordinator/storage network or approved external managed endpoints | Persistent metadata/records, immutable objects and transient caches respectively; untrusted workers have no storage credentials or direct storage-network route |

Publish browser ingress only through the configured protected entry points. The container launcher binds exposed ingress ports to host loopback; an operator-managed tunnel/reverse proxy can expose the intended public Studio/preview origins. Private coordinator, database, cache, object-store, relay and clamd endpoints must not be publicly exposed. Storage/public model/source services may be remote; their residency/retention arrangements remain deployment decisions.

Clamd TCP has no authentication/encryption. The native scanner installer publishes only `127.0.0.1:53310`; host-local processes can still reach it. A containerized app needs a dedicated private route/network or protected Unix socket; its `127.0.0.1` is not the native host. Do not attach PI, compiler, document or Python workers to the scanner/storage network. The installer verifies the requested image architecture and records immutable image identity; ARM Macs can use the official Debian ARM64 variant. See [scanner installation and operations](file-scanner.md).

## File intake and release to storage

```mermaid
flowchart TD
    Upload["Drag/drop or file picker"] --> Auth["Coordinator: caller and Spark authorization"]
    Import["PI or editor file import"] --> Auth
    Auth -->|"import"| Access["MCP current-caller checks or public HTTPS destination checks"]
    Access --> Bytes
    Auth -->|"manual upload"| Bytes["Bounded bytes in coordinator memory; name, format and integrity checks"]
    Bytes --> Scan{"Configured scanner passes?"}
    Scan -->|"detection, stale signatures, timeout or service error"| Reject["Reject with error; no new stored object or attachment"]
    Scan -->|"passed verdict"| Parse["Isolated document parsing"]
    Parse -->|"invalid format, parser error or limit"| Reject
    Parse -->|"accepted content"| Persist["Persist original and parsed objects; attach metadata and scan receipt"]
    Persist --> Review["Native search and source-linked table/chart reviewer"]
    Review --> Dataset["Explicit managed dataset: recipe, provenance, Live or Snapshot"]
    Dataset --> Read["Current reader permissions and original scan checks before source-dependent reads"]
```

The diagram assumes scanning and the document worker are configured. Scanning is optional at installation level; absent configuration yields `not-performed`, never a passed badge. Download imports always require container parsing. Manual native-development uploads still have a host-process parser fallback if no document worker is configured; that fallback is not equivalent isolation. Configure both services for the intended intake boundary. The explicit process-compiler development fallback likewise runs on the trusted host rather than in the offline compiler container; it must not be described as equivalent containment.

New files are scanned before parsing and before persistent object writes. On successful parsing, immutable original/parsed objects are written before the attachment metadata transaction; an interrupted or failed metadata commit can therefore leave unreferenced **already scanned and parsed** objects. This is not an atomic object-store/database transaction or persistent quarantine workflow. Positive detections and scan failures never reach those writes. Rejected uploads show a filename/error in the UI; rejected imports throw a tool error back to PI. Successful attachment does not automatically create a dataset.

Previously stored originals are fetched from object storage and scanned on actual access; existing snapshots/objects are preserved rather than deleted. The current receipt is returned to the UI without rewriting the original or historical upload receipt. In-memory successful verdicts are keyed by exact SHA-256 plus loaded engine/database version and expire after one hour. They can be reused for identical bytes across Sparks only after each request's own Spark/source checks; a verdict never carries source permission. Loaded signature freshness is checked even on a cache hit. New database versions or app restarts invalidate reuse. Metadata-only policy/version polling does not release file contents and skips scanning. There is no background scan of the entire store or exhaustive per-read persisted scan audit.

File security policy is stored separately from source data. Administrators can set maximum signature age and timeout with optimistic version checks and audited changes; applying policy clears cached verdicts and survives app restarts. UI status never supplies a scan verdict or changes the endpoint. Operator configuration controls scanner installation/endpoint and update scheduling. FreshClam updates signatures automatically in the convenience service; engine/OS image upgrades and external health alerting remain operator responsibilities.

## Models and prompt-injection boundary

Antivirus, byte integrity, source authorization and semantic correctness are independent. File content and metadata remain untrusted after a passed scan. The shared extraction/analysis gateway uses standalone model requests without tools; selected data/images and bounded typed results pass through the existing source/evidence validation paths. PI's broader authoring conversation can still see file text, labels and evidence, and can invoke its reviewed tools. It is not made injection-proof by a tool-less extraction call, schema validation, explanations or ClamAV.

Only the trusted coordinator contacts the configured model provider with its model credentials. Approved model routes can receive document/analysis content; no claim that all data stays off external model services is implied by sandboxed parsing. Tool authorization, exact initial URL receipts, public-address/DNS/redirect checks, caller-bound MCP credentials and output/evidence validation limit specific paths. General DLP, taint tracking, semantic task-permission records, content disarm and comprehensive prompt-injection prevention are not implemented. See [file safeguards](file-imports.md) and the [reduced hardening proposal](file-ingestion-hardening-plan.md) for current controls versus deferred work.

The [bounded prompt-injection pass](prompt-injection-hardening.md) inventories these paths and their tested contracts. Extraction system instructions contain no source-derived schema text; requests expose no tools, unexpected tool-call responses are rejected and structured results must match their schema before return. PI source-tool results retain a server-added evidence classification. Those are implemented boundaries; they do not make all otherwise-permitted PI actions semantically safe.

## Data and authority

Sign-in establishes a stable internal user and a platform session. Source connections are independent and server-held. Every source read intersects current membership, Spark permissions, enabled connectors/tools and the reader's upstream rights. Models and generated code cannot choose a credential owner or bypass these checks. Only reviewed read tools are available; external backend writes require their own future action boundary.

Live reads have bounded, viewer-scoped caches. Captures are immutable managed results, with a manifest of query/source dependencies. A shared capture is readable only after current Spark/share checks and source verification at the provider's actual granularity. Unsupported verification fails closed. A retained analysis inherits its inputs' restrictions. Static content intentionally embedded into a file or shared source is a different sharing boundary.

## Files, history and editing

The host coordinates source revisions and native projects. Web output is compiled against a pinned runtime and shown in an isolated frame. Presentation output is a native PPTX with a browser renderer and direct edit actions; a worker produces native file updates. Workbook output combines an editable browser snapshot and XLSX export. Manual edits can be grouped into history batches while preserving immutable previous revisions.

Optional document plans retain intended audience, argument, sections, source references and file links. Content packs supply version/hash-pinned blueprint rules without hardcoding their required inputs in Spark management. Freeform authoring requires no recipe. Coherence checks supplement the plan and can identify non-adjacent ripple effects; the structure is not restricted to a DAG.

Web projects also retain versioned data modules alongside their UI. Consequential JavaScript transformations use named preparation steps with observed input/output captures and a shared plain-English calculation inspector. Managed Python analyses use the same Data logic sidebar, while their code, bindings, checks and input/output data remain separately inspectable. Explanations describe code and observed samples; they are not proof of full-data correctness. See [JavaScript preparation](data-preparation.md) and [Python analysis](python-analysis.md).

## Storage and operations

PostgreSQL stores durable metadata, conversations and managed records; S3-compatible storage stores immutable objects. Redis caches transient work. Local file storage is for development. Source credentials, identity secrets and user output remain distinct from untrusted worker mounts. Docker/rootless Podman workers have explicit resource/network/filesystem limits; sharing a host is not a claim of separate-kernel isolation.

The application container alone holds the engine socket; workers remain sibling containers with no socket, shared credentials or storage mounts. Engine access is still trusted host-level orchestration authority. Private extension packages/configuration are mounted separately from the core-only image. Persistent state and immutable historical runtime assets survive image replacement.

Workers invoke model/tool access through controlled relays. Build success does not imply a real browser review or source ACL validation. Streaming progress, pause/resume and explicit failure information describe the actual work. Rollouts retain private config, backups and historical runtime hashes.

See [application container deployment](app-container.md), [setup](setup.md), [extensions](extensions.md) and the [connector interface contract](connector-interface-contract.md).

### Search-data approval boundary

The trusted coordinator retains search evidence and measurement-acquisition proposals separately from active datasets. PI can propose exact quote-backed readings; only an authenticated editor UI decision can approve the immutable proposal digest/version. Approved provisional rows use the existing object store, dataset/Snapshot and publication paths, retaining lower evidence quality and a host-rendered warning. Pending plans/proposals are per initiating user and Spark. The no-tools source-data review checks generated measurement displays before commit, including inline prose. See [acquisition and approval flow](file-imports.md#acquisition-plans-and-provisional-search-data). These additions introduce no new source credentials, reader access or worker network connections; semantic review is model judgement, not a universal data-flow proof.
