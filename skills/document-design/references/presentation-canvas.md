# Native canvas composition

Use this path when the requested information does not fit a template: a matrix, diagram, dense comparison, annotated table or another custom exhibit. Keep the requested slide count and the distinctions in the source. A template is optional; do not drop dimensions or turn structured scores into paragraphs to fit it.

`create_presentation` accepts `plan: {mode:'canvas', footer, slides:[{title, kicker?, notes?, elements}]}`. `edit_presentation` accepts `compose_slide {slide, content:{title,kicker?,notes?,elements},footer}` to redesign only the selected existing slide, or `set_notes {slide,notes}`. For local changes to an existing slide, prefer update_objects; load references/presentation-objects.md. Use compose_slide only for a requested full-slide redesign. Inspect current native files first and keep other slides. Native bytes remain authoritative; this is a scoped creation/edit input, not a persistent document replacement format.

The 16:9 canvas is 13.333 × 7.5 inches. Header and footer are supplied automatically using the installed Plus Jakarta Sans/JetBrains Mono brand fonts. The main title is 26pt; keep it concise enough for one line. Content geometry uses `x,y,w,h`, all in inches, with `x≥.35`, `y≥1.35`, `x+w≤13`, `y+h≤6.7`. At most 160 elements per slide and 30 slides. Use shared gutters, clear row/column headers and enough vertical space for labels. Most slides need much larger text than a dense matrix; 6pt is the lower admission bound, not a design target; use 6–8pt only for dense labels/captions and prefer 14pt+ for normal body text. Native rendering checks do not prove text fit; request a visual review when needed and repair the affected slide.

Elements:

- `text`: `name,x,y,w,h,text`, optional `role` (body, caption, heading, metric, kicker), `fontSize` (6–36), `bold`, `color`, `align` (left, center, right). Transparent native text box.
- `box`: same fields plus `fill`; a native flat rectangle and separate editable text. Use for callouts, diagram nodes or cells. `rating` is optional and described below.
- `table`: `name,x,y,w,h,rows` as a rectangular array of `{text,fill?,color?,bold?}` cells; optional `columnWidths` in inches summing to `w`, and `fontSize`. Supports up to 20 rows × 12 columns. Native table cells, not a raster image.

Colours accept six-digit RGB or tokens `ink`, `muted`, `green`, `surface`, `white`, `mint`, `accent`, `border`. Roles supply sensible sizes, not automatic layout. Order elements as they should be drawn; intentional panel/text containment is permitted. No images, scripts, paths or external links in this path. Existing native chart tools and template charts remain available separately.

## Compact labels and badges

Use compact labelled badges for repeated categories, residual risks, statuses or membership when readers need to scan which items apply. Prefer short recognisable words such as “Quality”, “Vendor data” or “Blocked” over arbitrary letters that force repeated legend lookup. Standard metric abbreviations can still work with a nearby definition; an unordered string of initials is a poor substitute for named categories.

In this tool a badge is a small native `box` with a short text label, restrained fill, readable contrast and internal padding. Keep badge height, typography and gaps consistent; vary width to fit the words. Group related badges within their cell or row, and wrap the group deliberately. Use neutral or subtle brand styling for category membership. Reserve severity colours for explicitly assessed severity, and do not invent per-category ratings to colour a badge. A label such as “No medium+ risks” should look like an empty/clear state, not another risk category. Badges should explain information, not decorate every sentence.

Plan the badge group as part of the layout before allocating the matrix rows. If full labels do not fit, reflow the cell, use a consistent adjacent label list, or move supporting explanation into notes while keeping the essential visible meaning. Do not solve crowding by reverting to unexplained initials, reducing type below readability, clipping words or quietly dropping categories. Review the densest group at presentation size; confirm its labels are legible and distinguish category membership from severity. Native shapes and text remain editable; no new badge library is needed.

## Large plans and recoverable batches

For a small deck use the single canvas call. For roughly 40+ elements, several dense slides or long notes, keep individual JSON payloads small:

1. `begin_presentation({name,footer?,slides:[{title,kicker?,batchCount,notesRequired}]})` declares every slide and required notes. Choose logical regions of roughly 16–24 elements (maximum 24), not one call per shape.
2. `append_presentation_elements({draftId,slide:0,batch:0,elements:[...]})` saves one region privately. Indices are zero-based; batches can arrive independently/out of order. Their indices determine native drawing order. Accepted batches are immutable; identical retries are safe. Retry only a rejected/missing batch, never the whole deck. Use separate text/box/table fields from the tool schema; a text element needs text and a table needs rectangular rows.
3. `set_presentation_notes({draftId,slide:0,notes})` saves the complete notes separately. Required notes must exist before finishing. Preserve evidence, figures and qualifications; notes are not chat narration.
4. Read the latest `read_source.prepared` or accepted-call result, then `finish_presentation({draftId,expectedVersion})`. Every declared batch and required notes must be present; final native checks/fitting run once. Fitting feedback uses the existing `presentation_recovery` path. Accepted assembly survives timeout/restart. The preview changes only after the normal successful-turn commit.

