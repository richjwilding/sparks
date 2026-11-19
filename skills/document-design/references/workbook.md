# Workbook composition

Make the reader's path clear: editable assumptions, calculations, then decision-useful results. These may be separate sheets or distinct regions depending on scale. Do not add empty worksheets just to satisfy a template. Explain units and periods once where readers need them; keep assumptions visibly different from calculated outputs.

Use native formulas for calculations and preserve their references. Input emphasis may use a restrained mint fill; outputs need legible labels and number formats. Preserve accounting conventions and semantic colours when required by the user or existing file. Do not recolour every number green. Consistent decimals, dates, percentages and currency symbols are part of meaning, not decoration.

Use widths, row heights, wrapping, freeze panes and restrained gridlines to make the sheet useful on screen. Long explanatory text should use an appropriate wider/merged note region, not expand a numeric column until the rest of the model disappears. Existing formulas and named ranges remain authoritative after a design pass.

Place a chart where its full drawing fits alongside or below the supporting results. Keep native series, categories and readable units. Choose display precision appropriate to the values; small values must not vanish behind coarse axis units. Legends and chart titles should explain rather than repeat nearby labels.

A sheet view and a printed page are different outputs. When a printable view is requested, include all populated/merged cells and drawing extents in an explicit print region. Choose orientation for that region, fit its width to the page and allow vertical continuation when needed. Do not force a large model onto one tiny page. Check for empty extra pages, split charts and clipped labels in the actual PDF.

Formatting does not calculate formulas. Inspect cached/recalculated status and validate any calculation-dependent claim using the configured calculation engine. Neither missing cache values nor formula errors should become zeros. Check the forecast after both a formatting pass and recalculation, retaining formulas, numbers, chart data and source provenance.

When a chart helper consumes the first data row as its series name (for example, `titles_from_data=True`), include the header row in its data range but exclude it from the category range. Check that the resulting series has one value per category and that each label still refers to the matching source cell. Writing correct worksheet formulas does not prove the chart references are correct.
