# Managed Python analysis

Sparks can save a Python script as a versioned analysis file and run it over named managed inputs. Completed results are saved datasets, available in Datasets, Database and `useQuery({dataset:'uploaded-file', name:'calculated'})`. The web application still has one `App.tsx`; Python files belong to a separate versioned analysis project.

## Using an analysis

Save source data with the existing PDF/table/spreadsheet extraction tools first. Ask PI to calculate, join or reconcile those datasets using `python_analysis`, or choose **Datasets → New Python analysis**. Inspect the flow, source, parameters and output schema before running. The editor shows the accepted table and previous script versions. Saving a script alone does not replace accepted data. **Save and run** starts an asynchronous job; failed, cancelled or conflicting jobs preserve the previous accepted output. Removing an output leaves its script available for another run.

Saved file extracts, combined datasets and Python outputs use the uploaded-file query contract: `limit` is 1–100 (default 25), `offset` is 0–10000, and `nextOffset` identifies the next page. Runtime validation and source-build checks share this contract. Statically known invalid queries, including const query/page-size aliases, are rejected before compilation; dynamic values remain checked at runtime.

The tool supports `configure`, `inspect`, `start`, `get` and `cancel`. Configure requires the full script and uses `expectedVersion` (zero for a new recipe); an optional `requestId` makes retries idempotent. `version` is used only for inspecting history. Start requires the saved version and a fresh `requestId`; retries with the same identity reuse that run. Poll `get` until terminal. PI status requests wait up to 20 seconds while a job is active, so lengthy checks do not consume the turn budget through rapid polling; UI status requests remain immediate. Runs interrupted by a service restart require an explicit retry; completed results and script versions persist.

A script defines `analyse(inputs, parameters)` and returns a list of flat dictionaries matching declared columns. Inputs are named query/record references, never inline copies of file observations. The gateway supplies fully paged rows. pandas 2.3.3 and NumPy 2.3.4 are available; additional package installation is unavailable.

```python
def analyse(inputs, parameters):
    revenue = {r['year']: r['revenue'] for r in inputs['sales']}
    return [
        {'year': r['year'], 'margin': 100 * r['profit'] / revenue[r['year']]}
        for r in inputs['profits']
        if revenue.get(r['year'])
    ]
```

Bind `sales` and `profits` to saved dataset queries, for example `{"name":"sales","query":{"dataset":"uploaded-file","name":"sales"}}`. Output columns for this example are `year:number` and `margin:number`; margin can declare `measurement:{unit:'percent',currency:null,scale:1,sourceUnit:'%'}`. Numeric output must already be normalized to its declared units; the analysis layer does not guess a second scaling factor. Pass assumptions, dates and random seeds through parameters. The tool does not certify the statistical or semantic correctness of a script.

An input may instead use `record:{type,id}`. Connected-source queries use the existing retained-data verifier and its bounds (currently 120 KB for general connected analysis). Providers without retained-access verification fail closed. Exa search queries are rejected as Python data inputs, including replay of older recipes. Search excerpts remain available for research; extract the original into a saved dataset for calculations, or use the explicitly user-approved provisional dataset produced by `acquire_data`. Raw Exa query bindings remain disallowed even after a separate approval. Python receives rows, not source credentials. File inputs support optional `shape:'series'` for reviewed chart data; filters and manual pagination are excluded from these bindings.

## Data lifecycle and permissions

Each recipe references an immutable `analysis/<name>.py` object, parameters, typed output columns and named inputs. The project manifest and recipe history are independent of the frontend revision. Output provenance records the recipe/runtime and exact input definitions/hashes. Source permissions and private record scope are rechecked whenever results are read, including through combined data. Publishing does not grant the author's source access or make personal inputs readable by others.

Snapshot pins accepted output. Editing a source extraction with Snapshot active rebuilds dependent analysis/combined outputs in dependency order and commits them together; failures preserve the prior revisions. Live re-reads inputs and caches output by the requesting user, Spark, input values/revisions, script, parameters and immutable worker image. A saved but unrun script does not change the recipe used by accepted Live data. Publications retain pinned script and dataset definitions until republished. Changing an upstream connected source is reflected on Live reads or an explicit Snapshot refresh.

