/**
 * Current vs Target Comparison
 * Side-by-side comparison of architecture elements in current and target states.
 * Part of Phase 5: Current, Target & Transition Views.
 */

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Paper from "@mui/material/Paper";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import InputAdornment from "@mui/material/InputAdornment";
import MaterialSymbol from "@/components/MaterialSymbol";
import { CardLinks } from "@/features/govorg-reports/parts";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import { SEVERITY_COLORS, STATUS_COLORS } from "@/theme/tokens";
import type { Card } from "@/types";
import { hasPermission } from "@/components/RequirePermission";
import { useAuthContext } from "@/hooks/AuthContext";
import ReportShell from "./ReportShell";
import { allChanges, type ChangeKind, type ClassifiedChange, type GapReport } from "./gapReport";

type ComparedCard = Pick<Card, "id" | "name" | "type" | "architecture_state" | "change_type" | "successor_id">;

/** Work that delivers changes is not part of the architecture it changes. */
const DELIVERY_TYPES = ["Initiative", "Project"];

const STATUS_OF: Record<ChangeKind, ArchItem["status"]> = {
  create: "new-target",
  replace: "modified",
  modify: "modified",
  retire: "retired",
  not_recorded: "not-recorded",
};

export interface ArchItem {
  id: string;
  name: string;
  type: string;
  currentState: string;
  /** The kind of change, when it is one. */
  change?: ChangeKind;
  status: "retained" | "modified" | "new-target" | "replaced" | "retired" | "not-recorded";
  /** Whether it is still there once every recorded change is made. */
  remains: boolean;
}

/** What the card alone says of its change, for a reader without the gap report. */
function ownChange(card: ComparedCard): ChangeKind | undefined {
  const planned = card.architecture_state === "target" || card.architecture_state === "transition";
  if (card.change_type === "retire") return "retire";
  if (!planned) return undefined;
  if (card.successor_id || card.change_type === "replace" || card.change_type === "consolidate") return "replace";
  if (card.change_type === "modify") return "modify";
  return card.change_type === "create" || card.architecture_state === "target" ? "create" : "not_recorded";
}

/**
 * The architecture elements that have a state. `none` means the state says
 * nothing about that card, so it belongs to neither side of the comparison.
 *
 * `changes` is the classification of the gap report, the same one every change
 * report shows. A card's `successor_id` is the card it SUCCEEDS: the old one
 * goes, and the card that carries the field stays in its place.
 */
export function compareStates(cards: ComparedCard[], changes?: ClassifiedChange[]): ArchItem[] {
  const kinds = changes && new Map(changes.map((c) => [c.id, c.kind]));
  const succeeded = new Set([
    ...cards.map((c) => c.successor_id),
    ...(changes ?? []).map((c) => c.replaces?.id),
  ]);
  return cards
    .filter((card) => card.architecture_state !== "none" && !DELIVERY_TYPES.includes(card.type))
    .map((card) => {
      const state = card.architecture_state || "current";
      const change = kinds ? kinds.get(card.id) : ownChange(card);
      let status: ArchItem["status"] = change ? STATUS_OF[change] : "retained";
      // A card in place of another one is itself new to the landscape.
      if (change === "replace" && state !== "current") status = "new-target";
      if (succeeded.has(card.id) && status !== "retired") status = "replaced";
      return {
        id: card.id,
        name: card.name,
        type: card.type,
        currentState: state,
        change,
        status,
        remains: status !== "retired" && status !== "replaced",
      };
    });
}

