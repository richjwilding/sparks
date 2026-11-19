# Data connector extension contract

**Status:** The operator-installed HTTP MCP provider API, configuration schema and source-free example/tests are implemented; see [extensions](extensions.md). The richer typed `DataBinding` signatures and conformance criteria below remain a design contract, not a released portable typed-binding SDK. The security requirements apply to existing capability adapters as well.

The public repository includes this specification, an installed-extension configuration schema, a source-free HTTP MCP example and its policy conformance tests. The richer typed-binding schemas and a full typed-binding conformance kit remain delivery requirements. Another team must be able to implement a knowledge connector using only public interfaces, without private connector code, organisation blueprints or client data. Branding is independent of this boundary.

For connecting a knowledge service now, use the [knowledge MCP profile](knowledge-mcp-profile.md) and [practical installation guide](connect-a-knowledge-service.md). These describe source capabilities, an invented example service and the implemented generic HTTP MCP path. Providers retain their own tool contracts. A universal wrapper/typed SDK for arbitrary MCPs is not required for the repository split; the broader logical binding interface below remains deferred. Native tools keep their own shapes, and provider-specific convenience APIs require their corresponding package.

## Extension boundaries

A connector combines four separately versioned parts:

| Part | Contract |
|---|---|
| Definition | Stable connector ID, display name, adapter version, approved transport/profile, credential profile, reviewed tool schemas, supported capabilities and limits |
| Credentials | Server-only connection/status/refresh/disconnect; optional resource selection; generation and configuration-version fences |
| Transport | Approved HTTP MCP, isolated stdio MCP or HTTP API; bounded calls, schema inventory, cancellation and safe errors |
| Data binding | Validated mappings into discovery, search, listing, document and dataset reads, plus coverage, provenance and retained-access verification |

The platform owns membership, Spark permissions, named-user/tool grants, credential storage, live caches, snapshot persistence and audit. An adapter supplies source semantics. MCP compatibility alone does not supply a data binding or permission-safe snapshots.

Operators install pinned, reviewed adapter packages. Administrators configure only validated fields within approved profiles and approve read tools/users. This does not introduce arbitrary uploaded code, URLs, commands or a plugin marketplace. Platform OIDC sign-in remains independent of source OAuth.

## Logical interface

These signatures describe the intended public boundary; they are not imports available in the current application. Publish concrete machine-readable schemas and an importable entry point if this broader typed SDK is implemented. The service-profile tool schemas are published separately and do not expose these proposed types.

```ts
interface DataBinding {
  contractVersion: '1';
  id: string;
  version: string;
  discover(context: TrustedContext, signal: AbortSignal): Promise<Discovery>;
  validate(request: unknown): ValidatedRequest;
  read(context: TrustedContext, request: ValidatedRequest,
       signal: AbortSignal): Promise<DataPage>;
  // Optional: absence means protected results cannot be retained/shared.
  verifyRetainedAccess?(context: TrustedContext, manifest: RetainedManifest,
       signal: AbortSignal): Promise<AccessDecision>;
}
```

`TrustedContext` is constructed by the gateway, never deserialised from a browser/model request. It supplies the current internal user, Spark/release binding, effective source/resource/tool grants and policy/configuration/credential generations. Source calls use a server-provided, policy-checked dispatch service; the binding does not accept a caller-selected credential owner. Recheck relevant generations and Spark access after asynchronous source calls and before returning data or committing retained pointers.

`Discovery` is permission-filtered metadata: capability IDs/versions, supported operations and query schemas, result schemas, limits, paging/order semantics, coverage guarantees and capture eligibility. Do not expose inaccessible dataset names or fields. Unsupported capabilities are absent or explicitly unavailable; they never silently fall back to a different source or ranked search.

`ValidatedRequest` identifies a capability, operation, parameters and optional bounded page size/cursor. Query schemas allowlist fields and reject unknown fields, excessive depth/bytes and unapproved operations. No arbitrary SQL, URL fetches or external writes are implied. Published capability versions must define their exact request/response schemas.

`DataPage` contains:

| Field | Meaning |
|---|---|
| `rows` | Bounded typed records with stable source-scoped IDs; no fabricated IDs for later source joins |
| `schema` | Record schema or its versioned reference, including nullability and field semantics |
| `nextCursor` | Opaque continuation or null; the platform wraps source cursors in a caller/query-bound continuation |
| `totalRows` | Exact total only when the source guarantees it; otherwise null |
| `complete` | Whether the declared query traversal is complete, subject to the coverage explanation |
| `provenance` | Connector/binding version, source/resource references, observation time, actual live/snapshot mode, coverage and restrictions |
| `retainedManifest` | Optional server-only access dependencies needed to recheck retained results; not credentials |

Coverage distinguishes ranked candidates, exact indexed enumeration, bounded samples and direct source reads. Include stop reason, loaded counts and available index/freshness information. End of a ranked window is not proof of corpus completeness. Do not call a chunk a document: document-oriented bindings must explain grouping, missing fragments and truncation. Large corpora are streamed/paged server-side into bounded analysis batches, not sent wholesale through the browser or a single model request.

## Capabilities and source shapes

A knowledge-style provider may expose these independently:

