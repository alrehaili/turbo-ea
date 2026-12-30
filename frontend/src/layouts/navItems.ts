import { searchRank } from "@/lib/searchRank";
import { aboutKey, REPORT_GROUPS } from "./reportCatalog";

/**
 * Nav menu definitions, extracted from `AppLayout` so the route-permission
 * parity test can read them without mounting the whole layout.
 *
 * Core entries that point at a route carry **no** `permission` — it is derived
 * from `ROUTE_PERMISSIONS` (`lib/routePermissions.ts`) instead, so the menu and
 * the router can never disagree about what a page needs. `permission` survives
 * on the type for the two cases that genuinely need their own: the pathless
 * Reports *group*, and nav entries contributed by installed UI extensions,
 * whose permission comes from the extension manifest.
 */
/** A secondary link drawn at the end of a menu row (e.g. a layer's summary). */
export interface NavSecondaryDef {
  labelKey: string;
  icon: string;
  path: string;
  permission?: string | string[];
}

export interface NavChildDef {
  labelKey: string;
  icon: string;
  path: string;
  permission?: string | string[];
  /** [FORK] Section heading rendered above this entry in the dropdown. */
  dividerLabel?: string;
  /** The section the entry belongs to, so its heading survives a hidden first entry. */
  group?: string;
  /** `nav` key of what the page answers; the filter box searches it too. */
  about?: string;
  /** [FORK] Second action on the same row, so a pair of pages costs one row. */
  secondary?: NavSecondaryDef;
  /** [FORK] Listed first, above every section (e.g. Saved Reports). */
  pinned?: boolean;
}

export interface NavItemDef {
  labelKey: string;
  icon: string;
  path?: string;
  children?: NavChildDef[];
  permission?: string | string[];
}

/**
 * [FORK] The bar is seven entries: Dashboard, Inventory, Architecture,
 * Reports, Governance, Projects and Todos. Workspaces that used to be
 * top-level (View Library, Layers, Reference Models, BPM, Diagrams, GRC, NORA
 * Program) are children of the group they belong to, so the bar fits a laptop
 * screen instead of collapsing into the hamburger drawer.
 *
 * A pathless group with no `permission` of its own shows when at least one
 * child survives the permission filter, and disappears otherwise.
 */
const LAYER_ROWS: [key: string, icon: string, permission?: string][] = [
  ["strategy", "flag"],
  ["business", "domain"],
  ["beneficiary", "diversity_3"],
  ["application", "apps"],
  ["data", "database"],
  ["technology", "memory"],
  ["security", "security", "risks.view"],
  ["ai", "smart_toy"],
];

