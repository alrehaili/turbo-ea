/**
 * The reports, by the part of the architecture they describe.
 *
 * One list for the Reports menu, the "All reports" page and the line under a
 * report's title. `nav:reports.about.<name>` says what each one answers, and
 * for whom where two of them look alike.
 */

/** What a report is for: daily work, a question, a control, or management. */
export type ReportPurpose = "operational" | "analytical" | "governance" | "executive";

export const REPORT_PURPOSES: ReportPurpose[] = ["executive", "analytical", "governance", "operational"];

export interface ReportDef {
  labelKey: string;
  icon: string;
  path: string;
  purpose: ReportPurpose;
  /** Only where the entry needs more than its route does. */
  permission?: string;
}

export interface ReportGroup {
  /** `nav` key of the heading. */
  labelKey: string;
  reports: ReportDef[];
}

export const REPORT_GROUPS: ReportGroup[] = [
  {
    labelKey: "reports.groupStrategy",
    reports: [
      { labelKey: "reports.executiveValue", icon: "monitoring", path: "/reports/executive-value", purpose: "executive", permission: "reports.executive_dashboard" },
      { labelKey: "reports.strategicHouse", icon: "home_work", path: "/reports/strategic-house", purpose: "executive" },
      { labelKey: "reports.strategyMap", icon: "flag", path: "/reports/strategy-map", purpose: "executive" },
      { labelKey: "reports.strategyCascade", icon: "family_history", path: "/reports/strategy-cascade", purpose: "analytical" },
      { labelKey: "reports.kpiScorecard", icon: "speed", path: "/reports/kpi-scorecard", purpose: "executive" },
      { labelKey: "reports.projectAlignment", icon: "handshake", path: "/reports/project-alignment", purpose: "governance" },
    ],
  },
  {
    labelKey: "reports.groupBusiness",
    reports: [
      { labelKey: "reports.capabilityMap", icon: "grid_view", path: "/reports/capability-map", purpose: "analytical" },
      { labelKey: "reports.valueChain", icon: "linear_scale", path: "/reports/value-chain", purpose: "executive" },
      { labelKey: "reports.capabilityCoverage", icon: "grid_on", path: "/reports/capability-coverage", purpose: "analytical" },
      { labelKey: "reports.capabilityGaps", icon: "stacked_line_chart", path: "/reports/capability-gaps", purpose: "analytical", permission: "assessments.view" },
      { labelKey: "reports.mandateCoverage", icon: "gavel", path: "/reports/mandate-coverage", purpose: "governance" },
      { labelKey: "reports.mandatePositions", icon: "badge", path: "/reports/mandate-positions", purpose: "operational", permission: "inventory.view" },
      { labelKey: "reports.orgChart", icon: "corporate_fare", path: "/reports/org-chart", purpose: "operational" },
      { labelKey: "reports.serviceCatalogue", icon: "assured_workload", path: "/reports/service-catalogue", purpose: "operational", permission: "inventory.view" },
      { labelKey: "reports.serviceTraceability", icon: "conversion_path", path: "/reports/service-traceability", purpose: "analytical" },
      { labelKey: "reports.serviceDigitization", icon: "devices", path: "/reports/digitization", purpose: "executive" },
      { labelKey: "reports.processMap", icon: "flowchart", path: "/reports/process-map", purpose: "operational", permission: "reports.bpm_dashboard" },
    ],
  },
  {
    labelKey: "reports.groupApplications",
    reports: [
      { labelKey: "reports.portfolio", icon: "dashboard", path: "/reports/portfolio", purpose: "analytical" },
      { labelKey: "reports.flexiblePortfolio", icon: "dashboard_customize", path: "/reports/flexible-portfolio", purpose: "analytical" },
      { labelKey: "reports.appModules", icon: "widgets", path: "/reports/application-modules", purpose: "operational" },
      { labelKey: "reports.applicationOverlap", icon: "filter_none", path: "/reports/application-overlap", purpose: "analytical" },
      { labelKey: "reports.timeRationalization", icon: "recycling", path: "/reports/time-rationalization", purpose: "governance" },
      { labelKey: "reports.cost", icon: "payments", path: "/reports/cost", purpose: "analytical", permission: "costs.view" },
    ],
  },
  {
    labelKey: "reports.groupData",
    reports: [
      { labelKey: "reports.dataOwnership", icon: "person_check", path: "/reports/data-ownership", purpose: "governance" },
      { labelKey: "reports.dataDomains", icon: "category", path: "/reports/data-domain", purpose: "operational" },
      { labelKey: "reports.dataClassification", icon: "label", path: "/reports/data-classification", purpose: "governance" },
      { labelKey: "reports.dataRelationships", icon: "mediation", path: "/reports/data-relationships", purpose: "analytical" },
      { labelKey: "reports.dataModelTrace", icon: "account_tree", path: "/reports/data-model-trace", purpose: "analytical" },
      { labelKey: "reports.appDataCrud", icon: "grid_3x3", path: "/reports/app-data-crud", purpose: "analytical" },
      { labelKey: "reports.dataFlow", icon: "schema", path: "/reports/data-flow", purpose: "analytical" },
      { labelKey: "reports.integration", icon: "sync", path: "/reports/integration-status", purpose: "operational" },
      { labelKey: "reports.interoperability", icon: "lan", path: "/reports/interoperability", purpose: "governance" },
    ],
  },
  {
    labelKey: "reports.groupTechnology",
    reports: [
      { labelKey: "reports.technologyLandscape", icon: "apartment", path: "/reports/technology-landscape", purpose: "operational" },
      { labelKey: "reports.techPortfolio", icon: "storage", path: "/reports/tech-portfolio", purpose: "operational" },
      { labelKey: "reports.techStack", icon: "stacks", path: "/reports/tech-stack", purpose: "analytical" },
      { labelKey: "reports.infrastructureConcentration", icon: "dns", path: "/reports/infrastructure-concentration", purpose: "analytical" },
      { labelKey: "reports.cloudAdoption", icon: "cloud", path: "/reports/cloud-adoption", purpose: "executive" },
      { labelKey: "reports.openSource", icon: "code", path: "/reports/open-source", purpose: "governance" },
      { labelKey: "reports.endOfLife", icon: "update", path: "/reports/eol", purpose: "operational" },
      { labelKey: "reports.resilience", icon: "health_and_safety", path: "/reports/resilience", purpose: "analytical" },
    ],
  },
  {
    labelKey: "reports.groupSecurity",
    reports: [
      { labelKey: "reports.securityAlignment", icon: "shield", path: "/reports/security-alignment", purpose: "governance" },
      { labelKey: "reports.securityControls", icon: "lock", path: "/reports/security-controls", purpose: "operational" },
      { labelKey: "reports.aiReadiness", icon: "smart_toy", path: "/reports/ai-readiness", purpose: "governance" },
    ],
  },
  {
    labelKey: "reports.groupChange",
    reports: [
      { labelKey: "reports.lifecycle", icon: "timeline", path: "/reports/lifecycle", purpose: "operational" },
      { labelKey: "reports.currentVsTarget", icon: "compare_arrows", path: "/reports/current-vs-target", purpose: "analytical" },
      { labelKey: "reports.gapAnalysis", icon: "join_inner", path: "/reports/gap-analysis", purpose: "analytical" },
      { labelKey: "reports.gapSummary", icon: "difference", path: "/reports/gap-summary", purpose: "executive" },
      { labelKey: "reports.initiativeGaps", icon: "assignment_turned_in", path: "/reports/initiative-gap-traceability", purpose: "governance" },
      { labelKey: "reports.transformationRoadmap", icon: "route", path: "/reports/transformation-roadmap", purpose: "executive" },
      { labelKey: "reports.transitionRoadmap", icon: "map", path: "/reports/transition-roadmap", purpose: "operational" },
    ],
  },
  {
    labelKey: "reports.groupCross",
    reports: [
      { labelKey: "reports.dependencies", icon: "hub", path: "/reports/dependencies", purpose: "analytical" },
      { labelKey: "reports.changeImpact", icon: "electric_bolt", path: "/reports/impact", purpose: "analytical" },
      { labelKey: "reports.matrix", icon: "table_chart", path: "/reports/matrix", purpose: "analytical" },
    ],
  },
  {
    labelKey: "reports.groupRepository",
    reports: [
      { labelKey: "reports.inventoryReadiness", icon: "checklist", path: "/reports/inventory-readiness", purpose: "governance" },
      { labelKey: "reports.dgaEvidence", icon: "folder_check", path: "/reports/dga-evidence", purpose: "governance", permission: "assessments.view" },
      { labelKey: "reports.dataQuality", icon: "verified", path: "/reports/data-quality", purpose: "governance" },
      { labelKey: "reports.freshness", icon: "fact_check", path: "/reports/freshness", purpose: "governance" },
      { labelKey: "reports.referenceModels", icon: "checklist_rtl", path: "/reports/reference-models", purpose: "governance" },
      { labelKey: "reports.standardsCompliance", icon: "approval", path: "/reports/standards-matrix", purpose: "governance" },
      { labelKey: "reports.principlesTraceability", icon: "rule_folder", path: "/reports/principles-traceability", purpose: "governance" },
      { labelKey: "reports.exceptionsWaivers", icon: "rule", path: "/reports/exceptions-waivers", purpose: "governance" },
    ],
  },
];

const BY_PATH = new Map(REPORT_GROUPS.flatMap((g) => g.reports).map((r) => [r.path, r]));

/** The `nav` key of what a report answers. */
export const aboutKey = (report: { labelKey: string }) => report.labelKey.replace("reports.", "reports.about.");

/** The `nav` key describing the report at a path, if it is one. */
export function aboutKeyForPath(path: string): string | undefined {
  const report = BY_PATH.get(path);
  return report && aboutKey(report);
}
