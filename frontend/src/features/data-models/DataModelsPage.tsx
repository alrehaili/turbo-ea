import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import LinearProgress from "@mui/material/LinearProgress";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Tooltip from "@mui/material/Tooltip";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import InputAdornment from "@mui/material/InputAdornment";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useAuthContext } from "@/hooks/AuthContext";
import { useDateFormat } from "@/hooks/useDateFormat";
import { searchRank } from "@/lib/searchRank";
import type { DmModelSummary } from "@/types";
import { alpha } from "@mui/material/styles";
import { MODEL_KIND_ICON, MODEL_KIND_PALETTE, MODEL_KINDS } from "./modelKind";
import ModelStateChip from "./ModelStateChip";
import ShareModelDialog from "./ShareModelDialog";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import type { DmRoles } from "@/types";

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

type SortKey = "name" | "updated";

/** Data Model Designer — list and create. Each model is a bordered card with an options menu. */
export default function DataModelsPage() {
  const { t } = useTranslation("diagrams");
  const navigate = useNavigate();
  const { user } = useAuthContext();
  const canEdit = !!(user?.permissions?.["*"] || user?.permissions?.["data_models.edit"]);
  const canExplore = !!(user?.permissions?.["*"] || user?.permissions?.["catalog.view"]);
  const canExport = !!(user?.permissions?.["*"] || user?.permissions?.["data_models.export"]);
  /** The model whose options menu is open. */
  const [menu, setMenu] = useState<{ anchor: HTMLElement; model: DmModelSummary } | null>(null);
  /** The model whose Share dialog is open. */
  const [sharing, setSharing] = useState<DmModelSummary | null>(null);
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
  const { formatDate } = useDateFormat();
  /** The whole list is already loaded, so search filters the raw input at once (no debounce). */
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"" | DmModelSummary["kind"]>("");
  const [sortBy, setSortBy] = useState<SortKey>("name");
  const models = useMemo(() => {
    const q = search.trim();
    const shown = (data ?? []).filter(
      (m) =>
        (!kindFilter || m.kind === kindFilter) &&
        (!q || searchRank(m.name, q) >= 0 || searchRank(m.description ?? "", q) >= 0),
    );
    // An explicit Sort control wins over relevance: search only narrows the list.
    return shown.sort((a, b) =>
      sortBy === "updated"
        ? (b.updated_at ?? "").localeCompare(a.updated_at ?? "") || a.name.localeCompare(b.name)
        : a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
  }, [data, search, kindFilter, sortBy]);
  const filtering = !!search.trim() || !!kindFilter;
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState("logical");
  const [description, setDescription] = useState("");
  const [architectureState, setArchitectureState] = useState("none");
  const [creating, setCreating] = useState(false);
  const [scopeCard, setScopeCard] = useState<CardOption | null>(null);
  const roles = useApiQuery<DmRoles>(open && kind === "conceptual" ? "/data-models/roles" : null);
  const [createError, setCreateError] = useState<string | null>(null);
  /** Each New data model starts empty: nothing typed before a Cancel carries over. */
  const openCreate = () => {
    setName("");
    setKind("logical");
    setDescription("");
    setArchitectureState("none");
    setScopeCard(null);
    setCreateError(null);
    setOpen(true);
  };

  const create = async () => {
    if (creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const m = await api.post<DmModelSummary>("/data-models", {
        name: name.trim(),
        kind,
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(architectureState !== "none" ? { architecture_state: architectureState } : {}),
        ...(kind === "conceptual" && scopeCard ? { scope_card_id: scopeCard.id } : {}),
      });
      navigate(`/data-models/${m.id}`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  };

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
            startIcon={<MaterialSymbol icon="travel_explore" size={18} />}
            onClick={() => navigate("/data-models/explore")}
          >
            {t("dataModels.exploreCatalog")}
          </Button>
        )}
        {canEdit && (
          <Button variant="contained" startIcon={<MaterialSymbol icon="add" size={18} />} onClick={openCreate}>
            {t("dataModels.create")}
          </Button>
        )}
      </Stack>
      {!!data?.length && (
        <Stack direction="row" spacing={1} useFlexGap sx={{ mb: 2, flexWrap: "wrap", rowGap: 1 }}>
          <TextField
            size="small"
            label={t("dataModels.list.search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ flexGrow: 1, flexBasis: { xs: "100%", sm: 320 }, maxWidth: { sm: 420 } }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <MaterialSymbol icon="search" size={18} />
                  </InputAdornment>
                ),
                endAdornment: search ? (
                  <InputAdornment position="end">
                    <IconButton size="small" aria-label={t("dataModels.list.clearSearch")} onClick={() => setSearch("")}>
                      <MaterialSymbol icon="close" size={16} />
                    </IconButton>
                  </InputAdornment>
                ) : undefined,
              },
            }}
          />
          <TextField
            select
            size="small"
            label={t("dataModels.kindLabel")}
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as typeof kindFilter)}
            sx={{ minWidth: 160 }}
            slotProps={{ select: { displayEmpty: true } }}
          >
            <MenuItem value="">{t("dataModels.list.allKinds")}</MenuItem>
            {MODEL_KINDS.map((k) => (
              <MenuItem key={k} value={k}>
                {t(`dataModels.kind.${k}`)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label={t("dataModels.list.sortBy")}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            sx={{ minWidth: 170 }}
          >
            <MenuItem value="name">{t("dataModels.list.sortName")}</MenuItem>
            <MenuItem value="updated">{t("dataModels.list.sortUpdated")}</MenuItem>
          </TextField>
        </Stack>
      )}
      {loading && <LinearProgress />}
      {error && <Alert severity="error">{error.message}</Alert>}
      {data?.length === 0 && <Typography color="text.secondary">{t("dataModels.empty")}</Typography>}
      {!!data?.length && models.length === 0 && (
        <Stack alignItems="center" spacing={1} sx={{ py: 4 }}>
          <Typography variant="body2" color="text.secondary" role="status">
            {t("dataModels.list.noMatches")}
          </Typography>
          <Button
            onClick={() => {
              setSearch("");
              setKindFilter("");
            }}
          >
            {t("dataModels.list.clearFilters")}
          </Button>
        </Stack>
      )}
      {actionError && (
        <Alert severity="error" onClose={() => setActionError(null)} sx={{ mb: 2 }}>
          {actionError}
        </Alert>
      )}
      {/* A grid of cards that fills the page: as many columns as fit, each at least 300 px. */}
      <Box
        component="ul"
        aria-label={t("dataModels.title")}
        sx={{
          listStyle: "none",
          m: 0,
          p: 0,
          display: "grid",
          gap: 2,
          gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
        }}
      >
        {models.map((m) => (
          <Card
            component="li"
            key={m.id}
            variant="outlined"
            sx={{
              display: "flex",
              flexDirection: "column",
              position: "relative",
              "&:hover": { borderColor: "primary.main" },
            }}
          >
            <CardActionArea
              onClick={() => navigate(`/data-models/${m.id}`)}
              sx={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "stretch", p: 2, pe: 6 }}
            >
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Box
                  data-testid={`dm-kind-icon-${m.kind}`}
                  aria-hidden
                  sx={(th) => ({
                    width: 36,
                    height: 36,
                    flexShrink: 0,
                    borderRadius: 1.5,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: th.palette[MODEL_KIND_PALETTE[m.kind]].main,
                    bgcolor: alpha(th.palette[MODEL_KIND_PALETTE[m.kind]].main, 0.12),
                  })}
                >
                  <MaterialSymbol icon={MODEL_KIND_ICON[m.kind]} size={22} />
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 600 }} noWrap dir="auto">
                    {m.name}
                  </Typography>
                  {m.updated_at && (
                    <Typography variant="caption" color="text.secondary" noWrap component="div">
                      {t("dataModels.list.updated", { date: formatDate(m.updated_at) })}
                    </Typography>
                  )}
                </Box>
              </Stack>
              <Typography
                variant="body2"
                color="text.secondary"
                dir="auto"
                sx={{
                  mt: 1,
                  flex: 1,
                  minHeight: "2.86em",
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {m.description ?? ""}
              </Typography>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1.5, flexWrap: "wrap", rowGap: 1 }}>
                <Chip size="small" label={t(`dataModels.kind.${m.kind}`)} />
                <Chip
                  size="small"
                  variant="outlined"
                  color={m.status === "published" ? "success" : "default"}
                  label={t(`dataModels.status.${m.status}`)}
                />
                {(m.architecture_state === "observed" || (m.standing && m.standing !== "not_stated")) && (
                  <ModelStateChip
                    model={{ ...m, standing: m.standing ?? "observed" }}
                    data-testid={m.architecture_state === "observed" ? "dm-observed" : undefined}
                  />
                )}
                {m.access === "restricted" && (
                  <Chip
                    size="small"
                    variant="outlined"
                    icon={<MaterialSymbol icon="lock" size={14} />}
                    label={t("dataModels.share.restricted")}
                  />
                )}
                {m.my_access === "view" && (
                  <Chip size="small" variant="outlined" label={t("dataModels.share.viewOnly")} />
                )}
                <Box sx={{ flex: 1 }} />
                <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>
                  {/* The model's revision counts working-draft edits: the same words as the workspace header. */}
                  {t("dataModels.release.draft", { n: m.revision })}
                </Typography>
              </Stack>
            </CardActionArea>
            <Tooltip title={t("dataModels.modelOptions", { name: m.name })}>
              <IconButton
                size="small"
                sx={{ position: "absolute", top: 10, insetInlineEnd: 8 }}
                aria-label={t("dataModels.modelOptions", { name: m.name })}
                aria-haspopup="menu"
                onClick={(e) => setMenu({ anchor: e.currentTarget, model: m })}
              >
                <MaterialSymbol icon="more_vert" size={20} />
              </IconButton>
            </Tooltip>
          </Card>
        ))}
      </Box>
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
      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{t("dataModels.create")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {createError && <Alert severity="error">{createError}</Alert>}
            <TextField label={t("dataModels.name")} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <TextField select label={t("dataModels.kindLabel")} value={kind} onChange={(e) => setKind(e.target.value)}>
              {MODEL_KINDS.map((k) => (
                <MenuItem key={k} value={k}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Box component="span" sx={{ display: "flex", color: `${MODEL_KIND_PALETTE[k]}.main` }} aria-hidden>
                      <MaterialSymbol icon={MODEL_KIND_ICON[k]} size={18} />
                    </Box>
                    <span>{t(`dataModels.kind.${k}`)}</span>
                  </Stack>
                </MenuItem>
              ))}
            </TextField>
            <TextField
              multiline
              minRows={2}
              label={t("common:labels.description")}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            {kind === "conceptual" && !!roles.data?.domain_types?.length && (
              <CardPicker
                value={scopeCard}
                onChange={setScopeCard}
                types={roles.data.domain_types}
                label={t("dataModels.conceptual.scope")}
                enabled={open}
              />
            )}
            <TextField
              select
              label={t("dataModels.setup.architectureState")}
              value={architectureState}
              onChange={(e) => setArchitectureState(e.target.value)}
            >
              {["none", "current", "target", "transition"].map((state) => (
                <MenuItem key={state} value={state}>
                  {t(`dataModels.setup.states.${state}`)}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>{t("dataModels.cancel")}</Button>
          <Button variant="contained" disabled={!name.trim() || creating} onClick={create}>
            {t("dataModels.create")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
