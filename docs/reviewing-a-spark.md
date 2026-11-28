# Reviewing a Spark from source to sign-off

Suppose a dashboard says delivery volume grew **10%**. The annual report shows **2.2 million** deliveries this year and **2.0 million** last year. A reviewer needs to answer three questions. Did Sparks read those numbers correctly? Did the calculation compare the right periods? Will the team know if someone changes the calculation later?

In the web workspace, **Preview** shows the dashboard, **Check sources** opens Datasets and Files, and **How it works** opens the calculation reviewer. The toolbar shows how many tracked items people have signed off. Floating chat starts as a single entry bar at the bottom of the Spark. Focus the message field to expand it. The lightning menu opens an Ask conversation, or an Edit conversation if you have draft edit access. Choose **Hide conversation**, or press Escape in the message field, to minimise it and keep your draft. Choose **Dock chat on left** in its header for side-by-side review, or **Float chat over Spark** to switch back. Your browser remembers the placement. Hover over the left rail or focus a shortcut with the keyboard to reveal its name. The lightning button opens the full library with search, sorting and trash. Pin the library to keep it alongside the Spark. Skills and Connections sit at the bottom of the rail, alongside Admin for administrators. The six rail shortcuts prioritise Sparks you recently opened in this browser and fill unused slots with the newest available Sparks. **Ask about this step** opens an Ask conversation with the selected step and revision. You can remove it before sending.

## Trace the number to the report

1. In **Preview**, choose **View data sources** beneath a linked chart or table. This opens the datasets used by that output. You can also start in **Datasets**. A file showing **0 extracts** has no saved dataset yet.
2. Open the extract. For a saved PDF table, **Review source** reopens the page and highlights its region beside the saved values. Choose **Adjust extraction** to edit the table. For an HTML report, the reviewer shows the retained document in context and provides a link to the publisher. For a spreadsheet or CSV, compare the preview with the source rows and column headings.
3. Check the label, period, reported value, unit and scale. In this example the reviewer should see **2.2** with a scale of **millions**. The dataset read by the Spark should represent **2,200,000** deliveries. Check whether a footnote limits that figure to a particular region. If the extract is wrong, correct and save it before recording a decision.
4. If two reports supplied the data, open **Review combined data**. Select a merged cell to see the readings behind it. Use **Source file** to narrow the view or **Needs review** to find conflicts. If the later report restates last year's number, inspect both sources before accepting the reading that fits the brief. Accepting a reading settles that cell. The dataset has a separate review status.

The **View data** warning summary expands to individual parsing warnings and lets you jump to the affected cells. A warning is worth investigating even if the chart looks plausible. [File imports and source review](file-imports.md)

## Check the calculation behind the output

Choose **Explain calculation** on a linked dashboard output, or open **How it works** and select the flow for that chart or table. The calculation cards let you follow the part that produces the figure. Open a step’s code to inspect its implementation and the functions it calls.

For the example above, the intended formula is **growth (%) = (current − previous) ÷ previous × 100**. Both inputs must cover the same population. Check which period appears in the denominator, how the code handles a missing prior year, and whether it treats zero as a valid count.

| Evidence | What you can check |
| --- | --- |
| Plain-English explanation | Read how the code matches rows, filters records and calculates the result. An explanation can accurately describe a formula that answers the wrong question. |
| Dashboard step inputs and outputs | Open the corresponding view in **Preview** to run it, then inspect the step. Counts and samples show what actually passed through it in that browser session. Samples contain at most five rows. An empty capture means there is no observed run available for that step. |
| Managed Python analysis | Inspect the saved script, inputs, outputs and available acceptance examples. Compare expected and actual results, including edge cases. A passing example covers the inputs and rules it exercised. |
| Private chat calculation | For a Python answer, open **Inspect calculation** on the reply. **Results**, **Code**, **Explanation** and **Sources** let you check that answer. Saving it as Spark analysis is a separate action subject to the owner's settings and the editor's permissions. |

Authorized readers share the saved calculation explanation for the same code and context. A person still decides whether the business rule is appropriate. [Dashboard calculation inspection](data-preparation.md) · [Python analysis and acceptance checks](python-analysis.md)

## Record the decision and see what needs another look

In a web Spark, the **sign-off count** in the toolbar opens a list of the outstanding data extracts, calculation steps, functions, Python analysis blocks and dashboard sections. Select an item to open it in context. Recording a decision requires edit and source access.

- Open the item's status badge, choose **Signed off**, **Changes requested** or **Needs review**, and add a comment if helpful. For example, “Checked both years against the delivery table. Both exclude returns.” **Review history** shows who recorded each decision, when, and the version or revision where available.
- In **Inspect → Source code**, the whole-file view marks tracked sections in context. Open a section's badge to review it there. Highlighted reads of recognised saved datasets open their review details and link to the dataset reviewer.
- A calculation step can call a function shared by several steps. Inspect that function before choosing **Sign off step and … functions**. **Sign off step only** records the narrower decision. Both the source view and the data logic view read the same tracker.
- When a tracked item's content changes, its previous decision remains in history and the current item returns to **Needs review**. Changing a helper can reopen the steps that depend on it. A new dataset version needs its own review. An unrelated edit need not undo the rest of the team's work.

For the delivery example, changing the denominator from last year to this year changes the calculation that was approved. The extract can still be signed off if its saved version is unchanged. Conversely, a corrected extract needs review even when the formula stays the same. A code approval records a decision about that code. Checking the result with the latest inputs remains a separate part of review.


## Following a result back to its source

Open **Check sources** to browse files and datasets. A saved extraction opens in review mode. In a PDF, select a value to see its recorded location. When several values match, the reviewer highlights the source row. Use **Adjust extraction** to change the selection or recipe. For spreadsheets and CSV files, select an extracted value to jump to the corresponding source row and column. For HTML reports, the saved report opens at the selected evidence.

In **How it works**, open a step’s inputs. When the preview has captured the identity of an input dataset, **Review source** opens its reviewer. **Back to calculation** returns to the step. An older compiled revision can have sample rows without a recorded input dataset name.

The review queue starts with outstanding items. Switch to **All items** to include earlier sign-offs. The status button on each reviewable item opens the decision and comment history.


## Reviewing a published Spark

The viewer opens on the published artefact. **Database** shows the data available to the viewer. **Ask** opens a discussion about the release when its owner has enabled discussion. **Open shared draft…** is available to authorised editors when the owner enables editing. Choose an editing conversation to leave the release and work on the draft. Publishing remains a separate owner action.

In **Review combined data**, select a disputed value to compare the reported values, units and source files. **Use this value** records the choice for that cell. The comparison shows the value in use. On smaller screens **Merged values** and **Source evidence** switch between the grid and the original document.
