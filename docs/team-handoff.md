# Bring your own knowledge source

Another team can build and run Sparks core without any private connector repository, organisation content, source credentials or existing runtime state. Install a reviewed direct HTTP typed binding or HTTP MCP connector and connect each user's source account independently of platform OIDC sign-in.

## Supported boundary

| Feature | Current contract |
|---|---|
| Install a provider | Operator-owned `register(host)` module, registration API v1 |
| Authenticate users | Source OAuth authorization code + PKCE, confidential client credentials and supported refresh behavior; separate platform OIDC |
| Read source data | Approved native MCP tools through `query({dataset:'mcp',connector,tool,arguments})` |
| Discover capabilities | Reviewed read-tool input schemas; the source's own result and paging semantics |
| Ask questions in a published Spark | Optional trusted `chatQuery`, or release-pinned queries previously loaded by the owner |
| Reopen private chat answers | Fresh reads as the same viewer must reproduce the referenced evidence; changed, inaccessible or unverifiable evidence hides the old answer |
| Retain source snapshots or derived datasets | Requires an appropriate source-aware retained-access binding; a raw MCP registration alone remains live-only |
| Typed discovery, reads, and managed snapshots | Operator-installed [direct HTTPS typed binding](extensions.md#direct-http-typed-data-bindings), with provider-defined schemas and a reader-access verifier for snapshots |

Existing compatibility query names do not define a protocol new services must imitate. The [connection guide](connect-a-knowledge-service.md), [invented service examples](contracts/knowledge-mcp-v1.json) and [registration example](../examples/connectors/knowledge.mjs) are sufficient for native live integration. For a retrieval API that exposes typed data directly, use the [typed registration example](../examples/connectors/typed-knowledge.mjs). Do not advertise automatic feature parity with a separately installed source package.

## Verify a standalone checkout

Use Node 22+, npm and a running Docker engine. Follow the [quickstart](../README.md#try-it-locally) for model credentials and the pinned Pi CLI. Use `SPARKS_EXTENSIONS_CONFIG=none` for a core-only check, then select an operator-owned extension configuration when installing your provider.

```sh
npm ci
SPARKS_EXTENSIONS_CONFIG=none npm run build
SPARKS_EXTENSIONS_CONFIG=none npm run typecheck
SPARKS_EXTENSIONS_CONFIG=none npm test
npm run test:knowledge
npm run check:distribution
```

`test:knowledge` requires OpenSSL to create an ephemeral, self-signed HTTPS fixture certificate. It uses two synthetic source accounts and real local OAuth, direct HTTPS and MCP exchanges, with no private package or paid model calls. The test transport trusts only that fixture's certificate; production HTTPS and exact-origin checks stay enabled. The explicit acceptance command fails with an installation instruction if OpenSSL is absent; the general unit suite reports the HTTPS fixture tests as skipped in that case.

The suite covers registration, inventory approval, paging, per-reader data, foreign-record denial, write blocking, schema changes, revocation, unsupported retention, private published chat, late revocation and publication query pinning. Validate the same properties against your actual service before production use; synthetic accounts cannot establish a real user's upstream rights.

For real XLS/XLSX checks, build the native reader with `CONTAINER_ENGINE=docker npm run build:office`, then run with `UPLOADED_DATA_TEST_EXCEL=1 CONTAINER_ENGINE=docker DOCUMENT_WORKER_IMAGE=localhost/sparks-native-worker:1`. Set `DOCUMENT_WORKER_IMAGE` on the native app too. The canonical default Studio URL is `http://127.0.0.1:4310`; using `localhost` requires explicitly setting `STUDIO_ORIGIN=http://localhost:4310`.

## Configure and accept the real provider

For a direct retrieval API, follow the [typed connector setup and two-user acceptance steps](extensions.md#set-up-a-deployment). The steps below apply to HTTP MCP providers.

1. Install a reviewed registration using the [connection guide](connect-a-knowledge-service.md). Keep approved endpoint origins, scopes and allowed read tools narrow. Store stable vault keys and credentials in protected operator configuration.
2. Configure the source OAuth application, register the exact callback, connect an administrator, review the remote schemas, and grant intended reads and users.
3. Connect two independent user accounts. Enable the provider on a source-free Spark and test native reads and continuations under each account. A known record ID must not grant access to another account's data.
4. Build and load a Spark using runtime queries. If the provider defines no `chatQuery`, load the intended queries before publishing; publishing freezes that query scope for chat independently of subsequent draft reads. Existing releases require republishing to acquire newly loaded queries.
5. Exercise published chat, source revocation, application disconnect, tool-schema changes and denied access during a slow answer. Check that the creator's source credentials are never substituted for the viewer's.
6. Keep snapshots and retained derivatives disabled until an appropriate source-access verifier has separate acceptance coverage. Published chat's conservative fresh-read verification does not grant general snapshot rights.

Chat reads at most four approved query responses per request and applies its existing text/token budget. It does not enumerate a corpus or automatically follow provider pagination. A provider without a configured or published read scope returns an actionable configuration error. Private chat history returns the latest twelve messages; old source answers are checked again before disclosure. A change in a source payload, including volatile timestamps, can intentionally invalidate an old answer.

Share an exact reviewed Git revision with named repository access. Use `npm run export:public -- /absolute/new/export-directory` for an allowlisted, history-free source export. `PUBLIC_EXPORT.json` is generated only in that export and describes those exact file bytes; it is not a maintained checkout manifest. The source licence and preserved notices do not certify a packaged image's full transitive/binary notice bundle. Follow the separate [container release checks](app-container.md) before distributing images or deploying a shared service.
