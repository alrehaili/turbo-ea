/**
 * The Model Explorer: every element of the open model, on the canvas or not,
 * searched, narrowed and grouped (by group in a conceptual model, by schema in
 * a physical one). Each row says in an icon whether the element is linked to
 * the inventory. What a row opens is the caller's business.
 */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Collapse from "@mui/material/Collapse";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { compareByRank, searchRank } from "@/lib/searchRank";

export interface ExplorerItem {
  id: string;
  name: string;
  /** Linked to an inventory card; ``undefined`` where the question does not arise (a context card). */
  linked?: boolean;
  /** Linked to another model's element; ``undefined`` where the model kind has no such link. */
  mapped?: boolean;
  /** Drawn on the open view; ``undefined`` where everything always is. */
  onView?: boolean;
  /** An icon in place of the inventory one (a context card's own type). */
  icon?: string;
}

export interface ExplorerSection {
  id: string;
  /** No label: the rows stand without a heading. */
  label: string | null;
  icon?: string;
  items: ExplorerItem[];
  /** Open the section's own element (a group). */
  onOpen?: () => void;
}

export type ExplorerFilter = "all" | "linked" | "modelOnly" | "unmapped" | "hidden";

const KEEP: Record<ExplorerFilter, (i: ExplorerItem) => boolean> = {
  all: () => true,
  linked: (i) => i.linked === true,
  modelOnly: (i) => i.linked === false,
  unmapped: (i) => i.mapped === false,
  hidden: (i) => i.onView === false,
};

