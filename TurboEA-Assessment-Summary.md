# Turbo EA assessment summary

The five requested scenarios have now been assessed through the available current-session workflows, including synthetic writes, negative validation, exports and source-record checks. This replaces the earlier limited report. Some end-to-end outcomes remain blocked by independent-account or source-evidence requirements; none is represented as passed.

**Recommendation: controlled pilot; production and formal DGA sign-off are not established.** The fork provides meaningful organisational value in connected inventory, architecture reviews, metadata exploration, model revision control and executive reporting. Its main weakness is completing the governed journey across those modules with consistent data and traceability.

Verified running build: **2.77.0**, **main**, **a1389f8609dd5b11c56365207d1d0dd804051a2d**. Both application containers match the checkout revision.

| Scenario | Result | Score |
|---|---|---:|
| Digital project architecture assessment | PARTIAL — project, alignment, assessment, review, proposed ADR and todo saved; independent approval blocked | 7/10 |
| Application replacement | PARTIAL — impact, scenario, target, delivery trace and roadmap exercised; planning integration issues | 6/10 |
| Enterprise data architecture | PARTIAL — three models published, validation/revisions/exports and OpenMetadata passed; refinement gap | 7/10 |
| DGA assessment evidence | PARTIAL — tracker/views/maturity/deliverables/pack exercised; workspace evidence and conformance incomplete | 5/10 |
| Executive decision support | PARTIAL — sampled arithmetic and record traceability passed; freshness and independent truth limits | 8/10 |

Scores judge demonstrated business usefulness and completeness. They are not formal maturity or compliance ratings.

## Main strengths

- Requester cannot approve their own ARB review, even in the current administrator session.
- ITSM proposal links to objective, capability and existing ServiceNow, supporting reuse assessment.
- Impact separates 12 connected-context cards from four directionally affected cards and explains exclusions.
- Logical publication correctly blocks a missing primary key. Published revision remains read-only.
- OpenMetadata reverse engineering creates an Observed physical model with native types, parents and FKs while exposing unknowns.
- Executive reporting separates verified outcomes, reported delivery, forecast value, confirmed benefits, cost avoidance and governance activity. Sampled rates and allocation totals reconcile.

## Main weaknesses and priorities

1. **P1:** stale delivery reports qualify as current; configure freshness before using delivery rates for intervention.
2. **P1:** SuccessFactors card and portfolio annual costs differ (SAR 220k/350k); reconcile scope and effective date.
3. **P1:** gap-to-initiative trace resolves the application but then demands delivery trace for the transition initiative itself.
4. **P1:** no usable explicit conceptual/logical/physical refinement authoring path was found in the tested inspectors.
5. **P2:** physical publication gives no warnings for unrecorded native types; evidence packs need clearer scope; overview governance result is missing despite available detail.
6. **P1:** the operational standards tab presents zero violations without exposing the unavailable assessment scope shown by the executive page.

The View Library accurately warns that renderer availability is not conformance; no policy is active. The NORA pack is a usable dated posture snapshot, but absent maturity, approval history and substantive approved deliverables prevent treating it as a complete assessment submission. Official DGA indexed evidence categories were compared; current full clause applicability was not established. No compliance claim is made.

## Coverage and actual blockers

Tested: synthetic project and structured relations, review submission/self-approval rejection, proposed ADR content, assigned todo, HR context/directed impact, isolated replacement scenario, target/predecessor/delivery links, gap reporting, transition roadmap, three model kinds, inventory import, publication, negative PK validation, immutable revision access, semantic comparison, sharing-state persistence, JSON/PNG/XLSX exports, OpenMetadata schema/FK ingestion and empty lineage response, viewpoint rendering, reference-model export, maturity submission/approval gate, architecture-work document creation and executive metric/source checks.

Blocked: positive independent approval/verification and cross-user RBAC (no other authenticated account); positive lineage traversal (no source lineage); applying existing HR retirement (would change existing inventory through scenario merge); independent Finance/KPI audit (no external source access); formal DGA acceptance (full applicable official review unavailable). These are individually marked, not generalized excuses for skipping available tests.

## Value and production readiness

Use the platform to prepare decisions, discover relationships, control model publications and expose gaps in management information. Do not interpret approval as implementation, a drawn view as conformance, an FK diagram as pipeline lineage, or a Finance-labelled row as an independent audit.

No feature was demonstrated unnecessary. Optional modules without accountable owners can add process overhead; configure their visibility around actual operating practices. Improve the completion and evidence of existing workflows before increasing feature count.

Retained synthetic fixtures and downloaded evidence are listed in the [full assessment](TurboEA-End-to-End-Assessment.md). See the [prioritized register](TurboEA-Assessment-Findings.md) and evidence directory (`folder`, not kept in the repository). No source/metamodel changes, fixes, commits, pushes or merges. Assessment stops here for review.

