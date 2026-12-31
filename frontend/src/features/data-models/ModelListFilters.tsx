/**
 * Search, filters and sort above the list of models. The type and publication
 * chips say how many models there are of each and narrow the list to them, so
 * the summary and the filter are one thing. A filter the models give nothing
 * to choose from is left out.
 */
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import MaterialSymbol from "@/components/MaterialSymbol";
import type { DmModelSummary } from "@/types";
import { MODEL_KIND_ICON, MODEL_KINDS } from "./modelKind";
import type { FilterOptions, ModelFilters } from "./modelFilters";

export type SortKey = "name" | "updated";

const STATUSES: DmModelSummary["status"][] = ["draft", "published", "archived"];

interface Props {
  models: DmModelSummary[];
  options: FilterOptions;
  filters: ModelFilters;
  onChange: (filters: ModelFilters) => void;
  sortBy: SortKey;
  onSort: (key: SortKey) => void;
  /** Whether any two models are linked. */
  canGroup: boolean;
  grouped: boolean;
  onGroup: (grouped: boolean) => void;
}

export default function ModelListFilters({ models, options, filters, onChange, sortBy, onSort, canGroup, grouped, onGroup }: Props) {
  const { t } = useTranslation("diagrams");
  const set = (patch: Partial<ModelFilters>) => onChange({ ...filters, ...patch });

  const toggle = (key: "kind" | "status", value: string, label: string, icon?: string) => {
    const count = models.filter((m) => String(m[key]) === value).length;
    const on = filters[key] === value;
    if (!count && !on) return null;
    return (
      <Chip
        key={value}
        size="small"
        clickable
        aria-pressed={on}
        color={on ? "primary" : "default"}
        variant={on ? "filled" : "outlined"}
        icon={icon ? <MaterialSymbol icon={icon} size={16} /> : undefined}
        label={t("dataModels.list.countOf", { label, count })}
        onClick={() => set({ [key]: on ? "" : value })}
      />
    );
  };

  const select = (key: "state" | "source" | "application" | "domain", label: string, choices: { value: string; name: string }[]) =>
    choices.length > 0 && (
      <TextField
        select
        size="small"
        label={label}
        value={filters[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        sx={{ minWidth: 150, maxWidth: 220 }}
        slotProps={{ select: { displayEmpty: true } }}
      >
        <MenuItem value="">{t("dataModels.list.any")}</MenuItem>
        {choices.map((c) => (
          <MenuItem key={c.value} value={c.value}>
            <bdi>{c.name}</bdi>
          </MenuItem>
        ))}
      </TextField>
    );
  const named = (cards: { id: string; name: string }[]) => cards.map((c) => ({ value: c.id, name: c.name }));

  return (
    <Stack spacing={1.5} sx={{ mb: 2 }}>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", rowGap: 1.5 }}>
        <TextField
          size="small"
          label={t("dataModels.list.search")}
          value={filters.search}
          onChange={(e) => set({ search: e.target.value })}
          sx={{ flexGrow: 1, flexBasis: { xs: "100%", sm: 260 }, maxWidth: { sm: 380 } }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <MaterialSymbol icon="search" size={18} />
                </InputAdornment>
              ),
              endAdornment: filters.search ? (
                <InputAdornment position="end">
                  <IconButton size="small" aria-label={t("dataModels.list.clearSearch")} onClick={() => set({ search: "" })}>
                    <MaterialSymbol icon="close" size={16} />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            },
          }}
        />
        {/* One state only says nothing about the models: no filter for it. */}
        {options.states.length > 1 &&
          select(
            "state",
            t("dataModels.setup.architectureState"),
            options.states.map((s) => ({ value: s, name: t(s === "observed" ? "dataModels.reverse.observed" : `dataModels.setup.states.${s}`) })),
          )}
        {select("source", t("dataModels.list.source"), options.sources.map((s) => ({ value: s, name: s })))}
        {select("domain", t("dataModels.list.domain"), named(options.domains))}
        {select("application", t("dataModels.list.application"), named(options.applications))}
        <TextField select size="small" label={t("dataModels.list.sortBy")} value={sortBy} onChange={(e) => onSort(e.target.value as SortKey)} sx={{ minWidth: 170 }}>
          <MenuItem value="name">{t("dataModels.list.sortName")}</MenuItem>
          <MenuItem value="updated">{t("dataModels.list.sortUpdated")}</MenuItem>
        </TextField>
      </Stack>
      <Stack direction="row" spacing={1} useFlexGap alignItems="center" sx={{ flexWrap: "wrap", rowGap: 1 }}>
        <Stack direction="row" spacing={1} role="group" aria-label={t("dataModels.kindLabel")}>
          {MODEL_KINDS.map((k) => toggle("kind", k, t(`dataModels.kind.${k}`), MODEL_KIND_ICON[k]))}
        </Stack>
        <Box sx={{ borderInlineStart: 1, borderColor: "divider", alignSelf: "stretch" }} />
        <Stack direction="row" spacing={1} role="group" aria-label={t("dataModels.list.publication")}>
          {STATUSES.map((s) => toggle("status", s, t(`dataModels.status.${s}`)))}
        </Stack>
        {canGroup && (
          <FormControlLabel
            sx={{ marginInlineStart: "auto", marginInlineEnd: 0 }}
            control={<Switch size="small" checked={grouped} onChange={(e) => onGroup(e.target.checked)} />}
            label={t("dataModels.list.groupRelated")}
            slotProps={{ typography: { variant: "body2" } }}
          />
        )}
      </Stack>
    </Stack>
  );
}
