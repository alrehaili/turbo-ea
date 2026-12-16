import { useMemo, useState } from "react";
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
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { api } from "@/api/client";
import { useAbortableEffect } from "@/hooks/useLatestRequest";
import { useMetamodel } from "@/hooks/useMetamodel";
import { useRelationLabel, useTypeLabel } from "@/hooks/useResolveLabel";
import type { DmContent, DmDiscovery, DmDiscoveryRelation } from "@/types";
import {
  buildDiscoveryOps,
  cardAddable,
  entityByCard,
  initialChoices,
  nameProblems,
  relationBlock,
  type DiscoveryChoices,
  type DiscoveryPlan,
} from "./discoveryOps";

interface Props {
  open: boolean;
  modelId: string;
  /** The inventory cards the person picked. */
  cardIds: string[];
  content: DmContent;
  onClose: () => void;
  /** One command for everything kept; resolves true when it was applied. */
  onApply: (plan: DiscoveryPlan) => Promise<boolean>;
}

/**
 * Review what adding inventory cards to a conceptual model brings (plan §5.4).
 *
 * Three sections — concepts, business context, relationships found — each row
 * with an include checkbox. Relationships are inventory facts between the
 * picked cards and the cards already in the model; nothing is invented. Apply
 * is ONE command, so one Undo takes it all back.
 */
