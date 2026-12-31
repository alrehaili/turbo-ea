import { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router";
import { Trans, useTranslation } from "react-i18next";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import TextField from "@mui/material/TextField";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import Chip from "@mui/material/Chip";
import Collapse from "@mui/material/Collapse";
import Menu from "@mui/material/Menu";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Drawer from "@mui/material/Drawer";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTheme } from "@mui/material/styles";
import MaterialSymbol from "@/components/MaterialSymbol";
import ShareDiagramDialog from "./ShareDiagramDialog";
import { useAuthContext } from "@/hooks/AuthContext";
import { api } from "@/api/client";
import type { DiagramSummary, DiagramGroup } from "@/types";
import { hasPermission } from "@/components/RequirePermission";
import DiagramCard from "./DiagramCard";
import LinkedCardsField from "./LinkedCardsField";
import CreateDiagramDialog from "./CreateDiagramDialog";
import ManageGroupsDialog from "./ManageGroupsDialog";
import AssignGroupsDialog from "./AssignGroupsDialog";
import DiagramsFilterSidebar, {
  type DiagramScope,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_MAX_WIDTH,
} from "./DiagramsFilterSidebar";

type SortKey = "updated_at" | "created_at" | "name";

export default function DiagramsPage() {
  const { t } = useTranslation(["diagrams", "common"]);
  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const [diagrams, setDiagrams] = useState<DiagramSummary[]>([]);
  const [groups, setGroups] = useState<DiagramGroup[]>([]);

  // Filter sidebar: temporary drawer on mobile, inline collapsible rail on desktop
  // (mirrors the inventory sidebar). Collapse state + width persist across visits.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => localStorage.getItem("diagrams_sidebar_collapsed") === "1",
  );
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const stored = Number(localStorage.getItem("diagrams_sidebar_width"));
    return stored >= SIDEBAR_MIN_WIDTH && stored <= SIDEBAR_MAX_WIDTH ? stored : 240;
  });
  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((v) => {
      const next = !v;
      localStorage.setItem("diagrams_sidebar_collapsed", next ? "1" : "0");
      return next;
    });
  };
  const changeSidebarWidth = (w: number) => {
    setSidebarWidth(w);
    localStorage.setItem("diagrams_sidebar_width", String(w));
  };

  // Sidebar + search + sort state
  const [scope, setScope] = useState<DiagramScope>({ kind: "all" });
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("updated_at");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  // Dialogs
  const [createOpen, setCreateOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignDiagram, setAssignDiagram] = useState<DiagramSummary | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [editDiagram, setEditDiagram] = useState<DiagramSummary | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editCardIds, setEditCardIds] = useState<string[]>([]);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteDiagram, setDeleteDiagram] = useState<DiagramSummary | null>(null);

  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [menuDiagram, setMenuDiagram] = useState<DiagramSummary | null>(null);
  const [shareTarget, setShareTarget] = useState<{
    id: string;
    name: string;
    is_published: boolean;
    public_slug: string | null;
    access_mode: "public" | "sso";
    allowed_email_domains: string[];
  } | null>(null);
  const { user } = useAuthContext();
  // Publishing is its own authority — a user who may edit diagrams is not
  // thereby allowed to expose one outside the instance.
  const canPublish = hasPermission(user?.permissions, "diagrams.publish");
  const canManage = hasPermission(user?.permissions, "diagrams.manage");

  // Debounce the search box.
  useEffect(() => {
    const h = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(h);
  }, [searchInput]);

  const loadDiagrams = useCallback(() => {
    const params = new URLSearchParams();
    if (scope.kind === "mine") params.set("mine", "true");
    if (scope.kind === "favorites") params.set("favorites", "true");
    if (scope.kind === "group") params.set("group_id", scope.id);
    if (search) params.set("search", search);
    params.set("sort_by", sortBy);
    const qs = params.toString();
    api.get<DiagramSummary[]>(`/diagrams${qs ? `?${qs}` : ""}`).then(setDiagrams);
  }, [scope, search, sortBy]);

  const loadGroups = useCallback(() => {
    api
      .get<DiagramGroup[]>("/diagram-groups")
      .then(setGroups)
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadDiagrams();
  }, [loadDiagrams]);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  const toggleFavorite = useCallback(
    async (d: DiagramSummary) => {
      const next = !d.is_favorite;
      // Optimistic update
      setDiagrams((prev) =>
        prev.map((x) => (x.id === d.id ? { ...x, is_favorite: next } : x)),
      );
      try {
        if (next) await api.post(`/diagrams/${d.id}/favorite`);
        else await api.delete(`/diagrams/${d.id}/favorite`);
      } catch {
        // Revert on failure
        setDiagrams((prev) =>
          prev.map((x) => (x.id === d.id ? { ...x, is_favorite: !next } : x)),
        );
        return;
      }
      // When viewing the Favorites scope, an un-favorite should drop the card.
      if (scope.kind === "favorites" && !next) loadDiagrams();
    },
    [scope, loadDiagrams],
  );

  const openEdit = (d: DiagramSummary) => {
    setEditDiagram(d);
    setEditName(d.name);
    setEditDesc(d.description || "");
    setEditCardIds(d.card_ids || []);
    setEditOpen(true);
    setMenuAnchor(null);
  };

  const handleEdit = async () => {
    if (!editDiagram || !editName.trim()) return;
    await api.patch(`/diagrams/${editDiagram.id}`, {
      name: editName.trim(),
      description: editDesc.trim() || null,
      card_ids: editCardIds,
    });
    setEditOpen(false);
    setEditDiagram(null);
    loadDiagrams();
  };

  const openDelete = (d: DiagramSummary) => {
    setDeleteDiagram(d);
    setDeleteOpen(true);
    setMenuAnchor(null);
  };

  const handleDelete = async () => {
    if (!deleteDiagram) return;
    await api.delete(`/diagrams/${deleteDiagram.id}`);
    setDeleteOpen(false);
    setDeleteDiagram(null);
    loadDiagrams();
  };

  const openAssign = (d: DiagramSummary) => {
    setAssignDiagram(d);
    setAssignOpen(true);
    setMenuAnchor(null);
  };

  const toggleCollapse = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Group diagrams by group for the grouped view (only when not filtered to a
  // single group). Multi-group diagrams appear under each of their groups.
  const grouped = useMemo(() => {
    const out: { key: string; label: string; color?: string | null; items: DiagramSummary[] }[] =
      [];
    for (const g of groups) {
      const items = diagrams.filter((d) => (d.group_ids || []).includes(g.id));
      if (items.length) out.push({ key: g.id, label: g.name, color: g.color, items });
    }
    const ungrouped = diagrams.filter((d) => !(d.group_ids || []).length);
    if (ungrouped.length)
      out.push({ key: "__ungrouped", label: t("gallery.ungrouped"), items: ungrouped });
    return out;
  }, [diagrams, groups, t]);

  const cardGrid = (items: DiagramSummary[]) => (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(min(260px, 100%), 1fr))",
        gap: 2,
      }}
    >
      {items.map((d) => (
        <DiagramCard
          key={d.id}
          diagram={d}
          onOpen={() => navigate(`/diagrams/${d.id}`)}
          onMenu={(anchor) => {
            setMenuAnchor(anchor);
            setMenuDiagram(d);
          }}
          onToggleFavorite={() => void toggleFavorite(d)}
        />
      ))}
    </Box>
  );

  const showGrouped = scope.kind !== "group";

  return (
    <Box sx={{ display: "flex", height: "calc(100vh - 64px)", m: { xs: -1.5, sm: -3 } }}>
      {/* Sidebar — temporary Drawer on mobile, inline collapsible rail on desktop */}
      {isMobile ? (
        <Drawer
          open={filtersOpen}
          onClose={() => setFiltersOpen(false)}
          PaperProps={{ sx: { width: 300 } }}
        >
          <DiagramsFilterSidebar
            scope={scope}
            onScopeChange={setScope}
            groups={groups}
            onManageGroups={
              canManage
                ? () => {
                    setFiltersOpen(false);
                    setManageOpen(true);
                  }
                : undefined
            }
            collapsed={false}
            onToggleCollapse={() => setFiltersOpen(false)}
            width={300}
            onWidthChange={() => {}}
            onAfterChange={() => setFiltersOpen(false)}
          />
        </Drawer>
      ) : (
        <DiagramsFilterSidebar
          scope={scope}
          onScopeChange={setScope}
          groups={groups}
          onManageGroups={canManage ? () => setManageOpen(true) : undefined}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapse}
          width={sidebarWidth}
          onWidthChange={changeSidebarWidth}
        />
      )}

      <Box sx={{ flex: 1, minWidth: 0, overflow: "auto", p: { xs: 1.5, sm: 2 } }}>
        {/* Header */}
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2, flexWrap: "wrap" }}>
          {isMobile && (
            <Tooltip title={t("gallery.filters")}>
              <IconButton onClick={() => setFiltersOpen(true)} size="small">
                <MaterialSymbol icon="filter_list" size={22} />
              </IconButton>
            </Tooltip>
          )}
          <MaterialSymbol icon="schema" size={32} />
          <Typography variant="h5">{t("page.title")}</Typography>
          <Chip label={diagrams.length} size="small" />
          <Box sx={{ flex: 1 }} />
          {canManage && (
            <Button
              variant="contained"
              startIcon={
                <span aria-hidden="true" style={{ display: "flex" }}>
                  <MaterialSymbol icon="add" size={18} />
                </span>
              }
              onClick={() => setCreateOpen(true)}
            >
              {t("gallery.newDiagram")}
            </Button>
          )}
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 2, flexWrap: "wrap" }}>
          <TextField
            size="small"
            placeholder={t("gallery.search.placeholder")}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            sx={{ flexGrow: 1, flexBasis: { xs: "100%", sm: 320 }, minWidth: { sm: 280 }, maxWidth: { md: 520 } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <MaterialSymbol icon="search" size={18} />
                </InputAdornment>
              ),
              endAdornment: searchInput ? (
                <InputAdornment position="end">
                  <IconButton size="small" onClick={() => setSearchInput("")}>
                    <MaterialSymbol icon="close" size={16} />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            }}
          />
          <Select
            size="small"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            sx={{ minWidth: 170 }}
          >
            <MenuItem value="updated_at">{t("gallery.sort.updated")}</MenuItem>
            <MenuItem value="created_at">{t("gallery.sort.created")}</MenuItem>
            <MenuItem value="name">{t("gallery.sort.name")}</MenuItem>
          </Select>
        </Box>

        {/* Empty state */}
        {diagrams.length === 0 && (
          <Typography color="text.secondary" sx={{ textAlign: "center", py: 6 }}>
            {search || scope.kind !== "all"
              ? t("gallery.noResults")
              : t(canManage ? "gallery.empty" : "gallery.emptyReader")}
          </Typography>
        )}

        {/* Grouped by group */}
        {diagrams.length > 0 && showGrouped && (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {grouped.map((g) => (
              <Box key={g.key}>
                <Box
                  onClick={() => toggleCollapse(g.key)}
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    cursor: "pointer",
                    mb: 1,
                    userSelect: "none",
                  }}
                >
                  <MaterialSymbol
                    icon={collapsed.has(g.key) ? "chevron_right" : "expand_more"}
                    size={20}
                  />
                  {g.color && (
                    <Box
                      sx={{ width: 12, height: 12, borderRadius: "3px", bgcolor: g.color }}
                    />
                  )}
                  <Typography variant="subtitle2" fontWeight={600}>
                    {g.label}
                  </Typography>
                  <Chip size="small" label={g.items.length} />
                </Box>
                <Collapse in={!collapsed.has(g.key)}>{cardGrid(g.items)}</Collapse>
              </Box>
            ))}
          </Box>
        )}

        {/* Flat (single group selected) */}
        {diagrams.length > 0 && !showGrouped && cardGrid(diagrams)}
      </Box>

      {/* Context menu */}
      <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={() => setMenuAnchor(null)}>
        <MenuItem
          onClick={() => {
            if (menuDiagram) navigate(`/diagrams/${menuDiagram.id}`);
            setMenuAnchor(null);
          }}
        >
          <ListItemIcon>
            <MaterialSymbol icon="open_in_new" size={18} />
          </ListItemIcon>
          <ListItemText>{t("gallery.menu.open")}</ListItemText>
        </MenuItem>
        {canManage && <MenuItem
          onClick={() => {
            if (menuDiagram) openEdit(menuDiagram);
          }}
        >
          <ListItemIcon>
            <MaterialSymbol icon="edit" size={18} />
          </ListItemIcon>
          <ListItemText>{t("gallery.menu.renameEdit")}</ListItemText>
        </MenuItem>}
        {canManage && <MenuItem
          onClick={() => {
            if (menuDiagram) openAssign(menuDiagram);
          }}
        >
          <ListItemIcon>
            <MaterialSymbol icon="folder" size={18} />
          </ListItemIcon>
          <ListItemText>{t("gallery.menu.addToGroups")}</ListItemText>
        </MenuItem>}
        {canPublish && (
          <MenuItem
            onClick={async () => {
              if (!menuDiagram) return;
              setMenuAnchor(null);
              // The summary row does not carry publish state; fetch the
              // diagram so the dialog opens on the real current values.
              try {
                const full = await api.get<{
                  id: string;
                  name: string;
                  is_published: boolean;
                  public_slug: string | null;
                  access_mode: "public" | "sso";
                  allowed_email_domains: string[];
                }>(`/diagrams/${menuDiagram.id}`);
                setShareTarget({
                  id: full.id,
                  name: full.name,
                  is_published: full.is_published,
                  public_slug: full.public_slug,
                  access_mode: full.access_mode,
                  allowed_email_domains: full.allowed_email_domains || [],
                });
              } catch {
                // Non-fatal — the menu simply closes.
              }
            }}
          >
            <ListItemIcon>
              <MaterialSymbol icon="share" size={18} />
            </ListItemIcon>
            <ListItemText>{t("gallery.menu.share")}</ListItemText>
          </MenuItem>
        )}
        {canManage && <MenuItem
          onClick={() => {
            if (menuDiagram) openDelete(menuDiagram);
          }}
          sx={{ color: "error.main" }}
        >
          <ListItemIcon>
            <MaterialSymbol icon="delete" size={18} color={theme.palette.error.main} />
          </ListItemIcon>
          <ListItemText>{t("common:actions.delete")}</ListItemText>
        </MenuItem>}
      </Menu>

      {shareTarget && (
        <ShareDiagramDialog
          open
          diagramId={shareTarget.id}
          diagramName={shareTarget.name}
          initial={{
            is_published: shareTarget.is_published,
            public_slug: shareTarget.public_slug,
            access_mode: shareTarget.access_mode,
            allowed_email_domains: shareTarget.allowed_email_domains,
          }}
          onClose={() => setShareTarget(null)}
        />
      )}

      <CreateDiagramDialog open={createOpen} onClose={() => setCreateOpen(false)} />

      <ManageGroupsDialog
        open={manageOpen}
        onClose={() => setManageOpen(false)}
        groups={groups}
        onChanged={() => {
          loadGroups();
          loadDiagrams();
        }}
      />

      <AssignGroupsDialog
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        diagram={assignDiagram}
        groups={groups}
        onSaved={(groupIds) => {
          // The PUT is authoritative for this diagram's group_ids, so update
          // the gallery in place immediately (same pattern as the favorite
          // toggle) — the group and diagram appear without a refresh.
          if (assignDiagram) {
            setDiagrams((prev) =>
              prev.map((d) =>
                d.id === assignDiagram.id ? { ...d, group_ids: groupIds } : d,
              ),
            );
          }
          // Refresh the group list for updated counts and any inline-created group.
          loadGroups();
        }}
        onGroupsChanged={loadGroups}
      />

      {/* Edit Dialog */}
      <Dialog open={editOpen} onClose={() => setEditOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{t("gallery.editDiagram")}</DialogTitle>
        <DialogContent>
          <TextField
            fullWidth
            label={t("common:labels.name")}
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            sx={{ mt: 1, mb: 2 }}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter" && editName.trim()) handleEdit();
            }}
          />
          <TextField
            fullWidth
            label={t("common:labels.description")}
            value={editDesc}
            onChange={(e) => setEditDesc(e.target.value)}
            multiline
            rows={3}
            sx={{ mb: 2 }}
          />
          <LinkedCardsField value={editCardIds} onChange={setEditCardIds} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditOpen(false)}>{t("common:actions.cancel")}</Button>
          <Button variant="contained" onClick={handleEdit} disabled={!editName.trim()}>
            {t("common:actions.save")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={deleteOpen} onClose={() => setDeleteOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{t("gallery.delete.title")}</DialogTitle>
        <DialogContent>
          <Typography>
            <Trans
              i18nKey="gallery.delete.confirm"
              ns="diagrams"
              values={{ name: deleteDiagram?.name }}
              components={{ strong: <strong /> }}
            />
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteOpen(false)}>{t("common:actions.cancel")}</Button>
          <Button variant="contained" color="error" onClick={handleDelete}>
            {t("common:actions.delete")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
