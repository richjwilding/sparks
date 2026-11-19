# Working on Sparks core

## Operator instructions

At the start of work, read `.local/agent-instructions.md` if it exists. This ignored file may identify an external companion checkout, its agent instructions, execution tracker and deployment runbook. Follow relevant operator-provided guidance alongside these instructions and the user's request. Read referenced deployment instructions before deployment work; do not assume a sibling repository's instructions are loaded automatically.

If no local guide exists, use this repository's public development and container runbooks. Do not infer a deployment target or credentials from examples.

## Repository boundaries

Core is maintained here. Optional packages, organisation-specific material, private operational details and credentials stay in their own checkouts or protected configuration. Read permitted external documentation when relevant, but do not copy its private content into public code, documentation, issues or commits. Preserve source permission checks and keep package/release pins explicit.

Use `docs/development.md` and `docs/app-container.md` for generic development, releases and rollback. Classify new public source files in `distribution/file-scope.json`. Run checks appropriate to the change and distinguish local verification, deployment and real-user validation.