export default function DiscoveryPreviewDialog({ open, modelId, cardIds, content, onClose, onApply }: Props) {
  const { t } = useTranslation("diagrams");
  const { types, relationTypes } = useMetamodel();
  const typeLabel = useTypeLabel();
  const relationLabel = useRelationLabel();
  const [includeContext, setIncludeContext] = useState(true);
  const [discovery, setDiscovery] = useState<DmDiscovery | null>(null);
  const [choices, setChoices] = useState<DiscoveryChoices | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const key = cardIds.join(",");
  useAbortableEffect(
    async ({ isCurrent }) => {
      if (!open || cardIds.length === 0) return;
      setLoading(true);
      setError(null);
      try {
        const res = await api.post<DmDiscovery>(`/data-models/${modelId}/inventory-discovery`, {
          card_ids: cardIds,
          include_context: includeContext,
        });
        if (!isCurrent()) return;
        setDiscovery(res);
        setChoices(initialChoices(res));
      } catch (err) {
        if (isCurrent()) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (isCurrent()) setLoading(false);
      }
    },
    [open, modelId, key, includeContext],
  );

  const existing = useMemo(() => entityByCard(content), [content]);
  const problems = useMemo(
    () => (choices ? nameProblems(choices, content.entities.map((e) => e.name)) : new Set<string>()),
    [choices, content.entities],
  );
  const names = useMemo(() => {
    const out = new Map<string, string>();
    discovery?.cards.forEach((c) => out.set(c.id, c.name));
    content.traces.forEach((tr) => {
      if (tr.card && !out.has(tr.card_id)) out.set(tr.card_id, tr.card.name);
    });
    (content.context_refs ?? []).forEach((c) => {
      if (c.card && !out.has(c.card_id)) out.set(c.card_id, c.card.name);
    });
    return out;
  }, [discovery, content]);

  const close = () => {
    setDiscovery(null);
    setChoices(null);
    setError(null);
    onClose();
  };

  const setCard = (id: string, patch: { include?: boolean; name?: string }) =>
    setChoices((prev) =>
      prev && { ...prev, cards: prev.cards.map((c) => (c.card.id === id ? { ...c, ...patch } : c)) },
    );
  const setRelation = (id: string, include: boolean) =>
    setChoices((prev) =>
      prev && {
        ...prev,
        relations: prev.relations.map((r) => (r.relation.relation_id === id ? { ...r, include } : r)),
      },
    );

  const plan = useMemo(() => (choices ? buildDiscoveryOps(choices, content) : null), [choices, content]);
  const canApply = !!plan && plan.ops.length > 0 && problems.size === 0 && !saving;

  const apply = async () => {
    if (!plan || !canApply) return;
    setSaving(true);
    try {
      if (await onApply(plan)) close();
    } finally {
      setSaving(false);
    }
  };

  const typeName = (key: string) => typeLabel(types.find((ct) => ct.key === key) ?? { key, label: key });
  const verb = (rel: DmDiscoveryRelation) => {
    const rt = relationTypes.find((r) => r.key === rel.type);
    return rt ? relationLabel(rt) : rel.label;
  };
  const cardName = (id: string) => names.get(id) ?? t("dataModels.discoveryUnknownCard");

  const concepts = choices?.cards.filter((c) => c.card.role === "concept") ?? [];
  const others = choices?.cards.filter((c) => c.card.role !== "concept") ?? [];

  return (
    <Dialog open={open} onClose={close} maxWidth="md" fullWidth>
      <DialogTitle>{t("dataModels.discoveryTitle")}</DialogTitle>
      <DialogContent dividers>
        <FormControlLabel
          control={<Switch checked={includeContext} onChange={(e) => setIncludeContext(e.target.checked)} />}
          label={t("dataModels.discoveryIncludeContext")}
        />
        {loading && <LinearProgress sx={{ my: 1 }} />}
        {error && (
          <Alert severity="error" sx={{ my: 1 }}>
            {error}
          </Alert>
        )}
        {discovery?.truncated && (
          <Alert severity="warning" sx={{ my: 1 }}>
            {t("dataModels.discoveryTruncated")}
          </Alert>
        )}
        {choices && (
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Box component="section" aria-label={t("dataModels.discoveryConcepts")}>
              <Typography variant="subtitle2">{t("dataModels.discoveryConcepts")}</Typography>
              {concepts.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  {t("dataModels.discoveryNone")}
                </Typography>
              )}
              {concepts.map((c) => (
                <Stack key={c.card.id} direction="row" spacing={1} alignItems="center" sx={{ py: 0.5 }}>
                  <Checkbox
                    checked={c.include}
                    disabled={!cardAddable(c.card)}
                    onChange={(e) => setCard(c.card.id, { include: e.target.checked })}
                    inputProps={{ "aria-label": t("dataModels.discoveryInclude", { name: c.card.name }) }}
                  />
                  {c.card.in_model ? (
                    <Typography variant="body2">
                      {c.card.name} — {t("dataModels.discoveryInModel")}
                    </Typography>
                  ) : (
                    <TextField
                      size="small"
                      label={t("dataModels.discoveryConceptName")}
                      value={c.name}
                      disabled={!c.include}
                      onChange={(e) => setCard(c.card.id, { name: e.target.value })}
                      error={problems.has(c.card.id)}
                      helperText={problems.has(c.card.id) ? t("dataModels.discoveryNameProblem") : undefined}
                      sx={{ flex: 1 }}
                    />
                  )}
                </Stack>
              ))}
            </Box>

            <Box component="section" aria-label={t("dataModels.discoveryContext")}>
              <Typography variant="subtitle2">{t("dataModels.discoveryContext")}</Typography>
              {others.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  {t("dataModels.discoveryNone")}
                </Typography>
              )}
              {others.map((c) => (
                <FormControlLabel
                  key={c.card.id}
                  sx={{ display: "flex" }}
                  control={
                    <Checkbox
                      checked={c.include}
                      disabled={!cardAddable(c.card)}
                      onChange={(e) => setCard(c.card.id, { include: e.target.checked })}
                    />
                  }
                  label={
                    <Typography variant="body2">
                      {c.card.name} · {typeName(c.card.type)}
                      {c.card.in_model && ` — ${t("dataModels.discoveryInModel")}`}
                      {c.card.role === "domain" && ` — ${t("dataModels.discoveryDomainHint")}`}
                    </Typography>
                  }
                />
              ))}
            </Box>

            <Box component="section" aria-label={t("dataModels.discoveryRelations")}>
              <Typography variant="subtitle2">{t("dataModels.discoveryRelations")}</Typography>
              <Typography variant="caption" color="text.secondary" component="p">
                {t("dataModels.discoveryRelationsHelp")}
              </Typography>
              {choices.relations.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  {t("dataModels.discoveryNoRelations")}
                </Typography>
              )}
              {choices.relations.map((r) => {
                const block = relationBlock(r.relation, choices, existing);
                return (
                  <FormControlLabel
                    key={r.relation.relation_id}
                    sx={{ display: "flex" }}
                    control={
                      <Checkbox
                        checked={r.include && block === null}
                        disabled={block !== null}
                        onChange={(e) => setRelation(r.relation.relation_id, e.target.checked)}
                      />
                    }
                    label={
                      <Typography variant="body2">
                        {cardName(r.relation.source_id)} <em>{verb(r.relation)}</em> {cardName(r.relation.target_id)}
                        {block && ` — ${t(`dataModels.discoveryBlocked.${block}`)}`}
                      </Typography>
                    }
                  />
                );
              })}
            </Box>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{t("dataModels.cancel")}</Button>
        <Button variant="contained" onClick={apply} disabled={!canApply}>
          {t("dataModels.discoveryApply")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
