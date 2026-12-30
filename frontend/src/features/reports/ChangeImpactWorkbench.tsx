import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import Autocomplete from "@mui/material/Autocomplete";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import MenuItem from "@mui/material/MenuItem";
import Alert from "@mui/material/Alert";
import ReportShell from "./ReportShell";
import MaterialSymbol from "@/components/MaterialSymbol";
import MetricCard from "./MetricCard";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useCardTypeCategories } from "@/hooks/useCardTypeCategories";
import { categoryDisplayName } from "@/lib/cardTypeOrder";
import { useOptionLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import { api } from "@/api/client";
import { useLatestRequest } from "@/hooks/useLatestRequest";
import ReplacementsSection from "@/features/govorg-reports/ReplacementsSection";
import { useFieldValue } from "@/features/govorg-reports/useFieldValue";
import { fieldKey, isGovorg } from "@/lib/semantics";
import { FORK_PALETTE } from "@/theme/tokens";

/* ------------------------------------------------------------------ */
/*  Response types (mirrors app.services.impact_service.gather_impact) */
/* ------------------------------------------------------------------ */

interface AffectedCard {
  id: string;
  name: string;
  type: string;
  layer: string;
  depth: number;
  path: string[];
  relation_label: string | null;
  /** Other cards on the shortest way that reach it as well. */
  also_through?: string[];
  state?: string | null;
  /** The environments the last link names. */
  environments?: string[];
  /** Every card on the way is approved. */
  verified?: boolean;
  criticality: string | null;
  /** Shared tier (services/criticality.py); "unknown" for a custom option key. */
  criticality_tier: string | null;
  is_critical: boolean;
}

interface LayerGroup {
  layer: string;
  count: number;
  cards: AffectedCard[];
}

interface ImpactRisk {
  id: string;
  reference: string;
  title: string;
  status: string;
  level: string;
  via_cards: string[];
}

interface ImpactInitiative {
  id: string;
  name: string;
  subtype: string | null;
  depth: number;
}

interface ImpactResult {
  center: {
    id: string;
    name: string;
    type: string;
    subtype: string | null;
    layer: string;
    criticality: string | null;
  };
  change_type: string;
  depth: number;
  summary: {
    total_affected: number;
    by_layer: Record<string, number>;
    by_criticality: Record<string, number>;
    by_criticality_tier?: Record<string, number>;
    critical_count: number;
    unclassified_criticality_count?: number;
    /** ``null`` when the reader may not view risks (``risks.view``). */
    risk_count: number | null;
    initiative_count: number;
  };
  affected: AffectedCard[];
  by_layer: LayerGroup[];
  risks: ImpactRisk[];
  initiatives: ImpactInitiative[];
  /** What the result means and what it left out (Part 03 contract). */
  scope?: ImpactScope;
}

type ImpactMode = "connected" | "directed";

interface ImpactScope {
  meaning: "connected_context" | "assessed_dependency_impact";
  mode?: ImpactMode;
  direction: "undirected" | "per_relation_type";
  relations_non_propagating?: number | null;
  relations_unassessed?: number | null;
  as_of: string;
  depth: number;
  relations: "in_effect_on_as_of";
  relations_not_in_effect: number;
  hidden_types_included: boolean;
  hidden_type_neighbour_count: number;
  risks_included: boolean;
  limitations: string[];
}

/** Query string for ``GET /reports/impact``; ``asOf`` empty means today. */
function impactQuery(
  cardId: string,
  ct: string,
  depth: number,
  asOf: string,
  mode: ImpactMode = "connected",
): string {
  const q = new URLSearchParams({
    card_id: cardId,
    change_type: ct,
    depth: String(depth),
    mode,
  });
  if (asOf) q.set("as_of", asOf);
  return q.toString();
}

interface CardOption {
  id: string;
  name: string;
  type: string;
}

type ChangeType = "modify" | "replace" | "retire";

const LEVEL_COLOR: Record<string, "default" | "warning" | "error" | "success"> = {
  low: "success",
  medium: "warning",
  high: "error",
  critical: "error",
};

/** What the reader narrows the affected cards to; "" is everything. */
const NO_FILTER = { reach: "", state: "", environment: "", evidence: "" };
type ImpactFilter = typeof NO_FILTER;

function passes(c: AffectedCard, f: ImpactFilter): boolean {
  return (
    (!f.reach || (f.reach === "direct") === (c.depth === 1)) &&
    (!f.state || c.state === f.state) &&
    (!f.environment || (c.environments ?? []).includes(f.environment)) &&
    (!f.evidence || (f.evidence === "verified") === Boolean(c.verified))
  );
}

export default function ChangeImpactWorkbench() {
  const { t, i18n } = useTranslation(["reports", "common"]);
  const { text: fieldText } = useFieldValue();
  const [filter, setFilter] = useState<ImpactFilter>(NO_FILTER);
  const { types } = useMetamodel();
  const { categories } = useCardTypeCategories();
  const resolveTypeLabel = useTypeLabel();
  const resolveOptionLabel = useOptionLabel();
  const typeLabel = useCallback(
    (key: string) => {
      const tp = types.find((x) => x.key === key);
      return tp ? resolveTypeLabel(tp) : key;
    },
    [types, resolveTypeLabel],
  );
  // The criticality option's localized label on the card's own type.
  // A key the type does not define is shown as stored rather than guessed.
  const criticalityLabel = useCallback(
    (typeKey: string, value: string) => {
      const tp = types.find((x) => x.key === typeKey);
      const field = (tp?.fields_schema ?? [])
        .flatMap((s) => s.fields ?? [])
        .find((f) => f.key === fieldKey("criticality"));
      const opt = field?.options?.find((o) => o.key === value);
      return opt ? resolveOptionLabel(opt) : value;
    },
    [types, resolveOptionLabel],
  );
  const [params, setParams] = useSearchParams();
  const chartRef = useRef<HTMLDivElement>(null);

  const [options, setOptions] = useState<CardOption[]>([]);
  const [selected, setSelected] = useState<CardOption | null>(null);
  const [searching, setSearching] = useState(false);
  const [changeType, setChangeType] = useState<ChangeType>(
    (params.get("change_type") as ChangeType) || "retire",
  );
  const [depth, setDepth] = useState<number>(Number(params.get("depth")) || 2);
  const [asOf, setAsOf] = useState<string>(params.get("as_of") ?? "");
  const [mode, setMode] = useState<ImpactMode>(
    // In GovOrg every relationship says whether a change passes along it.
    (params.get("mode") ?? (isGovorg() ? "directed" : "connected")) === "directed"
      ? "directed"
      : "connected",
  );
  const [result, setResult] = useState<ImpactResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Debounced card search for the picker.
  const [query, setQuery] = useState("");
  useEffect(() => {
    let active = true;
    if (query.trim().length < 2) {
      setOptions([]);
      return;
    }
    setSearching(true);
    const handle = setTimeout(async () => {
      try {
        const res = await api.get<{ items: CardOption[] }>(
          `/cards?search=${encodeURIComponent(query)}&page_size=20`,
        );
        if (active) setOptions(res.items ?? []);
      } catch {
        if (active) setOptions([]);
      } finally {
        if (active) setSearching(false);
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(handle);
    };
  }, [query]);

  const impactRequest = useLatestRequest();
  const runImpact = useCallback(
    (cardId: string, ct: ChangeType, d: number, date: string, m: ImpactMode) =>
      impactRequest
        .run(async ({ signal, isCurrent }) => {
          setLoading(true);
          setError(null);
          try {
            const res = await api.get<ImpactResult>(
              `/reports/impact?${impactQuery(cardId, ct, d, date, m)}`,
              { signal },
            );
            if (isCurrent()) setResult(res);
          } catch (e) {
            if (!isCurrent()) return;
            setError(e instanceof Error ? e.message : String(e));
            setResult(null);
          } finally {
            if (isCurrent()) setLoading(false);
          }
        })
        .catch(() => undefined),
    [impactRequest],
  );

  // Re-run whenever the selected card / change type / depth / date changes.
  useEffect(() => {
    if (!selected) return;
    const next: Record<string, string> = {
      card_id: selected.id,
      change_type: changeType,
      depth: String(depth),
      mode,
    };
    if (asOf) next.as_of = asOf;
    setParams(next, { replace: true });
    runImpact(selected.id, changeType, depth, asOf, mode);
  }, [selected, changeType, depth, asOf, mode, runImpact, setParams]);

  // Restore selection from URL on first load.
  useEffect(() => {
    const cardId = params.get("card_id");
    if (cardId && !selected) {
      api
        .get<{ id: string; name: string; type: string }>(`/cards/${cardId}`)
        .then((c) => setSelected({ id: c.id, name: c.name, type: c.type }))
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toolbar = (
    <>
      <Autocomplete
        sx={{ minWidth: 320 }}
        size="small"
        options={options}
        value={selected}
        loading={searching}
        getOptionLabel={(o) => o.name}
        isOptionEqualToValue={(a, b) => a.id === b.id}
        onChange={(_, v) => setSelected(v)}
        onInputChange={(_, v) => setQuery(v)}
        filterOptions={(x) => x}
        renderOption={(props, o) => (
          <li {...props} key={o.id}>
            <Box sx={{ display: "flex", flexDirection: "column" }}>
              <Typography variant="body2">{o.name}</Typography>
              <Typography variant="caption" color="text.secondary">
                {typeLabel(o.type)}
              </Typography>
            </Box>
          </li>
        )}
        renderInput={(p) => (
          <TextField
            {...p}
            label={t("impact.selectCard")}
            placeholder={t("impact.searchPlaceholder")}
            InputProps={{
              ...p.InputProps,
              endAdornment: (
                <>
                  {searching ? <CircularProgress size={16} /> : null}
                  {p.InputProps.endAdornment}
                </>
              ),
            }}
          />
        )}
      />
      <ToggleButtonGroup
        size="small"
        exclusive
        value={changeType}
        onChange={(_, v) => v && setChangeType(v)}
      >
        <ToggleButton value="retire">{t("impact.retire")}</ToggleButton>
        <ToggleButton value="replace">{t("impact.replace")}</ToggleButton>
        <ToggleButton value="modify">{t("impact.modify")}</ToggleButton>
      </ToggleButtonGroup>
      <ToggleButtonGroup
        size="small"
        exclusive
        value={mode}
        aria-label={t("impact.mode")}
        onChange={(_, v) => v && setMode(v)}
      >
        <ToggleButton value="connected">{t("impact.modeConnected")}</ToggleButton>
        <ToggleButton value="directed">{t("impact.modeDirected")}</ToggleButton>
      </ToggleButtonGroup>
      <TextField
        select
        size="small"
        label={t("impact.depth")}
        value={depth}
        onChange={(e) => setDepth(Number(e.target.value))}
        sx={{ width: 110 }}
      >
        {[1, 2, 3].map((d) => (
          <MenuItem key={d} value={d}>
            {d}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        type="date"
        size="small"
        label={t("impact.asOf")}
        value={asOf}
        onChange={(e) => setAsOf(e.target.value)}
        helperText={asOf ? undefined : t("impact.asOfToday")}
        sx={{ width: 170 }}
      />
    </>
  );

  const headline = useMemo(() => {
    if (!result) return "";
    return t("impact.headline", {
      count: result.summary.total_affected,
      name: result.center.name,
    });
  }, [result, t]);

  const shownGroups = (result?.by_layer ?? [])
    .map((g) => ({ ...g, cards: g.cards.filter((c) => passes(c, filter)) }))
    .filter((g) => g.cards.length > 0);
  const narrowed = Object.values(filter).some(Boolean);
  const present = (values: (string | null | undefined)[]) =>
    [...new Set(values.filter((v): v is string => Boolean(v)))].sort();
  const filters: { key: keyof ImpactFilter; label: string; options: [string, string][] }[] = [
    {
      key: "reach",
      label: t("govorg.impact.reach"),
      options: [
        ["direct", t("govorg.impact.direct")],
        ["indirect", t("govorg.impact.indirect")],
      ],
    },
    {
      key: "state",
      label: t("govorg.state"),
      options: present((result?.affected ?? []).map((c) => c.state)).map((s) => [
        s,
        t(`common:architectureState.${s}`, s),
      ]),
    },
    {
      key: "environment",
      label: t("govorg.impact.environment"),
      options: present((result?.affected ?? []).flatMap((c) => c.environments ?? [])).map((e) => [
        e,
        fieldText("environment", e),
      ]),
    },
    {
      key: "evidence",
      label: t("govorg.impact.evidence"),
      options: [
        ["verified", t("govorg.impact.verified")],
        ["unverified", t("govorg.impact.unverified")],
      ],
    },
  ];

  return (
    <ReportShell
      title={t("impact.title")}
      icon="electric_bolt"
      iconColor={FORK_PALETTE.rose}
      toolbar={toolbar}
      hasTableToggle={false}
      chartRef={chartRef}
    >
      {!selected && !loading && (
        <Box sx={{ textAlign: "center", py: 8, color: "text.secondary" }}>
          <MaterialSymbol icon="electric_bolt" size={48} />
          <Typography sx={{ mt: 2 }}>{t("impact.emptyState")}</Typography>
        </Box>
      )}

      {loading && (
        <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
          <CircularProgress />
        </Box>
      )}

      {error && (
        <Typography color="error" sx={{ py: 4 }}>
          {t("impact.error")}: {error}
        </Typography>
      )}

      {result && !loading && (
        <Box>
          <Typography variant="h6" sx={{ mb: 2 }}>
            {headline}
          </Typography>
          {result.scope && <ImpactScopeNotice scope={result.scope} />}

          {/* Summary metrics */}
          <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", mb: 3 }}>
            <MetricCard
              label={t("impact.totalAffected")}
              value={result.summary.total_affected}
              icon="account_tree"
            />
            <MetricCard
              label={t("impact.criticalAffected")}
              value={result.summary.critical_count}
              icon="priority_high"
              color={result.summary.critical_count > 0 ? FORK_PALETTE.red700 : undefined}
            />
            <MetricCard
              label={t("impact.linkedRisks")}
              value={result.summary.risk_count ?? "—"}
              subtitle={
                result.summary.risk_count === null ? t("impact.risksNotIncluded") : undefined
              }
              icon="warning"
            />
            <MetricCard
              label={t("impact.linkedInitiatives")}
              value={result.summary.initiative_count}
              icon="rocket_launch"
            />
          </Box>
          {(result.summary.unclassified_criticality_count ?? 0) > 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: -2, mb: 3 }}>
              {t("impact.unclassifiedCriticality", {
                count: result.summary.unclassified_criticality_count,
              })}
            </Typography>
          )}

          {isGovorg() && result.affected.length > 0 && (
            <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", alignItems: "center", mb: 2 }}>
              {filters.map((f) => (
                <TextField
                  key={f.key}
                  select
                  size="small"
                  label={f.label}
                  value={filter[f.key]}
                  onChange={(e) => setFilter({ ...filter, [f.key]: e.target.value })}
                  sx={{ minWidth: 170 }}
                >
                  <MenuItem value="">{t("govorg.all")}</MenuItem>
                  {/* A value kept from the card before stays selectable. */}
                  {(filter[f.key] && !f.options.some(([v]) => v === filter[f.key])
                    ? [...f.options, [filter[f.key], filter[f.key]] as [string, string]]
                    : f.options
                  ).map(([value, label]) => (
                    <MenuItem key={value} value={value}>
                      {label}
                    </MenuItem>
                  ))}
                </TextField>
              ))}
              {narrowed && (
                <Typography variant="body2" color="text.secondary">
                  {t("govorg.impact.shown", {
                    shown: shownGroups.reduce((n, g) => n + g.cards.length, 0),
                    total: result.affected.length,
                  })}
                </Typography>
              )}
            </Box>
          )}

          {/* Affected cards grouped by layer */}
          {shownGroups.map((group) => (
            <Paper key={group.layer} variant="outlined" sx={{ mb: 2, p: 0, overflowX: "auto" }}>
              <Box
                sx={{
                  px: 2,
                  py: 1,
                  display: "flex",
                  alignItems: "center",
                  gap: 1,
                  bgcolor: "action.hover",
                }}
              >
                <Typography variant="subtitle2" sx={{ fontWeight: 700, flex: 1 }}>
                  {categoryDisplayName(group.layer, categories, i18n.language) ?? group.layer}
                </Typography>
                <Chip size="small" label={narrowed ? group.cards.length : group.count} />
              </Box>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t("impact.colCard")}</TableCell>
                    <TableCell>{t("impact.colType")}</TableCell>
                    <TableCell align="center">{t("impact.colDepth")}</TableCell>
                    <TableCell>{t("impact.colPath")}</TableCell>
                    <TableCell>{t("impact.colCriticality")}</TableCell>
                    {isGovorg() && (
                      <>
                        <TableCell>{t("govorg.state")}</TableCell>
                        <TableCell>{t("govorg.impact.environment")}</TableCell>
                        <TableCell>{t("govorg.impact.evidence")}</TableCell>
                      </>
                    )}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {group.cards.map((c) => (
                    <TableRow key={c.id} hover>
                      <TableCell>
                        <Box
                          component="a"
                          href={`/cards/${c.id}`}
                          sx={{ color: "primary.main", textDecoration: "none" }}
                        >
                          {c.name}
                        </Box>
                      </TableCell>
                      <TableCell>{typeLabel(c.type)}</TableCell>
                      <TableCell align="center">{c.depth}</TableCell>
                      <TableCell>
                        <Typography variant="caption" color="text.secondary">
                          {c.path.join(" → ")}
                        </Typography>
                        {isGovorg() && (c.also_through?.length ?? 0) > 0 && (
                          <Typography variant="caption" color="text.secondary" component="div">
                            {t("govorg.impact.alsoThrough", { names: c.also_through?.join(", ") })}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        {c.criticality && (
                          <Chip
                            size="small"
                            label={criticalityLabel(c.type, c.criticality)}
                            color={c.is_critical ? "error" : "default"}
                            variant={c.is_critical ? "filled" : "outlined"}
                          />
                        )}
                      </TableCell>
                      {isGovorg() && (
                        <>
                          <TableCell>
                            {c.state ? t(`common:architectureState.${c.state}`, c.state) : "—"}
                          </TableCell>
                          <TableCell>
                            {(c.environments ?? []).map((e) => fieldText("environment", e)).join(", ") || "—"}
                          </TableCell>
                          <TableCell>
                            {t(c.verified ? "govorg.impact.verified" : "govorg.impact.unverified")}
                          </TableCell>
                        </>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Paper>
          ))}

          {/* Linked risks */}
          {result.risks.length > 0 && (
            <Paper variant="outlined" sx={{ mb: 2, overflowX: "auto" }}>
              <Box sx={{ px: 2, py: 1, bgcolor: "action.hover" }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                  {t("impact.risksHeader")}
                </Typography>
              </Box>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{t("impact.colRiskRef")}</TableCell>
                    <TableCell>{t("impact.colRiskTitle")}</TableCell>
                    <TableCell>{t("impact.colRiskLevel")}</TableCell>
                    <TableCell>{t("impact.colVia")}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {result.risks.map((r) => (
                    <TableRow key={r.id} hover>
                      <TableCell>
                        <Box
                          component="a"
                          href={`/grc/risks/${r.id}`}
                          sx={{ color: "primary.main", textDecoration: "none" }}
                        >
                          {r.reference}
                        </Box>
                      </TableCell>
                      <TableCell>{r.title}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={r.level}
                          color={LEVEL_COLOR[r.level] || "default"}
                        />
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" color="text.secondary">
                          {r.via_cards.join(", ")}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Paper>
          )}
        </Box>
      )}
      {isGovorg() && (
        <Box sx={{ mt: 4 }}>
          <ReplacementsSection />
        </Box>
      )}
    </ReportShell>
  );
}

/** States what the result means: connected context on a date, not predicted failure. */
function ImpactScopeNotice({ scope }: { scope: ImpactScope }) {
  const { t } = useTranslation("reports");
  const notes: string[] = [];
  if (scope.relations_not_in_effect > 0) {
    notes.push(t("impact.scopeNotInEffect", { count: scope.relations_not_in_effect }));
  }
  if (scope.relations_non_propagating) {
    notes.push(t("impact.scopeNonPropagating", { count: scope.relations_non_propagating }));
  }
  if (scope.relations_unassessed) {
    notes.push(t("impact.scopeUnassessed", { count: scope.relations_unassessed }));
  }
  if (scope.limitations.includes("successor_not_assessed")) {
    notes.push(t("impact.scopeSuccessor"));
  }
  if (!scope.hidden_types_included && scope.hidden_type_neighbour_count > 0) {
    notes.push(
      t("impact.scopeHiddenTypes", {
        count: scope.hidden_type_neighbour_count,
      }),
    );
  }
  return (
    <Alert severity="info" variant="outlined" sx={{ mb: 3 }} data-testid="impact-scope">
      <Typography variant="body2">
        {scope.meaning === "assessed_dependency_impact"
          ? t("impact.scopeMeaningDirected", { date: scope.as_of, depth: scope.depth })
          : t("impact.scopeMeaning", { date: scope.as_of, depth: scope.depth })}
      </Typography>
      {scope.limitations.includes("change_type_not_modelled") && (
        <Typography variant="body2" sx={{ mt: 0.5 }}>
          {t("impact.scopeChangeType")}
        </Typography>
      )}
      {notes.map((n) => (
        <Typography key={n} variant="body2" sx={{ mt: 0.5 }}>
          {n}
        </Typography>
      ))}
    </Alert>
  );
}