| Capability | Required semantics when advertised |
|---|---|
| Search | Query/filter schema; ranked versus exhaustive behavior; paging and relevance-floor semantics |
| Collection/list | Exact declared scope, deterministic traversal rules, deduplication and truthful enumeration coverage |
| Document/context read | Stable source identity, content format, bounded document/chunk/context reads and source citations |
| Named dataset | Permission-filtered list/describe/read, typed fields, dataset/schema version and pagination |
| Calendar/feed | Explicit scope/date window, event ordering, continuation and freshness semantics |

Bindings retain useful native types. A calendar event does not need to become a generic document, and a native MCP text block is not automatically a typed table. Future providers may implement only a subset. Generic approved native tool calls can remain available independently; their responses cannot become protected snapshots merely because a capability elsewhere supports retention.

## Live reads, snapshots and sharing

The shared backend owns capture IDs, immutable payloads/manifests, personal/shared policy, refresh and active pointers. An adapter must not implement its own UI storage-mode toggle or snapshot database. Generated Sparks use the data API; provenance reports the effective mode where some capabilities remain live.

Capture covers explicitly registered queries/pages or a declared collection plan, not an automatic export of an entire source. Refresh prepares bounded reads and checks outside the commit lock; an atomic version-checked commit replaces pointers only after every required check succeeds. Failure/cancellation leaves the previous capture available. Preserve historical releases and captures.

`RetainedManifest` identifies the connector/binding/schema versions, captured query and resource scope, stable record/source references and transitive input dependencies. Internal persistence may store more detail, but no bearer tokens. Derived analyses must retain the dependencies of their inputs; model-generated output is not permission-free merely because it is a summary.

Before returning a retained payload:

1. Check current Spark/release access and explicit sharing eligibility.
2. Resolve the immutable payload reference without returning its body yet.
3. Recheck source/tool/resource policy and the **reader's** connection.
4. Ask the binding to verify the reader's current rights to the captured dependencies at the source's real granularity.
5. Recheck generations/bindings before releasing the payload.

`AccessDecision` reports allowed/denied/unsupported, checked time and verification scope. Denied or unsupported checks fail closed. Never retry with the creator's/admin's credentials. Broad organisation/tool proof is acceptable only where the reviewed source contract actually guarantees that scope; do not replace document ACL checks with connector consent. Short-lived proofs must be fenced by reader, load scope, source/configuration/policy/credential generations and retained bindings. A new load requires a fresh permission boundary.

If rights to only part of a derived output can be proven, deny the retained output unless an explicitly supported recomputation/filtering path can safely produce a new result. Do not silently remove input rows and retain an old aggregate. Deliberately embedded copies in source code/downloaded files cannot be protected by later query-time checks; distinguish those exports from managed retained data.

## Paging, failures and compatibility

- Continuations bind to user, Spark/release, connector/resource, canonical query, ordering/page-size rules and relevant policy versions. Reject mismatches, cycles and expired walks explicitly.
- Recheck access on every page. Expose partial results and stop reasons; never convert failure into a successful empty result.
- Honour cancellation and bound response bytes, record sizes, pages, source calls, concurrency and elapsed time. Advertise effective limits rather than copying one provider's limits into the universal contract.
- Classify invalid input, reconnect required, forbidden, configuration/schema change, rate limit, transient outage, oversized result and unsupported operation. Return safe messages and retryability; missing credentials/configuration and permission denials are terminal until corrected. No automatic model/provider/source fallback.
- Version request/result schemas, adapter definitions and retained manifests. Inventory changes require review before enabling tools. Unknown retained formats fail closed; migrations declare compatibility and preserve old immutable references.
- Audit metadata (actor, connector, capability/tool, outcome, timing and safe counts), excluding tokens, private message bodies and secrets.

## Typed-binding conformance kit and acceptance (planned)

Ship an invented-data connector with two source principals, restricted documents, a typed dataset, paged collection and controllable failures. It must use the same extension entry point as private adapters. Tests must cover:

- Build/start/discovery with no private package or organisation material installed.
- Read-only tool enforcement and denied discovery/query fields.
- Reader isolation across live cache, paging, snapshots, derived results and exports.
- A viewer with Spark access but no source rights cannot read the owner's capture.
- Revocation/reconnect/policy changes during reads and snapshot preparation reject stale results.
- Shared versus personal captures, refresh failure atomicity and release pinning.
- Ranked versus exhaustive coverage; paging exhaustion, duplicates, expiry and cancellation.
- Schema changes, unsupported retention, bounded batching and terminal-error retry behavior.
- A new adapter implemented using only public documentation/schemas, without private implementation imports.

Publish the adapter-author walkthrough and compatibility/version policy alongside those tests before describing the extension API as supported. Keep private compatibility tests in the private package; public tests must contain no copied client records or private blueprint content.

## Current implementation mapping

The internal `ConnectorRegistry`, OAuth broker, HTTP/stdio runners and data-cache service already implement substantial shared policy/transport/retention behavior. Provider capability bindings currently have internal, provider-specific entry points. This document does not claim they have already been extracted into the logical interface above. Extraction must preserve existing query aliases, saved references and source ACL checks while replacing private imports with the approved registration boundary.

See [architecture](architecture.md), [the implemented installed-extension API](extensions.md), [configuration](setup.md) and the source-free `tests/installed-extensions.test.mjs`. The public export must retain this provider-neutral contract; private integration guides may supplement it.
