# Architecture

Sparks runs a trusted Node application container alongside isolated authoring/build workers and browser previews. Native-host startup remains available for development. React Studio manages conversations and files; it does not hold provider keys. The backend owns identity, memberships, connector/tool policy, queries, analytics, authoring coordination and persistence.

```mermaid
flowchart TD
    U[User / Studio] --> H[Trusted application container]
    I[Configured OIDC provider] --> H
    H --> P[Isolated Pi worker]
    P --> R[Mediated model and tool relay]
    R --> H
    H --> C[Approved connector registry]
    C --> S[Data sources]
    H --> D[Durable metadata / managed records]
    H --> O[Immutable objects / native files]
    H --> Q[Transient cache]
    H --> B[Offline compiler / native worker]
    U --> V[Isolated Spark preview / native editor]
    V --> H
```

## Data and authority

Sign-in establishes a stable internal user and a platform session. Source connections are independent and server-held. Every source read intersects current membership, Spark permissions, enabled connectors/tools and the reader's upstream rights. Models and generated code cannot choose a credential owner or bypass these checks. Only reviewed read tools are available; external backend writes require their own future action boundary.

Live reads have bounded, viewer-scoped caches. Captures are immutable managed results, with a manifest of query/source dependencies. A shared capture is readable only after current Spark/share checks and source verification at the provider's actual granularity. Unsupported verification fails closed. A retained analysis inherits its inputs' restrictions. Static content intentionally embedded into a file or shared source is a different sharing boundary.

## Files, history and editing

The host coordinates source revisions and native projects. Web output is compiled against a pinned runtime and shown in an isolated frame. Presentation output is a native PPTX with a browser renderer and direct edit actions; a worker produces native file updates. Workbook output combines an editable browser snapshot and XLSX export. Manual edits can be grouped into history batches while preserving immutable previous revisions.

Optional document plans retain intended audience, argument, sections, source references and file links. Content packs supply version/hash-pinned blueprint rules without hardcoding their required inputs in Spark management. Freeform authoring requires no recipe. Coherence checks supplement the plan and can identify non-adjacent ripple effects; the structure is not restricted to a DAG.

## Storage and operations

PostgreSQL stores durable metadata, conversations and managed records; S3-compatible storage stores immutable objects. Redis caches transient work. Local file storage is for development. Source credentials, identity secrets and user output remain distinct from untrusted worker mounts. Docker/rootless Podman workers have explicit resource/network/filesystem limits; sharing a host is not a claim of separate-kernel isolation.

The application container alone holds the engine socket; workers remain sibling containers with no socket, shared credentials or storage mounts. Engine access is still trusted host-level orchestration authority. Private extension packages/configuration are mounted separately from the core-only image. Persistent state and immutable historical runtime assets survive image replacement.

Workers invoke model/tool access through controlled relays. Build success does not imply a real browser review or source ACL validation. Streaming progress, pause/resume and explicit failure information describe the actual work. Rollouts retain private config, backups and historical runtime hashes.

See [application container deployment](app-container.md), [setup](setup.md), [extensions](extensions.md) and the [connector interface contract](connector-interface-contract.md).
