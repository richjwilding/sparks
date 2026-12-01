# Inspectable JavaScript data preparation

Web Sparks can keep data logic in versioned `data/*.ts` modules alongside `App.tsx`. PI saves these through `update_artefact.files`, and `read_source.files` returns the current editing buffer. Files merge; a null value deletes a module. App and module edits share compilation, revision history, publication, source export and restoration. Old single-file revisions remain supported.

For larger builds, PI stages module-only writes with `check:false` before submitting the UI with a normal checked update. Staging retains the editing buffer/checkpoint without committing or changing the preview. Completion still requires a successful full-project check. Uploaded tabular authoring samples have a 20 KB row budget with truthful next offsets; runtime queries are unaffected.

`App.tsx` owns permitted source queries, completeness/pagination, interaction and rendering. Named preparation functions own joins, semantic filtering, deduplication, grouping, calculations, units and missing-value rules. UI formatting and display ordering can remain local. This boundary complements managed Python; it does not turn browser computations into saved datasets or acceptance-tested Python results.

```ts
// data/prepare.ts
import {definePreparation} from '@platform/sdk';
export const prepare = definePreparation({
  id: 'totals', inputs: ['transactions'],
  steps: [{
    id: 'by_account', title: 'Total amounts by account',
    inputs: ['transactions'],
    run: ({transactions}) => {
      const totals = new Map<string, number>();
      for (const row of transactions) {
        totals.set(row.account, (totals.get(row.account) ?? 0) + row.amount);
      }
      return Array.from(totals, ([account, amount]) => ({account, amount}));
    }
  }], output: 'by_account'
});
```

The UI imports `prepare` from `./data/prepare`, calls it on loaded data in a memo, and renders its result. Each synchronous step receives only declared original inputs or prior step outputs. IDs and dependencies are literal and acyclic. Inputs and outputs are frozen finite JSON data, so a later step cannot silently mutate earlier evidence. Maps/Sets may be used internally but must be converted before returning. Explicit assumptions and semantic filter settings should be named inputs. Capture missing joins, duplicate matches and reconciliation checks as useful step outputs.

Data modules cannot import arbitrary code, React or UI packages, perform source queries or access browser state. The compiler type-checks and scans every module. Once modules are present, common filtering/aggregation methods in App trigger actionable diagnostics. This is a structural guard, not a complete proof that arbitrary UI code contains no business logic. PI guidance requires the broader separation, including custom loops and arithmetic.

**How it works** opens the common Flow/Code inspector for JavaScript preparations and saved Python analyses. Both use numbered, connected step cards with plain-English explanations and expandable code/data. JavaScript step titles are generated and reviewed from the code rather than copied from technical author labels; its original labels remain available inside the code disclosure. Explanations load automatically when a saved calculation is opened, rather than at dataset creation. Animated placeholders show generation in progress, respecting reduced-motion preferences; exact-context cached explanations load without another model call. Each step has a compact row of input, output and code badges, with one detail panel expanded at a time. The shared entry point also discovers older Python-only Sparks. The trusted runtime records input/output counts, bounded samples, timing and failures for each executed step. Samples are at most five rows and are not an exhaustive data review. They stay in the current browser session and are sent only over the existing associated preview port. Reloading or changing revisions makes old captures inapplicable. Counts and outputs describe execution, not correctness.

Arithmetic is presented as short formula lines with business labels and explicit units/scaling; prose explains matching, blanks and other choices. The same convention applies to Python walkthroughs and editor explanations.

An optional two-pass model explanation describes the actual complete module and its helpers in plain English. No runtime observations are sent for explanation. Reviewed explanations are permission checked, shared across authorized readers of the Spark and cached by exact code, definition and explanation policy and rejected if the source changes during generation. Source access is required for this inspector. Python keeps its existing input/output inspector and independent acceptance workflow.

Limits: 12 data modules, 100 KB per module/200 KB total, 12 named inputs and 16 steps per preparation. Runtime samples are bounded and large captures are not retained. JavaScript runs in the existing sandboxed browser; use managed Python for costly analysis, reusable saved outputs and independent acceptance examples.

## Verification

`npm test` covers the preparation contract, module boundaries, staging and explanation permissions/cache. `npm run test:preparation:browser` starts its own disposable fixture app and checks real module execution, captured samples, source/export and permissions; only its explanation UI uses a model double.

The opt-in live tests use actual PI/model calls against an explicitly selected local fixture app:

```sh
PREPARATION_LIVE_ORIGIN=http://127.0.0.1:4366 npm run test:preparation:live -- start
PREPARATION_LIVE_ORIGIN=http://127.0.0.1:4366 npm run test:preparation:live -- watch
npm run test:preparation:live:browser
```

The first case uploads invented company sales, costs and FX files without supplying calculation code or an output schema. `CLO_FIXTURE_PATH` optionally adds a locally supplied synthetic wide CLO workbook. `CLO_CSV_PATH` enables cell-by-cell comparison against its CSV counterpart and vehicle/paging/drill-down checks. Reports and screenshots remain under ignored `.phase0`; fixture workbooks remain under ignored `outputs`. `PREPARATION_LIVE_MODEL`, `PREPARATION_LIVE_REPORT` and `PREPARATION_LIVE_ONLY` allow explicit model, report and case selection. `resume` retains earlier attempts in the report; `activate-runtime` revalidates unchanged source against the current platform and records that separate action.

## Workspace navigation

**Preview**, **Datasets** and **Files** are the workspace views. **Inspect** groups Data logic, Source, Database, History and Review Spark; entries respect existing source/author permissions. **Publish / share** is a separate primary action. Snapshot/live data controls remain beside the workspace actions. The Inspect menu supports keyboard navigation and dismissal.

Dataset **Inspect analysis** opens the same Data logic sidebar with that Python calculation selected. **Edit script** opens its separate Code editor with bindings, requirements, acceptance checks and input/output inspection, without rendering a second flow. Source navigation preserves unsaved editor changes.

Interactive controls belong in App.tsx. Users can search, select series, and filter which prepared rows are displayed. When a selection changes a denominator, ranking, or eligibility rule, pass it to a named preparation step so the calculation remains inspectable.
