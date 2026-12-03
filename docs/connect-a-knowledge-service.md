# Connect your own knowledge service

For a direct HTTPS retrieval API with typed resources, paged records and access-checked snapshots, follow the [typed connector setup](extensions.md#set-up-a-deployment). The instructions below cover the HTTP MCP profile.

Sparks can connect a read-only knowledge MCP service using its existing HTTP provider extension API. A provider may combine documents, email, Slack, Calendar, Airtable and registered datasets, or expose only a subset. See [the capability guide](knowledge-mcp-profile.md).

The [JSON examples](contracts/knowledge-mcp-v1.json) and [registration module](../examples/connectors/knowledge.mjs) describe an invented service. Their tool names, fields and endpoint paths are **not** a real provider's protocol or required names in Sparks. Use your provider's actual inventory and authentication contract.

## 1. Select the service and authentication profile

Use an HTTPS Streamable HTTP MCP endpoint with precise read-tool input schemas and documented output/paging semantics. Enforce source permissions as the request's authenticated user. The public native-query route consumes text blocks; JSON responses should include a JSON text block.

The invented registration assumes `/mcp`, `/oauth/authorize`, `/oauth/token`, an example `knowledge:read` scope, authorization code + PKCE and refresh tokens. Adapt these approved settings to your service. Source OAuth remains independent of the platform's configured OIDC sign-in provider.

## 2. Install its registration

Copy the small reference module into an operator-controlled package, for example `/srv/sparks-connectors/knowledge.mjs`. Replace its example endpoints/scopes/read-tool names with the intended service's contract. This registers a provider; it does not translate every tool into a common data shape.

Merge provider settings into the protected `ADMIN_CONFIG` file, preserving existing vault/bootstrap settings:

```json
{
  "connectorExtensions": {
    "example-knowledge": {"origin":"https://knowledge.example"}
  }
}
```

Point `SPARKS_EXTENSIONS_CONFIG` at an owner-only file:

```json
{
  "format":1,
  "extensions":[{
    "id":"example-knowledge",
    "entrypoint":"/srv/sparks-connectors/knowledge.mjs"
  }],
  "contentPacks":[]
}
```

Keep the extension ID, connector factory ID and settings key consistent. Paths are relative to this file unless absolute. Installing executable registrations is an operator action; models/browser requests cannot select module paths. Restart the app to load the installed module.

For the [application container](app-container.md), mount the connector package and protected configuration read-only at their referenced paths. Credentials stay outside the image and untrusted worker mounts. A sibling connector checkout can supply the package; core source edits are unnecessary.

## 3. Configure access in Sparks

In **Administration → Connectors**, save the source OAuth application credentials and register the exact callback shown by Sparks with the provider. The source-connection callback is separate from platform sign-in.

Grant connector access to the administrator reviewing its inventory. If initially empty, grant access with no read tools yet, connect that administrator's source account and review the remote inventory. Then approve actual read tools and named users against their schemas. Changed tool schemas require review; advertised write tools are not implicitly approved.

Each user connects their own source account through **Connections** and enables the connector in a Spark's data settings. **No data** may remain the primary collection while an MCP is enabled. Platform membership, Spark sharing and underlying source rights remain separate.

## 4. Query the provider's native tools

Pi's `discover_data` exposes enabled, approved connectors and their tool input schemas. `query_data` and the browser SDK use the same backend route. For the **invented example service**:

```js
const page = await query({
  dataset: 'mcp',
  connector: 'example-knowledge',
  tool: 'search_items',
  arguments: {
    text: 'sample workshop',
    sources: ['documents', 'email'],
    pageSize: 20
  }
});
```

An invented Calendar query illustrates a different native shape:

```js
const page = await query({
  dataset: 'mcp',
  connector: 'example-knowledge',
  tool: 'list_events',
  arguments: {
    from: '2026-01-15T00:00:00Z',
    to: '2026-01-16T00:00:00Z',
    pageSize: 100
  }
});
```

Use the real tool name and arguments from the reviewed inventory. `page.rows[].text` contains native text blocks; for a JSON service, decode the documented payload from those blocks. Inspect a small response before building a parser. The wrapper's block count is not the source record count.

Source-specific continuations go inside `arguments`, under the provider's field name, with unchanged scope/query options. The generic wrapper's `nextCursor` is null and `complete` is false; actual paging/coverage belongs to the tool's payload. Do not treat a small default page or finished ranked window as complete source coverage.

Render live SDK results or explicit managed inputs rather than embedding fetched source data in generated code. Provider-specific convenience APIs are optional package features, not automatically installed by naming a tool. Other MCPs can use the same registration path and keep entirely different contracts.

## 5. Keep retention claims explicit

The example declares `snapshotSupport:false` and `resourceSelection:'none'`: raw queries are live-only. It does not include a source-specific snapshot or derived-output permission verifier. Do not flip this flag or promise protected saved/shared analysis merely because an account connected successfully.

If your connector adds retention, integrate the common Data settings/storage and implement checks at the actual source permission scope. See the [retention requirements](connector-interface-contract.md#live-reads-snapshots-and-sharing) and [acceptance checklist](knowledge-mcp-profile.md#provider-acceptance-checklist). This remains separate from ordinary MCP registration and does not require adapting unrelated MCPs.

## 6. Enable private chat on published Sparks

A registration may supply `chatQuery({text,limit,signal})`, returning only `{tool,arguments}` for one of its approved read tools. This is trusted operator code that maps a question into the provider's actual query contract. It cannot select a different connector, credentials or endpoint. The example maps a bounded question to `search_items`; replace that mapping for your own service.

Without that hook, published chat uses the owner-loaded native queries frozen into that published release. Load the intended view before publishing. Subsequent draft queries do not enter an existing release; republish to change its scope. If neither source exists, chat reports how to configure it instead of claiming it has no connected data.

Every read uses the current viewer's source account and approved tool/schema policy. Before answering, after answering and when an old answer is reopened, Sparks re-reads the exact native queries and compares their returned evidence. Changed or inaccessible evidence hides the old answer; a denial during answering prevents the answer from being saved. This conservative private-chat check is separate from general snapshot or derived-dataset eligibility. Raw registrations remain live-only. The effective common data policy and snapshot sharing checks still apply to a source with a supported retained-access binding.

Use the [team handoff checklist](team-handoff.md) and `npm run test:knowledge` to exercise the public HTTPS/OAuth registration and private-chat path with invented data before integrating a real service.