interface Props {
  sections: ExplorerSection[];
  listLabel: string;
  searchLabel: string;
  filters: ExplorerFilter[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Put an element on the view or take it off; absent where the view shows everything. */
  onToggleView?: (id: string, show: boolean) => void;
  toggleDisabled?: boolean;
  /** Place every element the view leaves out. */
  onShowAll?: () => void;
  footer?: React.ReactNode;
}

export default function ModelExplorer({
  sections,
  listLabel,
  searchLabel,
  filters,
  selectedId,
  onSelect,
  onToggleView,
  toggleDisabled = false,
  onShowAll,
  footer,
}: Props) {
  const { t } = useTranslation("diagrams");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ExplorerFilter>("all");
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const q = query.trim();
  const narrowed = !!q || filter !== "all";

  const shown = useMemo(() => {
    const byRank = compareByRank(q);
    const byName = (a: ExplorerItem, b: ExplorerItem) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    return sections
      .map((s) => ({
        ...s,
        items: s.items
          .filter((i) => KEEP[filter](i) && (!q || searchRank(i.name, q) >= 0))
          .sort((a, b) => (q ? byRank(a, b) : 0) || byName(a, b)),
      }))
      .filter((s) => s.items.length > 0 || (!narrowed && !!s.label));
  }, [sections, q, filter, narrowed]);

  const hidden = sections.reduce((n, s) => n + s.items.filter((i) => i.onView === false).length, 0);
  const total = sections.reduce((n, s) => n + s.items.length, 0);
  const toggle = (id: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const row = (i: ExplorerItem, nested: boolean) => {
    const mark = i.icon
      ? null
      : i.linked === undefined
        ? null
        : t(i.linked ? "dataModels.explorer.linked" : "dataModels.explorer.modelOnly");
    return (
      <ListItemButton
        key={i.id}
        data-element-id={i.id}
        selected={i.id === selectedId}
        onClick={() => onSelect(i.id)}
        sx={{ py: 0.25, paddingInlineStart: nested ? 3 : 1.5, paddingInlineEnd: 0.5, gap: 0.75, minHeight: 34 }}
      >
        {(mark || i.icon) && (
          <Tooltip title={mark ?? ""}>
            <Box
              component="span"
              {...(mark ? { role: "img", "aria-label": mark } : { "aria-hidden": true })}
              sx={{ display: "flex", flexShrink: 0, color: i.linked ? "primary.main" : "text.secondary" }}
            >
              <MaterialSymbol icon={i.icon ?? (i.linked ? "link" : "draft")} size={16} />
            </Box>
          </Tooltip>
        )}
        <ListItemText
          primary={i.name}
          slotProps={{
            primary: { dir: "auto", noWrap: true, title: i.name, color: i.onView === false ? "text.secondary" : "text.primary" },
          }}
        />
        {onToggleView && i.onView !== undefined && (
          <Tooltip title={i.onView ? t("dataModels.removeFromView") : t("dataModels.showInView")}>
            <span>
              <IconButton
                size="small"
                disabled={toggleDisabled}
                aria-label={i.onView ? t("dataModels.removeFromView") : t("dataModels.showInView")}
                onClick={(ev) => {
                  ev.stopPropagation();
                  onToggleView(i.id, !i.onView);
                }}
              >
                <MaterialSymbol icon={i.onView ? "visibility" : "visibility_off"} size={16} />
              </IconButton>
            </span>
          </Tooltip>
        )}
      </ListItemButton>
    );
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <Stack spacing={1.25} sx={{ p: 1, pt: 1.25, flexShrink: 0 }}>
        <TextField
          size="small"
          fullWidth
          label={searchLabel}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          slotProps={{
            htmlInput: { dir: "auto" },
            input: {
              endAdornment: query ? (
                <InputAdornment position="end">
                  <IconButton size="small" aria-label={t("dataModels.list.clearSearch")} onClick={() => setQuery("")}>
                    <MaterialSymbol icon="close" size={16} />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            },
          }}
        />
        {total > 0 && (
          <TextField
            select
            size="small"
            fullWidth
            label={t("dataModels.explorer.show")}
            value={filter}
            onChange={(e) => setFilter(e.target.value as ExplorerFilter)}
          >
            {(["all", ...filters] as ExplorerFilter[]).map((f) => (
              <MenuItem key={f} value={f}>
                {t(`dataModels.explorer.filter.${f}`)}
              </MenuItem>
            ))}
          </TextField>
        )}
      </Stack>
      <List dense disablePadding sx={{ overflow: "auto", flex: 1, minHeight: 0 }} aria-label={listLabel}>
        {shown.map((s) => {
          if (!s.label) return s.items.map((i) => row(i, false));
          const open = narrowed || !closed.has(s.id);
          return (
            <Box key={s.id} component="li" sx={{ listStyle: "none" }}>
              <Stack direction="row" alignItems="center" sx={{ bgcolor: "action.hover", paddingInlineEnd: 0.5 }}>
                <ListItemButton
                  aria-expanded={open}
                  selected={s.id === selectedId}
                  onClick={() => toggle(s.id)}
                  sx={{ py: 0.25, px: 1, gap: 0.5, minHeight: 32 }}
                >
                  <MaterialSymbol icon={open ? "expand_more" : "chevron_right"} mirrorInRtl={!open} size={18} />
                  {s.icon && <MaterialSymbol icon={s.icon} size={16} />}
                  <Typography variant="body2" noWrap dir="auto" title={s.label} sx={{ flex: 1, minWidth: 0, fontWeight: 600 }}>
                    {s.label}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {s.items.length}
                  </Typography>
                </ListItemButton>
                {s.onOpen && (
                  <Tooltip title={t("dataModels.explorer.openGroup", { name: s.label })}>
                    <IconButton size="small" aria-label={t("dataModels.explorer.openGroup", { name: s.label })} onClick={s.onOpen}>
                      <MaterialSymbol icon="edit" size={16} />
                    </IconButton>
                  </Tooltip>
                )}
              </Stack>
              <Collapse in={open} unmountOnExit>
                <List dense disablePadding aria-label={s.label}>
                  {s.items.map((i) => row(i, true))}
                </List>
              </Collapse>
            </Box>
          );
        })}
      </List>
      {total > 0 && narrowed && !shown.length && (
        <Typography variant="body2" color="text.secondary" sx={{ p: 1.5, flex: 1 }}>
          {t("dataModels.explorer.noMatches")}
        </Typography>
      )}
      {onShowAll && hidden > 0 && (
        <Box sx={{ p: 1, borderTop: 1, borderColor: "divider", flexShrink: 0 }}>
          <Typography variant="caption" color="text.secondary" component="div">
            {t("dataModels.explorer.notOnView", { count: hidden })}
          </Typography>
          <Button size="small" disabled={toggleDisabled} onClick={onShowAll}>
            {t("dataModels.explorer.showAll")}
          </Button>
        </Box>
      )}
      {footer}
    </Box>
  );
}
