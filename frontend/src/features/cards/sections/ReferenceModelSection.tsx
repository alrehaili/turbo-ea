/**
 * The elements of the published reference model this card is mapped to. The
 * mappings are read from the reference models each time: nothing is stored on
 * the card, and they are managed through the same dialog as on the model's page.
 * Before a model is published it says so to everybody, and who can publish one.
 *
 * `embedded` leaves out the frame, and what the code field above already says:
 * the section that holds that field shows the mappings itself, so a card has one
 * place for its reference model.
 */
import { useState } from "react";
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { useAuthContext } from "@/hooks/AuthContext";
import { useApiQuery } from "@/hooks/useApiQuery";
import { hasPermission } from "@/components/RequirePermission";
import MappingDialog from "@/features/reference-models/browse/MappingDialog";
import type { Card, CardReferenceMapping, CardReferenceMappings } from "@/types";

export default function ReferenceModelSection({
  card,
  embedded = false,
}: {
  card: Card;
  embedded?: boolean;
}) {
  const { t } = useTranslation(["reports", "common"]);
  const { user } = useAuthContext();
  const canManage = hasPermission(user?.permissions, "reference_models.manage");
  const canMap = hasPermission(user?.permissions, "reference_models.map");
  const { data, refetch } = useApiQuery<CardReferenceMappings>(
    `/reference-models/cards/${card.id}/mappings`,
  );
  const [dialog, setDialog] = useState<{ editing: CardReferenceMapping | null } | null>(null);

  if (!data?.domain) return null;
  const { model, unmatched_code: unmatched, unpublished } = data;
  const mappings = data.mappings.filter((m) => !embedded || m.source === "explicit");

  const first = mappings[0];
  const canAdd = canMap && !!model;

  const body = (
    <>
      <Stack spacing={1.5}>
        {unmatched && !embedded && (
          <Alert severity="warning">
            {t("cardMappings.unmatched", { code: unmatched, model: model?.name })}
          </Alert>
        )}
        {mappings.map((m) => (
          <Box
            key={`${m.source}-${m.item.id}`}
            sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}
          >
            <Typography variant="body2" fontFamily="monospace" dir="ltr">
              {m.item.code}
            </Typography>
            <Link
              component={RouterLink}
              to={`/reference-models/${m.domain}?selected=${m.item.id}`}
              variant="body2"
              dir="auto"
            >
              {m.item.name}
            </Link>
            <Typography variant="caption" color="text.secondary">
              {m.source === "code" ? t("cardMappings.byCode") : t(`rmMap.type.${m.mapping_type}`)}
            </Typography>
            {m.mapping_status && m.mapping_status !== "confirmed" && (
              <Chip size="small" variant="outlined" label={t(`rmMap.status.${m.mapping_status}`)} />
            )}
            {canMap && m.source === "explicit" && (
              <Tooltip title={t("rmMap.editTitle")}>
                <IconButton
                  size="small"
                  aria-label={`${t("rmMap.editTitle")}: ${m.item.name}`}
                  onClick={() => setDialog({ editing: m })}
                >
                  <MaterialSymbol icon="edit" size={16} />
                </IconButton>
              </Tooltip>
            )}
          </Box>
        ))}
        {model && mappings.length === 0 && !(embedded && data.mappings.length > 0) && (
          <Typography variant="body2" color="text.secondary">
            {t("cardMappings.empty", { model: `${model.name} ${model.version}` })}
          </Typography>
        )}
        {!model && (
          <Typography variant="body2" color="text.secondary">
            {t("cardMappings.noModel")} {t("cardMappings.whoPublishes")}
            {embedded && ` ${t("cardMappings.codeWithoutModel")}`}
          </Typography>
        )}
        {unpublished > 0 && (
          <Typography variant="caption" color="text.secondary">
            {t("cardMappings.unpublished", { count: unpublished })}
          </Typography>
        )}
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          {canAdd && (
            <Button
              size="small"
              startIcon={<MaterialSymbol icon="add_link" size={18} />}
              onClick={() => setDialog({ editing: null })}
            >
              {t("cardMappings.add")}
            </Button>
          )}
          {!model && canManage && (
            <Button size="small" component={RouterLink} to="/reference-models/manage">
              {t("rmBrowse.manage")}
            </Button>
          )}
        </Box>
      </Stack>
      {dialog && (
        <MappingDialog
          open
          forCard={{ id: card.id, name: card.name, type: card.type }}
          domain={data.domain}
          excludeItemIds={data.mappings.map((m) => m.item.id)}
          editing={
            dialog.editing && {
              id: card.id,
              name: card.name,
              type: card.type,
              mapping_id: dialog.editing.id,
              mapping_type: dialog.editing.mapping_type,
              mapping_status: dialog.editing.mapping_status,
              rationale: dialog.editing.rationale,
              confidence: dialog.editing.confidence,
            }
          }
          onClose={() => setDialog(null)}
          onSaved={refetch}
        />
      )}
    </>
  );
  if (embedded) {
    return (
      <Box data-testid="reference-model-mappings" sx={{ mt: 2 }}>
        <Typography variant="subtitle2" sx={{ mb: 1 }}>
          {t("cardMappings.mapped")}
        </Typography>
        {body}
      </Box>
    );
  }
  return (
    <Accordion disableGutters data-testid="reference-model-section">
      <AccordionSummary expandIcon={<MaterialSymbol icon="expand_more" size={20} />}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap", minWidth: 0 }}>
          <MaterialSymbol icon="schema" size={20} />
          <Typography sx={{ fontWeight: 600 }}>{t("cardMappings.title")}</Typography>
          <Typography variant="body2" color="text.secondary" dir="auto">
            {first
              ? `${first.item.name}${mappings.length > 1 ? ` +${mappings.length - 1}` : ""}`
              : t(model ? "cardMappings.none" : "cardMappings.noModelShort")}
          </Typography>
        </Box>
      </AccordionSummary>
      <AccordionDetails>{body}</AccordionDetails>
    </Accordion>
  );
}
