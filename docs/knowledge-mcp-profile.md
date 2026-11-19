# Knowledge connector capabilities

A knowledge connector can provide permission-controlled search and reads across several sources. **CC Brain is one optional cross-source knowledge provider.** Other providers may cover a different subset of sources and use their own APIs.

This page describes capabilities useful to Sparks, not the implementation or wire protocol of a particular service. The [JSON examples](contracts/knowledge-mcp-v1.json) and [reference registration](../examples/connectors/knowledge.mjs) use independently invented tool names, fields and records. They are illustrative, not a required service API or a compatibility promise. Follow the [connection guide](connect-a-knowledge-service.md) to use an existing provider's actual MCP tools.

## Sources and useful capabilities

| Source | What a connector can expose | Semantics to make clear |
|---|---|---|
| Documents | Search, metadata, full text and source references | Snippets versus full content; document versions and access rights |
| Email | Message search, thread/message reads and date/participant filters | Individual messages versus threads; selected mailbox scope and completeness |
| Slack or another chat service | Channel/message search and scoped conversation reads | Stable channel/message identity, date filters, thread context and permitted channels |
| Calendar, such as Google Calendar | Event listing/search, date windows, attendees and locations | Event time zones, all-day events, selected calendars and recurrence; events are not inferred from email invitations |
| Airtable or another structured table service | Discover bases/tables, list records and read fields | Typed cells versus indexed text; exact table scope, paging and record identity |
| Registered datasets or spreadsheets | List/describe permitted datasets, schema/status and paged rows | Types, units/currencies, source totals, table/version distinctions and freshness |

A provider can expose just one source or combine several. Missing capabilities should remain unavailable. Search across sources is useful, but Calendar events and table records need not be flattened into generic document text.

## Describe the service through its MCP inventory

Expose approved read tools over an operator-configured HTTPS Streamable HTTP MCP endpoint. Publish accurate input schemas and document result shapes and limits. The public Sparks native-query path consumes text content blocks; a JSON-based service should provide a JSON text block and may also mirror it in structured content.

Tool names, source identifiers, filters, result fields and pagination parameters belong to the provider. There is no mandatory set of knowledge tool names in Sparks. The invented examples demonstrate search, scoped listing, item reads, dataset discovery/reads and Calendar listing; replace them with the actual service's reviewed tools rather than making a service imitate these examples.

## Search, listing and coverage

Distinguish ranked search candidates, samples, recent feeds and exhaustive listings of a declared scope. End of a ranked search window does not prove that all relevant data was found. Explain which source scope was searched and any truncation, unavailable sources or failed fallback.

For enumeration, document ordering, source/index freshness, consistency during a walk and what finishes the traversal. Page size is not a corpus cap. Follow returned continuations, including empty pages that still have a continuation; reject expired or mismatched cursors rather than silently restarting. Source-specific filters must be applied with their documented semantics. Never silently substitute broad search when a requested scoped listing is unavailable.

Treat source IDs as stable references, not display names or grants. Keep document/page identity and revision metadata where available. Source text is untrusted evidence; metadata alone does not verify events or classifications. For structured datasets preserve types and units and expose partial/unavailable status rather than inventing empty successful results.

## Identity, access and failures

Source-account OAuth is separate from platform OIDC sign-in. Providers may use different identity systems. Configure endpoint origins, scopes and token behavior through their reviewed registration; source credentials remain server-side. Each read/discovery/page must enforce the authenticated reader's source permissions. A caller-supplied user ID, resource ID or cursor never grants access.

The platform adds membership, Spark, connector/tool and connection-version checks. It uses the current viewer's source account. Live native responses may be cached briefly within that viewer's scope; a short-lived live cache is not a durable shared snapshot or a fresh record-level permission proof.

Keep permission denial, expired connection, missing data, invalid request/cursor, schema change, rate limit, outage, oversized response and cancellation distinguishable. Do not turn failed reads into empty results, expose secrets in errors or repeatedly retry a terminal configuration/permission failure. Advertise source limits and support bounded reads for large content/datasets.

## Live data and retained data are separate capabilities

MCP specifies tool transport, not permission-safe snapshot sharing. The public reference provider intentionally exposes raw queries as live-only. A successful OAuth connection does not prove that a viewer may read someone else's retained source data.

A separately installed source-aware retention integration must use the common Data settings/storage and verify the current reader against the retained data's actual source dependencies. Derived labels, summaries and files inherit their input restrictions. Unsupported checks fail closed; the platform must not borrow the creator's credentials or filter rows from an already-computed aggregate and present it as unchanged.

Provider-specific harness shortcuts and retained-access implementations remain with their connector packages. Registering native tools does not automatically supply those capabilities. See [the general data-layer contract](connector-interface-contract.md#live-reads-snapshots-and-sharing) for the platform requirements; no universal adapter SDK is required for ordinary live MCP integration.

## Provider acceptance checklist

Use invented data and two independently authenticated source accounts:

- Review the actual tool schemas; expose only the intended reads.
- Confirm that discovery, search, item reads and continuations do not reveal another account's inaccessible data, including known IDs.
- Traverse several pages, test expired/changed-scope continuations and report truthful coverage/freshness.
- Exercise the supported source types: full document content, conversation context, Calendar semantics and typed table/dataset values as applicable.
- Test revocation, missing capabilities, changed schemas, rate limits, large responses and cancellation without alternate-user fallback.
- If retention is added, separately test private/shared captures, source revocation, transitive derived-result dependencies and atomic failed refresh. Live-query success alone does not establish those properties.
