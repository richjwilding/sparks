# Development and releases

This repository is the primary Sparks core checkout. Optional connector and organisation-content packages are maintained in separate repositories. Do not copy their implementation, client references or credentials into core. Each repository has its own commit history and licence.

## Core-only development

Run `npm ci`, `npm run build`, `npm run typecheck` and `npm test`. Set `SPARKS_EXTENSIONS_CONFIG=none` for explicit core-only startup. No optional package is required for Freeform or generic OIDC. A local model configuration is needed only for actual authoring calls.

## External packages

Keep an optional package in a sibling checkout, for example `../my-sparks-extensions`. Create an ignored owner-only `.local/extensions.json` in core:

```json
{
  "format": 1,
  "extensions": [{"id":"example-notes","entrypoint":"../../my-sparks-extensions/notes/index.mjs"}],
  "contentPacks": []
}
```

Paths are relative to this settings file, not the current directory. See [extensions](extensions.md) for the registration/content contract and [connecting a knowledge service](connect-a-knowledge-service.md) for native MCP integration. Follow the package's conformance tests as well as core tests. Packages with a retained-data verifier must preserve stored identifiers and historical codecs. Removing them blocks dependent reads; it must not bypass source permissions.

## Pinned releases

Build core/worker images from an exact clean core commit. Install approved extension/content packages at exact commits in separate immutable release directories. Store an operator-owned release manifest outside source control with the core commit, image digests, package commits and extension configuration path. Verify each checkout is clean and matches that manifest before starting it. Mount optional packages read-only into the trusted app only; workers receive no package source or credentials.

Use absolute package paths in protected extension settings. Content versions/digests remain pinned by saved plans; retain registered historical resources. Upgrade core and package compatibility contracts together. Test the core-only build and installed-package combination before deployment. See [the container runbook](app-container.md) for state mounts, backing up, health checks and rollback.

Stop idle services, back up PostgreSQL metadata, referenced immutable objects and persistent agent/runtime state, then replace the app and worker image references as a compatible pair. Keep the previous images, package checkout, settings and manifest for rollback. Preserve credentials, users, grants, schemas, snapshots and publication pointers. Changing source repositories is not a database migration. Verify protected records unchanged and both ingress profiles healthy. A successful health check does not establish an actual user's upstream data permissions.

Subsequent changes are committed directly to the relevant repository. Clean source exports are a release utility, not a bidirectional sync or the normal development process. Never publish the historical mixed repository to obtain its old history.

## Local agent guidance

Root `AGENTS.md` directs coding agents to read an optional ignored `.local/agent-instructions.md`. Operators can use that file to point to their private companion's agent instructions, tracker and deployment runbook. This makes the instructions discoverable while working in core without publishing internal hostnames, paths or operational policy. Keep the file owner-only and use absolute paths to trusted operator-maintained documents. A sibling checkout's `AGENTS.md` is not automatically inherited by core agents.

An agent may need the companion checkout included as an additional workspace folder or an approved writable root to edit it. Instruction discovery does not grant filesystem, network or deployment permissions.
