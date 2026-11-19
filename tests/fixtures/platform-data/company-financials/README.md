# Synthetic company operating data

Ten fictional companies with different sectors and trajectories: growing Technology firms, declining industrial/software businesses, cyclical Energy, and changing margins. Original annual revenue/margin values are reused from `~/code/old-builder`; other metrics and quarterly detail are deterministic synthetic operating assumptions. **No figures are real company reporting.**

| File / gateway dataset | Contents |
|---|---|
| [company-financials.json](company-financials.json) / `base` | Original 10 companies × FY2021–FY2025 × revenue/margin: 100 observations, unchanged |
| [annual-financials.json](annual-financials.json) / `annual` | Same 10 companies × five years × six metrics: 300 observations, for company comparisons |
| [pagination-financials.json](pagination-financials.json) / `pagination` | Same 10 companies × 20 quarters × six metrics: 1,200 distinct observations for operating detail and pagination |
| [expected-results.json](expected-results.json) | Known counts, totals, scope expectations and pagination sizes |
| [manifest.json](manifest.json) | Provenance and integrity hashes |

## Metrics and interpretation

| Metric | Unit | Time behaviour |
|---|---|---|
| Revenue | Absolute GBP | Quarterly amounts sum to annual revenue |
| Operating profit | Absolute GBP | Quarterly amounts sum to annual profit |
| Operating margin | Percentage points, e.g. 22.8 means 22.8% | Derived from profit/revenue; use revenue weighting, never sum quarterly margins |
| Free cash flow | Absolute GBP, including negatives | Quarterly amounts sum to annual cash flow; investment timing affects quarters |
| Headcount | Employees | End-of-period stock; Q4 equals the annual year-end count, never sum quarters |
| Net debt | Absolute GBP; negative means net cash | End-of-period stock; Q4 equals the annual year-end balance |

Quarterly revenues include sector-specific seasonality. Profitability varies by quarter while reconciling to annual operating profit. Cash flow includes investment timing, including negative quarters. Headcount and debt move between annual closing balances. No companies are cloned or renamed to inflate pagination counts.

## Queries

`annual` is the correct dataset for one bar per company in a selected fiscal year. `pagination` is a legacy dataset identifier retained for compatibility; its content is now quarterly operating detail. Query `period: FY2025` to select all four quarters, or `period: FY2025-Q1` for one quarter. A FY2025/revenue query returns 10 annual rows or 40 quarterly rows, both totalling GBP 13,379,000,000.

Quarterly records have stable unique IDs, `companyId`, `entity`, `sector`, `fiscalYear`, `period`, `quarter`, `metric`, `value`, `unit` and explicitly synthetic provenance. The original base fixture's document/page/confidence labels remain sample metadata, not verified external reports.

Run `python3 scripts/prepare-company-fixtures.py` from the repo root to reproduce v2. It reads the retained base JSON, uses deterministic formulas and refreshes expected counts/hashes. Gateway continuations bind to the dataset's fixture revision, and the revised coding contract starts a fresh private Pi context; conversations/source history are retained.

See [validation plan](../../docs/phase-0-fixtures.md) and [results](../../docs/phase-0-results.md). Earlier Phase 0 benchmarks used a v1 pagination-only expansion of copied companies; that historical fixture was replaced following user feedback. Historical timing evidence must not be represented as measurements of the v2 operating data.
