---
paths:
  - "backend/app/schemas/single_value.py"
  - "backend/app/schemas/card.py"
  - "backend/app/models/card.py"
  - "backend/app/models/reference_model.py"
  - "backend/app/services/card_search.py"
  - "backend/app/services/reference_models.py"
  - "backend/app/api/v1/reference_models.py"
  - "frontend/src/lib/contentDirection.ts"
  - "frontend/src/features/reference-models/**"
  - "frontend/src/features/cards/sections/DescriptionSection.tsx"
  - "frontend/src/features/inventory/excel*.ts"
---

# One field, one value, any language (GD-50)

Fork-only. Since 2.87.0 repository content has no second value per language.

- **What people enter is stored once**: the name, description and alias of a card, the name of a reference model and of its items, the texts of its narrative. Never add a `*_ar` / `*_en` column, a `translations` blob or an "Arabic" input for content. `test_single_value_content.py` fails a new language column.
- **The interface language never changes content.** Show `card.name`; do not resolve content by locale.
- **What stays bilingual is the application**: metamodel labels and descriptions, options, navigation, viewpoints (`name_en` / `name_ar`), report headings. The organization name in Settings (`organization_name`) is the one approved exception for entered data.
- **A retired field is refused, never ignored** (`schemas/single_value.py`): the API answers 422, Excel and the GovOrg workbook name the column, and a transfer bundle refuses the row. An entity section that can refuse a row this way lists its children in `parent_columns`, or their foreign keys fail the import.
- **Direction follows the text**: `dir="auto"` where content is shown, `contentDir(value)` on an input (an empty one follows the page). A one-line cell adds `textAlign: "match-parent"`, so a column keeps one edge.
- `name`, `description` and `alias` are in `card_approval.STATUS_BREAKING_FIELDS`: a change breaks an approval and restarts a review.
- Published reference model versions keep the `name_ar` they were published with. Nothing reads it.
