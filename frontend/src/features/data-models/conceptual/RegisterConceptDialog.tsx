/**
 * Register a concept that only this model knows in the inventory. It shows what
 * would happen before anything does: the card's name, type and definition, the
 * cards that may already be the same thing, and the link that will be recorded.
 * The person then links one of those cards, registers a new one, or cancels.
 *
 * A new card is an ordinary draft: it goes through the inventory's own approval.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import LinearProgress from "@mui/material/LinearProgress";
import MenuItem from "@mui/material/MenuItem";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import CardPicker, { type CardOption } from "@/components/CardPicker";
import MaterialSymbol from "@/components/MaterialSymbol";
import { hasTypePermission } from "@/components/RequirePermission";
import { useAuthContext } from "@/hooks/AuthContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useTypeLabel } from "@/hooks/useResolveLabel";
import type { Card, CardListResponse, DmOp } from "@/types";
import { errorText } from "../workspace/commandErrors";
import { sameName, similarCards, widerSearch } from "./similarCards";

interface Props {
  concept: { id: string; name: string; definition: string | null };
  /** Card types that may stand for a concept. */
  conceptTypes: string[];
  onRun: (ops: DmOp[]) => Promise<boolean>;
  onClose: () => void;
}

const searchPath = (types: string[], search: string) =>
  `/cards?${new URLSearchParams({ type: types.join(","), search, page_size: "50" })}`;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" component="div">{label}</Typography>
      <Typography variant="body2" component="div" dir="auto" sx={{ overflowWrap: "anywhere" }}>{children}</Typography>
    </Box>
  );
}

