# Contributing

Explain the problem, proposed behavior and relevant verification. Keep changes focused and document material limitations. Avoid generated output, user content, access tokens, private connector implementations and organisation/client reference material in public contributions.

Run `npm run typecheck`, `npm test` and `npm run build` for code changes. Add targeted tests for meaningful behavior and security boundaries. Browser and integration tests use disposable state; do not point an experimental import/migration at a populated deployment.

Original contributions intentionally submitted for inclusion in the public base are offered under Apache-2.0 unless explicitly agreed otherwise. Keep third-party copyright, licence and NOTICE text when adapting dependencies. Do not submit material you cannot license on these terms.

Connector implementations and content packs can live outside the core. Use the [installed extension API](docs/extensions.md) and [data connector contract](docs/connector-interface-contract.md); do not bypass permission or credential boundaries. Unknown tools remain disabled pending administrator review.

This is the primary core checkout. Develop optional packages in their own repositories and load them through protected operator configuration. Do not sync private files into core. The exact public source inventory remains a release/build check: classify new core files in `distribution/file-scope.json`. Generated runtime data, credentials and private material must remain excluded.