export const NAV_ITEM_DEFS: NavItemDef[] = [
  { labelKey: "dashboard", icon: "dashboard", path: "/" },
  { labelKey: "inventory", icon: "inventory_2", path: "/inventory", permission: "inventory.view" },
  {
    // The architecture itself: the layered model, then the modelling
    // workspaces (views, diagrams, processes, reference models).
    labelKey: "architecture",
    icon: "layers",
    children: [
      { labelKey: "reports.layersOverview", icon: "space_dashboard", path: "/layers/overview", permission: "inventory.view", dividerLabel: "architecture.groupLayers" },
      { labelKey: "reports.traceability", icon: "conversion_path", path: "/layers/traceability", permission: "inventory.view" },
      // One row per layer; its summary page is the row's second action.
      ...LAYER_ROWS.map(([key, icon, permission]) => ({
        labelKey: `reports.${key}Layer`,
        icon,
        path: `/layers/${key}`,
        permission: permission ?? "inventory.view",
        secondary: {
          labelKey: `reports.${key}Summary`,
          icon: "article",
          path: `/layers/${key}-summary`,
          permission: "inventory.view",
        },
      })),
      { labelKey: "viewLibrary", icon: "travel_explore", path: "/view-library", dividerLabel: "architecture.groupModelling" },
      { labelKey: "diagrams", icon: "draw", path: "/diagrams", permission: "diagrams.view" },
      { labelKey: "dataModels", icon: "table_view", path: "/data-models", permission: "data_models.view" },
      { labelKey: "bpm", icon: "route", path: "/bpm", permission: "bpm.view" },
      // Reference Models browse (RMPlan Phase 1) — NORA-only, filtered in
      // AppLayout. Per-domain entries are injected right after this one from
      // the published-model probe, so only domains with an active model show.
      { labelKey: "referenceModels.all", icon: "schema", path: "/reference-models", permission: "reference_models.view", dividerLabel: "nav:referenceModels" },
    ],
  },
  {
    labelKey: "reports",
    icon: "analytics",
    permission: "reports.ea_dashboard",
    children: [
      // Pinned first: the searchable list of everything below.
      { labelKey: "reports.catalog", icon: "manage_search", path: "/reports/catalog", pinned: true },
      ...REPORT_GROUPS.flatMap(({ labelKey, reports }) =>
        reports.map(
          ({ purpose: _purpose, ...report }, index): NavChildDef => ({
            ...report,
            group: labelKey,
            about: aboutKey(report),
            dividerLabel: index === 0 ? labelKey : undefined,
          }),
        ),
      ),
      // Pinned: rendered first, above every section. Kept last in the data so
      // extension reports (injected before it) still land among the core ones.
      { labelKey: "reports.saved", icon: "bookmarks", path: "/reports/saved", pinned: true },
    ],
  },
  {
    // Change-governance workflow tools (full CRUD), kept distinct from the
    // read-only analytics under Reports, plus the GRC and NORA programmes.
    labelKey: "governance",
    icon: "account_balance",
    children: [
      { labelKey: "governance.arb", icon: "gavel", path: "/arb", permission: "arb.view" },
      { labelKey: "reports.admWorkspaces", icon: "account_tree", path: "/ea-delivery/adm", permission: "adm.view" },
      { labelKey: "governance.scenarios", icon: "alt_route", path: "/scenarios", permission: "scenarios.view" },
      { labelKey: "governance.rationalization", icon: "recycling", path: "/rationalization", permission: "rationalization.view" },
      { labelKey: "governance.benefits", icon: "savings", path: "/benefits", permission: "benefits.view" },
      { labelKey: "governance.techStandards", icon: "radar", path: "/tech-standards", permission: "tech_standards.view" },
      // NORA-only (filtered out in AppLayout when the profile isn't "nora").
      { labelKey: "governance.maturity", icon: "monitoring", path: "/maturity", permission: "maturity.view" },
      { labelKey: "governance.referenceModels", icon: "edit_note", path: "/reference-models/manage", permission: "reference_models.manage" },
      // ── Programmes ── GRC follows its module flag, NORA the profile.
      { labelKey: "grc", icon: "policy", path: "/grc", permission: "grc.view", dividerLabel: "governance.groupPrograms" },
      { labelKey: "noraProgram", icon: "flag_circle", path: "/nora-program", permission: "nora.view" },
    ],
  },
  { labelKey: "ppm", icon: "view_timeline", path: "/ppm", permission: "ppm.view" },
  { labelKey: "todos", icon: "checklist", path: "/todos" },
];

/**
 * [FORK] Where each extension nav group lands now that GRC is a child of
 * Governance: the host top-level item, and the child the group's routes sit
 * directly after (absent: just before the Saved Reports entry, else at the
 * end). A group whose host — or anchor child — is not on screen for this user
 * falls back to top-level entries, exactly as before.
 */
export const EXTENSION_GROUP_HOSTS: Record<string, { host: string; afterPath?: string }> = {
  reports: { host: "reports" },
  grc: { host: "governance", afterPath: "/grc" },
};

/**
 * [FORK] Anchors that used to be top-level entries and now live inside a
 * group. An extension that names one lands next to the group holding that
 * page, rather than falling to the end of the bar.
 */
export const NAV_ANCHOR_ALIASES: Record<string, string> = {
  viewLibrary: "architecture",
  layers: "architecture",
  referenceModels: "architecture",
  bpm: "architecture",
  diagrams: "architecture",
  grc: "governance",
  noraProgram: "governance",
};

/** After any rank `searchRank` gives. */
const ABOUT_RANK = 100;

/** Moves a section's heading to the first of its entries the user still has. */
export function withGroupHeadings<T extends { group?: string; dividerLabel?: string }>(children: T[]): T[] {
  const seen = new Set<string>();
  return children.map((child) => {
    if (!child.group) return child;
    const first = !seen.has(child.group);
    seen.add(child.group);
    return { ...child, dividerLabel: first ? child.group : undefined };
  });
}

