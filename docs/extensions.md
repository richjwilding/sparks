# Installed extensions and content packs

Sparks loads reviewed code and content chosen by its operator. An administrator's connector settings and tool/user approvals are separate from installing executable code. A model, Spark or browser request cannot install an extension or choose a module path.

## Installed connector API, version 1

Set `SPARKS_EXTENSIONS_CONFIG` to an owner-only JSON file, or use `.local/extensions.json`. Omit it for a core-only installation; `SPARKS_EXTENSIONS_CONFIG=none` explicitly disables installed packages. A specified but missing/invalid configuration fails startup. Paths are relative to that configuration file.

```json
{
  "format": 1,
  "extensions": [{"id": "example-notes", "entrypoint": "../examples/connectors/notes.mjs"}],
  "contentPacks": []
}
```

An entry point exports `async register(host)`. The host has `contractVersion:1`. Return `{contractVersion:1,id,version,connectors}`. Each connector has a unique `id` and `configure({settings,operatorIdentityConfig})` function. `settings` comes from the trusted admin configuration's `connectorExtensions[id]`; return null when not configured. The legacy identity argument is for compatibility packages, not a source of viewer credentials.

The current installable transport is HTTP MCP. A configured provider declares its stable ID/label/version, approved HTTPS MCP and OAuth endpoints, narrow scopes, allowed read-tool names, credential dispatch function, optional organisation-selection strategy and supported authentication behavior. See [the example](../examples/connectors/notes.mjs). Do not widen scopes or follow credential-bearing redirects. Other native transports and service-key sources have built-in adapters; arbitrary executables are not an administrator setting.

The provider joins the existing registry. Administrators configure application credentials, review the remote inventory and its schemas, approve read tools and named users. Users connect their own source account in Connections and enable the source in Spark data settings. Generated code calls the mediated data API:

```js
query({dataset:'mcp',connector:'example-notes',tool:'list_notes',arguments:{}})
```

An optional `chatQuery({text,limit,signal})` maps a published-chat question to `{tool,arguments}` within that provider. It uses the viewer’s account, approved read-tool schemas and conservative fresh-evidence checks. Without it, chat uses owner-loaded queries pinned at publication. See [published-chat setup](connect-a-knowledge-service.md#6-enable-private-chat-on-published-sparks).

Raw MCP results retain their native text/content-block semantics and explicit coverage. Tool-specific pages belong inside `arguments`; no universal exhaustive inventory or typed table is inferred. The browser/model never receives the provider token. The registry checks membership, Spark access, enabled connector/tool, reviewed schema and connection generations before/after dispatch. Unknown tools and writes remain blocked.

The example requires your own compatible notes service; it is not a deployed service or a working credential. Its tests use invented MCP responses. Protected raw results declare `snapshotSupport:false`: a viewer's consent alone cannot prove access to retained records. Do not turn this flag on without an approved verifier at the source's actual scope. Tenant-scoped adapters may implement the existing reviewed organisation/tool verifier; record-level ACL sources need their corresponding capability binding.

[The data connector contract](connector-interface-contract.md) specifies the richer typed search/document/dataset binding and retained-access obligations. That logical `DataBinding` interface is a design contract, not a released drop-in typed-binding SDK. The installed HTTP-provider API above is implemented; the legacy knowledge compatibility slot preserves saved queries in optional packages. This distinction avoids requiring authors to copy a private connector to build a standard MCP integration.

## Knowledge services without a universal wrapper

A knowledge provider can expose document/email/chat search, Calendar events, Airtable records or registered datasets through its own reviewed MCP tools. Follow the [capability guide](knowledge-mcp-profile.md), [connection instructions](connect-a-knowledge-service.md), [invented JSON examples](contracts/knowledge-mcp-v1.json) and [reference registration](../examples/connectors/knowledge.mjs). These examples do not disclose or require a particular provider's protocol. No universal typed-binding SDK is needed for ordinary native calls. Convenience APIs and retention verifiers belong to their source-specific packages; raw queries remain live-only until an appropriate verifier is installed.

## Compatibility source boundary

An optional primary-source compatibility package owns its query validation, query fingerprints, retained-payload codec, reader-access verification and detailed authoring guidance. Core owns storage transactions, publication, source-policy fences and access to Spark records. Removing the package does not rewrite saved data: reads requiring its verifier fail closed until the matching package is restored.

The compatibility slot uses an explicitly checked version-2 contract, separate from the version-1 connector registration API above. Install matching core/package versions together. It is an internal migration boundary, not the proposed general typed-binding SDK. Existing stored query identifiers and snapshot formats remain compatible; they are not a public provider protocol.

Source guidance is disclosed on demand through the data/analytics guidance tools. Trusted installed packages also supply bounded TypeScript declarations to the compiler as input data. Build workers do not mount or execute the private package. Compiled output records the declaration hash for reproducibility. A core-only installation includes neither those declarations nor the source-specific guidance.

## Content packs

A pack registers hash-pinned skills and blueprint metadata, independently of a connector:

```json
{
  "format": 1,
  "extensions": [],
  "contentPacks": [{"root":"../my-pack/skills","skills":"../my-pack/skills.json","blueprints":"../my-pack/blueprints.json"}]
}
```

`skills.json` follows the core `src/worker/office/resources/design-registry.json` format: unique skill name, version, short description and named resource paths with SHA-256 hashes. Resources stay within the pack root and are read on demand, at most 24 KB each. Duplicate names fail startup. Blueprint entries follow `src/worker/office/resources/content-blueprints.json`: id/name/description/version, skill/resource and optional previous version/resource pairs. Every blueprint resource must be registered and hash-pinned.

Only compact catalog metadata enters discovery. Pi reads the chosen blueprint's input/interaction/narrative rules and relevant section guidance as needed. Inputs, required confirmations and narrative conventions belong to the blueprint. Freeform authoring works with no installed blueprint. Hash-pinned older versions remain readable; removing a pack does not rewrite saved plans, but adopting/using a missing pinned version requires restoring the pack or explicitly detaching to Freeform.

The core doesn't license a separately installed package or its content. Preserve each package's notices and apply its own distribution terms. Installation does not migrate users, source grants, credentials, saved data or published releases.