`read_source.prepared.assembly` lists accepted/missing indices and notes status without reloading all content. If needed, `presentation_recovery` action read accepts a bounded path such as `/assembly/slides/0/batches/2`; reuse saved work rather than reconstructing it from chat. When the draft is assembling, do not use layout retry/repair or begin a replacement. If an estimated batch count needs correcting, repeat begin_presentation with the same file/slide identities and latest expectedVersion. This can resize unaccepted batch ranges or require notes; it cannot discard accepted batches or relax required notes. Preserve all requested content.

Use normal JSON escaping for quotes and backslashes. One valid element is:

```json
{"type":"text","x":0.5,"y":1.5,"w":4,"h":0.5,"text":"The reviewer said \"ready\"; C:\\briefs\\plan","fontSize":16}
```

Slide title/kicker/footer already occupy their reserved areas; do not draw another heading above y=1.35. Keep x+w≤13 and y+h≤6.7, including captions and legends. Correct just the field or unaccepted batch named in a diagnostic. Do not submit a dummy/placeholder deck to test the tool after already submitting the real deck.

## Scored comparisons

First identify axes, categories, metric names, direction and scale from the source. A severity score is different from an option/category colour. Preserve every supplied combination and score, label both axes, and make the action or implication associated with the cell readable. Distinct maturity stages must remain distinct, even if related. Show named residual risks explicitly rather than only writing “medium+”; put supporting reasoning in speaker notes when requested. If per-risk classifications are not given, distinguish inferred interpretations from the supplied aggregate assessments. Never invent precise per-risk scores.

For an explicitly supplied five-level ascending risk scale, `box` with `rating:1..5` maps deterministically to Very low / Low / Medium / High / Very high and a sequential severity palette. Use `text` only for the short metric identifier (e.g. C or an equivalent task-specific label); the worker adds the score and level word and chooses accessible text/background colours. A compact rating box needs roughly .75 inches width and .45 height at 9pt. Retain these minimums or use larger cells. The palette applies to risk severity, not every numeric score: for benefit/readiness scales or other ranges choose an appropriate documented mapping instead. Do not assign independent colours to the same level in different cells. To change a semantic rating, use update_objects with a rating change on the annotated box ID; raw text replacement is rejected so the score, level word and colour cannot drift apart. Include a visible shared legend explaining metric abbreviations, range and direction. Numbers and words accompany colour; colour alone is insufficient.

A matrix containing several metrics per combination can use a background cell with multiple small rating boxes, plus a short action and a clearly grouped residual-risk badge set or readable label list. Use one consistent metric order throughout and move long supporting explanations into native `notes`. Keep exact supplied assessments separate from interpretation. When source detail cannot fit on a requested single slide, preserve the essential matrix and put requested explanations in notes; state any meaningful omissions rather than silently simplifying.

Speaker notes are editable native PowerPoint notes. Supply them in the slide's `notes` field or `set_notes`, and inspect the returned inventory's `notes` to check presence. A final chat explanation is not a substitute for requested notes.

## Native text fitting

Creation and full-slide composition measure uniform text with the pinned font metrics, wrap to the available inner width, and shrink only as far as the 6pt native canvas floor. Prefer larger text by giving the content enough room; this lower bound is a last resort for a dense exhibit. This includes the reserved title: a long heading must fit above the exhibit. Companion text may reclaim a small amount of padding inside its existing panel, then compact paragraph spacing; the panel and neighbouring objects do not move. Text, scores, colours and semantic links are preserved. This is a fast native check, not a claim of visual verification.

If the tool reports text that cannot fit, enlarge that region, shorten wording without losing meaning, or split the exhibit. Do not keep retrying the same layout, hide overflow, or squeeze everything to tiny type. Prefer sufficient space over relying on shrinking; use larger type for normal slide bodies. Tables, charts and mixed/inherited/rotated typography still need deliberate layout and visual review. Existing files are not silently restyled on import or ordinary manual saves.

Canvas and template creation use separate ordinary tool schemas (strict/constrained sampling is not requested); do not put template layout/values inside canvas slides or omit elements. Native names are optional internal labels: repeated or reserved names are deterministically disambiguated by the writer, including text-companion collisions and additions to existing slides. Use the returned native object IDs for edits; do not guess names or identities. Invalid schema, bounds or table shape is reported by fast preflight before container startup. Correct the named fields while preserving the chosen composition.

When fitting returns status needs_repair, prepared work and scoped diagnostics are saved. Use presentation_recovery to read affected input paths and apply version-checked plan patches. Preserve facts, semantic meaning, notes and unaffected slides. Two bounded repair cycles are available. Ask a concrete layout question through action decision before relaxing explicit constraints or removing substantive detail; do not finish with a generic failure. Timeouts pause with the prepared work retained; resume from read_source.prepared.