/** Pages a framework profile has no use for. */
export function profileHiddenPaths(profile: string | null | undefined): string[] {
  return profile === "govorg" ? GOVORG_HIDDEN_PATHS : GOVORG_ONLY_PATHS;
}

/**
 * What a GovOrg page is about. The page leaves the menus when all of it is
 * inactive in the metamodel; a page about several building blocks stays while
 * one of them is active, and a page not listed here always does.
 */
export const GOVORG_PATH_TYPES: Record<string, string[]> = {
  "/layers/ai": ["AIUseCase", "AIModel", "AIAgent", "AIKnowledgeBase"],
  "/layers/beneficiary": ["Beneficiary", "BeneficiaryJourney", "Persona", "Phase", "Step"],
  "/layers/security": ["SecurityHardware", "SecuritySoftware", "SecurityService"],
  "/reports/ai-readiness": ["AIUseCase", "AIModel", "AIAgent", "AIKnowledgeBase"],
  "/reports/strategic-house": ["Vision", "Mission", "Pillar", "Objective"],
  "/reports/strategy-cascade": ["Pillar", "Objective", "KPI", "Project"],
  "/reports/strategy-map": ["Pillar", "Objective"],
  "/reports/kpi-scorecard": ["KPI"],
  "/reports/project-alignment": ["Project"],
  "/reports/capability-map": ["BusinessCapability"],
  "/reports/value-chain": ["BusinessCapability"],
  "/reports/capability-coverage": ["BusinessCapability"],
  "/reports/capability-gaps": ["BusinessCapability"],
  "/reports/mandate-coverage": ["Mandate"],
  "/reports/mandate-positions": ["Mandate", "Position"],
  "/reports/service-catalogue": ["GovService"],
  "/reports/service-traceability": ["GovService"],
  "/reports/digitization": ["GovService"],
  "/reports/process-map": ["BusinessProcess"],
  "/reports/application-modules": ["ApplicationModule"],
  "/reports/application-overlap": ["Application"],
  "/reports/resilience": ["Application"],
  "/reports/data-ownership": ["DataObject"],
  "/reports/app-data-crud": ["DataObject"],
  "/reports/data-model-trace": ["DataModel"],
  "/reports/integration-status": ["Interface"],
  "/reports/interoperability": ["Interface"],
  "/reports/cloud-adoption": ["CloudEnvironment"],
  "/reports/security-controls": ["SecurityHardware", "SecuritySoftware", "SecurityService"],
};

/** The pages that show only inactive building blocks. `types` are the active ones;
 * none means they are not loaded yet, which hides nothing. */
export function inactivePaths(profile: string | null | undefined, types: { key: string }[]): string[] {
  if (profile !== "govorg" || types.length === 0) return [];
  const active = new Set(types.map((x) => x.key));
  return Object.entries(GOVORG_PATH_TYPES)
    .filter(([, keys]) => !keys.some((k) => active.has(k)))
    .map(([path]) => path);
}

/** A dropdown longer than this gets a filter box at the top. */
export const MENU_FILTER_THRESHOLD = 15;

/**
 * [FORK] The rows a dropdown shows for a filter query.
 *
 * Empty query: every entry, pinned ones first. With a query: only entries
 * whose label, secondary label or description matches, ranked with `searchRank`
 * (exact, starts-with, word-start, contains) and stripped of their section
 * headings, since a ranked list no longer follows the sections.
 */
export function menuRowsFor<
  T extends {
    label: string;
    dividerLabel?: string;
    pinned?: boolean;
    secondary?: { label: string };
    aboutText?: string;
  },
>(children: T[], query: string): T[] {
  const q = query.trim();
  if (!q) {
    return [...children.filter((c) => c.pinned), ...children.filter((c) => !c.pinned)];
  }
  const rank = (c: T) => {
    const own = searchRank(c.label, q);
    const sec = c.secondary ? searchRank(c.secondary.label, q) : -1;
    if (own >= 0 && sec >= 0) return Math.min(own, sec);
    if (own >= 0 || sec >= 0) return Math.max(own, sec);
    // Below every match on a name.
    return c.aboutText && searchRank(c.aboutText, q) >= 0 ? ABOUT_RANK : -1;
  };
  return children
    .map((c) => ({ c, r: rank(c) }))
    .filter(({ r }) => r >= 0)
    .sort((a, b) => a.r - b.r || a.c.label.localeCompare(b.c.label))
    .map(({ c }) => ({ ...c, dividerLabel: undefined }));
}

