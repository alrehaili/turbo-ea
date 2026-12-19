# Assessment evidence index

Captured 19 December 2026 from the authorized local test environment. Read the consolidated assessment for status and limitations; filenames alone are not pass claims.

## Main groups

- Build: build-provenance.txt.
- Project/review: itsm-created.*, self-approval-rejected.*, itsm-structured-assessment.txt, itsm-assessment-comment.txt, itsm-todo.txt, itsm-adr-content.txt.
- Replacement: successfactors.*, hr-change-impact.txt, hr-directed-impact.txt, replacement-scenario.*, gap-analysis-target.txt, gap-trace-resolved.txt, gap-replacement-linked.txt, transition-roadmap.txt.
- Data models: employee-conceptual-import.txt, employee-logical-import.txt, employee-physical-import.txt, conceptual-published.txt, logical-published.txt, physical-published.txt, logical-no-pk-validation.txt, logical-immutable-revision.txt, model-comparison.*, cross-model-reference-test.txt, model-restricted-list.txt, final-model-library.png.
- Catalogue: openmetadata-diagram.txt, catalog-draft-created.txt, catalog-draft.png, catalog-lineage.*.
- NORA/evidence: nora-pack-created.txt, view-library.txt, reference-models-actual.txt, maturity-created.txt, maturity-approval-gate.txt, nora-document-created.txt, workbook-inspection.json.
- Executive: executive-overview.*, executive-strategy.txt, kpi-digital-transactions.txt, executive-governance.txt, executive-benefits.txt, benefits-register.txt, executive-decisions.txt, escalated-risk-source.txt.
- Principles/standards: principles-catalogue.txt, technology-standards.txt, standards-exceptions.txt, standards-compliance.*.

## Downloaded artifacts

- QA-20261219 Employee Logical.json: versioned model export with semantics, views and revision content; parsed successfully. Export precedes the later negative-PK test; final draft PK was restored.
- Digital_Work.worktask_dev.public-erd.png: actual catalogue PNG export.
- National_Business_RM_kit_preview_ (1).xlsx: actual reference-model export, five items and header.
- nea_evidence_2026-12-19_1651.xlsx: original generated snapshot, seven sheets. It predates later synthetic records.

## Capture caveats

- itsm-review-approved.txt captures an approval dialogue, not an approved review. self-approval-rejected.txt is the decisive result.
- reference-models.txt captured the Benefits Register during navigation; reference-models-actual.txt is the reference-model page. benefits-register.txt is the correctly labelled benefits capture.
- nora-program.txt/png captured initial enrichment loading. nora-pack-created.txt shows loaded data; no persistent restart failure is claimed.
- model-sharing.txt is the initial sharing dialogue; model-restricted-list.txt and final-model-library.png establish saved restriction. Cross-user enforcement was not tested.
- Screenshots show browser chrome and accessibility captures may include off-screen content. No credentials or tokens were extracted.
- Reports reference time-specific counts; additions changed later totals. Do not compare different-time snapshots as if simultaneous.
