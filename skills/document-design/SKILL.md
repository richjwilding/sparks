---
name: document-design
description: Design native PowerPoint, Word and Excel deliverables with Co-Created defaults, clear composition and readable data. Use with available native file tools; this guidance does not provide editing capabilities.
---

# Document design

Original Sparks guidance. Use it alongside the native authoring skill, whose tools handle file mechanics. User styling and an existing document's deliberate design take precedence; use these defaults for new files or an explicitly requested restyle.

Choose composition around the reader's task: the decision, comparison, explanation or model they need. Keep source facts, uncertainty and units intact. A useful short plan names the hierarchy and visual roles; it need not be a user-facing design workshop.

Load only the relevant reference:

- [Presentation](references/presentation.md): slide composition, chart hierarchy and fit. When the native template tool is available, load [template authoring](references/presentation-template.md) and its catalog for template selection and content slots. For changes to an existing slide, load [targeted native edits](references/presentation-objects.md). For a custom exhibit or a structure the templates cannot express, load [native canvas composition](references/presentation-canvas.md).
- [Word](references/word.md): document hierarchy, tables and pagination.
- [Workbook](references/workbook.md): input/output hierarchy, charts and print regions.

The shared [brand tokens](brand.json) define a light Co-Created default. Use consistent fonts, a limited type scale and spacing. Dark text on white is the foundation; green is an accent and emphasis colour. Preserve semantic warning/negative colours. Use the installed sans-serif fallback when the brand font is unavailable; never download or bundle a licensed font implicitly.

Use editable native text, tables, charts and formulas. Shared formatting presets implement defaults; they do not author facts, recalculate a model or make a document verified. Keep the current native file authoritative. A styling pass must preserve text, numerical data, chart series, formulas and source relationships.

Inspect rendered affected pages/slides and the workbook's sheet view. Check fit, readable labels, alignment, table spacing and page breaks at normal viewing size. A bounding-box check cannot detect every text overflow, and a successful file save is not visual review. Repair observed problems without repeatedly regenerating unrelated content. Report unavailable rendering or calculation honestly.