/**
 * The nav positions an extension route may name in its `navPlacement`.
 *
 * Deliberately the `labelKey`s above and nothing else: they are stable
 * identifiers core already owns, and an extension naming one is naming a
 * place in the bar rather than a place in an array that renumbers whenever a
 * module toggle changes what is on screen.
 */
export const NAV_ANCHORS = [
  ...NAV_ITEM_DEFS.map((item) => item.labelKey),
  ...Object.keys(NAV_ANCHOR_ALIASES),
];

export const DEFAULT_NAV_PLACEMENT = "end";

/**
 * Index at which a contributed nav entry should be inserted.
 *
 * The frontend mirror of `resolve_placement` in
 * `backend/app/services/extensions/field_contributions.py` — same grammar
 * (`start` / `end` / `before:<anchor>` / `after:<anchor>`), same
 * degrade-to-default rule, so an author who has placed a field section
 * already knows how to place a nav entry.
 *
 * An anchor that is not currently in the bar is NOT an error: `bpm`, `ppm`
 * and `grc` come and go with their module flags, so a placement that names
 * one is right on some instances and unresolvable on others. It degrades to
 * the default rather than being dropped — the entry still appears, just where
 * it would have appeared without the hint.
 *
 * `order` is the list of labelKeys as it stands at this moment, which is what
 * makes the module-flag case fall out for free.
 */
export function resolveNavPlacement(order: string[], placement?: string | null): number {
  const spec = (placement || DEFAULT_NAV_PLACEMENT).trim();
  for (const candidate of [spec, DEFAULT_NAV_PLACEMENT]) {
    if (candidate === "start") return 0;
    if (candidate === "end") return order.length;
    const at = candidate.indexOf(":");
    const prefix = at < 0 ? candidate : candidate.slice(0, at);
    const named = at < 0 ? "" : candidate.slice(at + 1);
    // An anchor that moved into a group resolves to that group, unless the
    // bar still carries it under its own key.
    const anchorKey =
      order.includes(named) || !NAV_ANCHOR_ALIASES[named] ? named : NAV_ANCHOR_ALIASES[named];
    const index = order.indexOf(anchorKey);
    if (index >= 0) return index + (prefix === "after" ? 1 : 0);
  }
  return order.length;
}

export const ADMIN_ITEM_DEFS: NavItemDef[] = [
  { labelKey: "admin.metamodel", icon: "settings_suggest", path: "/admin/metamodel", permission: "admin.metamodel" },
  { labelKey: "admin.usersAndRoles", icon: "group", path: "/admin/users", permission: "admin.users" },
  { labelKey: "admin.dataCollection", icon: "move_to_inbox", path: "/admin/data-collection", permission: "collections.manage" },
  { labelKey: "admin.surveys", icon: "assignment", path: "/admin/surveys", permission: "surveys.manage" },
  { labelKey: "admin.extensions", icon: "extension", path: "/admin/extensions", permission: "admin.manage_extensions" },
  { labelKey: "admin.settings", icon: "settings", path: "/admin/settings", permission: "admin.settings" },
];

/** Reports with nothing of their own on GovOrg: data ownership shows domain and
 * classification, and GovOrg links no data object to another. */
export const GOVORG_HIDDEN_PATHS = [
  "/reports/data-classification",
  "/reports/data-domain",
  "/reports/data-relationships",
];

/** Pages that read GovOrg relationships or assessments, which no other metamodel has. */
export const GOVORG_ONLY_PATHS = [
  "/layers/ai",
  "/reports/mandate-positions",
  "/reports/project-alignment",
  "/reports/mandate-coverage",
  "/reports/capability-coverage",
  "/reports/capability-gaps",
  "/reports/data-model-trace",
  "/reports/inventory-readiness",
  "/reports/dga-evidence",
  "/reports/executive-value",
  "/reports/digitization",
  "/reports/application-overlap",
  "/reports/open-source",
  "/reports/infrastructure-concentration",
  "/reports/security-alignment",
  "/reports/ai-readiness",
  "/admin/data-collection",
];
