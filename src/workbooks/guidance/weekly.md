# Weekly project budget — version 1

Choose for planning spending by week and category. Build-time plan: `{"weeks":8}`, with 1–52 whole weeks. Fees, target margin, reimbursable allowance and weekly category amounts are editable native workbook inputs.

Default categories are EIR, design, development, growth, acquisition, other COGS and other contractors. These are starting categories, not an exhaustive firm taxonomy. Add/relabel categories when requested and update bindings/formulas/checks accordingly; do not leave stale validation claiming approval.

Weekly amounts are planned non-reimbursable delivery costs in USD/week, not days or person rates. Row/category totals reconcile to delivery cost. The client fee excludes reimbursables. Gross profit = fee − delivery cost. Gross margin = gross profit / fee. The price required for the target margin is delivery cost / (1 − target). A target of 100% or more is invalid. Reimbursable allowance stays outside that margin base and is added only to the client budget ceiling.

Zero means explicitly no planned spending; blank, nonnumeric or negative inputs need review. A refund/offset or different pricing convention needs an explicit model adaptation. This starter is an estimate, not invoicing, cash collection, actual spend or an approved baseline.


For staffing requests, extend this period-spend starter with explicit effort/rate calculations: weekly planned costs = compatible effort × rate, with partial allocations prorated. Keep person-week totals separate from calendar duration. A target-margin request with no fixed fee is a cost-based quote: link Inputs client fee to total delivery cost / (1 − target margin). Do not leave the fee blank while showing a separate target-price output. An explicitly fixed fee remains an input and its achieved margin is calculated. Margin and markup are different. See the general workbook guide for effort conservation and pricing-mode rules.