export default function RegisterConceptDialog({ concept, conceptTypes, onRun, onClose }: Props) {
  const { t } = useTranslation("diagrams");
  const { types } = useMetamodel();
  const { user } = useAuthContext();
  const typeLabel = useTypeLabel();
  const eligible = conceptTypes.flatMap((key) => types.filter((ct) => ct.key === key && !ct.is_hidden));
  const eligibleKeys = eligible.map((ct) => ct.key);
  /** A type may refuse this role new cards; its existing ones can still be linked. */
  const creatable = eligible.filter((ct) => hasTypePermission(user, "inventory.create", ct.key));
  const typeName = (key: string) => {
    const ct = types.find((x) => x.key === key);
    return ct ? typeLabel(ct) : key;
  };
  const [chosenType, setChosenType] = useState("");
  const type = chosenType || creatable[0]?.key || "";
  const [choice, setChoice] = useState<"link" | "new" | null>(null);
  const [picked, setPicked] = useState<CardOption | null>(null);
  const [different, setDifferent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Created, but the link to it was refused: do not create a second one. */
  const [created, setCreated] = useState<string | null>(null);

  const wider = widerSearch(concept.name);
  const found = useApiQuery<CardListResponse>(eligible.length ? searchPath(eligibleKeys, concept.name) : null, { keepPreviousData: false });
  const nearby = useApiQuery<CardListResponse>(eligible.length && wider ? searchPath(eligibleKeys, wider) : null, { keepPreviousData: false });
  const searching = found.loading || nearby.loading;
  const similar = similarCards(concept.name, [...(found.data?.items ?? []), ...(nearby.data?.items ?? [])]);
  const twins = similar.filter((c) => sameName(c.name, concept.name));
  /** Where a card may already be this thing, looking at it is the first answer offered. */
  const mode = created ? "new" : (choice ?? (similar.length || !creatable.length ? "link" : "new"));

  const link = async (cardId: string) => {
    const saved = await onRun([{ op: "trace.create", entity_id: concept.id, card_id: cardId, mapping_kind: "realizes_concept" }]);
    if (saved) onClose();
    else setError(t("dataModels.register.linkFailed"));
  };
  const register = async () => {
    if (created) return link(created);
    // Someone may have registered the same thing while this was open.
    const now = await api.get<CardListResponse>(searchPath(eligibleKeys, concept.name));
    const late = now.items.filter((c) => sameName(c.name, concept.name) && !twins.some((x) => x.id === c.id));
    if (late.length) {
      found.refetch();
      setChoice("link");
      setDifferent(false);
      setError(t("dataModels.register.justAdded"));
      return;
    }
    const card = await api.post<Card>("/cards", { type, name: concept.name, description: concept.definition });
    setCreated(card.id);
    await link(card.id);
  };
  const act = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === "new") await register();
      else if (picked) await link(picked.id);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const ready = mode === "new" ? !!created || (!!type && !searching && !found.error && (!twins.length || different)) : !!picked;
  const target = mode === "new" ? { name: concept.name, type } : picked;

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t("dataModels.register.title", { name: concept.name })}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">{t("dataModels.register.help")}</Typography>
          {searching && <LinearProgress aria-label={t("dataModels.register.searching")} />}
          {found.error && <Alert severity="error">{found.error.message}</Alert>}
          {!searching && !found.error && !created && (
            <Alert severity={similar.length ? "warning" : "success"}>
              {t(similar.length ? "dataModels.register.similar" : "dataModels.register.noneSimilar")}
            </Alert>
          )}
          <RadioGroup
            aria-label={t("dataModels.register.choice")}
            value={mode}
            onChange={(_, value) => { setChoice(value as "link" | "new"); setError(null); }}
          >
            <FormControlLabel value="link" disabled={busy || !!created} control={<Radio size="small" />} label={t("dataModels.register.linkExisting")} />
            {mode === "link" && (
              <Stack spacing={1} sx={{ marginInlineStart: 4, mb: 1 }}>
                <RadioGroup
                  aria-label={t("dataModels.register.linkExisting")}
                  value={picked?.id ?? ""}
                  onChange={(_, id) => setPicked(similar.find((c) => c.id === id) ?? null)}
                  sx={{ gap: 1 }}
                >
                {similar.map((c) => (
                  <FormControlLabel
                    key={c.id}
                    value={c.id}
                    disabled={busy}
                    sx={{ m: 0, border: 1, borderColor: picked?.id === c.id ? "primary.main" : "divider", borderRadius: 1, px: 1, py: 0.25, alignItems: "flex-start" }}
                    control={<Radio size="small" />}
                    label={
                      <Box sx={{ py: 0.75 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: "anywhere" }}><bdi>{c.name}</bdi> · {typeName(c.type)}</Typography>
                        {c.description && (
                          <Typography variant="caption" color="text.secondary" dir="auto" component="div" sx={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                            {c.description}
                          </Typography>
                        )}
                      </Box>
                    }
                  />
                ))}
                </RadioGroup>
                <CardPicker
                  value={picked && !similar.some((c) => c.id === picked.id) ? picked : null}
                  onChange={setPicked}
                  types={eligibleKeys}
                  excludeIds={similar.map((c) => c.id)}
                  label={t(similar.length ? "dataModels.register.otherCard" : "dataModels.conceptual.inventoryCard")}
                  disabled={busy}
                />
              </Stack>
            )}
            <FormControlLabel value="new" disabled={busy || !creatable.length} control={<Radio size="small" />} label={t("dataModels.register.registerNew")} />
            {mode === "new" && (
              <Stack spacing={1.5} data-testid="register-preview" sx={{ marginInlineStart: 4, p: 1.5, border: 1, borderColor: "divider", borderRadius: 1 }}>
                <Row label={t("dataModels.register.cardName")}>{concept.name}</Row>
                {creatable.length > 1 ? (
                  <TextField select size="small" label={t("dataModels.conceptual.cardType")} value={type} disabled={busy || !!created} onChange={(e) => setChosenType(e.target.value)}>
                    {creatable.map((ct) => <MenuItem key={ct.key} value={ct.key}>{typeLabel(ct)}</MenuItem>)}
                  </TextField>
                ) : (
                  <Row label={t("dataModels.conceptual.cardType")}>{typeName(type)}</Row>
                )}
                <Row label={t("dataModels.conceptual.definition")}>{concept.definition || t("dataModels.conceptual.noDefinition")}</Row>
                {!concept.definition && <Alert severity="info">{t("dataModels.register.noDefinition")}</Alert>}
                <Typography variant="caption" color="text.secondary">{t("dataModels.register.startsAsDraft")}</Typography>
                {twins.length > 0 && !created && (
                  <FormControlLabel
                    control={<Checkbox size="small" checked={different} disabled={busy} onChange={(e) => setDifferent(e.target.checked)} />}
                    label={t("dataModels.register.isDifferent", { name: twins[0].name })}
                  />
                )}
              </Stack>
            )}
          </RadioGroup>
          {!creatable.length && <Typography variant="body2" color="text.secondary">{t("dataModels.register.mayNotCreate")}</Typography>}
          {target && (
            <Box data-testid="register-link-preview" sx={{ p: 1.5, borderRadius: 1, bgcolor: "action.hover" }}>
              <Typography variant="caption" color="text.secondary" component="div">{t("dataModels.register.linkPreview")}</Typography>
              <Stack direction="row" alignItems="center" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap" }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}><bdi>{concept.name}</bdi> ({t("dataModels.conceptual.concept")})</Typography>
                <Typography variant="body2">{t("dataModels.traceKind.realizes_concept")}</Typography>
                <MaterialSymbol icon="arrow_forward" size={16} mirrorInRtl />
                <Typography variant="body2" sx={{ fontWeight: 600 }}><bdi>{target.name}</bdi> ({typeName(target.type)})</Typography>
              </Stack>
              <Typography variant="caption" color="text.secondary">{t("dataModels.register.linkScope")}</Typography>
            </Box>
          )}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={onClose}>{t("dataModels.cancel")}</Button>
        <Button variant="contained" loading={busy} disabled={!ready} onClick={() => void act()}>
          {t(created ? "dataModels.register.retryLink" : mode === "new" ? "dataModels.register.submit" : "dataModels.register.linkSubmit")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