Limits are eight named inputs, 10,000 input rows/8 MiB total, 30 output columns, 10,000 output rows/8 MiB, 128 KiB per row, a 64 KiB script and 32 KiB parameters. A Spark holds at most 20 recipes and retains the last 50 historical recipe revisions. Dependencies must be acyclic and at most four datasets deep. Two Python jobs may be active per coordinator deployment; workers have a 60-second execution deadline and jobs a five-minute overall deadline. Inputs and outputs remain subject to the source dataset/connector's smaller limits where applicable.

## Build and isolation

```sh
CONTAINER_ENGINE=docker npm run build:analysis
```

Set `ANALYSIS_WORKER_IMAGE` on the application profile to an approved image ID/digest; the default development tag is `localhost/sparks-analysis-worker:1`. The image must be present on the same engine used by the application. Recipe execution pins the resolved immutable image ID. Retain that image while historical Live recipes depend on it. Install/build this worker separately from the Pi/compiler/native workers; a missing worker fails the run without replacing data. Production release manifests should record all worker image digests.

The coordinator launches arbitrary Python inside a non-root, networkless container with a read-only root, no mounts, no engine socket or credentials, dropped capabilities and no-new-privileges. It limits memory to 512 MiB, CPU to one core, processes to 32 and temporary storage to 64 MiB. Python CPU/file/output limits provide additional bounds. Cancellation and timeout remove the actual container. Container isolation is the boundary; this is not a Python AST sandbox. The trusted coordinator still holds engine authority. Worker logs/errors are bounded and returned only to the initiating editor; no source data is copied to trusted server logs.

Run lifecycle checks with `node --test tests/python-analysis.test.mjs`. Add `CONTAINER_ENGINE=docker PYTHON_ANALYSIS_TEST_CONTAINER=1` for real execution/isolation/cancellation checks. The same tests support `UPLOADED_DATA_TEST_STORAGE_CONFIG` and `UPLOADED_DATA_TEST_HOST` for isolated PostgreSQL/object-store validation, as described in the development runbook. Local verification is separate from production deployment and real-user permission validation.

## Inspecting data and code flow

The Dataset catalogue combines file extracts, combined data and Python outputs in searchable cards. Filter by type, search dataset/source/field names, inspect field summaries and use the appropriate source or analysis reviewer. Configured Python recipes without accepted data show **Not run**. Review/removal actions remain available from the card menu.

Dataset **Inspect analysis** opens the shared **How it works** sidebar, selected to that calculation. **Edit script** opens the separate Code editor; new analyses also start in Code. The shared Python reviewer defaults to **Flow**, an annotated notebook-style walkthrough. Imports are grouped into one “Prepare calculation tools” stage; related calculations are presented as a few plain-English stages. Each stage explains what information arrives, what happens, and what it produces. Incoming context traces important intermediate values to their actual contents, keys, flags and units. Folded source includes targeted plain-English commentary immediately before non-obvious operations, with a link to edit the original lines. The commentary does not modify the script. Input dataset links and the saved output remain visible. A static AST pass partitions the entire source into ordered cells without importing or executing it. Independent model generation/review groups and annotates those cells, and validation requires every cell exactly once in source order; the library cell remains separate. Source notes must reference distinct ordered lines inside their own stage, and calculation stages require incoming and outgoing context. Definitions, conditions and loops remain inspectable inside their complete code blocks. This describes source logic, not intermediate execution values or a correctness verdict. Older workers require a rebuild to supply AST inspection.

The input and output panels have independent pagination (50 rows), field/unit headers and search within the displayed page. **Saved run** shows the exact captured inputs used by the accepted output. **Current data** previews the configured bindings while the output remains the last accepted result. Future completed runs persist an immutable input snapshot alongside the output, with the same source permission checks. Older file-backed inputs are reconstructed only if the pinned rows match the recorded input hash; otherwise the reviewer explains that the old input capture is unavailable. Current preview and flow inspection do not run the analysis or replace its output.

