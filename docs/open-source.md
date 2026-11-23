# Open-source credits

Sparks depends on work by many maintainers and communities. Thank you. This page identifies adopted components, their source records and preserved notices. Third-party components retain their original licences; the project's Apache licence does not replace them.

## Application and runtime

| Project | Use and source | Notice record |
|---|---|---|
| [Pi](https://github.com/earendil-works/pi) | Isolated agent RPC runtime, pinned `@earendil-works/pi-coding-agent` 1.4.0 in `spike/Containerfile` and `infra/app/Containerfile` | MIT; installed separately in the worker/application image, outside the root npm lockfile |
| [React](https://github.com/facebook/react) | Studio and generated web output | MIT; root lockfile and generated npm inventory |
| [TanStack Charts](https://github.com/TanStack/charts) | Shared web/workbook chart rendering, pinned 1.5.0 | MIT; `dist/chart-library-notices.txt` |
| [Recharts](https://github.com/recharts/recharts) | Historical web-source compatibility, pinned 3.10.1 | MIT; same chart notice bundle; newer output uses the shared chart renderer |
| [Univer OSS](https://github.com/dream-num/univer) | Browser spreadsheet editing/formulas, pinned 1.5.0 packages | Apache-2.0; root lockfile. Univer Pro features are not included |
| [ExcelJS](https://github.com/exceljs/exceljs), [JSZip](https://github.com/Stuk/jszip) | Bounded XLSX adapter and package manipulation | Exact versions/licences in the npm inventory |
| [ECharts](https://github.com/apache/echarts) | Native PowerPoint charts and chart-canvas redraw in the PPTX viewer; pinned 6.1.0. Web/workbook charts use TanStack | Apache-2.0; ECharts LICENSE/NOTICE and zrender LICENSE included in the renderer notice bundle |
| [aiden0z/pptx-renderer](https://github.com/aiden0z/pptx-renderer) | Browser slide rendering, pinned 1.4.0 | Package licence plus ECharts/ECMA/MPL decompressor notices collected in `dist/presentation-renderer-notices.txt` |
| Radix UI, shadcn/ui, Tailwind CSS, Lucide, Sonner and Markdown/style libraries | UI primitives, styling, icons, notifications and chat rendering | Sources, versions and declared licences in the npm inventory; shadcn notice at `src/runtime/ui/LICENSE.md` |
| PostgreSQL, Redis, S3-compatible storage and MCP/identity libraries | Host persistence, caching, source transport and authentication | Deployment images and root dependency tree; each retains its own licence |

[Generated direct npm credits](open-source-npm.md) and [machine-readable inventory](evidence/direct-dependencies.json) are derived from installed packages checked against `package-lock.json`. Refresh after dependency changes with `node scripts/dependency-inventory.mjs`. The lockfile records the transitive versions and integrity metadata; the direct inventory is not a complete transitive notice bundle.

## Native worker, guidance and fonts

The native PowerPoint runtime image pins python-pptx 1.0.2 and Pillow 11.3.0 with their required transitive dependencies (including lxml and XlsxWriter). Pytest 8.4.2 is confined to a separate test image. The production build contains no Office/PDF converters, Word/Excel Python tooling or upstream experiment harness. See [native worker](native-worker.md) and `infra/native-worker/Containerfile`.

| Material | Source/version | Preserved notices |
|---|---|---|
| Anthropic frontend-design guidance | `skills/registry.json`, pinned upstream commit `ca45fc496a3436251f191354091d557da31c15b5` | `skills/frontend-design/LICENSE.txt` (Apache-2.0); platform overlays and composition patterns are original guidance |
| shadcn-derived UI components | `src/runtime/ui` | `src/runtime/ui/LICENSE.md` (MIT, including original copyright) |
| Plus Jakarta Sans / Tokotype | Pinned URLs and SHA-256 hashes in `src/worker/office/resources/fonts/sources.json` | `src/worker/office/resources/fonts/jakarta-OFL.txt` (OFL-1.1) |
| JetBrains Mono / JetBrains | Same font source register | `src/worker/office/resources/fonts/jetbrains-OFL.txt` (OFL-1.1) |
| [Hermes PPTX helpers / Nous Research](https://github.com/NousResearch/hermes-agent) | Only `pptx_create.py`, `pptx_edit.py` and `pptx_from_template.py`, pinned in `vendor/hermes-pptx/source.json` | `vendor/hermes-pptx/LICENSE` and `LICENSE-repository` (MIT); active native create/edit/template dependencies, not the Hermes agent or Office skill |

## Distribution

Keep actual licence, copyright and NOTICE text with shipped dependencies, not just this list of links. The build preserves chart/PPTX notices and vendored helper/font/UI/guidance notices. Retired comparison labs and Office conversion harnesses are removed; they are not dependencies of the current source build.

A complete transitive notice distribution and a user-facing About/Credits surface remain separate work. Regenerate notices from the exact application and worker-image dependency trees before distributing binaries/images. Optional private packages have their own notices and are excluded from the public-base grant.

## Application container components

The application image uses digest-pinned [Node.js](https://github.com/nodejs/node) and [Docker CLI](https://github.com/docker/cli) images, Pi 1.4.0 and the Chromium headless-shell build selected by Playwright 1.56.1. These are runtime dependencies, not experiment tooling. Node.js/Pi retain their MIT notices; Docker CLI is Apache-2.0 and Chromium carries its upstream third-party notices. The adapted [Playwright seccomp profile](../infra/app/chromium-seccomp.json) retains its [Apache-2.0 licence](../infra/app/LICENSE.playwright); its origin and scoped change are documented in the [deployment runbook](app-container.md). Complete transitive/binary notice aggregation remains the separately tracked release gate.

## Python analysis runtime

The optional isolated analysis image pins pandas 2.3.3, NumPy 2.3.4, python-dateutil 2.9.0.post0, pytz 2025.2, six 1.17.0 and tzdata 2025.2 in `infra/analysis-worker/requirements.txt`, on the digest-pinned Python base in its Containerfile. pandas/NumPy use BSD licences; python-dateutil preserves its dual Apache-2.0/BSD notice, pytz/six use MIT and tzdata retains its Apache/IANA notices. Installed wheels preserve their licence files inside the image. Include those installed package/base-image notices in binary/image distribution. These are separate from the npm dependency inventory.
