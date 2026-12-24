/**
 * The GovOrg classification of a technology product. It is read from the
 * technology standards each time and is not stored or edited on the card.
 */
import { Link as RouterLink } from "react-router";
import { useTranslation } from "react-i18next";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import MaterialSymbol from "@/components/MaterialSymbol";
import { STANDARD_STATUS_COLOR } from "@/features/tech-standards/standardStatus";
import { useScopeLabels } from "@/features/tech-standards/useScopeLabels";
import { useApiQuery } from "@/hooks/useApiQuery";
import { inkOn } from "@/lib/color";
import type { ProductClassification } from "@/types";

export default function ProductClassificationSection({ cardId }: { cardId: string }) {
  const { t } = useTranslation("reports");
  const { data } = useApiQuery<ProductClassification>(`/tech-standards/for-product/${cardId}`);
  const { label } = useScopeLabels();
  if (!data) return null;

  const status = (key: string) => (
    <Chip
      size="small"
      label={t(`techStandards.status.${key}`, key)}
      sx={
        STANDARD_STATUS_COLOR[key]
          ? { bgcolor: STANDARD_STATUS_COLOR[key], color: inkOn(STANDARD_STATUS_COLOR[key]) }
          : undefined
      }
    />
  );

  return (
    <Accordion defaultExpanded disableGutters>
      <AccordionSummary expandIcon={<MaterialSymbol icon="expand_more" size={20} />}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <MaterialSymbol icon="radar" size={20} />
          <Typography sx={{ fontWeight: 600 }}>{t("techStandards.use.classification")}</Typography>
          {status(data.status)}
        </Box>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={1}>
          <Typography variant="body2" color="text.secondary">
            {t("techStandards.use.classificationHelp")}{" "}
            <Link component={RouterLink} to="/tech-standards">
              {t("techStandards.title")}
            </Link>
          </Typography>
          {data.scopes.map((scope, index) => (
            <Box key={index} sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
              {status(scope.standard.status)}
              <Typography variant="body2" dir="auto">{scope.standard.name}</Typography>
              <Typography variant="caption" color="text.secondary">
                {[
                  scope.by_category ? t("techStandards.scope.byCategory") : null,
                  scope.version_from || scope.version_to
                    ? `${scope.version_from ?? "…"} – ${scope.version_to ?? "…"}`
                    : null,
                  label("usage_roles", scope.usage_role),
                  label("environments", scope.environment),
                  scope.excluded ? t("techStandards.scope.excluded") : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Typography>
            </Box>
          ))}
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}