Select a saved dataset node in the flow, or its source link above the input table, to open that dataset’s current reviewer. The source view is labelled as the current version; the saved-run table continues to represent the captured inputs. Back links return through nested analyses and preserve unsaved Python code and bindings. Returning refreshes the accepted data previews.

## Plain-English reviewer explanation

The saved calculation summary and annotated flow generate automatically when opened and reuse an exact-context cache. Animated skeletons indicate generation in progress. In Code, choose **Explain** to view a succinct AI-generated explanation alongside the editor. It describes the current code, main steps, checks to make against the tables, and concrete choices such as excluded rows, missing values or date rules. Its code links select the relevant source lines. The panel is a review aid, not a correctness verdict. Editing source, bindings, parameters or output declarations hides an outdated explanation until **Update explanation** is requested. Source navigation preserves the editor and explanation panel.

Generation uses the configured model route. The request includes code with numbered lines, parameters, named input references/schemas and output columns; it does not include input/output table rows. Explanations are shared by authorized users of the same Spark, permission-checked before cached reuse and after generation, and keyed by exact context and explanation policy version. A draft is generated and then reviewed against the complete code for unsupported or contradictory claims. The second pass also repairs formatting if needed. This is bounded to two model calls within a 45-second deadline; only the reviewed, schema/length/line-validated text is cached and displayed. It remains an AI explanation, not a correctness verdict. Input-schema changes during generation invalidate the result.

## Expanded acceptance tests

`tests/fixtures/python-analysis-cases.mjs` contains invented, hand-checked performance, contract and service-level fixtures. The real-container branch of `tests/python-analysis.test.mjs` checks multi-file aggregation, currency conversion, consecutive-year growth, zero/missing values, latest eligible amendments, UTC cutoff/deduplication, missing targets, Snapshot/Live parity and atomic rollback when duplicate FX rows invalidate a join. Explanation tests cover context privacy, caching/coalescing, stale schemas, source revocation, provider errors and bounded repair.

Run `CONTAINER_ENGINE=docker npm run test:python:browser` after building the app and analysis worker. It starts its own disposable fixture app, uses a deterministic explanation model and real Python execution, and checks explanation/Flow/Code interaction, stale text, source navigation, catalogue search and independent 120-row pagination. It does not target the user's active service.

For explicitly authorised live acceptance, set `PYTHON_LIVE_ORIGIN` to a local fixture app and `PYTHON_LIVE_REPORT` to an ignored report path, then run `npm run test:python:live`. It creates labelled test Sparks. `PYTHON_LIVE_EXPLANATIONS=1` opts into real model explanations; `PYTHON_LIVE_PI=1` also asks PI to author the SLA analysis. These flags must be supplied on each invocation. `PYTHON_LIVE_RESUME=1` reuses a report's completed work and retains earlier failures. The driver compares numeric output with independent expected rows and reopens each inspector.

After the base cases finish, `npm run test:python:live:variations` with the same origin/report changes FX rates, amendments and SLA targets, checks recalculation, and restores baseline inputs/results. These explicit live commands make paid model calls only when opted in and modify only the new labelled fixtures. They are separate from production or genuine-user source-ACL validation.


Business rules belong to the analysis brief, parameters, script and acceptance fixtures. The worker supplies isolation and general-purpose Python libraries; the harness does not implement report-, contract- or SLA-specific calculation policies. A completed Python job confirms execution and output-schema validity, not that the script answers the business question. Live acceptance can therefore find semantic errors in PI-authored code even when execution succeeds; retain those failures as review evidence rather than making the harness special-case the fixture.


## Analysis-specific acceptance examples

