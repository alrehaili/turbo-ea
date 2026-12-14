/**
 * Admin → Settings → Integrations → OpenMetadata (S01).
 *
 * The whole connection is made here, at runtime, from Turbo EA to
 * OpenMetadata: type the server address, paste the bot token (stored
 * encrypted, never shown again), test, choose the schemas the explorer may
 * read, switch it on or off, delete it. Plain http and local addresses are
 * accepted; the form only notes, in red, “Must use HTTPS”, and that
 * `localhost` inside Docker is Turbo EA's own container. When the operator
 * pins the servers in the environment (`CATALOG_ALLOWED_ORIGINS`, `locked`),
 * the address is picked from that list instead: nothing saved here widens it.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import LinearProgress from "@mui/material/LinearProgress";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { api, ApiError } from "@/api/client";
import { useApiQuery } from "@/hooks/useApiQuery";
import type { CatalogConnectionAdmin, CatalogDiscovery, CatalogOriginPolicy } from "@/types";

const BASE = "/admin/catalog-connections";

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.detail && typeof err.detail === "object") {
    const d = err.detail as { message?: string };
    if (d.message) return d.message;
  }
  return fallback;
}

interface FormState {
  name: string;
  base_url: string;
  token: string;
  timeout_seconds: number;
  max_tables: number;
  enabled: boolean;
}

/** What the form points out about a valid address: never a reason to refuse it. */
function addressNotes(value: string): { http: boolean; loopback: boolean } {
  const u = new URL(value.trim());
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return {
    http: u.protocol === "http:",
    loopback: host === "localhost" || host.endsWith(".localhost") || host.startsWith("127.") || host === "::1",
  };
}

/** A bare http(s) origin: no path, query, fragment or credentials. */
function isOrigin(value: string): boolean {
  try {
    const u = new URL(value.trim());
    return (
      (u.protocol === "https:" || u.protocol === "http:") &&
      u.hostname !== "" &&
      u.username === "" &&
      u.password === "" &&
      (u.pathname === "" || u.pathname === "/") &&
      u.search === "" &&
      u.hash === "" &&
      !value.trim().endsWith("?") &&
      !value.trim().endsWith("#")
    );
  } catch {
    return false;
  }
}

