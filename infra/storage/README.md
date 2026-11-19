# Local storage stack

The foundation uses rootless Podman containers in the existing VM. Storage has a dedicated internal network, named volumes and generated credentials; build containers receive none of these mounts or credentials. All containers share the guest kernel. The user accepted this boundary for the initial Mac deployment; a second VM/host is not required.

`node scripts/storage-services.mjs up` creates the dedicated stack and ignored `.local/storage.json`. Ports bind only to localhost: PostgreSQL 55432, Redis 56379, S3 58333. This does not reuse or change other projects' services. Image digests are pinned in `infra/storage/images.json`. `stop` preserves volumes; `up` restarts existing containers. No automatic volume deletion is provided.

The app's normal fixture/file mode remains available. `node scripts/import-file-store.mjs` imports a stopped file-backed workspace once into the empty database. `npm run dev:durable` selects the storage foundation explicitly. This foundation example uses development test identities. For configured sign-in and source connections, follow [the current setup guide](../../docs/setup.md); test identities are not production authentication.