PI configuration records the actual user request as the analysis intent. The reviewer leads with a short, reviewed summary of what the current code does. The complete retained request is available under **Original request and requirements**, where an editor can inspect or adjust the intent used for acceptance checks. The summary is read-only, shared by Flow and Code, and hidden when its code context becomes stale. Before activating a result, a separate model call derives requirements, small invented inputs and a separate reference calculation from the intent, parameters, input schemas and output columns. A second model call reviews the contract and reference without seeing the candidate Python implementation. The isolated worker executes this reviewed reference to calculate expected output tables, so the model does not supply mentally calculated numeric answers. No source observations or candidate code are sent to either pass. Business semantics live in this per-analysis contract; the runtime supplies no domain-specific calculation helpers.

The candidate runs on those same invented inputs in the isolated worker before processing the real inputs. Comparison ignores row order, preserves duplicate counts and requires the declared fields; numeric comparisons allow a relative/absolute tolerance of 1e-8. A failed example or unresolved clarification blocks activation and retains previous accepted output. PI receives the invented inputs, expected results and actual results to compare both implementations with the request. A reference that contradicts the request requires clarification rather than changing correct code to agree with it. It must not weaken the intent or declarations to bypass a failed example.

Contracts are cached independently of code by user, Spark, intent, parameters and input/output schemas. Code changes rerun the same examples. Passing receipts also bind the source object and immutable runtime; Live and Snapshot refreshes reuse them when that context stays unchanged. Accepted contracts are immutable versioned project assets at `analysis/<name>.checks.json`, and output provenance records their status. Existing or directly configured recipes without intent remain explicitly **unchecked**. The inspector displays requirements and example tables, including failures; list/query summaries expose only compact status. Contracts and detailed results require editor/source access.

Checks use the Spark’s selected build model through the approved server route; model identity/settings are included in the contract cache key. Design and independent review have a combined three-minute deadline; execution retains its separate 60-second worker bound and the job has a five-minute overall deadline. Failures in contract generation fail closed. Examples are AI-designed review evidence, not a proof of semantic correctness; they can miss cases or contain a mistaken interpretation, so the user can inspect the examples and the intended rules alongside real data.

For independent-reference live checks, add `PYTHON_LIVE_CHECKS=1` to the live command (this opts into model calls for the supplied reference scripts too). `PYTHON_LIVE_MODEL` selects an approved model on the labelled test Sparks; `PYTHON_LIVE_ONLY` narrows the scenario. Once a PI-authored SLA fixture has passed, `npm run test:python:checks:live` with the same origin/report submits two known ordering mistakes against its cached independent contract, checks that activation is blocked and accepted rows survive, then restores the exact original PI script. These mutations are confined to the explicitly named test Spark. No domain-specific rule from these fixtures is installed in the harness.


### Walkthrough generation

Saved analyses automatically load a cached or generated walkthrough using the Spark-selected build model, with no source observations sent to the model. Two model passes generate and review the annotations within 90 seconds. Source, parameters, bindings, schemas and the walkthrough policy version identify the cache; source rights and schema context are checked again before returning it. While it loads, a compact static outline and folded code remain available. Editing hides stale annotations immediately. Choose **Explain the logic** to annotate unsaved edits, or save them to generate the updated view automatically. Opening code never executes the calculation. The compact **Explain** panel remains available in Code view; Flow uses the main step-by-step narrative.

### Shared Data logic entry point

**Data logic** lists saved Python analyses alongside JavaScript preparations, including Python-only Sparks and analyses created before JavaScript preparation was introduced. It opens the existing saved analysis without changing its source or running it again. The common numbered flow cards lead with plain-English business actions; code and saved input/output data are expandable disclosures. Editing remains available through Datasets. Source dataset links from the shared inspector open the same source reviewers.

The walkthrough cache policy includes plain-language stage titles. Programming operations and variable names belong in expanded code or notes, rather than the primary narrative. Python stages explain the code; they do not claim captured intermediate tables. The paged saved inputs and final output remain the observed data available for inspection.

In **Edit script**, use **Script** to change the calculation, **Run results** to inspect input and output rows, and **Configuration** for the requirements, parameters, dataset bindings, output columns and version history. Switching views preserves the open draft. **Save and run** executes the edited version.