function ConnectionDialog({
  open,
  policy,
  existing,
  onClose,
  onSaved,
}: {
  open: boolean;
  policy: CatalogOriginPolicy;
  existing: CatalogConnectionAdmin | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation("admin");
  const { locked, origins, hard_max_tables: hardMax } = policy;
  const [form, setForm] = useState<FormState>(() => ({
    name: existing?.name ?? "OpenMetadata",
    base_url: existing?.base_url ?? (locked ? (origins[0] ?? "") : ""),
    token: "",
    timeout_seconds: existing?.timeout_seconds ?? 15,
    max_tables: existing?.max_tables ?? Math.min(50, hardMax),
    enabled: existing?.enabled ?? true,
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const serverChoices = existing && !origins.includes(existing.base_url) ? [existing.base_url, ...origins] : origins;
  const urlOk = locked ? form.base_url !== "" : isOrigin(form.base_url);
  const showUrlError = !locked && form.base_url.trim() !== "" && !isOrigin(form.base_url);
  const notes = urlOk ? addressNotes(form.base_url) : { http: false, loopback: false };
  const valid =
    form.name.trim() !== "" &&
    urlOk &&
    (existing ? true : form.token.trim() !== "") &&
    form.max_tables >= 1 &&
    form.max_tables <= hardMax;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        name: form.name.trim(),
        base_url: form.base_url.trim(),
        timeout_seconds: form.timeout_seconds,
        max_tables: form.max_tables,
        enabled: form.enabled,
      };
      if (form.token.trim()) body.token = form.token.trim();
      if (existing) await api.patch(`${BASE}/${existing.id}`, body);
      else await api.post(BASE, body);
      onSaved();
    } catch (err) {
      setError(errorMessage(err, t("openmetadata.saveFailed")));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{existing ? t("openmetadata.editTitle") : t("openmetadata.addTitle")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label={t("openmetadata.name")}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            slotProps={{ htmlInput: { maxLength: 200 } }}
          />
          {locked ? (
            <TextField
              select
              label={t("openmetadata.server")}
              value={form.base_url}
              onChange={(e) => setForm({ ...form, base_url: e.target.value })}
              helperText={t("openmetadata.serverHelp")}
            >
              {serverChoices.map((o) => (
                <MenuItem key={o} value={o} dir="ltr">
                  {o}
                </MenuItem>
              ))}
            </TextField>
          ) : (
            <TextField
              label={t("openmetadata.server")}
              placeholder="https://openmetadata.example.com:8585"
              value={form.base_url}
              onChange={(e) => setForm({ ...form, base_url: e.target.value })}
              error={showUrlError}
              helperText={showUrlError ? t("openmetadata.serverInvalid") : t("openmetadata.serverTypeHelp")}
              slotProps={{ htmlInput: { "data-testid": "om-server", dir: "ltr", maxLength: 500 } }}
            />
          )}
          {notes.http && (
            <Typography variant="caption" color="error" sx={{ mt: -1.5 }} data-testid="om-http-warning">
              {t("openmetadata.httpWarning")}
            </Typography>
          )}
          {notes.loopback && (
            <Typography variant="caption" color="error" sx={{ mt: -1.5 }} data-testid="om-localhost-warning">
              {t("openmetadata.localhostWarning")}
            </Typography>
          )}
          <TextField
            type="password"
            autoComplete="new-password"
            label={existing ? t("openmetadata.replaceToken") : t("openmetadata.token")}
            placeholder={existing?.has_credentials ? t("openmetadata.tokenKeep") : undefined}
            value={form.token}
            onChange={(e) => setForm({ ...form, token: e.target.value })}
            helperText={t("openmetadata.tokenHelp")}
            slotProps={{ htmlInput: { "data-testid": "om-token", dir: "ltr" } }}
          />
          <Stack direction="row" spacing={2}>
            <TextField
              type="number"
              label={t("openmetadata.timeout")}
              value={form.timeout_seconds}
              onChange={(e) => setForm({ ...form, timeout_seconds: Number(e.target.value) })}
              slotProps={{ htmlInput: { min: 1, max: 60 } }}
              sx={{ flex: 1 }}
            />
            <TextField
              type="number"
              label={t("openmetadata.maxTables")}
              value={form.max_tables}
              onChange={(e) => setForm({ ...form, max_tables: Number(e.target.value) })}
              helperText={t("openmetadata.maxTablesHelp", { max: hardMax })}
              slotProps={{ htmlInput: { min: 1, max: hardMax } }}
              sx={{ flex: 1 }}
            />
          </Stack>
          <FormControlLabel
            control={<Switch checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />}
            label={t("openmetadata.enabled")}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.cancel", "Cancel")}</Button>
        <Button variant="contained" disabled={!valid || saving} onClick={save}>
          {t("openmetadata.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function ScopeDialog({
  connection,
  onClose,
  onSaved,
}: {
  connection: CatalogConnectionAdmin;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation("admin");
  const discovery = useApiQuery<CatalogDiscovery>(`${BASE}/${connection.id}/discover`);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(connection.scope.map((s) => s.id)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = (id: string) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.patch(`${BASE}/${connection.id}`, { scope_schema_ids: [...chosen] });
      onSaved();
    } catch (err) {
      setError(errorMessage(err, t("openmetadata.saveFailed")));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth disableRestoreFocus>
      <DialogTitle>{t("openmetadata.scopeTitle")}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t("openmetadata.scopeHelp")}
        </Typography>
        {discovery.loading && <LinearProgress />}
        {discovery.error && <Alert severity="error">{errorMessage(discovery.error, t("openmetadata.discoverFailed"))}</Alert>}
        {error && <Alert severity="error">{error}</Alert>}
        {discovery.data?.databases.map((d) => (
          <Box key={d.database.id} sx={{ mb: 1.5 }}>
            <Typography
              id={`scope-db-${d.database.id}`}
              variant="subtitle2"
              dir="ltr"
              sx={{ textAlign: "start" }}
            >
              {d.service.fqn} › {d.database.name}
            </Typography>
            {/* Schemas flow into as many columns as the dialog fits, so a database
                with dozens of schemas does not become one long scrolling list. */}
            <Box
              role="group"
              aria-labelledby={`scope-db-${d.database.id}`}
              sx={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
                columnGap: 2,
                ms: 1,
              }}
            >
              {d.schemas.map((s) => (
                <FormControlLabel
                  key={s.id}
                  sx={{ m: 0, minWidth: 0 }}
                  control={<Checkbox checked={chosen.has(s.id)} onChange={() => toggle(s.id)} />}
                  label={
                    <Box
                      component="span"
                      dir="ltr"
                      title={s.name}
                      sx={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                    >
                      {s.name}
                    </Box>
                  }
                />
              ))}
            </Box>
          </Box>
        ))}
        {discovery.data && discovery.data.databases.length === 0 && (
          <Alert severity="info">{t("openmetadata.noSchemas")}</Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common:actions.cancel", "Cancel")}</Button>
        <Button variant="contained" disabled={saving || !discovery.data} onClick={save}>
          {t("openmetadata.saveScope")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function OpenMetadataAdmin() {
  const { t } = useTranslation("admin");
  const [key, setKey] = useState(0);
  const refresh = () => setKey((k) => k + 1);
  const origins = useApiQuery<CatalogOriginPolicy>(`${BASE}/origins`);
  const list = useApiQuery<CatalogConnectionAdmin[]>(BASE, { refetchKey: key });
  const [editing, setEditing] = useState<CatalogConnectionAdmin | "new" | null>(null);
  const [scoping, setScoping] = useState<CatalogConnectionAdmin | null>(null);
  const [deleting, setDeleting] = useState<CatalogConnectionAdmin | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [message, setMessage] = useState<{ severity: "success" | "error"; text: string } | null>(null);
  const allowed = origins.data?.origins ?? [];
  // Locked with an empty list cannot happen (an empty list means unlocked); the
  // Add button waits only for the policy to load.
  const cannotAdd = !origins.data || (origins.data.locked && allowed.length === 0);

  const test = async (c: CatalogConnectionAdmin) => {
    setTesting(c.id);
    setMessage(null);
    try {
      const res = await api.post<{ ok: boolean; api_version: string | null; error: { message: string } | null }>(
        `${BASE}/${c.id}/test`,
        {},
      );
      setMessage(
        res.ok
          ? { severity: "success", text: t("openmetadata.testOk", { version: res.api_version ?? "?" }) }
          : { severity: "error", text: t("openmetadata.testFailed", { error: res.error?.message ?? "" }) },
      );
    } catch (err) {
      setMessage({ severity: "error", text: errorMessage(err, t("openmetadata.testFailed", { error: "" })) });
    } finally {
      setTesting(null);
      refresh();
    }
  };

  const toggleEnabled = async (c: CatalogConnectionAdmin) => {
    try {
      await api.patch(`${BASE}/${c.id}`, { enabled: !c.enabled });
    } catch (err) {
      setMessage({ severity: "error", text: errorMessage(err, t("openmetadata.saveFailed")) });
    }
    refresh();
  };

  const remove = async () => {
    if (!deleting) return;
    try {
      await api.delete(`${BASE}/${deleting.id}`);
    } catch (err) {
      setMessage({ severity: "error", text: errorMessage(err, t("openmetadata.saveFailed")) });
    }
    setDeleting(null);
    refresh();
  };

  return (
    <Box>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
        <MaterialSymbol icon="hub" size={24} />
        <Typography variant="h6" sx={{ flex: 1 }}>
          {t("openmetadata.title")}
        </Typography>
        <Button
          variant="contained"
          startIcon={<MaterialSymbol icon="add" size={18} />}
          disabled={cannotAdd}
          onClick={() => setEditing("new")}
        >
          {t("openmetadata.add")}
        </Button>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t("openmetadata.intro")}
      </Typography>
      {origins.data?.locked && (
        <Alert severity="info" sx={{ mb: 2 }} data-testid="om-locked">
          {t("openmetadata.lockedNotice")}
        </Alert>
      )}
      {message && (
        <Alert severity={message.severity} onClose={() => setMessage(null)} sx={{ mb: 2 }}>
          {message.text}
        </Alert>
      )}
      {(list.loading || origins.loading) && <LinearProgress sx={{ mb: 2 }} />}
      {list.error && <Alert severity="error">{errorMessage(list.error, t("openmetadata.loadFailed"))}</Alert>}
      {list.data?.length === 0 && (
        <Typography variant="body2" color="text.secondary" data-testid="om-empty">
          {t("openmetadata.none")}
        </Typography>
      )}
      <Stack spacing={2}>
        {list.data?.map((c) => (
          <Card key={c.id} variant="outlined" data-testid="om-connection">
            <CardContent>
              <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1, flexWrap: "wrap" }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                  {c.name}
                </Typography>
                <Chip
                  size="small"
                  color={c.last_check_status === "ok" ? "success" : c.last_check_status === "failed" ? "error" : "default"}
                  label={
                    c.last_check_status === "ok"
                      ? t("openmetadata.healthy")
                      : c.last_check_status === "failed"
                        ? t("openmetadata.unhealthy")
                        : t("openmetadata.untested")
                  }
                />
                {!c.enabled && <Chip size="small" variant="outlined" label={t("openmetadata.disabled")} />}
                {!c.origin_allowed && (
                  <Chip size="small" color="warning" label={t("openmetadata.originRevoked")} />
                )}
                <Box sx={{ flex: 1 }} />
                <FormControlLabel
                  control={<Switch size="small" checked={c.enabled} onChange={() => toggleEnabled(c)} />}
                  label={t("openmetadata.enabled")}
                />
              </Stack>
              <Stack spacing={0.5} sx={{ mb: 1.5 }}>
                <Typography variant="body2">
                  {t("openmetadata.server")}: <span dir="ltr">{c.base_url}</span>
                </Typography>
                <Typography variant="body2">
                  {t("openmetadata.token")}: {c.has_credentials ? t("openmetadata.tokenStored") : t("openmetadata.tokenMissing")}
                </Typography>
                {c.api_version && (
                  <Typography variant="body2">
                    {t("openmetadata.apiVersion")}: <span dir="ltr">{c.api_version}</span>
                  </Typography>
                )}
                {c.last_check_at && (
                  <Typography variant="body2" color="text.secondary">
                    {t("openmetadata.lastCheck", { when: new Date(c.last_check_at).toLocaleString() })}
                  </Typography>
                )}
                {c.last_check_error && (
                  <Typography variant="body2" color="error">
                    {c.last_check_error}
                  </Typography>
                )}
              </Stack>
              <Typography variant="overline">{t("openmetadata.scope")}</Typography>
              <Stack direction="row" spacing={1} sx={{ mb: 1.5, flexWrap: "wrap" }}>
                {c.scope.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    {t("openmetadata.noScope")}
                  </Typography>
                ) : (
                  c.scope.map((s) => <Chip key={s.id} size="small" label={<span dir="ltr">{s.fqn}</span>} />)
                )}
              </Stack>
              <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
                <Button
                  size="small"
                  variant="outlined"
                  disabled={testing === c.id}
                  startIcon={testing === c.id ? <CircularProgress size={14} /> : <MaterialSymbol icon="network_check" size={18} />}
                  onClick={() => test(c)}
                >
                  {t("openmetadata.test")}
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<MaterialSymbol icon="schema" size={18} />}
                  onClick={() => setScoping(c)}
                >
                  {t("openmetadata.chooseSchemas")}
                </Button>
                <Button size="small" startIcon={<MaterialSymbol icon="edit" size={18} />} onClick={() => setEditing(c)}>
                  {t("openmetadata.edit")}
                </Button>
                <Button
                  size="small"
                  color="error"
                  startIcon={<MaterialSymbol icon="delete" size={18} />}
                  onClick={() => setDeleting(c)}
                >
                  {t("openmetadata.delete")}
                </Button>
              </Stack>
            </CardContent>
          </Card>
        ))}
      </Stack>

      {editing && origins.data && (
        <ConnectionDialog
          open
          policy={origins.data}
          existing={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
        />
      )}
      {scoping && (
        <ScopeDialog
          connection={scoping}
          onClose={() => setScoping(null)}
          onSaved={() => {
            setScoping(null);
            refresh();
          }}
        />
      )}
      <Dialog open={!!deleting} onClose={() => setDeleting(null)}>
        <DialogTitle>{t("openmetadata.deleteTitle")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">{t("openmetadata.deleteBody", { name: deleting?.name ?? "" })}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleting(null)}>{t("common:actions.cancel", "Cancel")}</Button>
          <Button color="error" variant="contained" onClick={remove}>
            {t("openmetadata.delete")}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