export default function CurrentVsTargetComparison() {
  const { t } = useTranslation(["reports", "common"]);
  const { types } = useMetamodel();
  const typeLabel = useTypeLabel();
  const [search, setSearch] = useState("");
  const { user } = useAuthContext();
  // The page opens with the right to see the inventory; what projects change
  // needs the right to see reports. Without it the cards speak for themselves.
  const seesChanges = hasPermission(user?.permissions, "reports.ea_dashboard");
  const cardQuery = useApiQuery<{ items: ComparedCard[] }>("/cards?page_size=10000");
  const changeQuery = useApiQuery<GapReport>(seesChanges ? "/reports/gap-analysis" : null);
  const loading = cardQuery.loading || changeQuery.loading;
  const error = cardQuery.error ?? changeQuery.error;
  const cards = useMemo(() => cardQuery.data?.items ?? [], [cardQuery.data]);
  const changes = useMemo(() => changeQuery.data && allChanges(changeQuery.data), [changeQuery.data]);
  const items = useMemo(() => compareStates(cards, changes), [cards, changes]);
  const delivery = cards.filter((c) => DELIVERY_TYPES.includes(c.type)).length;
  const stateless = cards.length - items.length - delivery;
  const typeName = (key: string) => {
    const type = types.find((x) => x.key === key);
    return type ? typeLabel(type) : key;
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return items.filter((item) => item.name.toLowerCase().includes(q) || typeName(item.type).toLowerCase().includes(q));
  }, [items, search]); // eslint-disable-line react-hooks/exhaustive-deps -- typeName only renames

  const stats = useMemo(() => {
    const current = items.filter((i) => i.currentState === "current").length;
    const target = items.filter((i) => i.remains).length;
    const gaps = items.filter((i) => i.change).length;
    const new_items = items.filter((i) => i.change === "create").length;
    return { current, target, gaps, new_items };
  }, [items]);

  const statusColor = (status: ArchItem["status"]) => {
    switch (status) {
      case "retained":
        return STATUS_COLORS.success;
      case "modified":
        return SEVERITY_COLORS.medium;
      case "new-target":
        return "primary";
      case "retired":
      case "replaced":
        return SEVERITY_COLORS.high;
      default:
        return STATUS_COLORS.info;
    }
  };

  const statusLabel = (status: ArchItem["status"]) => {
    switch (status) {
      case "retained":
        return t("currentVsTarget.status.retained", "Retained");
      case "modified":
        return t("currentVsTarget.status.modified", "Modified");
      case "new-target":
        return t("currentVsTarget.status.new", "New");
      case "retired":
        return t("currentVsTarget.status.retired", "Retired");
      case "replaced":
        return t("currentVsTarget.status.replaced");
      default:
        return t("gapReport.kind.not_recorded");
    }
  };

  return (
    <ReportShell
      title={t("currentVsTarget.title", "Current vs Target Comparison")}
      icon="compare_arrows"
      loading={loading}
      error={error}
      description={
        <>
        {t(
          "currentVsTarget.subtitle",
          "Compare architecture elements across current and target states to identify gaps and transitions."
        )}{" "}
        {t("currentVsTarget.basis")}
        {delivery > 0 && ` ${t("currentVsTarget.withoutDelivery", { n: delivery })}`}
        {stateless > 0 && ` ${t("currentVsTarget.withoutState", { n: stateless })}`}
        {!seesChanges && ` ${t("currentVsTarget.cardsOnly")}`}
        </>
      }
    >

      {!loading && items.length === 0 && !error && <Alert severity="info">{t("currentVsTarget.empty", "No architecture elements found.")}</Alert>}

      {!loading && items.length > 0 && (
        <>
          {/* KPI Cards */}
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(4, 1fr)" }, gap: 2, mb: 3 }}>
            <Paper sx={{ p: 2, textAlign: "center" }}>
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                {stats.current}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t("currentVsTarget.metric.current", "Current State")}
              </Typography>
            </Paper>
            <Paper sx={{ p: 2, textAlign: "center" }}>
              <Typography variant="h6" sx={{ fontWeight: 700, color: "primary.main" }}>
                {stats.target}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t("currentVsTarget.metric.target", "Target State")}
              </Typography>
            </Paper>
            <Paper sx={{ p: 2, textAlign: "center" }}>
              <Typography variant="h6" sx={{ fontWeight: 700, color: SEVERITY_COLORS.medium }}>
                {stats.gaps}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t("currentVsTarget.metric.gaps", "Gaps")}
              </Typography>
            </Paper>
            <Paper sx={{ p: 2, textAlign: "center" }}>
              <Typography variant="h6" sx={{ fontWeight: 700, color: "success.main" }}>
                {stats.new_items}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {t("currentVsTarget.metric.new", "New")}
              </Typography>
            </Paper>
          </Box>

          {/* Search */}
          <TextField
            size="small"
            placeholder={t("currentVsTarget.search", "Search elements…")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <MaterialSymbol icon="search" size={18} color="disabled" />
                  </InputAdornment>
                ),
              },
            }}
            sx={{ mb: 2, maxWidth: 360 }}
          />

          {/* Comparison Table */}
          <Paper variant="outlined" sx={{ overflow: "auto" }}>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ backgroundColor: "action.hover" }}>
                  <TableCell sx={{ fontWeight: 700 }}>{t("currentVsTarget.col.element", "Element")}</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: 120 }}>{t("currentVsTarget.col.type", "Type")}</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: 120 }}>{t("currentVsTarget.col.current", "Current")}</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: 120 }}>{t("currentVsTarget.col.change")}</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: 130 }}>{t("currentVsTarget.col.status", "Status")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.map((item) => (
                  <TableRow key={item.id} hover>
                    <TableCell>
                      <CardLinks cards={[item]} />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption">{typeName(item.type)}</Typography>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={t(`common:architectureState.${item.currentState}`, item.currentState)} variant="outlined" />
                    </TableCell>
                    <TableCell>
                      {item.change ? (
                        <Chip size="small" label={t(`gapReport.kind.${item.change}`)} variant="filled" />
                      ) : (
                        <Typography variant="caption" color="text.secondary">
                          —
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={statusLabel(item.status)} sx={{ backgroundColor: statusColor(item.status), color: "white" }} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Paper>

          {filtered.length === 0 && search && <Alert severity="info" sx={{ mt: 2 }}>{t("currentVsTarget.noResults", "No results found.")}</Alert>}
        </>
      )}
    </ReportShell>
  );
}
