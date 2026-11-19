# Workbook authoring guidance

Original Sparks guidance, loaded on demand through workbook_guidance. Read the compact starter catalogue first; request only the chosen recipe guide. Use create_workbook, inspect_workbook and edit_workbook; do not emit a full snapshot. The same bounded adapter backs direct edits and native XLSX downloads.

Use a starter only when it fits the request. A blank/freeform workbook uses the same underlying spreadsheet operations. A user can also detach a recipe with edit_workbook detach_recipe without modifying its cells. The user can reject a template, adapt its structure, or add arbitrary sheets and formulas. Do not force every workbook into a budgeting schema.

Progressive disclosure: initially show only starter IDs, versions and one-sentence descriptions. Once chosen, load the relevant recipe guide plus bounded ranges/data that inform the task. Keep historical client sheets, all rate data and unrelated recipes out of the default context.

Ask only for material missing information: purpose, effort/period units, currency, cost versus billing rates, price/margin basis and whether alternatives are mutually exclusive. Label unconfirmed assumptions. Invented starter figures are demonstrations, never approved firm rates or imported client facts.

Create genuine formulas; inspect formulas and inputs. The browser calculates locally; cached results may be absent after chat edits and are not independently verified by the backend. Review outputs, errors and reconciliation in the editor. Preserve formula errors and missing inputs. Validate the requested business meaning as well as calculation syntax. Passing prototype recipe checks does not approve a budget or establish Excel fidelity.

Apply targeted edits through general workbook operations. Direct manual edits, saving and calculation do not invoke Pi. Keep prior documents/history when starting another workbook. The harness enforces source permissions, optimistic concurrency and session-grouped history. Only supported imports can be edited; unsupported imports retain the previous saved workbook.


## Budget reasoning defaults

Distinguish unknown business inputs from calculations the workbook should do. Ask for missing rates, scope or pricing constraints; do not ask the user how to perform standard financial arithmetic.

- **Cost-based quote:** when the user gives costs/rates, effort and a target gross margin but no agreed fixed client fee, calculate `fee = delivery cost / (1 - target gross margin)`. Put this in the actual client-fee cell as a formula linked to cost and margin, not only in an advisory “fee needed” output. Cost or margin edits must update the quote. Do not then list the client fee as missing. A 40% gross margin means divide cost by 0.6; it does not mean add 40% of cost.
- **Fixed-price budget:** if the user supplies or explicitly agrees a fixed fee, preserve that constraint. Calculate profit, achieved margin and any gap to target. A target price can be shown separately without silently replacing the agreed fee. An explicit fixed-fee override changes the pricing mode.
- **Markup:** only use `cost * (1 + markup)` when markup is explicitly requested. Keep this distinct from gross margin. Require a margin below 100%; zero margin is valid.
- **Missing inputs:** retain unknown costs/rates as unresolved inputs. Do not present zero as a verified cost or quote. An explicitly free/no-cost resource is zero; an unspecified resource rate is unknown. Reimbursables remain outside the core margin base unless the user chooses another convention.

## Effort and rate units

Keep elapsed duration, person effort, allocation and rate basis separate. Preserve stated effort totals when spreading work over calendar weeks. For a normal full-time staffing estimate, use and disclose a five-working-day week unless the source/user gives another convention; ask only when an alternative materially affects the budget.

- Four person-weeks spread over eight elapsed weeks is half-time: 0.5 FTE, or 2.5 days/week under a five-day convention, totalling 20 days. It is not 0.5 day/week.
- Five total person-days is one person-week, even when front-loaded across several calendar weeks. Verify the schedule still sums to the requested effort.
- Multiply days by day cost, person-weeks by full-time weekly cost, or weekly allocation by full-time weekly cost. A role working 2.5 days/week at a full-time weekly rate incurs half that weekly cost. Convert both rates and quantities consistently when changing units.
- Do not charge a complete weekly rate merely because a week contains any work. Charge full active weeks only for an explicit retainer/minimum-week billing convention; make that convention visible.
- An explicit fixed weekly spend is already a period amount: do not prorate it again. Preserve supplied weekly/day rate units rather than relabelling them as another unit.

Before finishing, reconcile role effort totals, schedule allocations, costs and fee formulas. Explain material assumptions and business warnings, not repeated implementation disclaimers. Say once, where useful, that results calculate in the browser; do not claim to have observed a browser result when you only performed arithmetic yourself or inspected formulas with absent caches.
