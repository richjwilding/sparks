# Sparks

Build interactive tools, presentations and spreadsheets by chatting with an AI agent—and keep them under your organisation's control. Sparks gives an enterprise a place to see, manage, review, audit and control its AI-created tools, including the code, files, data and schemas they depend on.

A Spark keeps its output, private conversation, saved data and version history together, with a browser preview you can use and edit. Sparks is self-hosted: you choose the sign-in provider, model access, storage and data sources. The public base is permissively licensed; optional connectors and content packs can be installed separately.

## Why Sparks

As useful AI-generated artefacts become part of everyday work, organisations can quietly acquire a new dependency on the proprietary assistant that created and hosts them. The dependency can extend beyond the model to the tool's source, saved state, data structures and access controls. A collection of convenient individual tools can become business infrastructure that is difficult to oversee or move.

Sparks is designed to make those tools organisation-owned assets. Keep a central inventory, inspect how a Spark works, review its history and schemas, govern its data access and retain its source, native files and managed data in infrastructure you control. That ownership provides the foundation for migrating Sparks between deployments and evolving their models or integrations without surrendering the application and its state to a single AI vendor.

Portability includes the data and schema, not just a screenshot or exported document. Migration draws on versioned source/native files, declared record schemas, managed records and snapshots, together with database/object-store backups and the required configuration. Moving a deployment still requires compatible runtimes, installed extensions and appropriate credentials/source permissions; automatic import from every proprietary artefact platform is not implemented.

## What you can build

- **Web Sparks:** React tools with controlled data queries, charts and persistent personal or shared records.
- **Presentations:** native PowerPoint files with browser rendering, slide/object editing, semantic frameworks and PPTX download.
- **Workbooks:** an in-browser spreadsheet editor with formulas, formatting, editable charts and XLSX download. Excel compatibility is bounded; it is not a replacement for every Excel feature.
- **Structured narratives:** editable outlines, optional blueprint guidance and coherence reviews, alongside freeform decks.

The studio includes streaming agent activity, model/reasoning/budget controls, resumable authoring, history, tagging/search, publishing and named-user sharing. Published outputs and source data have separate permissions. Connected data goes through a backend gateway; models and generated pages do not receive source credentials.

