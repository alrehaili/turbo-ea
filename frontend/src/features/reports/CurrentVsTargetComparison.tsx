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
import { useApiQuery } from "@/hooks/useApiQuery";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import { SEVERITY_COLORS, STATUS_COLORS, FORK_PALETTE } from "@/theme/tokens";
import type { Card } from "@/types";
import ReportShell from "./ReportShell";

type ComparedCard = Pick<Card, "id" | "name" | "type" | "architecture_state" | "change_type" | "successor_id">;

export interface ArchItem {
  id: string;
  name: string;
  type: string;
  currentState: string;
  targetState?: string;
  status: "retained" | "modified" | "new-target" | "retired";
  /** Whether it is still there once every recorded change is made. */
  remains: boolean;
}

/**
 * The cards that have an architecture state. `none` means the state says nothing
 * about that card, so it belongs to neither side of the comparison.
 */
export function compareStates(cards: ComparedCard[]): ArchItem[] {
  return cards
    .filter((card) => card.architecture_state !== "none")
    .map((card) => {
      const state = card.architecture_state || "current";
      const change = card.change_type || null;
      let status: ArchItem["status"] = state === "current" ? "retained" : "new-target";
      if (change === "retire") status = "retired";
      else if (change === "modify" || change === "replace" || change === "consolidate" || card.successor_id)
        status = "modified";
      return {
        id: card.id,
        name: card.name,
        type: card.type,
        currentState: state,
        targetState: change || (state !== "current" ? state : undefined),
        status,
        // Its successor is counted in its place.
        remains: status !== "retired" && !card.successor_id,
      };
    });
}

export default function CurrentVsTargetComparison() {
  const { t } = useTranslation(["reports"]);
  const { types } = useMetamodel();
  const typeLabel = useTypeLabel();
  const [search, setSearch] = useState("");
  const { data, loading, error } = useApiQuery<{ items: ComparedCard[] }>("/cards?page_size=10000");
  const cards = useMemo(() => data?.items ?? [], [data]);
  const items = useMemo(() => compareStates(cards), [cards]);
  const typeName = (key: string) => {
    const type = types.find((x) => x.key === key);
    return type ? typeLabel(type) : key;
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return items.filter((item) => item.name.toLowerCase().includes(q) || item.type.toLowerCase().includes(q));
  }, [items, search]);

  const stats = useMemo(() => {
    const current = items.filter((i) => i.currentState === "current").length;
    const target = items.filter((i) => i.remains).length;
    const gaps = items.filter((i) => i.status === "modified").length;
    const new_items = items.filter((i) => i.status === "new-target").length;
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
      default:
        return t("currentVsTarget.status.current", "Current");
    }
  };

  return (
    <ReportShell title={t("currentVsTarget.title", "Current vs Target Comparison")} icon="compare_arrows">
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {t(
          "currentVsTarget.subtitle",
          "Compare architecture elements across current and target states to identify gaps and transitions."
        )}{" "}
        {t("currentVsTarget.basis")}
        {cards.length > items.length && ` ${t("currentVsTarget.withoutState", { n: cards.length - items.length })}`}
      </Typography>

      {loading && (
        <Box sx={{ textAlign: "center", py: 4 }}>
          <Typography color="text.secondary">{t("common:loading", "Loading…")}</Typography>
        </Box>
      )}

      {error && <Alert severity="error">{error.message}</Alert>}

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
                <TableRow sx={{ backgroundColor: FORK_PALETTE.grey50 }}>
                  <TableCell sx={{ fontWeight: 700 }}>{t("currentVsTarget.col.element", "Element")}</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: 120 }}>{t("currentVsTarget.col.type", "Type")}</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: 120 }}>{t("currentVsTarget.col.current", "Current")}</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: 120 }}>{t("currentVsTarget.col.target", "Target")}</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: 130 }}>{t("currentVsTarget.col.status", "Status")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.map((item) => (
                  <TableRow key={item.id} hover>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {item.name}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption">{typeName(item.type)}</Typography>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={item.currentState} variant="outlined" />
                    </TableCell>
                    <TableCell>
                      {item.targetState ? (
                        <Chip size="small" label={item.targetState} variant="filled" />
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
