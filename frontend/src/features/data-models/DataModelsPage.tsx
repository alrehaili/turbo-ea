import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import LinearProgress from "@mui/material/LinearProgress";
import Chip from "@mui/material/Chip";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useAuthContext } from "@/hooks/AuthContext";
import type { DmModelSummary } from "@/types";
import CreateModelDialog from "./CreateModelDialog";
import DeleteModelDialog from "./DeleteModelDialog";
import ModelListCard from "./ModelListCard";
import ModelListFilters, { type SortKey } from "./ModelListFilters";
import ModelStartPaths, { type StartPath } from "./ModelStartPaths";
import { filterOptions, groupRelated, isFiltering, matches, NO_FILTERS, type ModelFilters } from "./modelFilters";
import ShareModelDialog from "./ShareModelDialog";

/** Save a JSON document as a file, named after the model. */
function downloadJson(data: unknown, name: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.trim().replace(/[\\/:*?"<>|]+/g, "_") || "data-model"}.json`;
  a.click();
  URL.revokeObjectURL(url);
}



/** Data Model Designer — list and create. Each model is a bordered card with an options menu. */
export default function DataModelsPage() {
  const { t } = useTranslation("diagrams");
  const navigate = useNavigate();
  const { user } = useAuthContext();
  const canEdit = !!(user?.permissions?.["*"] || user?.permissions?.["data_models.edit"]);
  const canExplore = !!(user?.permissions?.["*"] || user?.permissions?.["catalog.view"]);
  const canPublish = !!(user?.permissions?.["*"] || user?.permissions?.["data_models.publish"]);
  /** Its owner or an administrator; a published baseline also needs the right to publish. */
  const canDelete = (m: DmModelSummary) => canEdit && m.my_access === "manage" && (!m.published_revision || canPublish);
  const canExport = !!(user?.permissions?.["*"] || user?.permissions?.["data_models.export"]);
  /** The model whose options menu is open. */
  const [menu, setMenu] = useState<{ anchor: HTMLElement; model: DmModelSummary } | null>(null);
  /** The model whose Share dialog is open. */
  const [sharing, setSharing] = useState<DmModelSummary | null>(null);
  /** The model whose deletion is being confirmed. */
  const [deleting, setDeleting] = useState<DmModelSummary | null>(null);
  const [listKey, setListKey] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);

  const exportModel = async (m: DmModelSummary) => {
    setMenu(null);
    try {
      downloadJson(await api.get(`/data-models/${m.id}/export`), m.name);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  };
  const { data, loading, error } = useApiQuery<DmModelSummary[]>("/data-models", { refetchKey: listKey });
  /** The whole list is already loaded, so search filters the raw input at once (no debounce). */
  const [filters, setFilters] = useState<ModelFilters>(NO_FILTERS);
  const [grouped, setGrouped] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>("name");
  const models = useMemo(() => {
    const shown = (data ?? []).filter((m) => matches(m, filters));
    // An explicit Sort control wins over relevance: search only narrows the list.
    return shown.sort((a, b) =>
      sortBy === "updated"
        ? (b.updated_at ?? "").localeCompare(a.updated_at ?? "") || a.name.localeCompare(b.name)
        : a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
  }, [data, filters, sortBy]);
  const options = useMemo(() => filterOptions(data ?? []), [data]);
  const linked = useMemo(() => (data ?? []).some((m) => m.linked_model_ids?.length), [data]);
  const groups = useMemo(() => (grouped && linked ? groupRelated(models) : null), [grouped, linked, models]);
  const filtering = isFiltering(filters);
  /** The create dialog, on the path it opens with; mounted anew each time, so nothing carries over. */
  const [creating, setCreating] = useState<{ path: DmModelSummary["kind"] | null } | null>(null);
  const start = (path: StartPath) => (path === "discover" ? navigate("/data-models/explore") : setCreating({ path }));

  const cards = (list: DmModelSummary[], label: string) => (
    // As many columns as fit, each at least 300 px.
    <Box
      component="ul"
      aria-label={label}
      sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 2, gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}
    >
      {list.map((m) => (
        <ModelListCard key={m.id} model={m} onOpen={() => navigate(`/data-models/${m.id}`)} onMenu={(anchor) => setMenu({ anchor, model: m })} />
      ))}
    </Box>
  );

  return (
    <Box sx={{ p: 3 }}>
      <Stack direction="row" alignItems="center" spacing={1} useFlexGap sx={{ mb: 2, flexWrap: "wrap", rowGap: 1 }}>
        <MaterialSymbol icon="schema" size={32} />
        <Typography variant="h5">{t("dataModels.title")}</Typography>
        {data && (
          <Chip
            size="small"
            label={filtering ? t("dataModels.list.countFiltered", { n: models.length, total: data.length }) : data.length}
            data-testid="dm-count"
          />
        )}
        <Box sx={{ flex: 1 }} />
        {(user?.permissions?.["*"] || user?.permissions?.["admin.metamodel"]) && (
          <Button component={RouterLink} to="/admin/conceptual-roles">
            {t("dataModels.setup.rolesTitle")}
          </Button>
        )}
        {canExplore && (
          <Button
            variant="outlined"
            startIcon={<span aria-hidden="true"><MaterialSymbol icon="travel_explore" size={18} /></span>}
            onClick={() => navigate("/data-models/explore")}
          >
            {t("dataModels.exploreCatalog")}
          </Button>
        )}
        {canEdit && (
          <Button variant="contained" startIcon={<span aria-hidden="true"><MaterialSymbol icon="add" size={18} /></span>} onClick={() => setCreating({ path: null })}>
            {t("dataModels.create")}
          </Button>
        )}
      </Stack>
      {!!data?.length && (
        <ModelListFilters
          models={data}
          options={options}
          filters={filters}
          onChange={setFilters}
          sortBy={sortBy}
          onSort={setSortBy}
          canGroup={linked}
          grouped={grouped}
          onGroup={setGrouped}
        />
      )}
      {loading && <LinearProgress />}
      {error && <Alert severity="error">{error.message}</Alert>}
      {data?.length === 0 && (
        <Stack spacing={2} sx={{ maxWidth: 900, mx: "auto", py: 4 }}>
          <Box sx={{ textAlign: "center" }}>
            <Typography variant="h6">{t("dataModels.empty")}</Typography>
            <Typography variant="body2" color="text.secondary">
              {t(canEdit ? "dataModels.start.intro" : "dataModels.list.emptyReader")}
            </Typography>
          </Box>
          {canEdit && <ModelStartPaths onPick={start} canDiscover={canExplore} />}
        </Stack>
      )}
      {!!data?.length && models.length === 0 && (
        <Stack alignItems="center" spacing={1} sx={{ py: 4 }}>
          <Typography variant="body2" color="text.secondary" role="status">
            {t("dataModels.list.noMatches")}
          </Typography>
          <Button onClick={() => setFilters(NO_FILTERS)}>
            {t("dataModels.list.clearFilters")}
          </Button>
        </Stack>
      )}
      {actionError && (
        <Alert severity="error" onClose={() => setActionError(null)} sx={{ mb: 2 }}>
          {actionError}
        </Alert>
      )}
      {groups?.related.length ? (
        <Stack spacing={3}>
          {groups.related.map((group) => {
            const name = group[0].name;
            return (
              <Box key={group[0].id} component="section" data-testid="dm-related-group">
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                  <MaterialSymbol icon="link" size={18} />
                  <Typography variant="subtitle2" component="h2" dir="auto">
                    {t("dataModels.list.relatedTo", { name })}
                  </Typography>
                </Stack>
                {cards(group, t("dataModels.list.relatedTo", { name }))}
              </Box>
            );
          })}
          {groups.others.length > 0 && (
            <Box component="section">
              <Typography variant="subtitle2" component="h2" sx={{ mb: 1 }}>
                {t("dataModels.list.unrelated")}
              </Typography>
              {cards(groups.others, t("dataModels.list.unrelated"))}
            </Box>
          )}
        </Stack>
      ) : (
        cards(models, t("dataModels.title"))
      )}
      <Menu
        open={menu !== null}
        anchorEl={menu?.anchor}
        onClose={() => setMenu(null)}
        slotProps={{ list: { dense: true } }}
      >
        {menu && [
          <MenuItem key="open" onClick={() => navigate(`/data-models/${menu.model.id}`)}>
            <ListItemIcon>
              <MaterialSymbol icon="open_in_full" size={18} />
            </ListItemIcon>
            <ListItemText>{t("dataModels.openModel")}</ListItemText>
          </MenuItem>,
          <MenuItem
            key="tab"
            onClick={() => {
              setMenu(null);
              window.open(`/data-models/${menu.model.id}`, "_blank", "noopener");
            }}
          >
            <ListItemIcon>
              <MaterialSymbol icon="open_in_new" size={18} />
            </ListItemIcon>
            <ListItemText>{t("dataModels.openInNewTab")}</ListItemText>
          </MenuItem>,
          menu.model.card && (
            <MenuItem key="card" component={RouterLink} to={`/cards/${menu.model.card.id}`}>
              <ListItemIcon>
                <MaterialSymbol icon="badge" size={18} />
              </ListItemIcon>
              <ListItemText>{t("dataModels.cardLink.openCard")}</ListItemText>
            </MenuItem>
          ),
          menu.model.my_access === "manage" && (
            <MenuItem
              key="share"
              onClick={() => {
                setSharing(menu.model);
                setMenu(null);
              }}
            >
              <ListItemIcon>
                <MaterialSymbol icon="share" size={18} />
              </ListItemIcon>
              <ListItemText>{t("dataModels.share.menu")}</ListItemText>
            </MenuItem>
          ),
          canExport && (
            <MenuItem key="export" onClick={() => void exportModel(menu.model)}>
              <ListItemIcon>
                <MaterialSymbol icon="download" size={18} />
              </ListItemIcon>
              <ListItemText>{t("dataModels.exportJson")}</ListItemText>
            </MenuItem>
          ),
          canDelete(menu.model) && (
            <MenuItem
              key="delete"
              sx={{ color: "error.main" }}
              onClick={() => {
                setDeleting(menu.model);
                setMenu(null);
              }}
            >
              <ListItemIcon sx={{ color: "inherit" }}>
                <MaterialSymbol icon="delete" size={18} />
              </ListItemIcon>
              <ListItemText>{t("dataModels.deleteModel.menu")}</ListItemText>
            </MenuItem>
          ),
        ]}
      </Menu>
      {sharing && (
        <ShareModelDialog
          open
          modelId={sharing.id}
          modelName={sharing.name}
          onClose={() => setSharing(null)}
          onSaved={() => setListKey((k) => k + 1)}
        />
      )}
      {deleting && (
        <DeleteModelDialog
          model={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            setListKey((k) => k + 1);
          }}
        />
      )}
      {creating && <CreateModelDialog initialPath={creating.path} canDiscover={canExplore} onClose={() => setCreating(null)} />}
    </Box>
  );
}