Use **New chat** on an existing Spark to discuss its data or edit its draft. Switch conversations to return to earlier work. On publication, the owner chooses whether viewers can discuss the released version and whether existing editors can start or resume a draft editing chat. [Chat modes and history](docs/spark-memory-chats.md#available-chats)

Word support and a universal typed connector SDK remain roadmap work. See [connector contracts](docs/connector-interface-contract.md) for implemented versus proposed extension boundaries.

## Confidence through inspectable data and logic

Teams can review the evidence and calculations behind a Spark before depending on its output. The people who understand the business question can check what the AI has built without needing to read all of its application code.

- **Check extracted data against the source.** Review extracted tables alongside their source documents. Saved PDF extracts reopen at the relevant page with the selected region highlighted, so reviewers can check headings, values, units and footnotes. They can correct results, adjust the selection or change the extraction method while retaining the connection to the source.
- **Understand how the results are calculated.** Important data transformations are separated from interface code and exposed as named steps. Flow and code views have AI-generated explanations in plain English: which records are matched, which are left out, how missing values are handled and how measures are calculated. JavaScript preparation shows observed input/output counts and samples; Python analysis provides input/output inspection and annotated calculation walkthroughs.
- **Inspect checks as well as explanations.** Managed Python analyses expose independent acceptance examples, expected results and actual outputs. Reviewers can see what was tested and investigate failures. JavaScript preparation captures what each step actually produced, giving reviewers evidence to compare with the explanation and the intended calculation.

Together, source-linked data review and explained calculation steps give organisations a practical way to challenge assumptions, spot extraction or matching mistakes, and decide whether a user-built tool is ready to share or use in a business process. Explanations describe the code; they are not a correctness verdict.

See [inspectable JavaScript preparation](docs/data-preparation.md) and [managed Python analysis](docs/python-analysis.md) for the implemented inspection paths and their limits.

## Safeguards for imported files

PI can attach files from approved MCP resources or public HTTPS URLs and use the same source viewers and extraction tools as uploaded files. Downloads retain their origin, are bounded and permission checked, and are parsed in an offline restricted worker. Private-source rights continue to apply to saved extracts and snapshots; a checksum checks transferred bytes, not whether a document is harmless or true.

Document text is untrusted evidence. Tool-side URL and access checks complement PI guidance, but do not eliminate prompt injection or guarantee that every permitted action matches the user's intent. Optional [ClamAV scanning](docs/file-scanner.md) gates every upload/import and retained source read when configured, rejecting scanner failures and stale signatures. It runs as a separately installed service with automatic signature updates; content disarm is not implemented. New files are held in coordinator memory, scanned, then parsed, and only stored/attached after both succeed. Existing originals are checked on access; valid scan results may be reused by exact bytes and loaded engine/database version for up to one hour. Files shows current status and per-file scan receipts; **Admin → File security** manages signature-age and timeout policy. Drag/drop errors remain visible, and PI receives failed imports as tool errors. The [file-import safeguards](docs/file-imports.md) document enforced controls, exact limits, model-provider exposure, remaining risks and deployment responsibilities.

The [bounded prompt-injection hardening](docs/prompt-injection-hardening.md) documents the extraction and PI-reading safeguards and observed adversarial tests, including an [annotated real trace](docs/prompt-injection-hardening.md#annotated-native-app-trace) showing instructions, hostile source text, its trust marker and PI's response. Standalone extraction calls expose no tools, keep source-derived text out of system instructions and validate structured results before return. Source-derived PI tool results remain labelled as evidence. These controls do not guarantee that PI cannot be misled; automatic memory capture still requires its own poisoning and scope tests.

## Enterprise administration and review

Administrators can browse the workspace's Spark catalogue by owner, type and publication/deletion status, search and sort it, and inspect source revisions and declared record schemas. This makes it possible to review what has been built and understand its dependencies beyond the visible interface.

Administration includes scanner health and persistent, audited file-security policy controls. Scanner installation, endpoint configuration and engine upgrades remain operator-managed. Local test editors receive no automatic administrator role; an explicit loopback-only development bootstrap is available in the [scanner runbook](docs/file-scanner.md).

Administration also covers member access and disablement, administrator roles, the configured sign-in provider, connector application settings, reviewed tool inventories and named-user grants. Operators install approved connector code; administrators decide which available connectors and read tools people may use, with resource/organisation restrictions where supported. Source credentials stay on the server and remain separate from platform sign-in.

The audit panel provides searchable, paged platform/authentication activity with actor, action and outcome details. Administrative source/history inspections are themselves audited. These are operational audit records, not a complete recording of every click or model thought. Data inspection remains permission checked, and sharing a Spark does not share its users' private conversations.

## Sharing Sparks and their data

Publish a selected Spark version and grant access to named people. Sharing the application, sharing its saved state and granting access to an underlying source are separate decisions.

Owners choose **personal or shared storage per managed record type**. A checklist can keep each person's progress private, while another record type in the same Spark holds a collaborative plan. Owners configure collaborators and shared-data write permissions. Version checks detect conflicting saves, and schema/version compatibility checks prevent an outdated preview from silently writing incompatible records.

The Database view exposes the current permitted record types, schemas, table data, record counts and stored-data sizes. Source history and managed data have distinct lifecycles: selecting an old source revision does not automatically rewind the database. This distinction matters when reviewing or migrating a working Spark.

## Data layer, live reads and snapshots

Web Sparks, agent research and backend analytics use a mediated data layer. It supplies permission-filtered discovery and queries, bounded paging, provenance and explicit coverage rather than placing credentials or source-fetching authority in generated frontend code. Analytics can work on backend source results or bounded user-provided inputs; retained results keep their source-access dependencies.

- **Live:** fetch through the authorised connector, with short-lived, viewer-scoped caching and current access checks.
- **Snapshot:** retain supported queries/pages as managed backend data so a refresh can reuse captured results without refetching their contents. Captured source rows stay outside the generated source file. Explicit refresh prepares a new capture and replaces its pointer only after the required checks succeed.
- **Private or shared captures:** the owner controls sharing. A shared snapshot still requires each viewer's current Spark access and underlying source rights, verified at the connector's actual permission granularity. The owner's credentials are never lent to another viewer.

Capture covers the loaded/registered queries or declared collection scope; it is not automatically an export of an entire source. Capabilities without a suitable retained-access verifier stay live, and mixed freshness is shown explicitly. Snapshotting protects a retained view of data, but it does not guarantee a source-wide, transactionally consistent historical backup. Deliberately embedded or downloaded copies have their own sharing boundary.

The data layer also manages Spark-owned records and their versioned schemas. PostgreSQL holds durable records and metadata; S3-compatible storage holds immutable objects and native files; Redis supplies transient caching. Keeping these under the operator's control supports inspection, backup/restore and migration of the working application, including its state.

## MCP connectors and extensions

Install reviewed MCP connector packages through the operator-controlled extension API, then manage them through the common connector catalogue. Knowledge providers may span documents, email, Slack, Calendar, Airtable and registered datasets. CC Brain is one optional cross-source knowledge connector. The implemented installable transport is HTTP MCP; built-in adapters also cover isolated stdio MCP and HTTP API/service-key sources. Connectors keep their native tool contracts while sharing the platform's credential, policy, audit and data-access boundary.

Administrators approve the tool inventory and users; users connect their source accounts and enable allowed connectors for a Spark. Generated code calls the backend data API, which enforces the approved tools and reader's authority. An MCP connection alone does not establish permission to share retained data or enable every advertised tool.

The public repository includes the [installed-extension interface](docs/extensions.md), an [example connector](examples/connectors/notes.mjs), its configuration schema and policy tests. To bring your own knowledge service, follow [the connection guide](docs/connect-a-knowledge-service.md) and [knowledge MCP tool profile](docs/knowledge-mcp-profile.md), with clearly invented schemas/examples that you replace with the provider’s actual native tools. The [data connector contract](docs/connector-interface-contract.md) describes typed search/document/dataset bindings, paging and permission-safe retention. A portable SDK for all of those richer typed bindings remains planned; the current HTTP-provider registration API is implemented.

## Run the service in Docker

The trusted application can run in its own container, alongside separate storage and isolated authoring/build workers. Its image contains the public core; optional private connectors/content and protected credentials are mounted at deployment time.

```sh
CONTAINER_ENGINE=docker npm run build:app
APP_CONTAINER_CONFIG=/absolute/private/app-container.json npm run app:up
APP_CONTAINER_CONFIG=/absolute/private/app-container.json npm run app:status
```

Configure real sign-in, durable storage, the worker images and protected mounts first. The [container runbook](docs/app-container.md) includes example profiles, networking, persistence, backups and rollback. Docker Desktop on Mac is verified; native-host development remains available below.

## Try it locally

You need Node.js 22 or later, npm, a running Docker or rootless Podman engine, and the pinned Pi CLI and a model provider. The application resolves model credentials on the trusted host; they are not mounted into authoring containers.

```sh
npm ci
npx playwright install chromium
npm install --prefix .local/pi @earendil-works/pi-coding-agent@1.4.0
export PATH="$PWD/.local/pi/node_modules/.bin:$PATH"
# Configure Pi's model/provider, or supply the host's OPENROUTER_API_KEY.
export OPENROUTER_API_KEY="your-key"
export PI_MODEL="openrouter/your-model-id"
export CONTAINER_ENGINE=docker
npm run build
npm run build:worker
npm run dev
```

The example above configures the legacy OpenRouter default. Alternatively, open **Platform administration → Models** to save provider keys, allow or block models and vendors, and choose separate models for builds, discussion chat, explanations, document extraction and general analysis. Supported providers are OpenRouter, Fireworks, OpenAI and Anthropic. See [server model settings](docs/development.md#server-model-settings). Do not commit your key. You can select supported models and authoring limits in the studio. Model calls and connected searches can incur provider charges.

Open [127.0.0.1:4310](http://127.0.0.1:4310). This default development mode uses synthetic local identities and file-backed state in `.phase0`; it is for a local developer, not a shared deployment. Create a Spark with **No data** to start from a brief. An isolated preview uses `*.localhost:4311`.

For Podman, set `CONTAINER_ENGINE=podman` and start your rootless engine/machine before building. Container isolation is required for agent work; the process compiler fallback is a debugging option, not an equivalent security boundary.

Uploaded Excel/PDF reading and native PowerPoint generation can use the document worker:

```sh
CONTAINER_ENGINE=docker npm run build:office
export DOCUMENT_WORKER_IMAGE=localhost/sparks-native-worker:1
```

The normal slide preview renders in the browser. The native worker uses python-pptx, Pillow and three pinned native PPTX helpers; see [worker details](docs/native-worker.md) and [credits](docs/open-source.md). Spreadsheet viewing/editing uses the built JavaScript bundle.

## Architecture

### Container view

```mermaid
flowchart TB
  subgraph Browser["Browser: separate Studio and preview origins"]
    Studio["Studio, chat and administration"]
    Preview["Spark preview and native editors"]
  end
  subgraph Trusted["Trusted coordinator boundary"]
    App["Node app: identity, permissions, tool relay and storage access"]
    Engine["Container engine: host-level orchestration authority"]
  end
  subgraph AgentNet["Private internal session network"]
    PI["PI worker: no provider or source credentials"]
    Relay["Scoped model/tool relay"]
  end
  subgraph Offline["Separate offline worker containers"]
    Reader["Document reader and native-file worker"]
    Python["Managed Python analysis"]
    Build["Compiler"]
  end
  subgraph ConnectorNet["Approved source-worker network"]
    MCP["Optional stdio MCP worker: source-scoped credentials"]
  end
  subgraph ScanService["Optional separately installed scanner service"]
    Clam["ClamAV and FreshClam: private scan endpoint"]
    Signatures[("Persistent signatures")]
  end
  subgraph StoreNet["Coordinator-only storage access"]
    Metadata[("PostgreSQL: metadata and records")]
    Objects[("S3-compatible: originals, extracts and snapshots")]
    Cache[("Redis: transient cache")]
  end
  External["OIDC, model providers and approved data sources"]
  Web["Public HTTPS files: validated destination and redirects"]
  CDN["ClamAV signature update service"]
  Studio --> App
  Studio --> Preview
  Preview -->|"permission-checked broker"| App
  PI --> Relay --> App
  App --> External
  App --> Web
  App --> MCP
  MCP -->|"approved source only"| External
  App -->|"bounded byte stream; scan before parsing"| Clam
  Clam --- Signatures
  Clam -->|"signature downloads"| CDN
  App -->|"approved bytes only"| Reader
  App --> Python
  App --> Build
  App --> Metadata
  App -->|"new upload stored only after scan and parse pass"| Objects
  App --> Cache
  App -.-> Engine
  Engine -. "launch and limit workers" .-> AgentNet
  Engine -.-> Offline
  Engine -.-> ConnectorNet
```

The diagram shows the recommended configured deployment; native development runs the trusted app on the host. Boundaries are containers, networks and browser origins, not dedicated VMs. The application image contains the public core. Optional private packages and protected configuration are mounted separately; persistent state survives container replacement. Only the trusted app receives the container-engine socket. Pi, compiler and native-file workers receive no engine socket or ambient model/storage credentials; approved source workers receive only the credentials needed for their connector.

PostgreSQL holds durable metadata, conversations and managed records. S3-compatible storage holds immutable source/native files and retained objects; Redis provides transient caching. Storage can instead use managed external services. Browser previews remain isolated from Studio, and data access passes through the permission-checking backend. Containers on one host share its kernel; this is not a separate-VM boundary.

The optional scanner is a separate service with no app/state/source mounts or source credentials. The convenience installation runs ClamAV and FreshClam together with outbound access for updates; it is **not networkless**. Its TCP endpoint is unauthenticated and must remain private (loopback-only in the native installer). Document, compiler and Python workers are offline. Approved stdio connector workers are a separate exception: they need source-network access and only their connector credentials.

See [architecture details and boundary matrix](docs/architecture.md) and the [container deployment runbook](docs/app-container.md) for networking, mounts, persistence and rollback. Native-host startup and the lightweight file store remain available for development.

For another team bringing its own knowledge service, use the [supported-feature matrix and acceptance checklist](docs/team-handoff.md). The native MCP connection path and published chat work without a private package; source-specific typed APIs and general retained-data verifiers have separate contracts.

## Configure a shared deployment

Use a real OIDC sign-in provider, durable PostgreSQL/Redis/S3-compatible services, approved studio/preview origins, supervised services and a configured container engine. Google is one compatible OIDC provider; source connections are independent of signing into Sparks.

[Setup and configuration](docs/setup.md) describes the environment variables and secret-file boundaries. [Extensions](docs/extensions.md) explains installing reviewed MCP connectors and optional content packs. The [public connector contract](docs/connector-interface-contract.md) covers paging, coverage, snapshots and source permission checks.

This is an evolving application. Test your source permissions, model routes, backup/restore and native-file compatibility before relying on a deployment. Downloaded or deliberately embedded copies of data are shared content; query-time source checks cannot revoke those copies.

## Development and verification

This repository is the independently maintained public core. Optional connector/content packages live in separate checkouts and load through protected operator configuration; they are not copied into this source tree. See [development and release](docs/development.md) for package installation and pinned deployments.


```sh
npm run typecheck
npm test
npm run build
```

Unit tests use local doubles; the suite does not intentionally call a paid model. Some tests need permission to bind loopback ports. Separately maintained extension packages may supply additional browser/integration suites with Chromium, container or durable-storage prerequisites. Use disposable test state and schemas; see [the setup guide](docs/setup.md#verification).

Keep changes focused, explain the behavior and its limits, and include relevant verification. See [contributing](CONTRIBUTING.md) for the public/private source boundary and contribution terms.

## Licence and acknowledgements

The public base is available under [Apache-2.0](LICENSE), permitting use, modification and commercial redistribution subject to its terms. [Licence scope](LICENSE-SCOPE.md) distinguishes the core from separately installed packages. This licence does not grant trademark rights.

Sparks builds on Pi, React, TanStack Charts, Univer OSS, aiden0z/pptx-renderer, python-pptx, Radix/shadcn, Tailwind and many other projects. Thanks to their authors and maintainers. [Credits and preserved notices](docs/open-source.md), [direct dependency inventory](docs/open-source-npm.md) and [NOTICE](NOTICE) distinguish shipped dependencies from experiments. Third-party components retain their own licences.
